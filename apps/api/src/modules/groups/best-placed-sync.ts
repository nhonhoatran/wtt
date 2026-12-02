import type { Prisma } from '@kamito/db';
import { loadBestPlaced } from './best-placed-loader.js';

/**
 * Stores `qualified` on the place-(N+1) candidate rows of every group: true for a selected candidate once the table is
 * final, false otherwise (two statements). The caller holds the group locks (every standings writer goes through `recompute`).
 */
export async function syncBestPlaced(tx: Prisma.TransactionClient, groupDrawId: string): Promise<void> {
  const table = await loadBestPlaced(tx, groupDrawId);
  if (!table) return;
  const idOf = new Map(table.groups.map((g) => [g.code, g.id]));
  const pairs = (selected: boolean) =>
    table.result.rows.filter((r) => (r.selected && table.result.final) === selected).map((r) => ({ groupId: idOf.get(r.group) as string, entryId: r.entryId }));
  for (const qualified of [true, false]) {
    const OR = pairs(qualified);
    if (OR.length > 0) await tx.groupStanding.updateMany({ where: { OR }, data: { qualified } });
  }
}
