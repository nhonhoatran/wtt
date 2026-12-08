import type { Prisma } from '@kamito/db';

/** Ids among `playerIds` holding a PAID or WAIVED membership for `year` (entry gate, switch `membership.requiredForEntry`). */
export async function loadValidMemberIds(db: Pick<Prisma.TransactionClient, 'membership'>, playerIds: string[], year: number): Promise<Set<string>> {
  const ids = [...new Set(playerIds)];
  if (!ids.length) return new Set();
  const rows = await db.membership.findMany({ where: { year, status: { in: ['PAID', 'WAIVED'] }, playerId: { in: ids } }, select: { playerId: true } });
  return new Set(rows.map((row) => row.playerId));
}
