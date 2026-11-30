import type { PrismaClient } from '@kamito/db';
import { ACCOUNT_NOTICE_JOB, ACCOUNT_NOTICE_REDRIVE_JOB, PUBLIC_MAIL_SEND_JOB, QueueName, safeErrorSummary } from '@kamito/shared';
import { Queue, UnrecoverableError, Worker, type Job } from 'bullmq';
import type { Redis } from 'ioredis';
import type { Logger } from 'pino';
import { z } from 'zod';
import { redriveUnsentAccountNotices } from './public-mail/account-notice-redrive.js';
import { sendAccountNotice, type AccountNoticeDeps } from './public-mail/account-notice-processor.js';
import { sendPublicMail, type PublicMailDeps } from './public-mail/public-mail-processor.js';
import { createPublicMailTransport } from './public-mail/public-mail-transport.js';
import type { WorkerActivity } from './worker-activity.js';
import type { WorkerEnv } from './worker-env.js';

const ACCOUNT_NOTICE_REDRIVE_ID = 'account-notice-redrive-15min';
const ACCOUNT_NOTICE_REDRIVE_EVERY_MS = 900_000;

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
  const worker = new Worker(QueueName.PublicMail, (job: Job) => (job.name === ACCOUNT_NOTICE_REDRIVE_JOB ? redriveUnsentAccountNotices(prisma, queue, logger) : handlePublicMailJob(deps, job)), {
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
