import { randomUUID } from 'node:crypto';
import type { AuthTestKit } from './auth-test-kit.js';
import { addEntries, createRankingWorld, type RankingWorld, type WorldOptions } from './ranking-test-kit.js';

export const UNIT_AS_OF = '2099-06-01';

export interface UnitTableWorld {
  w: RankingWorld;
  tag: string;
  /** Three units: A and B are clubs, C is a province. */
  unit: { a: string; b: string; c: string };
  unitIds: string[];
  entryIds: string[];
  /** One singles player per entry, same order as `entryIds`. */
  playerIds: string[];
}

/** Private units, a ranking world and `entries` singles entries without a unit. Points are written straight to the ledger. */
export async function createUnitTableWorld(kit: AuthTestKit, entries: number, options: WorldOptions = {}): Promise<UnitTableWorld> {
  const w = await createRankingWorld(kit, options);
  const tag = w.tag.toUpperCase();
  const made = await Promise.all(
    (['CLUB', 'CLUB', 'PROVINCE'] as const).map((kind, i) =>
      kit.prisma.unit.create({ data: { code: `UT${tag}${i}`, name: `Don vi ${'ABC'[i]} ${tag}`, kind } }),
    ),
  );
  const { entryIds, playersByEntry } = await addEntries(kit, w, entries);
  return {
    w,
    tag,
    unit: { a: made[0]!.id, b: made[1]!.id, c: made[2]!.id },
    unitIds: made.map((u) => u.id),
    entryIds,
    playerIds: playersByEntry.map((p) => p[0]!),
  };
}

export async function setEntryUnit(kit: AuthTestKit, entryId: string, unitId: string | null): Promise<void> {
  await kit.prisma.entry.update({ where: { id: entryId }, data: { unitId } });
}

export async function addStintRow(kit: AuthTestKit, playerId: string, unitId: string, fromDate: string, toDate: string | null = null): Promise<void> {
  await kit.prisma.playerUnitHistory.create({
    data: { playerId, unitId, fromDate: new Date(`${fromDate}T00:00:00Z`), toDate: toDate ? new Date(`${toDate}T00:00:00Z`) : null },
  });
}

/** MANUAL ledger row, valid on `UNIT_AS_OF` by default; `entryId` links it to an entry (and so to its unit). */
export async function addLedger(
  kit: AuthTestKit,
  world: UnitTableWorld,
  row: { playerId: string; points: number; earnedAt?: string; expiresAt?: string; entryId?: string | null },
): Promise<string> {
  const created = await kit.prisma.rankingPointsEarned.create({
    data: {
      rankingListId: world.w.listId,
      playerId: row.playerId,
      source: 'MANUAL',
      points: row.points,
      earnedAt: new Date(`${row.earnedAt ?? '2099-05-02'}T00:00:00Z`),
      expiresAt: new Date(`${row.expiresAt ?? '2100-05-02'}T00:00:00Z`),
      reason: `unit table test ${randomUUID().slice(0, 6)}`,
      entryId: row.entryId ?? null,
    },
  });
  return created.id;
}

/** Call after `cleanupRankingWorld`: snapshots, entries and players are gone by then. */
export async function cleanupUnitTableWorld(kit: AuthTestKit, world: UnitTableWorld): Promise<void> {
  await kit.prisma.playerUnitHistory.deleteMany({ where: { unitId: { in: world.unitIds } } });
  await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: world.unitIds } } });
  await kit.prisma.unit.deleteMany({ where: { id: { in: world.unitIds } } });
}
