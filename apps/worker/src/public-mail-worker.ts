import type { PrismaClient } from '@kamito/db';
import { ACCOUNT_NOTICE_JOB, ACCOUNT_NOTICE_REDRIVE_JOB, PENDING_RETENTION_JOB, PUBLIC_MAIL_SEND_JOB, QueueName, REGISTRATION_PAYMENT_EXPIRY_JOB, safeErrorSummary } from '@kamito/shared';
import { Queue, UnrecoverableError, Worker, type Job } from 'bullmq';
import type { Redis } from 'ioredis';
import type { Logger } from 'pino';
import { z } from 'zod';
import { redriveUnsentAccountNotices } from './public-mail/account-notice-redrive.js';
import { purgeStalePending } from './public-mail/pending-registration-retention.js';
import { expireUnpaidRegistrations } from './public-mail/registration-payment-expiry.js';
import { sendAccountNotice, type AccountNoticeDeps } from './public-mail/account-notice-processor.js';
import { sendPublicMail, type PublicMailDeps } from './public-mail/public-mail-processor.js';
import { createPublicMailTransport } from './public-mail/public-mail-transport.js';
import type { WorkerActivity } from './worker-activity.js';
import type { WorkerEnv } from './worker-env.js';

const ACCOUNT_NOTICE_REDRIVE_ID = 'account-notice-redrive-15min';
const ACCOUNT_NOTICE_REDRIVE_EVERY_MS = 900_000;

const PAYMENT_EXPIRY_ID = 'registration-payment-expiry-5min';
const PAYMENT_EXPIRY_EVERY_MS = 300_000;

const PENDING_RETENTION_ID = 'pending-registration-retention-6h';
const PENDING_RETENTION_EVERY_MS = 21_600_000;

const mailIdSchema = z.uuid();

const accountNoticeSchema = z.object({ kind: z.enum(['CLAIM', 'REGISTRATION']), id: z.uuid() });

export type PublicMailWorkerDeps = Omit<PublicMailDeps, 'prisma'> & {
  prisma: PublicMailDeps['prisma'] & AccountNoticeDeps['prisma'];
};

/** Validates the job envelope; invalid jobs are permanent failures, not retried. */
export async function handlePublicMailJob(deps: PublicMailWorkerDeps, job: Pick<Job, 'name' | 'data' | 'id'>) {
  if (job.name === ACCOUNT_NOTICE_JOB) {
    const notice = accountNoticeSchema.safeParse(job.data);
    if (!notice.success) throw new UnrecoverableError('invalid account-notice payload');
    return sendAccountNotice(deps, notice.data, job.id);
  }
  if (job.name !== PUBLIC_MAIL_SEND_JOB) throw new UnrecoverableError(`unknown public-mail job: ${job.name}`);
  const parsed = mailIdSchema.safeParse((job.data as { mailId?: unknown } | null)?.mailId);
  if (!parsed.success) throw new UnrecoverableError('invalid public-mail payload');
  return sendPublicMail(deps, parsed.data, job.id);
}

/** Starts the public auth mail worker; the returned function stops it and closes its resources. */
export async function startPublicMailWorker(env: WorkerEnv, redis: Redis, prisma: PrismaClient, logger: Logger, activity: WorkerActivity): Promise<() => Promise<void>> {
  const transport = createPublicMailTransport(env);
  const deps: PublicMailWorkerDeps = {
    prisma,
    sendMail: (message) => transport.sendMail(message),
    siteUrl: env.PUBLIC_SITE_URL,
    from: env.MAIL_FROM,
    logger,
  };
  const queue = new Queue(QueueName.PublicMail, { connection: redis, prefix: env.QUEUE_PREFIX });
  await queue.upsertJobScheduler(
    ACCOUNT_NOTICE_REDRIVE_ID,
    { every: ACCOUNT_NOTICE_REDRIVE_EVERY_MS },
    { name: ACCOUNT_NOTICE_REDRIVE_JOB, data: {}, opts: { removeOnComplete: { count: 20 }, removeOnFail: { count: 100 } } },
  );
  await queue.upsertJobScheduler(
    PAYMENT_EXPIRY_ID,
    { every: PAYMENT_EXPIRY_EVERY_MS },
    { name: REGISTRATION_PAYMENT_EXPIRY_JOB, data: {}, opts: { removeOnComplete: { count: 20 }, removeOnFail: { count: 100 } } },
  );
  await queue.upsertJobScheduler(
    PENDING_RETENTION_ID,
    { every: PENDING_RETENTION_EVERY_MS },
    { name: PENDING_RETENTION_JOB, data: {}, opts: { removeOnComplete: { count: 20 }, removeOnFail: { count: 100 } } },
  );
  const handleJob = (job: Job) => {
    if (job.name === ACCOUNT_NOTICE_REDRIVE_JOB) return redriveUnsentAccountNotices(prisma, queue, logger);
    if (job.name === REGISTRATION_PAYMENT_EXPIRY_JOB) return expireUnpaidRegistrations(prisma, queue, logger);
    if (job.name === PENDING_RETENTION_JOB) return purgeStalePending(prisma, logger);
    return handlePublicMailJob(deps, job);
  };
  const worker = new Worker(QueueName.PublicMail, handleJob, {
    connection: redis,
    prefix: env.QUEUE_PREFIX,
    concurrency: env.PUBLIC_MAIL_WORKER_CONCURRENCY,
  });
  worker.on('error', (error) => logger.error({ err: safeErrorSummary(error) }, 'public-mail worker error'));
  activity.watch(worker);
  worker.on('failed', (job, error) => {
    logger.warn({ jobId: job?.id, attempt: job?.attemptsMade, err: safeErrorSummary(error) }, 'public-mail job failed');
    if (job?.name !== PUBLIC_MAIL_SEND_JOB) return; // account notices keep their row: it is the outbox
    const mailId = (job?.data as { mailId?: unknown } | undefined)?.mailId;
    const finalAttempt = job !== undefined && job.attemptsMade >= (job.opts.attempts ?? 1);
    if (!finalAttempt || typeof mailId !== 'string' || !mailIdSchema.safeParse(mailId).success) return;
    // Final failure: drop the token row so it does not linger; the user can resend.
    prisma.publicAuthMail.deleteMany({ where: { id: mailId } }).catch((cleanupError: unknown) =>
      logger.error({ jobId: job.id, err: safeErrorSummary(cleanupError) }, 'public-mail cleanup failed'));
  });
  return async () => {
    await worker.close();
    await queue.close();
    transport.close();
  };
}
