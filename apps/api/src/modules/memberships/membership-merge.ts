import type { Prisma } from '@kamito/db';
import { isMembershipValid } from '@kamito/shared';
import { membershipSnapshot } from './membership-snapshot.js';

type Db = Pick<Prisma.TransactionClient, 'membership'>;

export interface MembershipMergeConflict {
  year: number;
  /** `both`: two decided rows; `source` / `target`: that profile holds an unconfirmed transfer code that the merge would drop. */
  side: 'both' | 'source' | 'target';
}

export interface MembershipMergePlan {
  /** Years of the source that move to the target. */
  moveYears: number[];
  conflicts: MembershipMergeConflict[];
}

/** The message of one conflict, shown by the merge preview and the 409. */
export function membershipConflictMessage({ year, side }: MembershipMergeConflict): string {
  if (side === 'both') return `Hai hồ sơ cùng có hội viên năm ${year}; bấm "Hoàn tác" ở một bên rồi gộp lại`;
  const who = side === 'source' ? 'hồ sơ bị gộp' : 'hồ sơ được giữ';
  return `Hội viên năm ${year} của ${who} có mã chuyển khoản chưa xác nhận; nếu chưa nhận tiền với mã đó, bấm "Hủy mã" ở hồ sơ ấy rồi gộp lại`;
}

/**
 * Same year on both profiles: a PAID/WAIVED row wins over a PENDING one, two PENDING rows keep the one holding a code (the target's when both or neither do), and two decided rows are a
 * conflict ("Hoàn tác" on one clears it). A row that would be dropped while it holds an issued transfer code is also a conflict: money
 * may still arrive for that code, so BTC confirms or undoes it first.
 */
export async function planMembershipMerge(db: Db, targetId: string, sourceId: string): Promise<MembershipMergePlan> {
  const rows = await db.membership.findMany({ where: { playerId: { in: [targetId, sourceId] } }, select: { playerId: true, year: true, status: true, paymentCode: true } });
  const targetRows = new Map(rows.filter((row) => row.playerId === targetId).map((row) => [row.year, row] as const));
  const plan: MembershipMergePlan = { moveYears: [], conflicts: [] };
  for (const source of rows) {
    if (source.playerId !== sourceId) continue;
    const target = targetRows.get(source.year);
    if (!target) plan.moveYears.push(source.year);
    else if (isMembershipValid(target.status) && isMembershipValid(source.status)) plan.conflicts.push({ year: source.year, side: 'both' });
    else if (isMembershipValid(source.status)) {
      // The target's PENDING row is dropped.
      if (target.paymentCode) plan.conflicts.push({ year: source.year, side: 'target' });
      else plan.moveYears.push(source.year);
    } else if (source.paymentCode) {
      // Source PENDING with a code: only a PENDING target without a code can lose its row safely.
      if (target.status === 'PENDING' && !target.paymentCode) plan.moveYears.push(source.year);
      else plan.conflicts.push({ year: source.year, side: 'source' });
    }
  }
  plan.moveYears.sort();
  plan.conflicts.sort((a, b) => a.year - b.year);
  return plan;
}

/** Applies the plan under the merge's player locks; returns the moved and the dropped rows in full (for the merge audit). */
export async function moveMemberships(tx: Prisma.TransactionClient, targetId: string, sourceId: string) {
  const plan = await planMembershipMerge(tx, targetId, sourceId);
  const sourceRows = await tx.membership.findMany({ where: { playerId: sourceId } });
  const droppedRows = sourceRows.filter((row) => !plan.moveYears.includes(row.year));
  const targetDropped = await tx.membership.findMany({ where: { playerId: targetId, year: { in: plan.moveYears }, status: 'PENDING' } });
  const full = (row: (typeof sourceRows)[number]) => ({ year: row.year, ...membershipSnapshot(row) });
  // A winning source row replaces the target's PENDING row of that year (the unique key is (player, year)).
  await tx.membership.deleteMany({ where: { id: { in: targetDropped.map((row) => row.id) } } });
  await tx.membership.updateMany({ where: { playerId: sourceId, year: { in: plan.moveYears } }, data: { playerId: targetId } });
  await tx.membership.deleteMany({ where: { id: { in: droppedRows.map((row) => row.id) } } });
  return {
    moved: sourceRows.filter((row) => plan.moveYears.includes(row.year)).map(full),
    dropped: [...droppedRows.map((row) => ({ ...full(row), side: 'source' })), ...targetDropped.map((row) => ({ ...full(row), side: 'target' }))],
  };
}
