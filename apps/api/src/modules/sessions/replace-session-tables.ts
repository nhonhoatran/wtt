import type { Prisma } from '@kamito/db';

/** Replaces a session's table list; tables that stay keep their umpire, removed tables lose it with the row. */
export async function replaceSessionTables(tx: Prisma.TransactionClient, sessionId: string, tableIds: string[]): Promise<void> {
  const current = await tx.eventSessionTable.findMany({ where: { sessionId }, select: { tableId: true, umpireUserId: true } });
  const umpireOf = new Map(current.map((row) => [row.tableId, row.umpireUserId]));
  await tx.eventSessionTable.deleteMany({ where: { sessionId } });
  await tx.eventSessionTable.createMany({
    data: tableIds.map((tableId, order) => ({ sessionId, tableId, order, umpireUserId: umpireOf.get(tableId) ?? null })),
  });
}
