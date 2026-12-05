import type { Logger } from '@nestjs/common';
import { safeErrorSummary, withTimeout } from '@kamito/shared';
import { Queue, type JobsOptions } from 'bullmq';
import type { ApiEnv } from '../../common/config/env-schema.js';
import { createReportThrottle, type ReportThrottle } from '../../common/filters/error-report-throttle.js';

/** Fixed: internal reliability knob. Callers have already committed, so a dead Redis must fail fast instead of hanging a request. */
export const PRODUCER_ENQUEUE_TIMEOUT_MS = 2_000;

/** ioredis emits one error per reconnect attempt: log it at most once a minute per queue name and logger (so ImportQueue, MediaQueue and the dashboard do not hide each other), with the count held back. */
const connectionLogThrottles = new WeakMap<Logger, Map<string, ReportThrottle>>();
function connectionLogThrottle(logger: Logger, name: string): ReportThrottle {
  let byName = connectionLogThrottles.get(logger);
  if (!byName) connectionLogThrottles.set(logger, (byName = new Map()));
  let throttle = byName.get(name);
  if (!throttle) byName.set(name, (throttle = createReportThrottle({ codes: [name] })));
  return throttle;
}

/**
 * Every API-side producer queue: no offline buffering and one retry, so a Redis outage rejects quickly,
 * plus an error listener so ioredis never falls back to an unhandled `console.error`.
 */
export function createProducerQueue<D = unknown>(
  name: string,
  env: Pick<ApiEnv, 'REDIS_URL' | 'QUEUE_PREFIX'>,
  logger: Logger,
): Queue<D> {
  const queue = new Queue<D>(name, {
    connection: { url: env.REDIS_URL, enableOfflineQueue: false, maxRetriesPerRequest: 1 },
    prefix: env.QUEUE_PREFIX,
  });
  const throttle = connectionLogThrottle(logger, name);
  queue.on('error', (error) => {
    if (!throttle.shouldReport(name)) return;
    const suppressed = throttle.suppressedSince(name);
    logger.warn({ msg: 'queue connection error', queue: name, ...(suppressed > 0 && { suppressed }), err: safeErrorSummary(error) });
  });
  return queue;
}

/** BullMQ's `add` is generic over the job name; the producers pass plain strings. */
export const addWithTimeout = <D>(
  queue: Queue<D>,
  job: { name: string; data: D; opts?: JobsOptions },
  ms = PRODUCER_ENQUEUE_TIMEOUT_MS,
) => withTimeout(queue.add(job.name as never, job.data as never, job.opts), ms);
