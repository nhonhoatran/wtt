import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { MatchApi } from './support/match-flow-helpers.js';
import { createSchedulingFixture, type SchedulingFixture } from './support/scheduling-fixtures.js';

describe('busy player / table warnings on start (real Postgres)', () => {
  let kit: AuthTestKit;
  let admin: string;
  let api: MatchApi;
  let sf: SchedulingFixture;
  let other: SchedulingFixture | null = null;
  let [t1, t2]: string[] = [];
  let singleThree: { id: string; side1EntryId: string | null };
  let partnerId: string;

  const place = (id: string, tableId: string | null) => kit.prisma.match.update({ where: { id }, data: { tableId } });
  const start = async (id: string) => api.post(`/matches/${id}/start`, { expectedVersion: (await api.detail(id)).version });
  const save = async (id: string) => api.post(`/matches/${id}/save-progress`, { expectedVersion: (await api.detail(id)).version, games: [{ score1: 11, score2: 5 }] });

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    admin = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    api = new MatchApi(kit, await kit.signIn(await kit.createUser({ role: 'RESULTS_OPERATOR' })));
    sf = await createSchedulingFixture(kit, admin);
    [t1, t2] = [sf.tableIds[0]!, sf.tableIds[1]!];
    singleThree = await kit.prisma.match.findUniqueOrThrow({ where: { id: sf.singles[2]!.id }, select: { id: true, side1EntryId: true } });
    // The pair of the first doubles match holds the shared player and one partner; the partner is the one to make busy.
    const sides = await kit.prisma.match.findUniqueOrThrow({
      where: { id: sf.doubles[0]!.id },
      select: { side1Entry: { select: { competitor: { select: { pair: true } } } }, side2Entry: { select: { competitor: { select: { pair: true } } } } },
    });
    const pairs = [sides.side1Entry, sides.side2Entry].map((e) => e?.competitor.pair);
    const mine = pairs.find((p) => p && (p.playerAId === sf.sharedPlayer.id || p.playerBId === sf.sharedPlayer.id))!;
    partnerId = mine.playerAId === sf.sharedPlayer.id ? mine.playerBId : mine.playerAId;
  }, 120_000);

  /** Every case starts from an idle event: nothing LIVE, no table placed, the third singles match on its own players. */
  beforeEach(async () => {
    const matchIds = (await kit.prisma.match.findMany({ where: { eventId: sf.fx.eventId }, select: { id: true } })).map((m) => m.id);
    await kit.prisma.game.deleteMany({ where: { matchId: { in: matchIds } } });
    await kit.prisma.match.updateMany({ where: { eventId: sf.fx.eventId }, data: { status: 'SCHEDULED', startedAt: null, tableId: null } });
    await kit.prisma.match.update({ where: { id: singleThree.id }, data: { side1EntryId: singleThree.side1EntryId } });
  });

  afterAll(async () => {
    if (!kit) return;
    await other?.cleanup();
    await sf?.cleanup();
    await kit.close();
  }, 60_000);

  it('a free start carries no warnings and the list item has startedAt', async () => {
    const s0 = sf.singles[0]!;
    await place(s0.id, t1!);
    const res = await start(s0.id);
    expect(res.status).toBe(200);
    expect(res.body.warnings).toBeUndefined();
    const list = await kit.get(`${API}/events/${sf.fx.eventId}/matches?filter[status]=LIVE`, admin).expect(200);
    const row = (list.body.data as { id: string; startedAt: string | null }[]).find((r) => r.id === s0.id);
    expect(typeof row?.startedAt).toBe('string');
  });

  it('a player LIVE on another table warns PLAYER_BUSY only, still 200', async () => {
    const [s0, d0] = [sf.singles[0]!, sf.doubles[0]!];
    await place(s0.id, t1!);
    await start(s0.id);
    await place(d0.id, t2!);
    const res = await start(d0.id);
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('LIVE');
    expect(res.body.warnings).toEqual(['PLAYER_BUSY']);
  });

  it('only the doubles partner is LIVE (as a singles player): starting the pair still warns PLAYER_BUSY', async () => {
    const competitor = await kit.prisma.competitor.create({ data: { type: 'PLAYER', playerId: partnerId, displayName: `Partner ${sf.fx.tag}` } });
    const entry = await kit.prisma.entry.create({ data: { subEventId: sf.fx.subEvents.MS!, competitorId: competitor.id, stage: 'QUALIFYING' } });
    try {
      await kit.prisma.match.update({ where: { id: singleThree.id }, data: { side1EntryId: entry.id, tableId: t1! } });
      expect((await start(singleThree.id)).status).toBe(200);
      await place(sf.doubles[0]!.id, t2!);
      const res = await start(sf.doubles[0]!.id);
      expect(res.body.warnings).toEqual(['PLAYER_BUSY']);
    } finally {
      await kit.prisma.match.update({ where: { id: singleThree.id }, data: { side1EntryId: singleThree.side1EntryId, status: 'SCHEDULED', startedAt: null } });
      await kit.prisma.entry.delete({ where: { id: entry.id } });
      await kit.prisma.competitor.delete({ where: { id: competitor.id } });
    }
  });

  it('starting on a table that already has a LIVE match warns TABLE_BUSY only', async () => {
    const [s0, s1] = [sf.singles[0]!, sf.singles[1]!];
    await place(s0.id, t1!);
    await start(s0.id);
    await place(s1.id, t1!);
    const res = await start(s1.id);
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('LIVE');
    expect(res.body.warnings).toEqual(['TABLE_BUSY']);
  });

  it('a busy player on a busy table gets both codes at once', async () => {
    await place(sf.singles[0]!.id, t1!);
    await start(sf.singles[0]!.id);
    await place(sf.doubles[0]!.id, t1!);
    const res = await start(sf.doubles[0]!.id);
    expect(res.status).toBe(200);
    expect(res.body.warnings).toEqual(['PLAYER_BUSY', 'TABLE_BUSY']);
  });

  it('the save-progress auto-start warns, and a later LIVE save does not', async () => {
    await place(sf.singles[0]!.id, t1!);
    await start(sf.singles[0]!.id);
    const d0 = sf.doubles[0]!;
    await place(d0.id, t2!);
    const auto = await save(d0.id);
    expect(auto.status).toBe(200);
    expect(auto.body.data.status).toBe('LIVE');
    expect(auto.body.warnings).toEqual(['PLAYER_BUSY']);
    const again = await save(d0.id);
    expect(again.status).toBe(200);
    expect(again.body.warnings).toBeUndefined();
  });

  it('a LIVE match of another event, on the same table and with the same player, is not counted', async () => {
    other ??= await createSchedulingFixture(kit, admin);
    const s0 = sf.singles[0]!;
    const own = await kit.prisma.match.findUniqueOrThrow({ where: { id: s0.id }, select: { side1EntryId: true } });
    const foreign = other.singles[0]!.id;
    await kit.prisma.match.update({ where: { id: foreign }, data: { status: 'LIVE', tableId: t1!, side1EntryId: own.side1EntryId } });
    try {
      await place(s0.id, t1!);
      const res = await start(s0.id);
      expect(res.status).toBe(200);
      expect(res.body.warnings).toBeUndefined();
    } finally {
      await kit.prisma.match.update({ where: { id: foreign }, data: { status: 'SCHEDULED', tableId: null } });
    }
  });
});
