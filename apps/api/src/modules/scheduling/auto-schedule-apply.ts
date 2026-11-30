import { ConflictException } from '@nestjs/common';
import { Prisma } from '@kamito/db';
import type { AutoAssignment } from './auto-schedule-types.js';

type Tx = Prisma.TransactionClient;

export const autoScheduleStale = () =>
  new ConflictException({ code: 'AUTO_SCHEDULE_STALE', message: 'Dữ liệu hoặc lịch đã thay đổi. Xem gợi ý mới trước khi áp dụng.' });

/** Superset of the engine's pending matches (unscheduled, playable status, published draw): what an apply may write. */
export async function candidateMatchIds(tx: Tx, eventId: string): Promise<string[]> {
  const rows = await tx.match.findMany({
    where: { eventId, sessionId: null, status: 'SCHEDULED', isVoided: false, draw: { status: 'PUBLISHED' } },
    select: { id: true },
  });
  return rows.map((r) => r.id);
}

/**
 * One UPDATE for every assignment; row locks are taken only on the updated rows. A row that is no longer an
 * unscheduled SCHEDULED match is not returned, which makes the whole apply stale (the transaction rolls back).
 * `updatedAt` is set like Prisma's @updatedAt: the clock at write time (not the tx start), UTC wall clock in a timestamp(3) column.
 * Runs under READ COMMITTED: the guard is re-evaluated after any row lock wait.
 */
export async function writeAssignments(tx: Tx, assignments: AutoAssignment[]): Promise<void> {
  if (assignments.length === 0) return;
  const values = Prisma.join(
    assignments.map((a) => Prisma.sql`(${a.matchId}::text, ${a.sessionId}::text, ${a.tableId}::text, ${a.orderInSession}::int, ${a.scheduledAt}::timestamptz)`),
  );
  const rows = await tx.$queryRaw<{ id: string }[]>`
    UPDATE "Match" AS m SET "sessionId" = v.session_id, "tableId" = v.table_id, "orderInSession" = v.ord,
      "scheduledAt" = (v.at AT TIME ZONE 'UTC'), "scheduleVersion" = m."scheduleVersion" + 1, "updatedAt" = (clock_timestamp() AT TIME ZONE 'UTC')
    FROM (VALUES ${values}) AS v(id, session_id, table_id, ord, at)
    WHERE m."id" = v.id AND m."sessionId" IS NULL AND m."status" = 'SCHEDULED'
    RETURNING m."id"`;
  if (rows.length !== assignments.length) throw autoScheduleStale();
}
