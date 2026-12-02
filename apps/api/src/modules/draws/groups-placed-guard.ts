import type { Prisma } from '@kamito/db';
import { conflict } from './draw-errors.js';

/** A MAIN slot that was filled as a best-placed entry. */
const BEST_PLACED_SEAT = { entryId: { not: null }, sourceRef: { path: ['type'], equals: 'BEST_PLACED' } } satisfies Prisma.BracketPositionWhereInput;

/**
 * A group's table is frozen into the knockout while any of its members holds a MAIN bracket slot.
 * Per group on purpose: reopening one group frees only its own seats and must not unprotect the others.
 * A seated best-placed entry freezes every group of the draw: any group's result can change who is the best.
 */
export async function isGroupPlaced(tx: Prisma.TransactionClient, subEventId: string, groupId: string): Promise<boolean> {
  const main = await tx.draw.findUnique({ where: { subEventId_kind: { subEventId, kind: 'MAIN' } }, select: { id: true } });
  if (!main) return false;
  const where = { drawId: main.id, OR: [{ entry: { groupMemberships: { some: { groupId } } } }, BEST_PLACED_SEAT] } satisfies Prisma.BracketPositionWhereInput;
  return (await tx.bracketPosition.count({ where })) > 0;
}

/** Entry ids that hold a best-placed slot of the sub-event's MAIN draw. */
export async function seatedBestPlacedEntryIds(tx: Prisma.TransactionClient, subEventId: string): Promise<string[]> {
  const rows = await tx.bracketPosition.findMany({ where: { draw: { subEventId, kind: 'MAIN' }, ...BEST_PLACED_SEAT }, select: { entryId: true } });
  return rows.map((r) => r.entryId as string);
}

export async function assertGroupNotPlaced(tx: Prisma.TransactionClient, subEventId: string, groupId: string, message: string): Promise<void> {
  if (await isGroupPlaced(tx, subEventId, groupId)) throw conflict('GROUPS_ALREADY_PLACED', message);
}
