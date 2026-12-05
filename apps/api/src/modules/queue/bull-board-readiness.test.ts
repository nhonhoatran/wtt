import type { NextFunction, Request, Response } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BULL_BOARD_READY_WAIT_MS, createBullBoardReadiness } from './bull-board-readiness.js';

const run = (middleware: ReturnType<typeof createBullBoardReadiness>['middleware'], path: string) => {
  const res = { statusCode: 0, payload: undefined as unknown, status(code: number) { this.statusCode = code; return this; }, json(body: unknown) { this.payload = body; return this; } };
  const next = vi.fn();
  middleware({ path } as Request, res as unknown as Response, next as NextFunction);
  return { res, next };
};

describe('createBullBoardReadiness', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('calls next once every queue client is ready', async () => {
    const readiness = createBullBoardReadiness([{ waitUntilReady: () => Promise.resolve({} as never) }]);
    const { next, res } = run(readiness.middleware, '/api/queues');
    await vi.advanceTimersByTimeAsync(0);
    expect(next).toHaveBeenCalledTimes(1);
    expect(res.statusCode).toBe(0);
    expect(readiness.isReady()).toBe(true);
  });

  it('answers 503 QUEUES_UNAVAILABLE after the bound when a queue never becomes ready', async () => {
    const readiness = createBullBoardReadiness([{ waitUntilReady: () => Promise.resolve({} as never) }, { waitUntilReady: () => new Promise<never>(() => undefined) }]);
    const { next, res } = run(readiness.middleware, '/api/queues');
    await vi.advanceTimersByTimeAsync(BULL_BOARD_READY_WAIT_MS - 1);
    expect(res.statusCode).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(res.statusCode).toBe(503);
    expect(res.payload).toEqual({ error: { code: 'QUEUES_UNAVAILABLE', message: 'QUEUES_UNAVAILABLE' } });
    expect(next).not.toHaveBeenCalled();
    expect(readiness.isReady()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('answers 503 when a queue client fails, without leaking its message', async () => {
    const readiness = createBullBoardReadiness([{ waitUntilReady: () => Promise.reject(new Error('connect ECONNREFUSED 10.0.0.5:6379')) }]);
    const { res } = run(readiness.middleware, '/api/queues');
    await vi.advanceTimersByTimeAsync(0);
    expect(res.statusCode).toBe(503);
    expect(JSON.stringify(res.payload)).not.toContain('ECONNREFUSED');
  });

  it('recovers on the next request once Redis is back', async () => {
    let up = false;
    const readiness = createBullBoardReadiness([{ waitUntilReady: () => (up ? Promise.resolve({} as never) : Promise.reject(new Error('down'))) }]);
    run(readiness.middleware, '/api/queues');
    await vi.advanceTimersByTimeAsync(0);
    expect(readiness.isReady()).toBe(false);
    up = true;
    const { next } = run(readiness.middleware, '/api/queues');
    await vi.advanceTimersByTimeAsync(0);
    expect(next).toHaveBeenCalledTimes(1);
    expect(readiness.isReady()).toBe(true);
  });

  it.each(['/', '/static/app.js', '/api'])('passes %s straight through without waiting', (path) => {
    const waitUntilReady = vi.fn();
    const { next } = run(createBullBoardReadiness([{ waitUntilReady }]).middleware, path);
    expect(next).toHaveBeenCalledTimes(1);
    expect(waitUntilReady).not.toHaveBeenCalled();
  });
});
