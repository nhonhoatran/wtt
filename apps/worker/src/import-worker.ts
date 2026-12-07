import type { PrismaClient } from '@kamito/db';
import { QueueName, REVALIDATE_ENQUEUE_TIMEOUT_MS, revalidateTagsJobs, safeErrorSummary, withTimeout } from '@kamito/shared';
import { createObjectStorage } from '@kamito/shared/object-storage';
import { keyFingerprint, parseIdentityKeys } from '@kamito/shared/player-identity-crypto';
import { Queue, Worker, type Job } from 'bullmq';
import type { Redis } from 'ioredis';
import type { Logger } from 'pino';
import type { ImportDeps } from './import/import-deps.js';
import { commitImport } from './processors/import-commit-processor.js';
import { cleanupImportFiles } from './processors/import-file-cleanup-processor.js';
import { failImportJob, GENERIC_FAILURE } from './import/import-job-state.js';
import { validateImport } from './processors/import-validate-processor.js';
import type { WorkerActivity } from './worker-activity.js';
import type { WorkerEnv } from './worker-env.js';

export const VALIDATE_IMPORT_JOB = 'validate-import';
export const COMMIT_IMPORT_JOB = 'commit-import';
export const IMPORT_CLEANUP_JOB = 'cleanup-import-files';
const CLEANUP_SCHEDULER_ID = 'import-file-cleanup';

/** Starts the import worker (validate, commit, periodic file cleanup); the returned function stops it. */
export async function startImportWorker(env: WorkerEnv, redis: Redis, prisma: PrismaClient, logger: Logger, activity: WorkerActivity): Promise<() => Promise<void>> {
  const queueOptions = { connection: redis, prefix: env.QUEUE_PREFIX };
  const revalidateQueue = new Queue(QueueName.Revalidate, queueOptions);
  const identityKeys = parseIdentityKeys(env);
  // Fingerprints only (first 8 hex of a hash of the key), so an operator can confirm which key a worker runs with.
  if (identityKeys) logger.info({ hmacKeyFingerprint: keyFingerprint(identityKeys.hmacKey), encKeyVersion: identityKeys.currentVersion }, 'player identity keys configured');
  const deps: ImportDeps = {
    prisma,
    identityKeys,
    storage: createObjectStorage(env),
    env,
    logger,
    enqueueRevalidate: async (tags) => {
      const jobs = revalidateTagsJobs(tags);
      await withTimeout(Promise.all(jobs.map((job) => revalidateQueue.add(job.name, job.data, job.opts))), REVALIDATE_ENQUEUE_TIMEOUT_MS);
    },
  };

  const scheduler = new Queue(QueueName.Import, queueOptions);
  try {
    await scheduler.upsertJobScheduler(
      CLEANUP_SCHEDULER_ID,
      { every: env.IMPORT_CLEANUP_INTERVAL_MINUTES * 60_000 },
      { name: IMPORT_CLEANUP_JOB, opts: { removeOnComplete: { count: 10 }, removeOnFail: { count: 50 } } },
    );
  } catch (error) {
    await Promise.allSettled([scheduler.close(), revalidateQueue.close()]);
    throw error;
  }

  const worker = new Worker(
    QueueName.Import,
    async (job: Job<{ importJobId?: string; attemptNo?: number }>) => {
      if (job.name === IMPORT_CLEANUP_JOB) return cleanupImportFiles(deps);
      const id = job.data.importJobId;
      if (!id) throw new Error(`import job ${job.name} has no importJobId`);
      if (job.name === VALIDATE_IMPORT_JOB) return { outcome: await validateImport(deps, id) };
      if (job.name === COMMIT_IMPORT_JOB) return { outcome: await commitImport(deps, id, job.data.attemptNo) };
      throw new Error(`unknown import job: ${job.name}`);
    },
    { ...queueOptions, concurrency: env.IMPORT_WORKER_CONCURRENCY },
  );
  worker.on('error', (error) => logger.error({ err: safeErrorSummary(error) }, 'import worker error'));
  activity.watch(worker);
  worker.on('failed', (job, error) => {
    logger.error({ jobId: job?.id, err: safeErrorSummary(error) }, 'import job failed');
    const exhausted = job && job.attemptsMade >= (job.opts.attempts ?? 1);
    const id = job?.data?.importJobId;
    if (exhausted && id && (job.name === VALIDATE_IMPORT_JOB || job.name === COMMIT_IMPORT_JOB)) {
      failImportJob(deps, id, GENERIC_FAILURE).catch((err: Error) => logger.error({ err: safeErrorSummary(err) }, 'failImportJob failed'));
    }
  });

  return async () => {
    await worker.close();
    await scheduler.close();
    await revalidateQueue.close();
  };
}
