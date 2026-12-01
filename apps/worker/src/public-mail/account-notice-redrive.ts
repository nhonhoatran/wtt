import type { PrismaClient } from '@kamito/db';
import { ACCOUNT_NOTICE_JOB, accountNoticeJobOptions, safeErrorSummary, type AccountNoticeJob, type AccountNoticeKind } from '@kamito/shared';
import type { Queue } from 'bullmq';
import type { Logger } from 'pino';

/** A decision younger than this still has its normal job in flight; older than the window is left to the admin. */
export const REDRIVE_MIN_AGE_MS = 10 * 60_000;
export const REDRIVE_MAX_AGE_MS = 7 * 24 * 3_600_000;
export const REDRIVE_BATCH = 100;

export interface AccountNoticeRedriveResult {
  scanned: number;
  requeued: number;
  failed: number;
}

type RedrivePrisma = Pick<PrismaClient, 'playerClaim' | 'registration'>;
type RedriveQueue = Pick<Queue<AccountNoticeJob>, 'add' | 'getJob'>;

/**
 * The decided row is the outbox: APPROVED/REJECTED rows (and registrations auto-cancelled for payment expiry) with `notifiedAt IS NULL` decided 10 min to 7 days ago had their
 * mail lost (Redis down at decision time) or exhausted its retries. A failed job is kept under the fixed job id and would
 * dedupe a new `add`, so it is removed first. Ids only. Bounded per run; the rest follow on the next run.
 */
export async function redriveUnsentAccountNotices(
  prisma: RedrivePrisma,
  queue: RedriveQueue,
  logger: Pick<Logger, 'warn' | 'info'>,
  now: Date = new Date(),
): Promise<AccountNoticeRedriveResult> {
  const window = { lt: new Date(now.getTime() - REDRIVE_MIN_AGE_MS), gt: new Date(now.getTime() - REDRIVE_MAX_AGE_MS) };
  const where = {
    status: { in: ['APPROVED', 'REJECTED'] as ('APPROVED' | 'REJECTED')[] },
    notifiedAt: null,
    reviewedAt: window,
  };
  const registrationWhere = {
    notifiedAt: null,
    OR: [
      { status: { in: ['APPROVED', 'REJECTED'] as ('APPROVED' | 'REJECTED')[] }, reviewedAt: window },
      { status: 'CANCELLED' as const, cancelReason: 'PAYMENT_EXPIRED' as const, cancelledAt: window },
    ],
  };
  const orderBy = { reviewedAt: 'asc' as const };
  const [claims, registrations] = await Promise.all([
    prisma.playerClaim.findMany({ where, orderBy, take: REDRIVE_BATCH, select: { id: true } }),
    prisma.registration.findMany({ where: registrationWhere, orderBy: { createdAt: 'asc' }, take: REDRIVE_BATCH, select: { id: true } }),
  ]);
  const targets: AccountNoticeJob[] = [
    ...claims.map(({ id }) => ({ kind: 'CLAIM' as AccountNoticeKind, id })),
    ...registrations.map(({ id }) => ({ kind: 'REGISTRATION' as AccountNoticeKind, id })),
  ].slice(0, REDRIVE_BATCH);

  const result: AccountNoticeRedriveResult = { scanned: targets.length, requeued: 0, failed: 0 };
  for (const target of targets) {
    const options = accountNoticeJobOptions(target.kind, target.id);
    try {
      const existing = await queue.getJob(options.jobId);
      if (existing && (await existing.isFailed())) await existing.remove();
      await queue.add(ACCOUNT_NOTICE_JOB, target, options);
      result.requeued += 1;
    } catch (error) {
      result.failed += 1;
      logger.warn({ kind: target.kind, id: target.id, err: safeErrorSummary(error) }, 'account notice redrive failed');
    }
  }
  if (targets.length > 0) logger.info(result, 'account notice redrive finished');
  return result;
}
