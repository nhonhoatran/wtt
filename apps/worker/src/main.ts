import { createPrismaClient } from '@kamito/db';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { pino } from 'pino';
import { dbPoolSettings, QueueName, safeErrorSummary, withTimeout } from '@kamito/shared';
import { startImportWorker } from './import-worker.js';
import { startMediaWorker } from './media-worker.js';
import { startRankingWorker } from './ranking-worker.js';
import { startRevalidateWorker } from './revalidate-worker.js';
import { startPublishingWorker } from './publishing-worker.js';
import { startPublicMailWorker } from './public-mail-worker.js';
import { checkRedisEvictionPolicy } from './redis-eviction-guard.js';
import { createWorkerActivity } from './worker-activity.js';
import { loadWorkerEnv } from './worker-env.js';
import { initWorkerErrorTracking, workerErrorReporter } from './worker-error-tracking.js';
import { createHealthState, startWorkerHealthServer, type WorkerHealthState } from './worker-health-server.js';
import { startWorkerHeartbeat } from './worker-heartbeat.js';
import { stopAll } from './worker-shutdown.js';

// Processor rule: job payloads carry ids only; processors reload records from the DB
// and check their state before acting.

const COUNT_TIMEOUT_MS = 2_000;
const DISCONNECT_TIMEOUT_MS = 3_000;
const FLUSH_TIMEOUT_MS = 2_000;

async function main(): Promise<void> {
  const env = loadWorkerEnv();
  await initWorkerErrorTracking(env);
  const logger = pino({ level: env.LOG_LEVEL, base: { service: 'worker', env: env.APP_ENV }, serializers: { err: safeErrorSummary, error: safeErrorSummary } });

  const verdict = await checkRedisEvictionPolicy(env);
  let health: WorkerHealthState = { status: 'ok' };
  if (verdict.status === 'fatal') {
    logger.fatal({ status: verdict.status }, 'Redis eviction check failed; refusing to run');
    process.exit(1);
  } else if (verdict.status === 'overridden') {
    logger.warn({ status: verdict.status }, 'Redis eviction check override is active');
  } else if (verdict.status === 'degraded') {
    logger.error({ status: verdict.status }, 'Redis eviction check not ready');
    health = { status: 'degraded', detail: verdict.message };
  }

  // Shared connection for BullMQ workers; BullMQ requires maxRetriesPerRequest: null.
  const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
  redis.on('error', (error) => logger.error({ err: safeErrorSummary(error) }, 'redis connection error'));

  // One client (pool) for every worker: the pool size is the whole process's DB budget.
  const prisma = createPrismaClient({ connectionString: env.DATABASE_URL, pool: dbPoolSettings(env, 'kamito-worker') });

  const activity = createWorkerActivity({ report: (error, tags) => workerErrorReporter.report(error, tags) });
  const stopMedia = await startMediaWorker(env, redis, prisma, logger, activity);
  const stopImport = await startImportWorker(env, redis, prisma, logger, activity);
  const stopRevalidate = await startRevalidateWorker(env, redis, logger, activity);
  const stopRanking = await startRankingWorker(env, redis, prisma, logger, activity);
  const stopPublishing = await startPublishingWorker(env, redis, prisma, logger, activity);
  const stopPublicMail = await startPublicMailWorker(env, redis, prisma, logger, activity);

  // Read-only handle: only used to count the revalidate backlog for /health.
  const revalidateQueue = new Queue(QueueName.Revalidate, { connection: redis, prefix: env.QUEUE_PREFIX });
  revalidateQueue.on('error', (error) => logger.error({ err: safeErrorSummary(error) }, 'revalidate queue handle error'));

  const heartbeat = startWorkerHeartbeat({
    redis,
    queuePrefix: env.QUEUE_PREFIX,
    intervalMs: env.WORKER_HEARTBEAT_INTERVAL_SECONDS * 1000,
    ttlMs: Math.max(env.WORKER_HEARTBEAT_INTERVAL_SECONDS * 3, env.WORKER_HEARTBEAT_STALE_SECONDS) * 1000,
    onError: (error) => logger.warn({ err: safeErrorSummary(error) }, 'worker heartbeat write failed'),
  });
  const server = await startWorkerHealthServer(
    env.WORKER_HEALTH_PORT,
    createHealthState({
      redis,
      activity,
      base: () => health,
      revalidateWaiting: () => withTimeout(revalidateQueue.getWaitingCount(), COUNT_TIMEOUT_MS),
      heartbeatAt: heartbeat.lastBeatAt,
    }),
  );
  logger.info({ queuePrefix: env.QUEUE_PREFIX, healthPort: env.WORKER_HEALTH_PORT }, 'worker started');

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'worker shutting down');
    heartbeat.stop();
    server.close();
    // Every worker gets its chance to stop even if another one fails or hangs.
    const result = await stopAll(
      [
        { name: 'media', stop: stopMedia },
        { name: 'import', stop: stopImport },
        { name: 'revalidate', stop: stopRevalidate },
        { name: 'ranking', stop: stopRanking },
        { name: 'publishing', stop: stopPublishing },
        { name: 'public-mail', stop: stopPublicMail },
        { name: 'revalidate-count', stop: () => revalidateQueue.close() },
      ],
      env.WORKER_SHUTDOWN_DEADLINE_MS,
    );
    for (const { name, error } of result.failed) logger.error({ worker: name, err: safeErrorSummary(error) }, 'worker failed to stop');
    if (result.pending.length) logger.error({ workers: result.pending }, 'workers still running at the shutdown deadline');
    await workerErrorReporter.flush(FLUSH_TIMEOUT_MS);
    // A job still running at the deadline must stall (and be retried), not fail: cut Redis before the database so
    // its next query error cannot reach BullMQ as a failed attempt.
    if (result.pending.length) redis.disconnect();
    await withTimeout(prisma.$disconnect(), DISCONNECT_TIMEOUT_MS).catch((error: unknown) => logger.error({ err: safeErrorSummary(error) }, 'database disconnect failed'));
    if (!result.pending.length) await withTimeout(redis.quit(), DISCONNECT_TIMEOUT_MS).catch(() => redis.disconnect());
    process.exit(result.failed.length || result.pending.length ? 1 : 0);
  };
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  process.once('SIGINT', () => void shutdown('SIGINT'));
}

main().catch(async (error: unknown) => {
  console.error(JSON.stringify({ msg: 'worker startup failed', err: safeErrorSummary(error) }));
  workerErrorReporter.report(error, { job: 'startup' });
  await workerErrorReporter.flush(FLUSH_TIMEOUT_MS);
  process.exit(1);
});
