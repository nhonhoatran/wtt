import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { cleanupRankingWorld, loadRankingProcessors, type RankingDeps, type RankingProcessors } from './support/ranking-test-kit.js';
import {
  addLedger,
  addStintRow,
  cleanupUnitTableWorld,
  createUnitTableWorld,
  setEntryUnit,
  UNIT_AS_OF,
  type UnitTableWorld,
} from './support/ranking-unit-fixtures.js';

const API = '/api/v1/admin';

describe('ranking unit table: worker build, immutability and admin API (real Postgres)', () => {
  let kit: AuthTestKit;
  let worker: RankingProcessors;
  let cookie: string;
  let umpireCookie: string;
  let u: UnitTableWorld;
  let doubles: UnitTableWorld;
  const deps = (): RankingDeps => ({ prisma: kit.prisma, enqueueRecompute: async () => {} });
  const build = async (world: UnitTableWorld = u, asOf = UNIT_AS_OF) => {
    const result = await worker.buildSnapshot(deps(), { listId: world.w.listId, asOf });
    if (result.outcome !== 'built') throw new Error('snapshot not built');
    return result;
  };
  const unitRows = (snapshotId: string) => kit.prisma.rankingSnapshotUnitRow.findMany({ where: { snapshotId }, orderBy: [{ rank: 'asc' }, { unitId: 'asc' }] });
  const configure = (data: Record<string, unknown>, world = u) => kit.prisma.rankingList.update({ where: { id: world.w.listId }, data });
  const publish = (snapshotId: string) =>
    kit.prisma.rankingSnapshot.update({ where: { id: snapshotId }, data: { status: 'PUBLISHED', publishedAt: new Date('2099-06-02') } });

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    worker = await loadRankingProcessors();
    cookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    umpireCookie = await kit.signIn(await kit.createUser({ role: 'UMPIRE' }));
    // p0..p3: p0,p1 via entry unit A, p2 via entry unit B, p3 has no entry unit and a stint in B that starts after the event.
    u = await createUnitTableWorld(kit, 4);
    await setEntryUnit(kit, u.entryIds[0]!, u.unit.a);
    await setEntryUnit(kit, u.entryIds[1]!, u.unit.a);
    await setEntryUnit(kit, u.entryIds[2]!, u.unit.b);
    await addLedger(kit, u, { playerId: u.playerIds[0]!, points: 100, entryId: u.entryIds[0] });
    await addLedger(kit, u, { playerId: u.playerIds[1]!, points: 60, entryId: u.entryIds[1] });
    await addLedger(kit, u, { playerId: u.playerIds[2]!, points: 150, entryId: u.entryIds[2] });
    // p3: pre-02a style row (no entry unit) falls back to the stint covering the earned date (unit C).
    await addStintRow(kit, u.playerIds[3]!, u.unit.c, '2099-01-01');
    await addLedger(kit, u, { playerId: u.playerIds[3]!, points: 40 });
    // Doubles pair of two units: each half goes to its own stint.
    doubles = await createUnitTableWorld(kit, 2, { kind: 'DOUBLES' });
    const pairEntry = await kit.prisma.entry.findFirstOrThrow({ where: { subEventId: doubles.w.subEventId }, select: { id: true, competitor: { select: { pair: { select: { playerAId: true, playerBId: true } } } } } });
    const pair = pairEntry.competitor.pair!;
    const [p0, p1] = [pair.playerAId, pair.playerBId];
    await addStintRow(kit, p0!, doubles.unit.a, '2099-01-01');
    await addStintRow(kit, p1!, doubles.unit.b, '2099-01-01');
    await addLedger(kit, doubles, { playerId: p0!, points: 70, entryId: pairEntry.id });
    await addLedger(kit, doubles, { playerId: p1!, points: 70, entryId: pairEntry.id });
  }, 120_000);

  afterAll(async () => {
    if (!kit) return;
    try {
      await cleanupRankingWorld(kit, [u.w, doubles.w]);
      await cleanupUnitTableWorld(kit, u);
      await cleanupUnitTableWorld(kit, doubles);
    } finally {
      await kit.close();
    }
  }, 60_000);

  it('writes no unit rows and runs unit-free when the switch is off', async () => {
    const result = await build();
    expect(result).toMatchObject({ outcome: 'built', rows: 4, unitRows: 0, unitUnattributed: 0 });
    expect(await unitRows(result.snapshotId)).toHaveLength(0);
    expect(await kit.prisma.rankingSnapshot.findUniqueOrThrow({ where: { id: result.snapshotId } })).toMatchObject({ unitAggregation: null, unitTopN: null, unitTableKind: null });
  });

  it('ranks units by entry unit, with the stint as fallback, and freezes the labels', async () => {
    await configure({ unitTableEnabled: true });
    const result = await build();
    expect(result).toMatchObject({ unitRows: 3, unitUnattributed: 0 });
    const rows = await unitRows(result.snapshotId);
    expect(rows.map((r) => [r.unitId, r.rank, r.points, r.playersCounted])).toEqual([
      [u.unit.a, 1, 160, 2],
      [u.unit.b, 2, 150, 1],
      [u.unit.c, 3, 40, 1],
    ]);
    expect(rows[0]).toMatchObject({ unitCode: `UT${u.tag}0`, unitName: `Don vi A ${u.tag}`, unitKind: 'CLUB', previousRank: null, movement: null });
    expect(rows[0]!.contributors).toEqual([
      { playerId: u.playerIds[0], points: 100, results: 1, counted: true },
      { playerId: u.playerIds[1], points: 60, results: 1, counted: true },
    ]);
  });

  it('keeps the entry unit after a later transfer (stint changes do not move old points)', async () => {
    await addStintRow(kit, u.playerIds[0]!, u.unit.b, '2099-05-10');
    const rows = await unitRows((await build()).snapshotId);
    expect(rows.find((r) => r.unitId === u.unit.a)!.points).toBe(160);
  });

  it('splits a doubles pair across its two units', async () => {
    await configure({ unitTableEnabled: true }, doubles);
    const rows = await unitRows((await build(doubles)).snapshotId);
    expect(rows.map((r) => [r.unitId, r.points, r.playersCounted]).sort()).toEqual([[doubles.unit.a, 70, 1], [doubles.unit.b, 70, 1]].sort());
    expect(rows.map((r) => r.rank)).toEqual([1, 1]);
  });

  it('TOP_N counts only the best players and flags the rest', async () => {
    await configure({ unitAggregation: 'TOP_N', unitTopN: 1 });
    const built = await build();
    expect(await kit.prisma.rankingSnapshot.findUniqueOrThrow({ where: { id: built.snapshotId } })).toMatchObject({ unitAggregation: 'TOP_N', unitTopN: 1, unitTableKind: null });
    const rows = await unitRows(built.snapshotId);
    const a = rows.find((r) => r.unitId === u.unit.a)!;
    expect(a).toMatchObject({ points: 100, playersCounted: 1 });
    expect(a.contributors).toMatchObject([{ counted: true }, { counted: false }]);
    expect(rows.map((r) => r.unitId)).toEqual([u.unit.b, u.unit.a, u.unit.c]);
  });

  it('kind filter keeps one unit kind and reports the rest as unattributed', async () => {
    await configure({ unitAggregation: 'ALL', unitTopN: null, unitTableKind: 'CLUB' });
    const result = await build();
    expect(result).toMatchObject({ unitRows: 2, unitUnattributed: 1 });
    await configure({ unitTableKind: null });
  });

  it('numbers movement against the latest published unit table and makes published rows immutable', async () => {
    const first = await build();
    await publish(first.snapshotId);
    const [row] = await unitRows(first.snapshotId);
    await expect(kit.prisma.rankingSnapshotUnitRow.update({ where: { snapshotId_unitId: { snapshotId: first.snapshotId, unitId: row!.unitId } }, data: { points: 1 } })).rejects.toThrow(/immutable/);
    await expect(kit.prisma.rankingSnapshotUnitRow.delete({ where: { snapshotId_unitId: { snapshotId: first.snapshotId, unitId: row!.unitId } } })).rejects.toThrow(/immutable/);
    await expect(
      kit.prisma.rankingSnapshotUnitRow.create({ data: { snapshotId: first.snapshotId, unitId: u.unit.c, unitCode: 'X', unitName: 'X', unitKind: 'CLUB', rank: 9, points: 1, playersCounted: 1, contributors: [] } }),
    ).rejects.toThrow(/immutable/);

    await addLedger(kit, u, { playerId: u.playerIds[3]!, points: 500 });
    const next = await build(u, '2099-06-15');
    const rows = await unitRows(next.snapshotId);
    expect(rows.find((r) => r.unitId === u.unit.c)).toMatchObject({ rank: 1, previousRank: 3, movement: 2 });
  });

  it('deleting a DRAFT cascades its unit rows; a unit used in a snapshot cannot be deleted (409 IN_USE)', async () => {
    const draft = await build(u, '2099-07-01');
    expect(await unitRows(draft.snapshotId)).not.toHaveLength(0);
    await kit.prisma.rankingSnapshot.delete({ where: { id: draft.snapshotId } });
    expect(await unitRows(draft.snapshotId)).toHaveLength(0);

    const res = await kit.write('delete', `${API}/units/${u.unit.c}`, cookie).expect(409);
    expect(res.body.error.code).toBe('IN_USE');
  });

  it('validates the list config: TOP_N needs N in 1..50 and the database check holds', async () => {
    const url = `${API}/ranking-lists/${u.w.listId}`;
    expect((await kit.write('patch', url, cookie, { unitAggregation: 'TOP_N' }).expect(422)).body.error.fields.unitTopN).toBeDefined();
    await kit.write('patch', url, cookie, { unitAggregation: 'TOP_N', unitTopN: 51 }).expect(422);
    await kit.write('patch', url, cookie, { unitAggregation: 'TOP_N', unitTopN: 0 }).expect(422);
    await kit.write('patch', url, cookie, { unitAggregation: 'TOP_N', unitTopN: 3, unitTableKind: 'SECTOR', unitTableEnabled: true }).expect(200);
    expect(await kit.prisma.rankingList.findUniqueOrThrow({ where: { id: u.w.listId } })).toMatchObject({ unitTableEnabled: true, unitAggregation: 'TOP_N', unitTopN: 3, unitTableKind: 'SECTOR' });
    await kit.write('patch', url, cookie, { unitAggregation: 'ALL' }).expect(200);
    await expect(kit.prisma.$executeRaw`UPDATE "RankingList" SET "unitTopN" = 51 WHERE "id" = ${u.w.listId}`).rejects.toThrow();
    await configure({ unitTableKind: null });
  });

  it('serves unit rows to rankings.read only, with sorting, search and contributor names', async () => {
    const draft = await build(u, '2099-08-01');
    const url = `${API}/ranking-snapshots/${draft.snapshotId}/unit-rows`;
    await kit.get(url, umpireCookie).expect(403);
    const body = (await kit.get(`${url}?sort=points:asc`, cookie).expect(200)).body;
    expect(body.total).toBe(3);
    expect(body.data.map((r: { points: number }) => r.points)).toEqual([...body.data.map((r: { points: number }) => r.points)].sort((x, y) => x - y));
    const searched = (await kit.get(`${url}?q=${u.tag}0`, cookie).expect(200)).body;
    expect(searched.data).toHaveLength(1);
    expect(searched.data[0].contributors[0]).toMatchObject({ counted: true, player: { id: expect.any(String), code: expect.any(String), fullName: expect.any(String) } });
    await kit.get(`${url}?sort=unitName:asc`, cookie).expect(400);
    await kit.get(`${API}/ranking-snapshots/${crypto.randomUUID()}/unit-rows`, cookie).expect(404);
    const detail = (await kit.get(`${API}/ranking-snapshots/${draft.snapshotId}`, cookie).expect(200)).body.data;
    expect(detail._count.unitRows).toBe(3);
  });

  it('reads tied unit rows in the engine tie order: fewer players counted, then name', async () => {
    const snapshot = await kit.prisma.rankingSnapshot.create({ data: { rankingListId: u.w.listId, asOfDate: new Date('2099-09-01') } });
    const tied = [[u.unit.a, 'B unit', 2], [u.unit.b, 'Z unit', 1], [u.unit.c, 'A unit', 1]] as const;
    await kit.prisma.rankingSnapshotUnitRow.createMany({
      data: tied.map(([unitId, unitName, playersCounted]) => ({ snapshotId: snapshot.id, unitId, unitCode: unitName, unitName, unitKind: 'CLUB' as const, rank: 1, points: 10, playersCounted, contributors: [] })),
    });
    const body = (await kit.get(`${API}/ranking-snapshots/${snapshot.id}/unit-rows`, cookie).expect(200)).body;
    expect(body.data.map((r: { unitName: string }) => r.unitName)).toEqual(['A unit', 'Z unit', 'B unit']);
    const byPoints = (await kit.get(`${API}/ranking-snapshots/${snapshot.id}/unit-rows?sort=points:desc`, cookie).expect(200)).body;
    expect(byPoints.data.map((r: { unitName: string }) => r.unitName)).toEqual(['A unit', 'Z unit', 'B unit']);
  });

  it('records the unit row count in the publish audit', async () => {
    const user = await kit.createUser({ role: 'ADMIN' });
    const stepCookie = await kit.signIn(user);
    await kit.write('post', '/api/v1/auth/step-up', stepCookie, { password: user.password }).expect(200);
    const draft = await build(u, '2020-01-01');
    await kit.write('post', `${API}/ranking-snapshots/${draft.snapshotId}/publish`, stepCookie).expect(200);
    const audit = await kit.prisma.auditLog.findFirstOrThrow({ where: { action: 'ranking.snapshot.publish', entityId: draft.snapshotId } });
    expect(audit.after).toMatchObject({ rows: expect.any(Number), unitRows: expect.any(Number) });
  });
});
