import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { cleanupRankingWorld, createRankingWorld, loadRankingProcessors, type RankingProcessors, type RankingWorld } from './support/ranking-test-kit.js';
import { cleanupUnitTableWorld, UNIT_AS_OF, type UnitTableWorld } from './support/ranking-unit-fixtures.js';

const PLAYERS = 3000;
const UNITS = 60;
const RUNS = 3;

describe('unit table draft build cost (real Postgres)', () => {
  let kit: AuthTestKit;
  let worker: RankingProcessors;
  let w: RankingWorld;
  let unitIds: string[];

  const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;
  async function timeBuild(): Promise<number> {
    const started = performance.now();
    await worker.buildSnapshot({ prisma: kit.prisma, enqueueRecompute: async () => {} }, { listId: w.listId, asOf: UNIT_AS_OF });
    return Math.round(performance.now() - started);
  }

  async function runs(): Promise<number[]> {
    const times: number[] = [];
    for (let i = 0; i < RUNS; i += 1) times.push(await timeBuild());
    return times;
  }

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    worker = await loadRankingProcessors();
    w = await createRankingWorld(kit);
    const units = Array.from({ length: UNITS }, (_, n) => ({ id: randomUUID(), code: `UP${w.tag.toUpperCase()}${n}`, name: `Perf unit ${n}`, kind: 'CLUB' as const }));
    await kit.prisma.unit.createMany({ data: units });
    unitIds = units.map((u) => u.id);
    const players = Array.from({ length: PLAYERS }, (_, n) => ({
      id: randomUUID(), code: `UPF-${w.tag}-${n}`, slug: `upf-${w.tag}-${n}`, fullName: `Perf Player ${w.tag} ${String(n).padStart(5, '0')}`,
      normalizedName: `perf player ${w.tag} ${n}`, gender: 'MALE' as const, countryCode: 'VN',
    }));
    await kit.prisma.player.createMany({ data: players });
    w.playerIds.push(...players.map((p) => p.id));
    await kit.prisma.playerUnitHistory.createMany({ data: players.map((p, n) => ({ playerId: p.id, unitId: unitIds[n % UNITS]!, fromDate: new Date('2099-01-01T00:00:00Z') })) });
    await kit.prisma.rankingPointsEarned.createMany({
      data: players.map((p, n) => ({
        rankingListId: w.listId, playerId: p.id, source: 'MANUAL' as const, points: 10 + (n % 90), earnedAt: new Date('2099-05-02T00:00:00Z'),
        expiresAt: new Date('2100-05-02T00:00:00Z'), reason: 'unit table performance',
      })),
    });
  }, 180_000);

  afterAll(async () => {
    if (!kit) return;
    try {
      await cleanupRankingWorld(kit, [w]);
      await cleanupUnitTableWorld(kit, { unitIds } as UnitTableWorld);
    } finally {
      await kit.close();
    }
  }, 90_000);

  it('builds the draft with the unit table on within a bounded overhead of the same draft with it off', async () => {
    await timeBuild();
    const off = median(await runs());
    await kit.prisma.rankingList.update({ where: { id: w.listId }, data: { unitTableEnabled: true } });
    const on = median(await runs());
    console.log(`[unit-table-perf] ${PLAYERS} players, ${UNITS} units: switch off ${off} ms, on ${on} ms (+${Math.round(((on - off) / off) * 100)}%)`);
    expect(on).toBeLessThan(off * 2 + 1000);
    expect(await kit.prisma.rankingSnapshotUnitRow.count({ where: { snapshot: { rankingListId: w.listId } } })).toBe(UNITS);
  }, 120_000);
});
