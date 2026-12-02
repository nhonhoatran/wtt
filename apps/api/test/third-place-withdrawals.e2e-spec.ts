import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit, type TestUser } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { stepUp } from './support/match-flow-helpers.js';
import { publicGet } from './support/public-api-kit.js';
import { loadRankingProcessors, type RankingProcessors } from './support/ranking-test-kit.js';
import { ThirdPlaceKit, type ThirdPlaceWorld } from './support/third-place-fixtures.js';

describe('third-place match under withdrawals: reopen, tags, schedule release, ranking (real Postgres)', () => {
  let kit: AuthTestKit;
  let admin: TestUser;
  let cookie: string;
  let tp: ThirdPlaceKit;
  let processors: RankingProcessors;

  const winnerEntry = (m: { winnerSide: number | null; side1EntryId: string | null; side2EntryId: string | null }) => (m.winnerSide === 1 ? m.side1EntryId : m.side2EntryId);
  const ledger = async (t: ThirdPlaceWorld) => {
    await processors.recomputeSubEvent({ prisma: kit.prisma, enqueueRecompute: async () => {} }, t.w.subEventId);
    const rows = await kit.prisma.rankingPointsEarned.findMany({ where: { subEventId: t.w.subEventId } });
    return (entryId: string) => rows.find((r) => r.entryId === entryId)?.stageCode;
  };

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    admin = await kit.createUser({ role: 'ADMIN' });
    cookie = await kit.signIn(admin);
    tp = new ThirdPlaceKit(kit, cookie);
    processors = await loadRankingProcessors();
    await stepUp(kit, cookie, admin.password);
  }, 120_000);

  afterAll(async () => {
    if (!kit) return;
    await tp?.cleanup();
    await kit.close();
  }, 120_000);

  it('a both-withdrawn 3P that is reopened and re-confirmed with the other winner becomes a walkover for the present loser', async () => {
    const t = await tp.create();
    await t.playQuarterfinals();
    const [sf1, sf2] = await t.matches('SF');
    const third = await t.only('3P');
    await t.win(sf1!.id, 1);
    expect((await t.withdraw(await t.loserOf(sf1!.id))).status).toBe(200);
    expect((await t.withdraw(sf2!.side1EntryId!)).status).toBe(200);
    expect(await t.db(third.id)).toMatchObject({ status: 'SCHEDULED', resultType: 'WALKOVER' });
    const reopened = await t.api.post(`/matches/${sf1!.id}/reopen`, { expectedVersion: (await t.db(sf1!.id)).version, reason: 'score entered for the wrong match' });
    expect(reopened.status).toBe(200);
    await t.win(sf1!.id, 2);
    const present = await t.loserOf(sf1!.id);
    const settled = await t.db(third.id);
    expect(settled).toMatchObject({ status: 'OFFICIAL', resultType: 'WALKOVER' });
    expect(winnerEntry(settled)).toBe(present);
  });

  it('reports the 3P match in the audit and tags when a settled walkover inside the winner chain moves a loser', async () => {
    const t = await tp.create();
    const qf = await t.matches('QF');
    const [sf1] = await t.matches('SF');
    const third = await t.only('3P');
    for (const i of [0, 2, 3]) await t.win(qf[i]!.id, 1);
    expect((await t.withdraw((await t.db(qf[0]!.id)).side1EntryId!)).status).toBe(200);
    await t.win(qf[1]!.id, 1);
    expect(await t.db(sf1!.id)).toMatchObject({ status: 'OFFICIAL', resultType: 'WALKOVER' });
    const audit = await kit.prisma.auditLog.findFirstOrThrow({ where: { entityId: qf[1]!.id, action: 'match.confirm' } });
    expect((audit.after as { advancedMatchNos: number[] }).advancedMatchNos).toEqual(expect.arrayContaining([sf1!.matchNo, third.matchNo]));
  });

  it('reports a loser cell of a reopen preview as via LOSER', async () => {
    const t = await tp.create();
    await t.playQuarterfinals();
    const [sf1] = await t.matches('SF');
    await t.win(sf1!.id, 1);
    const view = (await kit.get(`${API}/matches/${sf1!.id}/reopen-preview`, cookie).expect(200)).body.data;
    expect(view.affected.map((c: { via: string }) => c.via).sort()).toEqual(['ADVANCE', 'LOSER']);
  });

  it('releases the schedule slot of a 3P nobody can win and audits it; the public box keeps both sides', async () => {
    const t = await tp.create();
    const sessionId = await t.addSession();
    await t.playQuarterfinals();
    const [sf1, sf2] = await t.matches('SF');
    const third = await t.only('3P');
    const table = await kit.prisma.venueTable.findFirstOrThrow({ where: { venueId: t.venueId! } });
    await kit.write('patch', `${API}/matches/${third.id}/schedule`, cookie, { sessionId, tableId: table.id, expectedScheduleVersion: third.scheduleVersion }).expect(200);
    expect((await t.withdraw(sf1!.side1EntryId!)).status).toBe(200);
    expect((await t.withdraw(sf2!.side1EntryId!)).status).toBe(200);
    expect(await t.db(third.id)).toMatchObject({ status: 'SCHEDULED', sessionId: null, tableId: null, scheduledAt: null });
    expect(await kit.prisma.auditLog.count({ where: { entityId: third.id, action: 'match.schedule.release' } })).toBe(1);
    const subEvent = await kit.prisma.subEvent.findUniqueOrThrow({ where: { id: t.w.subEventId } });
    const { data } = (await publicGet(kit, process.env.SSR_INTERNAL_SECRET!, `events/rank-${t.w.tag}/draws/${subEvent.code}`).expect(200)).body;
    expect(data.sections[0].thirdPlace.matches[0].side1).not.toBeNull();
    expect(data.sections[0].thirdPlace.matches[0].side2).not.toBeNull();
  });

  it('ranking: a 3P settled by walkover leaves both semifinal losers on SF', async () => {
    const t = await tp.create();
    await t.playQuarterfinals();
    const [sf1, sf2] = await t.matches('SF');
    await t.win(sf1!.id, 1);
    const l1 = await t.loserOf(sf1!.id);
    expect((await t.withdraw(l1)).status).toBe(200);
    await t.win(sf2!.id, 1);
    const l2 = await t.loserOf(sf2!.id);
    expect(await t.db((await t.only('3P')).id)).toMatchObject({ status: 'OFFICIAL', resultType: 'WALKOVER' });
    await t.win((await t.only('F')).id, 1);
    const stage = await ledger(t);
    // Withdrawn entries earn no points anywhere (the ranking reads CONFIRMED entries only); the 3P result never changes SF.
    expect([stage(l1), stage(l2)]).toEqual([undefined, 'SF']);
  });

  it('ranking: with both semifinal losers withdrawn and no 3rd place, nobody earns for 3rd and finalists keep F/W', async () => {
    const t = await tp.create();
    await t.playQuarterfinals();
    const [sf1, sf2] = await t.matches('SF');
    await t.withdraw(sf1!.side1EntryId!);
    await t.withdraw(sf2!.side1EntryId!);
    expect(await t.db((await t.only('3P')).id)).toMatchObject({ status: 'SCHEDULED', resultType: 'WALKOVER' });
    await t.win((await t.only('F')).id, 1);
    const stage = await ledger(t);
    expect([stage(sf1!.side1EntryId!), stage(sf2!.side1EntryId!)]).toEqual([undefined, undefined]);
    expect([stage(sf1!.side2EntryId!), stage(sf2!.side2EntryId!)].sort()).toEqual(['F', 'W']);
  });
});
