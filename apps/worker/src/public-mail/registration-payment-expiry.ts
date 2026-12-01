import type { PrismaClient } from '@kamito/db';
import { ACCOUNT_NOTICE_JOB, accountNoticeJobOptions, safeErrorSummary, type AccountNoticeJob } from '@kamito/shared';
import type { Queue } from 'bullmq';
import type { Logger } from 'pino';

export const PAYMENT_EXPIRY_BATCH = 100;

export interface PaymentExpiryResult {
  scanned: number;
  expired: number;
  notified: number;
  failed: number;
}

type ExpiryPrisma = Pick<PrismaClient, 'registration' | 'auditLog' | '$transaction'>;
type ExpiryQueue = Pick<Queue<AccountNoticeJob>, 'add'>;

/**
 * Cancels fee registrations nobody paid or evidenced by their deadline (PENDING, no `paidAt`, no receipt, `paymentDueAt` passed, event not yet ended).
 * The UPDATE repeats the full predicate: under READ COMMITTED a concurrent confirm/cancel/reject/receipt holds the row lock,
 * the UPDATE waits, re-evaluates and skips that row. Each expired row gets a SYSTEM audit in the same transaction; the id-only
 * notice is enqueued after commit and a failed enqueue is only counted (the row is the outbox, the redrive re-sends).
 * Bounded per run; the rest follow on the next run. Logs ids and counts only.
 */
export async function expireUnpaidRegistrations(
  prisma: ExpiryPrisma,
  queue: ExpiryQueue,
  logger: Pick<Logger, 'warn' | 'info'>,
  now: Date = new Date(),
): Promise<PaymentExpiryResult> {
  // Only events that have not ended: after the event, retention clears receipts and the sweep must not then cancel the row.
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const due = {
    status: 'PENDING' as const,
    feeVnd: { gt: 0 },
    paidAt: null,
    receiptUploadedAt: null,
    paymentDueAt: { lt: now },
    subEvent: { event: { endDate: { gte: today } } },
  };
  const candidates = await prisma.registration.findMany({
    where: due,
    orderBy: { paymentDueAt: 'asc' },
    take: PAYMENT_EXPIRY_BATCH,
    select: { id: true },
  });
  const result: PaymentExpiryResult = { scanned: candidates.length, expired: 0, notified: 0, failed: 0 };
  if (candidates.length === 0) return result;

  const expiredIds = await prisma.$transaction(async (tx) => {
    const rows = await tx.registration.updateManyAndReturn({
      where: { ...due, id: { in: candidates.map(({ id }) => id) } },
      // A typed doubles partner loses gender and birth date at every exit from PENDING (SQL CHECK Registration_partner_shape_check).
      data: { status: 'CANCELLED', cancelReason: 'PAYMENT_EXPIRED', cancelledAt: now, partnerGender: null, partnerBirthDate: null },
      select: { id: true },
    });
    if (rows.length > 0) {
      await tx.auditLog.createMany({
        data: rows.map(({ id }) => ({
          actorType: 'SYSTEM' as const,
          actorId: 'system',
          action: 'registration.expire',
          entity: 'Registration',
          entityId: id,
          before: { status: 'PENDING' },
          after: { status: 'CANCELLED', cancelReason: 'PAYMENT_EXPIRED' },
        })),
      });
    }
    return rows.map(({ id }) => id);
  });
  result.expired = expiredIds.length;

  for (const id of expiredIds) {
    try {
      await queue.add(ACCOUNT_NOTICE_JOB, { kind: 'REGISTRATION', id }, accountNoticeJobOptions('REGISTRATION', id));
      result.notified += 1;
    } catch (error) {
      result.failed += 1;
      logger.warn({ id, err: safeErrorSummary(error) }, 'payment expiry notice enqueue failed');
    }
  }
  if (result.expired > 0) logger.info(result, 'payment expiry sweep finished');
  return result;
}
