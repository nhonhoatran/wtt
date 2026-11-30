import { randomUUID } from 'node:crypto';
import type { Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { API_ENV } from '../src/common/config/app-config.module.js';
import type { ApiEnv } from '../src/common/config/env-schema.js';
import { AccountNoticeEnqueueService } from '../src/modules/account-notices/account-notice-enqueue.service.js';
import { PublishingEnqueueService } from '../src/modules/content/publishing-enqueue.service.js';
import { ImportQueue } from '../src/modules/imports/import-queue.js';
import { MediaQueue } from '../src/modules/media/media-queue.js';
import { PublicMailEnqueueService } from '../src/modules/public-auth/public-mail-enqueue.service.js';
import { BullBoardQueues } from '../src/modules/queue/bull-board-mount.js';
import { addWithTimeout, createProducerQueue } from '../src/modules/queue/producer-queue.js';
import { RankingEnqueueService } from '../src/modules/ranking-jobs/ranking-enqueue.service.js';
import { RevalidationEnqueueService } from '../src/modules/revalidation/revalidation-enqueue.service.js';
import { AuthTestKit } from './support/auth-test-kit.js';

/** Nothing listens on port 1: stands in for a Redis outage without touching the shared server. */
const DEAD_ENV = { REDIS_URL: 'redis://127.0.0.1:1', QUEUE_PREFIX: 'kamito-tt:test' } as never;
const FAIL_FAST_MS = 3_000;

const captureLogger = () => {
  const warnings: unknown[] = [];
  return { logger: { warn: (entry: unknown) => void warnings.push(entry) } as unknown as Logger, warnings };
};

describe('API queue producers fail fast (real Redis)', () => {
  let kit: AuthTestKit;
  let env: ApiEnv;

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    env = kit.app.get<ApiEnv>(API_ENV);
  });
  afterAll(async () => {
    await kit.close();
  });

  it('every producer queue refuses offline buffering, retries once and has an error listener', () => {
    const services = [ImportQueue, MediaQueue, RevalidationEnqueueService, RankingEnqueueService, PublishingEnqueueService, PublicMailEnqueueService, AccountNoticeEnqueueService];
    const queues: [string, Queue][] = services.map((token) => [token.name, (kit.app.get(token) as unknown as { queue: Queue }).queue]);
    for (const queue of kit.app.get(BullBoardQueues).queues) queues.push([`BullBoard:${queue.name}`, queue]);
    expect(queues.length).toBeGreaterThanOrEqual(8);
    for (const [label, queue] of queues) {
      const connection = queue.opts.connection as { enableOfflineQueue?: boolean; maxRetriesPerRequest?: number };
      expect(connection, label).toMatchObject({ enableOfflineQueue: false, maxRetriesPerRequest: 1 });
      expect(queue.listenerCount('error'), label).toBeGreaterThanOrEqual(1);
    }
  });

  it('import and media enqueue reject quickly when Redis is unreachable', async () => {
    const importQueue = new ImportQueue(DEAD_ENV);
    const mediaQueue = new MediaQueue(DEAD_ENV);
    try {
      for (const run of [() => importQueue.enqueueValidate(randomUUID(), 1), () => mediaQueue.enqueueProcessing(randomUUID())]) {
        const started = Date.now();
        await expect(run()).rejects.toThrow();
        expect(Date.now() - started).toBeLessThan(FAIL_FAST_MS);
      }
    } finally {
      await Promise.allSettled([importQueue.onModuleDestroy(), mediaQueue.onModuleDestroy()]);
    }
  });

  it('createProducerQueue logs a warning on a dead port and addWithTimeout rejects quickly', async () => {
    const { logger, warnings } = captureLogger();
    const queue = createProducerQueue<{ n: number }>('p06-dead', DEAD_ENV, logger);
    try {
      const started = Date.now();
      await expect(addWithTimeout(queue, { name: 'noop', data: { n: 1 } })).rejects.toThrow();
      expect(Date.now() - started).toBeLessThan(FAIL_FAST_MS);
      expect(warnings.length).toBeGreaterThanOrEqual(1);
      expect(warnings[0]).toMatchObject({ msg: 'queue connection error', queue: 'p06-dead' });
    } finally {
      await queue.close().catch(() => undefined);
    }
  });

  it('against live Redis addWithTimeout adds the job with the given options and prefix', async () => {
    const { logger } = captureLogger();
    const name = `p06-live-${randomUUID()}`;
    const queue = createProducerQueue<{ n: number }>(name, { REDIS_URL: env.REDIS_URL, QUEUE_PREFIX: 'kamito-tt:test' }, logger);
    try {
      const job = await addWithTimeout(queue, { name: 'noop', data: { n: 7 }, opts: { jobId: 'p06-job', attempts: 3 } });
      expect(job.id).toBe('p06-job');
      expect(job.data).toEqual({ n: 7 });
      expect(job.opts.attempts).toBe(3);
      expect(job.prefix).toBe('kamito-tt:test');
      await job.remove();
    } finally {
      await queue.obliterate({ force: true }).catch(() => undefined);
      await queue.close();
    }
  });
});
