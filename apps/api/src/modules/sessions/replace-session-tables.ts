import type { Prisma } from '@kamito/db';

/** Replaces a session's table list; tables that stay keep their umpire and desk delay, removed tables lose it with the row. */
export async function replaceSessionTables(tx: Prisma.TransactionClient, sessionId: string, tableIds: string[]): Promise<void> {
  const current = await tx.eventSessionTable.findMany({ where: { sessionId }, select: { tableId: true, umpireUserId: true, delayMinutes: true } });
  const kept = new Map(current.map((row) => [row.tableId, row]));
  await tx.eventSessionTable.deleteMany({ where: { sessionId } });
  await tx.eventSessionTable.createMany({
    data: tableIds.map((tableId, order) => ({ sessionId, tableId, order, umpireUserId: kept.get(tableId)?.umpireUserId ?? null, delayMinutes: kept.get(tableId)?.delayMinutes ?? 0 })),
  });
}
