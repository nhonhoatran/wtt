import { createPrismaClient } from '@kamito/db';
import { PUBLIC_MAIL_SEND_JOB, QueueName, safeErrorSummary } from '@kamito/shared';
import { UnrecoverableError, Worker, type Job } from 'bullmq';
import type { Redis } from 'ioredis';
import type { Logger } from 'pino';
import { z } from 'zod';
import { sendPublicMail, type PublicMailDeps } from './public-mail/public-mail-processor.js';
import { createPublicMailTransport } from './public-mail/public-mail-transport.js';
import type { WorkerEnv } from './worker-env.js';

const mailIdSchema = z.uuid();

/** Validates the job envelope; invalid jobs are permanent failures, not retried. */
export async function handlePublicMailJob(deps: PublicMailDeps, job: Pick<Job, 'name' | 'data' | 'id'>) {
  if (job.name !== PUBLIC_MAIL_SEND_JOB) throw new UnrecoverableError(`unknown public-mail job: ${job.name}`);
  const parsed = mailIdSchema.safeParse((job.data as { mailId?: unknown } | null)?.mailId);
  if (!parsed.success) throw new UnrecoverableError('invalid public-mail payload');
  return sendPublicMail(deps, parsed.data, job.id);
}

/** Starts the public auth mail worker; the returned function stops it and closes its resources. */
export async function startPublicMailWorker(env: WorkerEnv, redis: Redis, logger: Logger): Promise<() => Promise<void>> {
  const prisma = createPrismaClient({ connectionString: env.DATABASE_URL });
  const transport = createPublicMailTransport(env);
  const deps: PublicMailDeps = {
    prisma,
    sendMail: (message) => transport.sendMail(message),
    siteUrl: env.PUBLIC_SITE_URL,
    from: env.MAIL_FROM,
    logger,
  };
  const worker = new Worker(QueueName.PublicMail, (job: Job) => handlePublicMailJob(deps, job), {
    connection: redis,
    prefix: env.QUEUE_PREFIX,
    concurrency: env.PUBLIC_MAIL_WORKER_CONCURRENCY,
  });
  worker.on('error', (error) => logger.error({ err: safeErrorSummary(error) }, 'public-mail worker error'));
  worker.on('failed', (job, error) => {
    logger.warn({ jobId: job?.id, attempt: job?.attemptsMade, err: safeErrorSummary(error) }, 'public-mail job failed');
    const mailId = (job?.data as { mailId?: unknown } | undefined)?.mailId;
    const finalAttempt = job !== undefined && job.attemptsMade >= (job.opts.attempts ?? 1);
    if (!finalAttempt || typeof mailId !== 'string' || !mailIdSchema.safeParse(mailId).success) return;
    // Final failure: drop the token row so it does not linger; the user can resend.
    prisma.publicAuthMail.deleteMany({ where: { id: mailId } }).catch((cleanupError: unknown) =>
      logger.error({ jobId: job.id, err: safeErrorSummary(cleanupError) }, 'public-mail cleanup failed'));
  });
  return async () => {
    await worker.close();
    transport.close();
    await prisma.$disconnect();
  };
}
