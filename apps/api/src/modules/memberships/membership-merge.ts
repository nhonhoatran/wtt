import type { Prisma } from '@kamito/db';
import { isMembershipValid, type MembershipDisplayStatus } from '@kamito/shared';

type Db = Pick<Prisma.TransactionClient, 'membership'>;

export interface MembershipMergePlan {
  /** Years of the source that move to the target. */
  moveYears: number[];
  /** Years where both profiles hold a PAID or WAIVED row: BTC must undo one before merging. */
  conflictYears: number[];
}

/**
 * Same year on both profiles: a PAID/WAIVED row wins over a PENDING one (the PENDING row is dropped), two PENDING rows keep the target's,
 * and two PAID/WAIVED rows are a conflict (which one is right is BTC's call; "Hoàn tác" turns one into PENDING).
 */
export async function planMembershipMerge(db: Db, targetId: string, sourceId: string): Promise<MembershipMergePlan> {
  const rows = await db.membership.findMany({ where: { playerId: { in: [targetId, sourceId] } }, select: { playerId: true, year: true, status: true } });
  const targetYears = new Map(rows.filter((row) => row.playerId === targetId).map((row) => [row.year, row.status] as const));
  const plan: MembershipMergePlan = { moveYears: [], conflictYears: [] };
  for (const { playerId, year, status } of rows) {
    if (playerId !== sourceId) continue;
    const other: MembershipDisplayStatus | undefined = targetYears.get(year);
    if (other === undefined) plan.moveYears.push(year);
    else if (isMembershipValid(other) && isMembershipValid(status)) plan.conflictYears.push(year);
    else if (isMembershipValid(status)) plan.moveYears.push(year);
  }
  plan.moveYears.sort();
  plan.conflictYears.sort();
  return plan;
}

/** Applies the plan under the merge's player locks; returns the years that moved and the years whose PENDING row was dropped. */
export async function moveMemberships(tx: Prisma.TransactionClient, targetId: string, sourceId: string): Promise<{ moved: number[]; dropped: number[] }> {
  const plan = await planMembershipMerge(tx, targetId, sourceId);
  const sourceYears = (await tx.membership.findMany({ where: { playerId: sourceId }, select: { year: true } })).map((row) => row.year);
  const dropped = sourceYears.filter((year) => !plan.moveYears.includes(year)).sort();
  // A winning source row replaces the target's PENDING row of that year (the unique key is (player, year)).
  for (const year of plan.moveYears) await tx.membership.deleteMany({ where: { playerId: targetId, year, status: 'PENDING' } });
  await tx.membership.updateMany({ where: { playerId: sourceId, year: { in: plan.moveYears } }, data: { playerId: targetId } });
  await tx.membership.deleteMany({ where: { playerId: sourceId, year: { in: dropped } } });
  return { moved: plan.moveYears, dropped };
}
