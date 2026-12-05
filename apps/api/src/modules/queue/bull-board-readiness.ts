import { safeErrorSummary, withTimeout } from '@kamito/shared';
import type { Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import type { NextFunction, Request, Response } from 'express';
import { createReportThrottle } from '../../common/filters/error-report-throttle.js';

/** Fixed: how long a dashboard API request waits for the queue clients before answering 503 (like PRODUCER_ENQUEUE_TIMEOUT_MS). */
export const BULL_BOARD_READY_WAIT_MS = 2_000;

export interface BullBoardReadiness {
  middleware: (req: Request, res: Response, next: NextFunction) => void;
  /** Outcome of the latest check; the bull-board error handler uses it to tell "Redis away" from a handler bug. */
  isReady: () => boolean;
}

type ReadinessQueue = Pick<Queue, 'waitUntilReady' | 'getBackend'>;

/**
 * Live connection state of one queue: its ioredis client (`getBackend().client`, public in BullMQ 6, as bull-board uses it).
 * If the backend or client cannot be read, report ready so the first-connection check alone decides, never a permanent 503.
 */
async function clientIsReady(queue: ReadinessQueue): Promise<boolean> {
  try {
    const client = await queue.getBackend().client;
    return client.status === undefined || client.status === 'ready';
  } catch {
    return true;
  }
}

/**
 * Express middleware for bull-board `/api/*` only (static assets and the HTML shell pass untouched).
 * `waitUntilReady()` only covers the first connection (BullMQ's initializing promise stays resolved afterwards),
 * so the live client status is checked too: an outage after boot answers 503 as well, not a handler failure.
 * Requests share one in-flight check, so a boot-time outage does not pile up waiters per request.
 */
export function createBullBoardReadiness(queues: readonly ReadinessQueue[], waitMs = BULL_BOARD_READY_WAIT_MS): BullBoardReadiness {
  let ready = true;
  let inflight: Promise<boolean> | undefined;
  const check = (): Promise<boolean> => {
    inflight ??= Promise.all(
      queues.map(async (queue) => {
        await queue.waitUntilReady();
        return clientIsReady(queue);
      }),
    )
      .then((states) => states.every(Boolean))
      .finally(() => {
        inflight = undefined;
      });
    return inflight;
  };
  const middleware = (req: Request, res: Response, next: NextFunction): void => {
    if (!req.path.toLowerCase().startsWith('/api/')) return next();
    withTimeout(check(), waitMs).then(
      (allReady) => {
        ready = allReady;
        if (allReady) return next();
        res.status(503).json({ error: { code: 'QUEUES_UNAVAILABLE', message: 'QUEUES_UNAVAILABLE' } });
      },
      () => {
        ready = false;
        res.status(503).json({ error: { code: 'QUEUES_UNAVAILABLE', message: 'QUEUES_UNAVAILABLE' } });
      },
    );
  };
  return { middleware, isReady: () => ready };
}

/**
 * bull-board's error handler: its own 4xx (bad JSON, oversize body) stay 4xx; a 5xx answers 503 while Redis is away,
 * else 500. The browser never gets the driver message, and the log is written at most once a minute per code.
 */
export function createBullBoardErrorHandler(isReady: () => boolean, logger: Pick<Logger, 'error'>, now?: () => number) {
  const throttle = createReportThrottle({ codes: ['QUEUES_UNAVAILABLE', 'INTERNAL_ERROR'], now });
  return (error: Error): { status: number; body: { error: { code: string; message: string } } } => {
    const statusCode = (error as { statusCode?: unknown }).statusCode;
    if (typeof statusCode === 'number' && statusCode >= 400 && statusCode < 500) {
      return { status: statusCode, body: { error: { code: 'BAD_REQUEST', message: 'BAD_REQUEST' } } };
    }
    const code = isReady() ? 'INTERNAL_ERROR' : 'QUEUES_UNAVAILABLE';
    if (throttle.shouldReport(code)) {
      const suppressed = throttle.suppressedSince(code);
      logger.error({ msg: 'queue dashboard handler failed', code, ...(suppressed > 0 && { suppressed }), err: safeErrorSummary(error) });
    }
    return { status: code === 'INTERNAL_ERROR' ? 500 : 503, body: { error: { code, message: code } } };
  };
}
