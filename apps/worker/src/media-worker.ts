import type { PrismaClient } from '@kamito/db';
import { QueueName, safeErrorSummary, tournamentSettings } from '@kamito/shared';
import { effectiveMaxImageBytes, MEDIA_CLEANUP_JOB, MEDIA_PROCESS_JOB, parseVariantWidths } from '@kamito/shared/media';
import { createObjectStorage } from '@kamito/shared/object-storage';
import { Queue, Worker, type Job } from 'bullmq';
import type { Redis } from 'ioredis';
import type { Logger } from 'pino';
import { readSetting } from './read-setting.js';
import { cleanupExpiredIntents, cleanupStuckProcessing } from './processors/media-intent-cleanup-processor.js';
import { workerErrorReporter } from './worker-error-tracking.js';
import { sweepOrphanReceipts } from './processors/payment-receipt-orphan-sweep.js';
import { cleanupExpiredReceipts } from './processors/payment-receipt-retention.js';
import { failProcessing, processImage, type MediaProcessorDeps } from './processors/media-image-processor.js';
import type { WorkerActivity } from './worker-activity.js';
import type { WorkerEnv } from './worker-env.js';

const CLEANUP_SCHEDULER_ID = 'media-intent-cleanup';

export function buildMediaDeps(env: WorkerEnv, prisma: PrismaClient): MediaProcessorDeps {
  return {
    prisma,
    storage: createObjectStorage(env),
    allowedTypes: env.UPLOAD_ALLOWED_IMAGE_TYPES.map((type) => type.toLowerCase()),
    variantWidths: parseVariantWidths(env.MEDIA_IMAGE_VARIANT_WIDTHS),
    maxBytes: async () => {
      const megabytes = await readSetting(prisma, tournamentSettings.maxImageMegabytes);
      return effectiveMaxImageBytes(megabytes, env.UPLOAD_MAX_IMAGE_BYTES);
    },
    processingTimeoutMinutes: () => readSetting(prisma, tournamentSettings.processingTimeoutMinutes),
  };
}

/** Starts the media worker (image processing + intent cleanup); the returned function stops it. */
export async function startMediaWorker(env: WorkerEnv, redis: Redis, prisma: PrismaClient, logger: Logger, activity: WorkerActivity): Promise<() => Promise<void>> {
  const deps = buildMediaDeps(env, prisma);
  const queueOptions = { connection: redis, prefix: env.QUEUE_PREFIX };

  const scheduler = new Queue(QueueName.Media, queueOptions);
  await scheduler.upsertJobScheduler(
    CLEANUP_SCHEDULER_ID,
    { every: env.MEDIA_CLEANUP_INTERVAL_MINUTES * 60_000 },
    { name: MEDIA_CLEANUP_JOB, opts: { removeOnComplete: { count: 10 }, removeOnFail: { count: 50 } } },
  );

  // Resumes the orphan receipt sweep where the last run stopped; lost on restart, which only means starting from the top again.
  let orphanCursor: string | undefined;
  const worker = new Worker(
    QueueName.Media,
    async (job: Job<{ mediaId?: string }>) => {
      if (job.name === MEDIA_CLEANUP_JOB) {
        const expired = await cleanupExpiredIntents(deps);
        const stuck = await cleanupStuckProcessing(deps);
        const receipts = await cleanupExpiredReceipts({ prisma, storage: deps.storage, logger });
        const orphans = await sweepOrphanReceipts({ prisma, storage: deps.storage, logger, report: (error, tags) => workerErrorReporter.report(error, tags), startAfter: orphanCursor });
        orphanCursor = orphans.next;
        return { expired, stuck, receipts, orphans };
      }
      if (job.name === MEDIA_PROCESS_JOB && job.data.mediaId) return { outcome: await processImage(deps, job.data.mediaId) };
      throw new Error(`unknown media job: ${job.name}`);
    },
    { ...queueOptions, concurrency: env.MEDIA_WORKER_CONCURRENCY },
  );
  worker.on('error', (error) => logger.error({ err: safeErrorSummary(error) }, 'media worker error'));
  activity.watch(worker);
  worker.on('failed', (job, error) => {
    logger.error({ jobId: job?.id, err: safeErrorSummary(error) }, 'media job failed');
    const exhausted = job && job.attemptsMade >= (job.opts.attempts ?? 1);
    if (job?.name === MEDIA_PROCESS_JOB && exhausted && job.data.mediaId) {
      failProcessing(deps, job.data.mediaId).catch((err: Error) => logger.error({ err: safeErrorSummary(err) }, 'failProcessing failed'));
    }
  });

  return async () => {
    await worker.close();
    await scheduler.close();
  };
}
