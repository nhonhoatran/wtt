import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit, type TestUser } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { stepUp } from './support/match-flow-helpers.js';
import { publicGet } from './support/public-api-kit.js';
import { loadRankingProcessors, type RankingProcessors } from './support/ranking-test-kit.js';
import { ThirdPlaceKit, type ThirdPlaceWorld } from './support/third-place-fixtures.js';

describe('third-place match: loser advance, walkovers, reopen, schedule, public, ranking (real Postgres)', () => {
  let kit: AuthTestKit;
  let admin: TestUser;
  let cookie: string;
  let operatorCookie: string;
  let tp: ThirdPlaceKit;
  let processors: RankingProcessors;

  const side = (n: number | null) => `side${n}EntryId` as 'side1EntryId' | 'side2EntryId';
  const reopen = async (t: ThirdPlaceWorld, id: string, body: object = {}, who = cookie) =>
    t.api.post(`/matches/${id}/reopen`, { expectedVersion: (await t.db(id)).version, reason: 'score entered for the wrong match', ...body }, who);

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    admin = await kit.createUser({ role: 'ADMIN' });
    cookie = await kit.signIn(admin);
    operatorCookie = await kit.signIn(await kit.createUser({ role: 'RESULTS_OPERATOR' }));
    tp = new ThirdPlaceKit(kit, cookie);
    processors = await loadRankingProcessors();
  }, 120_000);

  afterAll(async () => {
    if (!kit) return;
    await tp?.cleanup();
    await kit.close();
  }, 120_000);

  describe('life cycle', () => {
    let t: ThirdPlaceWorld;
    let sf: { id: string; matchNo: number; loserNextMatchSide: number | null }[];
    let third: { id: string; matchNo: number };
    let final: { id: string };

    beforeAll(async () => {
      t = await tp.create();
      await t.addSession();
      await t.playQuarterfinals();
      sf = await t.matches('SF');
      third = await t.only('3P');
      final = await t.only('F');
      await stepUp(kit, cookie, admin.password);
    }, 120_000);

    it('moves the semifinal loser into the third-place side, clears its source and audits the advance', async () => {
      await t.win(sf[0]!.id, 1);
      const loser = await t.loserOf(sf[0]!.id);
      const row = await t.db(third.id);
      expect(row[side(sf[0]!.loserNextMatchSide)]).toBe(loser);
      expect(row[sf[0]!.loserNextMatchSide === 1 ? 'side1Source' : 'side2Source']).toBeNull();
      const audit = await kit.prisma.auditLog.findFirstOrThrow({ where: { entityId: sf[0]!.id, action: 'match.confirm' } });
      expect((audit.after as { advancedMatchNos: number[] }).advancedMatchNos).toContain(third.matchNo);
    });

    it('reopening the semifinal takes the loser out and the side waits for LOSER_OF again; the auto-schedule preview copes', async () => {
      const preview = (await kit.get(`${API}/matches/${sf[0]!.id}/reopen-preview`, cookie).expect(200)).body.data;
      expect(preview.affected.map((c: { matchId: string }) => c.matchId)).toContain(third.id);
      expect((await reopen(t, sf[0]!.id)).status).toBe(200);
      const row = await t.db(third.id);
      expect(row[side(sf[0]!.loserNextMatchSide)]).toBeNull();
      expect(row[sf[0]!.loserNextMatchSide === 1 ? 'side1Source' : 'side2Source']).toEqual({ type: 'LOSER_OF', matchNo: sf[0]!.matchNo });
      const body = { sessionIds: [t.sessionId] };
      const proposal = await kit.write('post', `${API}/events/${t.w.eventId}/auto-schedule/preview`, cookie, body).expect(200);
      const nos = proposal.body.data.assignments.map((a: { matchNo: number }) => a.matchNo);
      expect(nos).not.toContain(third.matchNo);
      await t.win(sf[0]!.id, 1);
      expect((await t.db(third.id))[side(sf[0]!.loserNextMatchSide)]).toBe(await t.loserOf(sf[0]!.id));
    });

    it('fills both sides after the second semifinal; the auto-schedule puts 3P after both semifinals and the final no earlier than its end', async () => {
      await t.win(sf[1]!.id, 2);
      const row = await t.db(third.id);
      expect([row.side1EntryId, row.side2EntryId].sort()).toEqual([await t.loserOf(sf[0]!.id), await t.loserOf(sf[1]!.id)].sort());
      const url = `${API}/events/${t.w.eventId}/auto-schedule`;
      const proposal = (await kit.write('post', `${url}/preview`, cookie, { sessionIds: [t.sessionId] }).expect(200)).body.data;
      const at = (no: number) => new Date(proposal.assignments.find((a: { matchNo: number }) => a.matchNo === no).scheduledAt).getTime();
      const finalRow = await t.db(final.id);
      const format = (await kit.prisma.subEvent.findUniqueOrThrow({ where: { id: t.w.subEventId }, include: { matchFormat: true } })).matchFormat;
      expect(at(finalRow.matchNo)).toBeGreaterThanOrEqual(at(third.matchNo) + format.estimatedMinutes * 60_000);
      await kit.write('post', `${url}/apply`, cookie, { sessionIds: [t.sessionId], expectedFingerprint: proposal.fingerprint }).expect(200);
    });

    it('scores 3P like any match without touching the final; reopening a semifinal then needs a forced ADMIN reset', async () => {
      await t.win(third.id, 1);
      const played = await t.db(third.id);
      expect(played).toMatchObject({ status: 'OFFICIAL', resultType: 'NORMAL' });
      expect(await t.db(final.id)).toMatchObject({ status: 'SCHEDULED', resultType: null });
      const preview = (await kit.get(`${API}/matches/${sf[0]!.id}/reopen-preview`, cookie).expect(200)).body.data;
      expect(preview.blocking.map((c: { matchId: string }) => c.matchId)).toContain(third.id);
      expect((await reopen(t, sf[0]!.id, {}, operatorCookie)).status).toBe(403);
      expect((await reopen(t, sf[0]!.id, { force: true, expectedBlockingIds: [third.id] }, operatorCookie)).status).toBe(403);
      const blocked = await reopen(t, sf[0]!.id);
      expect(blocked.status).toBe(409);
      expect((await reopen(t, sf[0]!.id, { force: true, expectedBlockingIds: [third.id] })).status).toBe(200);
      expect(await t.db(third.id)).toMatchObject({ status: 'SCHEDULED', resultType: null, winnerSide: null });
      expect((await t.db(third.id))[side(sf[0]!.loserNextMatchSide)]).toBeNull();
      await t.win(sf[0]!.id, 1);
      await t.win(third.id, 1);
      await t.win(final.id, 1);
    });

    it('shows the third-place match under the final and the final winner as champion on the public pages', async () => {
      const secret = process.env.SSR_INTERNAL_SECRET!;
      const subEvent = await kit.prisma.subEvent.findUniqueOrThrow({ where: { id: t.w.subEventId } });
      const slug = `rank-${t.w.tag}`;
      const { data } = (await publicGet(kit, secret, `events/${slug}/draws/${subEvent.code}`).expect(200)).body;
      const [section] = data.sections;
      expect(section.rounds.map((r: { code: string }) => r.code)).toEqual(['QF', 'SF', 'F']);
      expect(section.thirdPlace.matches).toHaveLength(1);
      expect(section.thirdPlace.matches[0].side1).not.toBeNull();
      expect(section.thirdPlace.matches[0].side2).not.toBeNull();
      const winnerEntry = await kit.prisma.entry.findUniqueOrThrow({ where: { id: (await t.db(final.id)).side1EntryId! }, include: { competitor: { include: { player: true } } } });
      const detail = (await publicGet(kit, secret, `events/${slug}`).expect(200)).body.data;
      expect(detail.champions).toHaveLength(1);
      expect(detail.champions[0].side.players[0].name).toBe(winnerEntry.competitor.player!.fullName);
    });

    it('keeps the raw round code 3P in the admin match detail and result list', async () => {
      expect((await kit.get(`${API}/matches/${third.id}`, cookie).expect(200)).body.data.roundCode).toBe('3P');
      const list = (await kit.get(`${API}/events/${t.w.eventId}/matches?pageSize=50`, cookie).expect(200)).body.data as { id: string; roundCode: string }[];
      expect(list.find((m) => m.id === third.id)?.roundCode).toBe('3P');
    });

    it('ranking: both semifinal losers keep the SF points whether or not 3P was played; finalist F, winner W', async () => {
      expect(await processors.recomputeSubEvent({ prisma: kit.prisma, enqueueRecompute: async () => {} }, t.w.subEventId)).toBe('recomputed');
      const rows = await kit.prisma.rankingPointsEarned.findMany({ where: { subEventId: t.w.subEventId } });
      const code = (entryId: string) => rows.find((r) => r.entryId === entryId)?.stageCode;
      const finalRow = await t.db(final.id);
      expect(code(finalRow.side1EntryId!)).toBe('W');
      expect(code(finalRow.side2EntryId!)).toBe('F');
      for (const m of sf) {
        const loser = await t.loserOf(m.id);
        expect([code(loser), rows.find((r) => r.entryId === loser)?.points]).toEqual(['SF', 400]);
      }
    });
  });

  describe('walkovers', () => {
    it('a semifinal loser who withdraws before 3P loses it by walkover, settled when the other loser arrives', async () => {
      const t = await tp.create();
      await t.playQuarterfinals();
      const [sf1, sf2] = await t.matches('SF');
      const third = await t.only('3P');
      await t.win(sf1!.id, 1);
      const l1 = await t.loserOf(sf1!.id);
      expect((await t.withdraw(l1)).status).toBe(200);
      const pending = await t.db(third.id);
      expect(pending).toMatchObject({ status: 'SCHEDULED', resultType: 'WALKOVER', winnerSide: sf1!.loserNextMatchSide === 1 ? 2 : 1 });
      await t.win(sf2!.id, 1);
      const l2 = await t.loserOf(sf2!.id);
      const settled = await t.db(third.id);
      expect(settled).toMatchObject({ status: 'OFFICIAL', resultType: 'WALKOVER' });
      expect(settled[settled.winnerSide === 1 ? 'side1EntryId' : 'side2EntryId']).toBe(l2);
    });

    it('a semifinalist withdrawn before the semifinal loses it by walkover and then 3P too', async () => {
      const t = await tp.create();
      await t.playQuarterfinals();
      const [sf1, sf2] = await t.matches('SF');
      const third = await t.only('3P');
      const leaver = sf1!.side1EntryId!;
      expect((await t.withdraw(leaver)).status).toBe(200);
      expect(await t.db(sf1!.id)).toMatchObject({ status: 'OFFICIAL', resultType: 'WALKOVER', winnerSide: 2 });
      expect((await t.db(third.id))[side(sf1!.loserNextMatchSide)]).toBe(leaver);
      expect(await t.db(third.id)).toMatchObject({ status: 'SCHEDULED', resultType: 'WALKOVER' });
      await t.win(sf2!.id, 2);
      const settled = await t.db(third.id);
      expect(settled).toMatchObject({ status: 'OFFICIAL', resultType: 'WALKOVER' });
      expect(settled[settled.winnerSide === 1 ? 'side1EntryId' : 'side2EntryId']).toBe(await t.loserOf(sf2!.id));
    });

    it('when both semifinal losers withdrew nobody is awarded 3rd: 3P stays pending with both sides shown', async () => {
      const t = await tp.create();
      await t.playQuarterfinals();
      const [sf1, sf2] = await t.matches('SF');
      const third = await t.only('3P');
      expect((await t.withdraw(sf1!.side1EntryId!)).status).toBe(200);
      expect((await t.withdraw(sf2!.side1EntryId!)).status).toBe(200);
      const row = await t.db(third.id);
      expect(row).toMatchObject({ status: 'SCHEDULED', resultType: 'WALKOVER' });
      expect([row.side1EntryId, row.side2EntryId].sort()).toEqual([sf1!.side1EntryId, sf2!.side1EntryId].sort());
      expect(await t.db((await t.only('F')).id)).toMatchObject({ side1EntryId: sf1!.side2EntryId, side2EntryId: sf2!.side2EntryId });
    });
  });
});
