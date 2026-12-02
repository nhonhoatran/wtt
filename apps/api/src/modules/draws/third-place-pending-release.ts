import { AuditActorType, type Prisma } from '@kamito/db';
import { SYSTEM_ACTOR_ID } from '../../common/audit/audit.service.js';
import { getRequestContext } from '../../common/audit/request-context.js';
import { releaseScheduleSlots } from '../scheduling/release-schedule-slots.js';

/**
 * A third-place match nobody can win (both semifinal losers withdrew) must not stay on the table plan:
 * its schedule slot is released and the release is audited, like the other automatic slot releases.
 */
export async function releaseUnplayableThirdPlace(
  tx: Prisma.TransactionClient,
  match: { id: string; sessionId: string | null; tableId: string | null; scheduledAt: Date | null },
): Promise<void> {
  if (!match.sessionId) return;
  await releaseScheduleSlots(tx, { id: match.id });
  const context = getRequestContext();
  const actorId = context?.userId ?? SYSTEM_ACTOR_ID;
  await tx.auditLog.create({
    data: {
      actorType: context?.userId ? AuditActorType.USER : AuditActorType.SYSTEM,
      actorId,
      action: 'match.schedule.release',
      entity: 'Match',
      entityId: match.id,
      before: { sessionId: match.sessionId, tableId: match.tableId, scheduledAt: match.scheduledAt?.toISOString() ?? null },
      after: { sessionId: null, reason: 'THIRD_PLACE_NO_ELIGIBLE_PLAYER' },
      requestId: context?.requestId,
    },
  });
}
