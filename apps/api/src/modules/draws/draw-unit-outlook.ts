import { unitCollisionFloor, type DrawEntry } from '@kamito/competition-engine';
import type { Prisma } from '@kamito/db';

export interface UnitOutlook {
  /** Entries in the draw. */
  total: number;
  /** Entries registered under a unit (the rest never collide). */
  withUnit: number;
  /** Fewest unit mates that must share a group, however the draw goes. */
  floor: number;
  /** Units with more entries than groups, largest first. */
  crowded: { code: string; name: string; count: number }[];
}

/** What the group draw form tells the organizer before drawing: how well units can be kept apart. */
export async function buildUnitOutlook(
  db: Pick<Prisma.TransactionClient, 'unit'>,
  entries: readonly DrawEntry[],
  groupCount: number,
): Promise<UnitOutlook> {
  const counts = new Map<string, number>();
  for (const entry of entries) if (entry.unitId) counts.set(entry.unitId, (counts.get(entry.unitId) ?? 0) + 1);
  const crowdedIds = [...counts].filter(([, count]) => count > groupCount);
  const units = crowdedIds.length ? await db.unit.findMany({ where: { id: { in: crowdedIds.map(([id]) => id) } }, select: { id: true, code: true, name: true } }) : [];
  const byId = new Map(units.map((unit) => [unit.id, unit]));
  const crowded = crowdedIds
    .flatMap(([id, count]) => {
      const unit = byId.get(id);
      return unit ? [{ code: unit.code, name: unit.name, count }] : [];
    })
    .sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));
  return {
    total: entries.length,
    withUnit: [...counts.values()].reduce((sum, count) => sum + count, 0),
    floor: unitCollisionFloor(entries.map((e) => e.unitId), groupCount),
    crowded,
  };
}

/**
 * Warnings for a draw with unit separation on. RELAXED: the collisions are the unavoidable ones (a unit has more
 * entries than groups). INCOMPLETE: units could have been kept apart further, but seeds or earlier places fixed them.
 */
export function unitWarnings(separateByUnit: boolean, collisions: number | undefined, floor: number | undefined): string[] {
  if (!separateByUnit || !collisions) return [];
  return [collisions > (floor ?? 0) ? 'UNIT_SEPARATION_INCOMPLETE' : 'UNIT_SEPARATION_RELAXED'];
}
