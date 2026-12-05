import { withTimeout } from '@kamito/shared';
import type { Queue } from 'bullmq';
import type { NextFunction, Request, Response } from 'express';

/** Fixed: how long a dashboard API request waits for the queue clients before answering 503 (like PRODUCER_ENQUEUE_TIMEOUT_MS). */
export const BULL_BOARD_READY_WAIT_MS = 2_000;

export interface BullBoardReadiness {
  middleware: (req: Request, res: Response, next: NextFunction) => void;
  /** Outcome of the latest check; the bull-board error handler uses it to tell "Redis away" from a handler bug. */
  isReady: () => boolean;
}

/**
 * Express middleware for bull-board `/api/*` only (static assets and the HTML shell pass untouched).
 * Without it, a Redis that has been down since boot leaves every API request waiting for the client's `ready` forever.
 * Each request races its own bounded wait, so no rejected promise is shared between requests.
 */
export function createBullBoardReadiness(
  queues: readonly Pick<Queue, 'waitUntilReady'>[],
  waitMs = BULL_BOARD_READY_WAIT_MS,
): BullBoardReadiness {
  let ready = true;
  const middleware = (req: Request, res: Response, next: NextFunction): void => {
    if (!req.path.startsWith('/api/')) return next();
    withTimeout(Promise.all(queues.map((queue) => queue.waitUntilReady())), waitMs).then(
      () => {
        ready = true;
        next();
      },
      () => {
        ready = false;
        res.status(503).json({ error: { code: 'QUEUES_UNAVAILABLE', message: 'QUEUES_UNAVAILABLE' } });
      },
    );
  };
  return { middleware, isReady: () => ready };
}
