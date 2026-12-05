import type { Prisma } from '@kamito/db';
import { formatDateOnly } from '../events/date-only.js';
import { clashesWithOthers, type StintSpan } from './unit-stint-rules.js';

export const MERGE_UNIT_STINTS_KEPT_WARNING = 'Một số giai đoạn đơn vị của hồ sơ bị gộp trùng ngày với hồ sơ giữ lại nên không được chuyển sang; xem ở hồ sơ đã gộp';

const toSpan = (row: { id: string; fromDate: Date; toDate: Date | null }): StintSpan => ({
  id: row.id,
  fromDate: formatDateOnly(row.fromDate),
  toDate: row.toDate ? formatDateOnly(row.toDate) : null,
});

/**
 * Merge: unit stints of the merged-in profile that do not overlap the kept profile's history move over;
 * overlapping ones stay on the merged profile. Caller holds both Player row locks.
 */
export async function moveUnitStints(tx: Prisma.TransactionClient, targetId: string, sourceId: string): Promise<{ moved: number; kept: number }> {
  const [sourceRows, targetRows] = await Promise.all([
    tx.playerUnitHistory.findMany({ where: { playerId: sourceId }, select: { id: true, fromDate: true, toDate: true }, orderBy: [{ fromDate: 'asc' }, { id: 'asc' }] }),
    tx.playerUnitHistory.findMany({ where: { playerId: targetId }, select: { id: true, fromDate: true, toDate: true } }),
  ]);
  const target = targetRows.map(toSpan);
  let moved = 0;
  for (const row of sourceRows) {
    const span = toSpan(row);
    if (clashesWithOthers(target, span)) continue;
    await tx.playerUnitHistory.update({ where: { id: row.id }, data: { playerId: targetId } });
    target.push(span);
    moved += 1;
  }
  return { moved, kept: sourceRows.length - moved };
}
