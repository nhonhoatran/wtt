import { exchangeGroupPlacesForUnits, type BracketPositionData, type GroupPlaceUnitExchange } from '@kamito/competition-engine';
import type { Prisma } from '@kamito/db';
import type { BestPlacedFill } from './best-placed-fill.js';
import { runEngine } from './draw-errors.js';

/**
 * Group-fed MAIN with unit separation: before the group places are filled the first time, swaps same-place placeholders in
 * one half so entries of one unit meet later, never breaking a group layout rule. A no-op once any group slot holds an entry.
 * `positions` already carry the seated best-placed entries (`fill`), whose groups count for the layout rules.
 */
export async function exchangeGroupPlacesByUnit(
  tx: Pick<Prisma.TransactionClient, 'entry'>,
  input: { positions: BracketPositionData[]; groupCodes: string[]; entryByPlace: ReadonlyMap<string, string>; fill: BestPlacedFill | null },
): Promise<GroupPlaceUnitExchange> {
  const { positions, groupCodes, entryByPlace, fill } = input;
  const bestGroup = new Map((fill?.bestPlaced ?? []).map((b) => [b.entryId, b.group]));
  const ids = [...new Set([...entryByPlace.values(), ...bestGroup.keys()])];
  const rows = await tx.entry.findMany({ where: { id: { in: ids } }, select: { id: true, unitId: true } });
  const unitOf = new Map(rows.map((r) => [r.id, r.unitId]));
  const bestGroups = new Map(
    positions.flatMap((p) => (p.sourceRef?.type === 'BEST_PLACED' && p.entryId && bestGroup.has(p.entryId) ? [[p.position, bestGroup.get(p.entryId) as string] as const] : [])),
  );
  return runEngine(() =>
    exchangeGroupPlacesForUnits({ positions, size: positions.length, groupCodes, entryByPlace, unitOf: (id) => unitOf.get(id) ?? null, bestGroups }),
  );
}
