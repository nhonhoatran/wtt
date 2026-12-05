import type { Prisma } from '@kamito/db';
import type { UnitBrief } from '@kamito/shared';

type Reader = Pick<Prisma.TransactionClient, 'playerUnitHistory'>;

export const UNIT_BRIEF_SELECT = { id: true, code: true, name: true, nameEn: true, kind: true } as const satisfies Prisma.UnitSelect;

export function toUnitBrief(unit: UnitBrief | null): UnitBrief | null {
  return unit ? { id: unit.id, code: unit.code, name: unit.name, nameEn: unit.nameEn, kind: unit.kind } : null;
}

/** Current unit of each player: the open stint (toDate NULL); players without one map to null. */
export async function loadCurrentUnits(db: Reader, playerIds: string[]): Promise<Map<string, UnitBrief | null>> {
  const result = new Map<string, UnitBrief | null>(playerIds.map((id) => [id, null]));
  if (!playerIds.length) return result;
  const rows = await db.playerUnitHistory.findMany({ where: { playerId: { in: playerIds }, toDate: null }, select: { playerId: true, unit: { select: UNIT_BRIEF_SELECT } } });
  for (const row of rows) result.set(row.playerId, toUnitBrief(row.unit));
  return result;
}
