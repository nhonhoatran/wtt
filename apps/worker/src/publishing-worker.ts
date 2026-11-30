import type { PrismaClient } from '@kamito/db';
import { CONTACT_RETENTION_JOB, PUBLIC_AUTH_RETENTION_JOB, PUBLISH_ARTICLE_JOB, PUBLISHING_SWEEP_JOB, QueueName, safeErrorSummary } from '@kamito/shared';
import { Queue, UnrecoverableError, Worker, type Job } from 'bullmq';
import type { Redis } from 'ioredis';
import type { Logger } from 'pino';
import type { WorkerActivity } from './worker-activity.js';
import type { WorkerEnv } from './worker-env.js';
import { cleanupContactMessages, publishArticle, readPublishSweepInterval, sweepScheduledArticles } from './processors/publishing-processors.js';
import { sweepExpiredPublicAuth } from './public-mail/public-auth-expiry-sweep.js';

const PUBLISHING_SWEEP_ID = 'publishing-due-articles';
const CONTACT_RETENTION_ID = 'contact-retention-daily';
const PUBLIC_AUTH_RETENTION_ID = 'public-auth-retention-hourly';

export async function startPublishingWorker(env: WorkerEnv, redis: Redis, prisma: PrismaClient, logger: Logger, activity: WorkerActivity): Promise<() => Promise<void>> {
  const options = { connection: redis, prefix: env.QUEUE_PREFIX };
  const publishing = new Queue(QueueName.Publishing, options);
  const revalidate = new Queue(QueueName.Revalidate, options);
  let sweepMinutes: number | undefined;
  const syncSweepSchedule = async () => {
    const next = await readPublishSweepInterval(prisma);
    if (next === sweepMinutes) return;
    await publishing.upsertJobScheduler(
      PUBLISHING_SWEEP_ID,
      { every: next * 60_000 },
      { name: PUBLISHING_SWEEP_JOB, data: {}, opts: { attempts: 5, backoff: { type: 'exponential', delay: 10_000 }, removeOnComplete: { count: 20 }, removeOnFail: { count: 100 } } },
    );
    sweepMinutes = next;
  };
  await syncSweepSchedule();
  await publishing.upsertJobScheduler(
    CONTACT_RETENTION_ID,
    { every: 86_400_000 },
    { name: CONTACT_RETENTION_JOB, data: {}, opts: { removeOnComplete: { count: 20 }, removeOnFail: { count: 100 } } },
  );

  await publishing.upsertJobScheduler(
    PUBLIC_AUTH_RETENTION_ID,
    { every: 3_600_000 },
    { name: PUBLIC_AUTH_RETENTION_JOB, data: {}, opts: { removeOnComplete: { count: 20 }, removeOnFail: { count: 100 } } },
  );

  const worker = new Worker(
    QueueName.Publishing,
    async (job: Job<{ articleId?: string }>) => {
      if (job.name === PUBLISH_ARTICLE_JOB) {
        if (!job.data.articleId) throw new UnrecoverableError('publish-article job has no articleId');
        return publishArticle(prisma, revalidate, job.data.articleId);
      }
      if (job.name === PUBLISHING_SWEEP_JOB) {
        const result = await sweepScheduledArticles(prisma, revalidate);
        await syncSweepSchedule();
        return result;
      }
      if (job.name === CONTACT_RETENTION_JOB) return cleanupContactMessages(prisma);
      if (job.name === PUBLIC_AUTH_RETENTION_JOB) return sweepExpiredPublicAuth(prisma);
      throw new UnrecoverableError(`unknown publishing job: ${job.name}`);
    },
    { ...options, concurrency: 2 },
  );
  worker.on('error', (error) => logger.error({ err: safeErrorSummary(error) }, 'publishing worker error'));
  activity.watch(worker);
  worker.on('failed', (job, error) => logger.warn({ jobId: job?.id, err: safeErrorSummary(error) }, 'publishing job failed'));

  return async () => {
    await worker.close();
    await publishing.close();
    await revalidate.close();
  };
}
