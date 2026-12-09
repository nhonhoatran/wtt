import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findPreviousSnapshot } from '../src/modules/ranking-snapshots/ranking-snapshot-previous.js';
import { AuthTestKit } from './support/auth-test-kit.js';
import { addEloEvent, addEloMatch, addEloMatchesBulk, cleanupEloWorld, createEloWorld, ELO_AS_OF, type EloWorld } from './support/ranking-elo-fixtures.js';
import { dirtyAt, loadRankingProcessors, type RankingDeps, type RankingProcessors } from './support/ranking-test-kit.js';

const API = '/api/v1/admin';

describe('ranking method ELO: worker build, admin validation, freeze (real Postgres)', () => {
  let kit: AuthTestKit;
  let worker: RankingProcessors;
  let cookie: string;
  let e: EloWorld;
  let doubles: EloWorld;
  let perf: EloWorld;
  const [A, B, C] = [0, 1, 2];
  const deps = (): RankingDeps => ({ prisma: kit.prisma, enqueueRecompute: async () => {} });
  const build = async (world: EloWorld = e, asOf = ELO_AS_OF) => {
    const result = await worker.buildSnapshot(deps(), { listId: world.w.listId, asOf });
    if (result.outcome !== 'built') throw new Error('snapshot not built');
    return result;
  };
  const rowsOf = (snapshotId: string) => kit.prisma.rankingSnapshotRow.findMany({ where: { snapshotId }, orderBy: [{ rank: 'asc' }, { playerId: 'asc' }] });
  const pointsByPlayer = async (snapshotId: string) => new Map((await rowsOf(snapshotId)).map((r) => [r.playerId, r.points]));
  const publish = (snapshotId: string) => kit.prisma.rankingSnapshot.update({ where: { id: snapshotId }, data: { status: 'PUBLISHED', publishedAt: new Date('2099-06-02') } });
  const configure = (data: Record<string, unknown>, world: EloWorld = e) => kit.prisma.rankingList.update({ where: { id: world.w.listId }, data });

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    worker = await loadRankingProcessors();
    cookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    e = await createEloWorld(kit, 3);
    const [p0, p1, p2] = e.playerIds as [string, string, string];
    // Event 1 (ends 2099-05-02): A beats B, B beats C. Event 2 (ends 2099-05-20): C beats A.
    await addEloMatch(kit, e.events[0]!, { p1: p0, p2: p1, winner: 1, games: [3, 0] });
    await addEloMatch(kit, e.events[0]!, { p1: p1, p2: p2, winner: 1, games: [3, 1] });
    const second = await addEloEvent(kit, e, { startDate: '2099-05-18', endDate: '2099-05-20' });
    await addEloMatch(kit, second, { p1: p2, p2: p0, winner: 1, games: [3, 2] });
    doubles = await createEloWorld(kit, 2, { kind: 'DOUBLES' });
  }, 120_000);

  afterAll(async () => {
    if (!kit) return;
    try {
      for (const world of [e, doubles, perf]) if (world) await cleanupEloWorld(kit, world);
    } finally {
      await kit.close();
    }
  }, 120_000);

  it('PLACEMENT (default) builds from the ledger exactly as before and freezes method PLACEMENT', async () => {
    expect(await kit.prisma.rankingList.findUniqueOrThrow({ where: { id: e.w.listId } })).toMatchObject({ method: 'PLACEMENT', eloK: 32, eloInitialRating: 1500 });
    await kit.prisma.rankingPointsEarned.create({
      data: { rankingListId: e.w.listId, playerId: e.playerIds[A]!, source: 'MANUAL', points: 80, earnedAt: new Date('2099-05-02'), expiresAt: new Date('2100-05-02'), reason: 'elo test' },
    });
    const result = await build(e, '2099-06-01');
    expect(result).toMatchObject({ outcome: 'built', rows: 1, unitRows: 0, method: 'PLACEMENT' });
    expect(await kit.prisma.rankingSnapshot.findUniqueOrThrow({ where: { id: result.snapshotId } })).toMatchObject({ method: 'PLACEMENT', eloK: null, eloInitialRating: null });
    expect((await rowsOf(result.snapshotId))[0]).toMatchObject({ points: 80, resultsCounted: 1 });
    await publish(result.snapshotId);
  });

  it('ELO rows follow the hand-computed 3 player / 2 event example and ignore MANUAL points', async () => {
    await configure({ method: 'ELO' });
    const built = await build();
    expect(built).toMatchObject({ rows: 3, unitRows: 0, unitUnattributed: 0, method: 'ELO' });
    expect(await kit.prisma.rankingSnapshot.findUniqueOrThrow({ where: { id: built.snapshotId } })).toMatchObject({ method: 'ELO', eloK: 32, eloInitialRating: 1500 });
    const rows = await rowsOf(built.snapshotId);
    expect(rows.map((r) => [r.playerId, r.rank, r.points, r.resultsCounted])).toEqual([
      [e.playerIds[C], 1, 1501, 2],
      [e.playerIds[B], 2, 1500, 2],
      [e.playerIds[A], 3, 1499, 2],
    ]);
    const a = rows.find((r) => r.playerId === e.playerIds[A])!;
    expect(a.breakdown).toMatchObject([
      { ledgerId: `elo:${e.events[1]!.eventId}`, stageCode: null, points: -17, matches: 1, wins: 0, ratingAfter: 1499, earnedAt: '2099-05-20', expiresAt: '2099-05-20' },
      { ledgerId: `elo:${e.events[0]!.eventId}`, points: 16, matches: 1, wins: 1, ratingAfter: 1516 },
    ]);
    expect(1500 + (a.breakdown as { points: number }[]).reduce((n, b) => n + b.points, 0)).toBe(a.points);
  });

  it('uses the configured K and start rating and replays them on the next draft', async () => {
    await configure({ eloK: 16, eloInitialRating: 1000 });
    const points = await pointsByPlayer((await build()).snapshotId);
    expect(points.get(e.playerIds[A]!)).toBe(1000); // 1000 +8 (event 1) -8.37 (event 2) = 999.63
    await configure({ eloK: 32, eloInitialRating: 1500 });
  });

  it('does not count walkovers, disqualifications, byes, voided, unofficial and early retirements', async () => {
    const before = await pointsByPlayer((await build()).snapshotId);
    const ev = e.events[1]!;
    const [p0, p1] = e.playerIds as [string, string];
    await addEloMatch(kit, ev, { p1: p0, p2: p1, resultType: 'WALKOVER' });
    await addEloMatch(kit, ev, { p1: p0, p2: p1, resultType: 'DISQUALIFIED' });
    await addEloMatch(kit, ev, { p1: p0, p2: p1, resultType: 'BYE' });
    await addEloMatch(kit, ev, { p1: p0, p2: p1, isVoided: true, games: [3, 0] });
    await addEloMatch(kit, ev, { p1: p0, p2: p1, status: 'SCHEDULED', resultType: null, winner: null });
    await addEloMatch(kit, ev, { p1: p0, p2: p1, resultType: 'RETIRED', games: [0, 0] });
    expect(await pointsByPlayer((await build()).snapshotId)).toEqual(before);
    await addEloMatch(kit, ev, { p1: p0, p2: p1, resultType: 'RETIRED', games: [1, 0] });
    expect((await pointsByPlayer((await build()).snapshotId)).get(p0)).not.toBe(before.get(p0));
  });

  it('skips cancelled events and events that end after the as-of date', async () => {
    const [p0, p1] = e.playerIds as [string, string];
    const cancelled = await addEloEvent(kit, e, { endDate: '2099-05-25', isCancelled: true });
    await addEloMatch(kit, cancelled, { p1: p0, p2: p1 });
    const before = await pointsByPlayer((await build()).snapshotId);
    expect(await pointsByPlayer((await build(e, '2099-05-10')).snapshotId)).not.toEqual(before);
    expect((await build(e, '2099-05-01')).rows).toBe(0);
  });

  it('keeps the draft within one transaction: rebuilding the same as-of date replaces the DRAFT', async () => {
    const first = await build();
    const second = await build();
    expect(second.snapshotId).not.toBe(first.snapshotId);
    expect(await kit.prisma.rankingSnapshot.count({ where: { rankingListId: e.w.listId, asOfDate: new Date(ELO_AS_OF), status: 'DRAFT' } })).toBe(1);
  });

  it('numbers movement only against published ELO periods, and published ELO rows are immutable', async () => {
    const first = await build(e, '2099-07-01');
    expect((await rowsOf(first.snapshotId)).every((r) => r.previousRank === null)).toBe(true);
    await publish(first.snapshotId);
    const [row] = await rowsOf(first.snapshotId);
    await expect(kit.prisma.rankingSnapshotRow.update({ where: { snapshotId_playerId: { snapshotId: first.snapshotId, playerId: row!.playerId } }, data: { points: 1 } })).rejects.toThrow(/immutable/);
    const later = await build(e, '2099-08-01');
    expect((await rowsOf(later.snapshotId)).map((r) => [r.previousRank, r.movement])).toEqual([[1, 0], [2, 0], [3, 0]]);
  });

  it('keeps movement and the admin previous period per method (ELO -> PLACEMENT -> ELO)', async () => {
    // Published so far: PLACEMENT 06-01, ELO 07-01 (publish 06-02 time is shared, so order by asOfDate below).
    await configure({ method: 'PLACEMENT' });
    const placement = await build(e, '2099-09-01');
    // The PLACEMENT draft compares only with the PLACEMENT period: the manual row holder was rank 1 there.
    expect((await rowsOf(placement.snapshotId)).map((r) => [r.rank, r.previousRank])).toEqual([[1, 1]]);
    await kit.prisma.rankingSnapshot.update({ where: { id: placement.snapshotId }, data: { status: 'PUBLISHED', publishedAt: new Date('2099-09-02') } });
    await configure({ method: 'ELO' });
    const elo = await build(e, '2099-10-01');
    // ELO compares with the newest ELO period (2099-08-01 ranks 3,2,1... all were movement 0), never with the PLACEMENT one.
    expect((await rowsOf(elo.snapshotId)).every((r) => r.previousRank !== null)).toBe(true);
    const summary = (await kit.get(`${API}/ranking-snapshots/${elo.snapshotId}/summary`, cookie).expect(200)).body.data;
    expect(summary.expiredPoints).toBeNull();
    const placementSummary = (await kit.get(`${API}/ranking-snapshots/${placement.snapshotId}/summary`, cookie).expect(200)).body.data;
    expect(placementSummary.previous.id).not.toBe(summary.previous.id);
    const rows = (await kit.get(`${API}/ranking-snapshots/${elo.snapshotId}/rows`, cookie).expect(200)).body.data as { points: number; previousPoints: number | null }[];
    expect(rows.every((r) => r.previousPoints !== null && r.previousPoints > 1000)).toBe(true);
    // Publish keeps the any-method comparison (what the public pages show now): the newest published period is the PLACEMENT one.
    const eloRow = await kit.prisma.rankingSnapshot.findUniqueOrThrow({ where: { id: elo.snapshotId } });
    const anyMethod = await findPreviousSnapshot(kit.prisma, { ...eloRow, publishedAt: new Date('2099-12-01') });
    const sameMethod = await findPreviousSnapshot(kit.prisma, { ...eloRow, publishedAt: new Date('2099-12-01') }, { sameMethod: true });
    expect(anyMethod!.id).toBe(placement.snapshotId);
    expect(sameMethod!.id).not.toBe(placement.snapshotId);
  });

  it('validates the config: singles only, no unit table, K and start rating ranges', async () => {
    const url = `${API}/ranking-lists/${e.w.listId}`;
    const dUrl = `${API}/ranking-lists/${doubles.w.listId}`;
    const d = await kit.write('patch', dUrl, cookie, { method: 'ELO' }).expect(422);
    expect(d.body.error).toMatchObject({ code: 'ELO_SINGLES_ONLY', fields: { method: expect.any(String) } });
    await kit.write('patch', url, cookie, { unitTableEnabled: true }).expect(422);
    await kit.write('patch', url, cookie, { method: 'PLACEMENT', unitTableEnabled: true }).expect(200);
    const unit = await kit.write('patch', url, cookie, { method: 'ELO' }).expect(422);
    expect(unit.body.error.fields.unitTableEnabled).toBeDefined();
    await kit.write('patch', url, cookie, { method: 'ELO', unitTableEnabled: false }).expect(200);
    for (const eloK of [0, 101, 1.5]) await kit.write('patch', url, cookie, { eloK }).expect(422);
    for (const eloInitialRating of [99, 3001]) await kit.write('patch', url, cookie, { eloInitialRating }).expect(422);
    await kit.write('patch', url, cookie, { eloK: 40, eloInitialRating: 1200 }).expect(200);
    expect(await kit.prisma.rankingList.findUniqueOrThrow({ where: { id: e.w.listId } })).toMatchObject({ method: 'ELO', eloK: 40, eloInitialRating: 1200 });
    await expect(kit.prisma.$executeRaw`UPDATE "RankingList" SET "eloK" = 0 WHERE "id" = ${e.w.listId}`).rejects.toThrow();
    await expect(kit.prisma.$executeRaw`UPDATE "RankingList" SET "eloInitialRating" = 3001 WHERE "id" = ${e.w.listId}`).rejects.toThrow();
    await configure({ eloK: 32, eloInitialRating: 1500 });
  });

  it('changing the method marks nothing dirty and leaves published periods untouched', async () => {
    await build();
    expect(await dirtyAt(kit, e.w.subEventId)).toBeNull();
    const published = await kit.prisma.rankingSnapshot.findMany({ where: { rankingListId: e.w.listId, status: 'PUBLISHED' }, select: { id: true, method: true } });
    await kit.write('patch', `${API}/ranking-lists/${e.w.listId}`, cookie, { method: 'PLACEMENT' }).expect(200);
    await kit.write('patch', `${API}/ranking-lists/${e.w.listId}`, cookie, { method: 'ELO' }).expect(200);
    expect(await dirtyAt(kit, e.w.subEventId)).toBeNull();
    for (const snapshot of published) expect((await kit.prisma.rankingSnapshot.findUniqueOrThrow({ where: { id: snapshot.id } })).method).toBe(snapshot.method);
    expect(new Set(published.map((p) => p.method))).toEqual(new Set(['ELO', 'PLACEMENT']));
  });

  it('builds 5,000 matches among 300 players in under 3 seconds', async () => {
    perf = await createEloWorld(kit, 300);
    await configure({ method: 'ELO' }, perf);
    const events = [perf.events[0]!];
    for (let i = 1; i < 5; i += 1) events.push(await addEloEvent(kit, perf, { endDate: `2099-0${i + 5}-10` }));
    for (const [index, ev] of events.entries()) {
      await addEloMatchesBulk(kit, ev, Array.from({ length: 1000 }, (_, n) => {
        const i = (n * 7 + index * 13) % 300;
        const j = (i + 1 + ((n * 11 + index) % 298)) % 300;
        return { p1: perf.playerIds[i]!, p2: perf.playerIds[j]!, winner: ((n + index) % 3 === 0 ? 2 : 1) as 1 | 2 };
      }));
    }
    await build(perf); // settles the dirty recompute outside the timed run
    const started = performance.now();
    const built = await build(perf);
    const elapsed = performance.now() - started;
    expect(built.rows).toBe(300);
    expect(elapsed).toBeLessThan(3000);
  }, 180_000);
});
