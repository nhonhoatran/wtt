import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PublicUnitRankingList } from '@kamito/shared';
import { AuthTestKit } from './support/auth-test-kit.js';
import { publicGet } from './support/public-api-kit.js';
import { cleanupRankingWorld, loadRankingProcessors, type RankingDeps, type RankingProcessors } from './support/ranking-test-kit.js';
import { addLedger, addStintRow, cleanupUnitTableWorld, createUnitTableWorld, setEntryUnit, UNIT_AS_OF, type UnitTableWorld } from './support/ranking-unit-fixtures.js';

const API = '/api/v1/admin';

describe('ranking unit rule options (phase 08): worker build, frozen rule, validation and public rule (real Postgres)', () => {
  let kit: AuthTestKit;
  let worker: RankingProcessors;
  let cookie: string;
  let singles: UnitTableWorld;
  let doubles: UnitTableWorld;
  let pairPlayers: [string, string];
  const deps = (): RankingDeps => ({ prisma: kit.prisma, enqueueRecompute: async () => {} });
  const configure = (world: UnitTableWorld, data: Record<string, unknown>) => kit.prisma.rankingList.update({ where: { id: world.w.listId }, data });
  const build = async (world: UnitTableWorld) => {
    const result = await worker.buildSnapshot(deps(), { listId: world.w.listId, asOf: UNIT_AS_OF });
    if (result.outcome !== 'built') throw new Error('snapshot not built');
    return result;
  };
  const rowsOf = (snapshotId: string) => kit.prisma.rankingSnapshotUnitRow.findMany({ where: { snapshotId }, orderBy: [{ rank: 'asc' }, { unitId: 'asc' }] });
  const publicUnits = async (world: UnitTableWorld) =>
    (await publicGet(kit, process.env.SSR_INTERNAL_SECRET!, `rankings/RL-${world.w.tag}/units`).expect(200)).body.data as PublicUnitRankingList;

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    worker = await loadRankingProcessors();
    cookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    // singles: p0 registered for club B but a member of province C; p1 for club A.
    singles = await createUnitTableWorld(kit, 2);
    await setEntryUnit(kit, singles.entryIds[0]!, singles.unit.b);
    await setEntryUnit(kit, singles.entryIds[1]!, singles.unit.a);
    await addStintRow(kit, singles.playerIds[0]!, singles.unit.c, '2099-01-01');
    await addLedger(kit, singles, { playerId: singles.playerIds[0]!, points: 80, entryId: singles.entryIds[0] });
    await addLedger(kit, singles, { playerId: singles.playerIds[1]!, points: 30, entryId: singles.entryIds[1] });
    // doubles: one pair entry of club A, 100 + 60 points.
    doubles = await createUnitTableWorld(kit, 1, { kind: 'DOUBLES' });
    const entry = await kit.prisma.entry.findFirstOrThrow({ where: { subEventId: doubles.w.subEventId }, select: { id: true, competitor: { select: { pair: { select: { playerAId: true, playerBId: true } } } } } });
    pairPlayers = [entry.competitor.pair!.playerAId, entry.competitor.pair!.playerBId];
    await setEntryUnit(kit, entry.id, doubles.unit.a);
    await addLedger(kit, doubles, { playerId: pairPlayers[0], points: 100, entryId: entry.id });
    await addLedger(kit, doubles, { playerId: pairPlayers[1], points: 60, entryId: entry.id });
    await configure(singles, { unitTableEnabled: true });
    await configure(doubles, { unitTableEnabled: true });
  }, 120_000);

  afterAll(async () => {
    if (!kit) return;
    try {
      await cleanupRankingWorld(kit, [singles.w, doubles.w]);
      await cleanupUnitTableWorld(kit, singles);
      await cleanupUnitTableWorld(kit, doubles);
    } finally {
      await kit.close();
    }
  }, 60_000);

  it('defaults reproduce the original numbers and are frozen on the draft', async () => {
    const built = await build(doubles);
    expect((await rowsOf(built.snapshotId)).map((r) => [r.unitId, r.points, r.playersCounted])).toEqual([[doubles.unit.a, 160, 2]]);
    expect(await kit.prisma.rankingSnapshot.findUniqueOrThrow({ where: { id: built.snapshotId } })).toMatchObject({ unitPairCounting: 'PER_PLAYER', unitKindFallback: false, unitIncludeHidden: true });
  });

  it('ONCE_PER_UNIT counts the same-unit pair once and lists the other player as not counted', async () => {
    await configure(doubles, { unitPairCounting: 'ONCE_PER_UNIT' });
    const built = await build(doubles);
    const [row] = await rowsOf(built.snapshotId);
    expect(row).toMatchObject({ points: 100, playersCounted: 1 });
    expect(row!.contributors).toMatchObject([{ playerId: pairPlayers[0], points: 100, counted: true }, { playerId: pairPlayers[1], points: 60, counted: false }]);
    expect(await kit.prisma.rankingSnapshot.findUniqueOrThrow({ where: { id: built.snapshotId } })).toMatchObject({ unitPairCounting: 'ONCE_PER_UNIT' });
  });

  it('kind filter drops another kind by default and falls back to the stint of the filtered kind when asked', async () => {
    await configure(singles, { unitTableKind: 'PROVINCE' });
    const off = await build(singles);
    expect(off).toMatchObject({ unitRows: 0, unitUnattributed: 2 });
    await configure(singles, { unitKindFallback: true });
    const on = await build(singles);
    expect(on).toMatchObject({ unitRows: 1, unitUnattributed: 1 });
    expect((await rowsOf(on.snapshotId)).map((r) => [r.unitId, r.points])).toEqual([[singles.unit.c, 80]]);
    expect(await kit.prisma.rankingSnapshot.findUniqueOrThrow({ where: { id: on.snapshotId } })).toMatchObject({ unitTableKind: 'PROVINCE', unitKindFallback: true });
  });

  it('leaves hidden units out of new drafts only when the option is off', async () => {
    await configure(singles, { unitTableKind: null, unitKindFallback: false });
    await kit.prisma.unit.update({ where: { id: singles.unit.a }, data: { isActive: false } });
    expect((await rowsOf((await build(singles)).snapshotId)).map((r) => r.unitId)).toContain(singles.unit.a);
    await configure(singles, { unitIncludeHidden: false });
    const built = await build(singles);
    expect((await rowsOf(built.snapshotId)).map((r) => r.unitId)).toEqual([singles.unit.b]);
    expect(built.unitUnattributed).toBe(1);
  });

  it('validates and stores the options through the list API', async () => {
    const url = `${API}/ranking-lists/${singles.w.listId}`;
    await kit.write('patch', url, cookie, { unitPairCounting: 'BOTH' }).expect(422);
    await kit.write('patch', url, cookie, { unitKindFallback: 'yes' }).expect(422);
    await kit.write('patch', url, cookie, { unitIncludeHidden: null }).expect(422);
    await kit.write('patch', url, cookie, { unitPairCounting: 'ONCE_PER_UNIT', unitKindFallback: true, unitIncludeHidden: true }).expect(200);
    expect(await kit.prisma.rankingList.findUniqueOrThrow({ where: { id: singles.w.listId } })).toMatchObject({ unitPairCounting: 'ONCE_PER_UNIT', unitKindFallback: true, unitIncludeHidden: true });
    await configure(singles, { unitPairCounting: 'PER_PLAYER', unitKindFallback: false });
  });

  it('publishes the frozen options, not the live list; older snapshots read defaults or the list', async () => {
    const built = await build(doubles);
    await kit.prisma.rankingSnapshot.update({ where: { id: built.snapshotId }, data: { status: 'PUBLISHED', publishedAt: new Date('2099-06-02') } });
    // List edited after publishing: the public rule still shows what the table was built with.
    await configure(doubles, { unitPairCounting: 'PER_PLAYER', unitIncludeHidden: false });
    expect(await publicUnits(doubles)).toMatchObject({ aggregation: 'ALL', pairCounting: 'ONCE_PER_UNIT', kindFallback: false, includeHidden: true, unitKind: null });
    const publishLater = async (asOfDate: string, data: Record<string, unknown>) => {
      const snapshot = await kit.prisma.rankingSnapshot.create({ data: { rankingListId: doubles.w.listId, asOfDate: new Date(asOfDate), ...data } });
      await kit.prisma.rankingSnapshot.update({ where: { id: snapshot.id }, data: { status: 'PUBLISHED', publishedAt: new Date(`${asOfDate}T12:00:00Z`) } });
    };
    // Built after the 06a rule columns but before the options existed: original behavior, whatever the list says now.
    await configure(doubles, { unitPairCounting: 'ONCE_PER_UNIT' });
    await publishLater('2099-06-10', { unitAggregation: 'ALL' });
    expect(await publicUnits(doubles)).toMatchObject({ pairCounting: 'PER_PLAYER', includeHidden: true });
    // Built before any rule was stored: the list is the fallback.
    await publishLater('2099-06-20', {});
    expect(await publicUnits(doubles)).toMatchObject({ pairCounting: 'ONCE_PER_UNIT', includeHidden: false });
  });
});
