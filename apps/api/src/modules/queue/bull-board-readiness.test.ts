import type { NextFunction, Request, Response } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BULL_BOARD_READY_WAIT_MS, createBullBoardErrorHandler, createBullBoardReadiness } from './bull-board-readiness.js';

const run = (middleware: ReturnType<typeof createBullBoardReadiness>['middleware'], path: string) => {
  const res = { statusCode: 0, payload: undefined as unknown, status(code: number) { this.statusCode = code; return this; }, json(body: unknown) { this.payload = body; return this; } };
  const next = vi.fn();
  middleware({ path } as Request, res as unknown as Response, next as NextFunction);
  return { res, next };
};

const clientWith = (status: string) => ({ client: Promise.resolve({ status }) });
const readyQueue = (status = 'ready') => ({ waitUntilReady: () => Promise.resolve({} as never), backend: clientWith(status) });

describe('createBullBoardReadiness', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('calls next once every queue client is ready', async () => {
    const readiness = createBullBoardReadiness([readyQueue()]);
    const { next, res } = run(readiness.middleware, '/api/queues');
    await vi.advanceTimersByTimeAsync(0);
    expect(next).toHaveBeenCalledTimes(1);
    expect(res.statusCode).toBe(0);
    expect(readiness.isReady()).toBe(true);
  });

  it('answers 503 QUEUES_UNAVAILABLE after the bound when a queue never becomes ready', async () => {
    const readiness = createBullBoardReadiness([readyQueue(), { waitUntilReady: () => new Promise<never>(() => undefined), backend: clientWith('wait') }]);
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
    const readiness = createBullBoardReadiness([{ waitUntilReady: () => Promise.reject(new Error('connect ECONNREFUSED 10.0.0.5:6379')), backend: clientWith('end') }]);
    const { res } = run(readiness.middleware, '/api/queues');
    await vi.advanceTimersByTimeAsync(0);
    expect(res.statusCode).toBe(503);
    expect(JSON.stringify(res.payload)).not.toContain('ECONNREFUSED');
  });

  it('recovers on the next request once Redis is back', async () => {
    let up = false;
    const readiness = createBullBoardReadiness([{ waitUntilReady: () => (up ? Promise.resolve({} as never) : Promise.reject(new Error('down'))), backend: clientWith('ready') }]);
    run(readiness.middleware, '/api/queues');
    await vi.advanceTimersByTimeAsync(0);
    expect(readiness.isReady()).toBe(false);
    up = true;
    const { next } = run(readiness.middleware, '/api/queues');
    await vi.advanceTimersByTimeAsync(0);
    expect(next).toHaveBeenCalledTimes(1);
    expect(readiness.isReady()).toBe(true);
  });

  it('answers 503 when waitUntilReady resolved long ago but the client is reconnecting (outage after boot)', async () => {
    const readiness = createBullBoardReadiness([readyQueue(), readyQueue('reconnecting')]);
    const { next, res } = run(readiness.middleware, '/api/queues');
    await vi.advanceTimersByTimeAsync(0);
    expect(res.statusCode).toBe(503);
    expect(next).not.toHaveBeenCalled();
    expect(readiness.isReady()).toBe(false);
  });

  it('shares one in-flight check between concurrent requests', async () => {
    const waitUntilReady = vi.fn(() => new Promise<never>(() => undefined));
    const readiness = createBullBoardReadiness([{ waitUntilReady, backend: clientWith('wait') }]);
    for (let i = 0; i < 5; i += 1) run(readiness.middleware, '/api/queues');
    expect(waitUntilReady).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(BULL_BOARD_READY_WAIT_MS);
  });

  it('checks readiness for a case-variant API path too', async () => {
    const { res } = run(createBullBoardReadiness([readyQueue('reconnecting')]).middleware, '/API/queues');
    await vi.advanceTimersByTimeAsync(0);
    expect(res.statusCode).toBe(503);
  });

  it.each(['/', '/static/app.js', '/api'])('passes %s straight through without waiting', (path) => {
    const waitUntilReady = vi.fn();
    const { next } = run(createBullBoardReadiness([{ waitUntilReady, backend: clientWith('ready') }]).middleware, path);
    expect(next).toHaveBeenCalledTimes(1);
    expect(waitUntilReady).not.toHaveBeenCalled();
  });
});

describe('createBullBoardErrorHandler', () => {
  const raw = new Error('connect ECONNREFUSED 10.0.0.5:6379');
  const setup = (ready: boolean) => {
    let t = 1_000_000;
    const logger = { error: vi.fn() };
    const handler = createBullBoardErrorHandler(() => ready, logger, () => t);
    return { logger, handler, advance: (ms: number) => void (t += ms) };
  };

  it('answers 503 QUEUES_UNAVAILABLE while Redis is away, without the raw message', () => {
    const { handler } = setup(false);
    const out = handler(raw);
    expect(out).toEqual({ status: 503, body: { error: { code: 'QUEUES_UNAVAILABLE', message: 'QUEUES_UNAVAILABLE' } } });
    expect(JSON.stringify(out)).not.toContain('ECONNREFUSED');
  });

  it('answers 500 INTERNAL_ERROR when Redis is ready, without the raw message', () => {
    const out = setup(true).handler(raw);
    expect(out).toEqual({ status: 500, body: { error: { code: 'INTERNAL_ERROR', message: 'INTERNAL_ERROR' } } });
  });

  it('keeps bull-board 4xx (body parser) as 4xx and does not log them', () => {
    const { handler, logger } = setup(true);
    expect(handler(Object.assign(new Error('Unexpected token'), { statusCode: 400 })).status).toBe(400);
    expect(handler(Object.assign(new Error('too large'), { statusCode: 413 })).status).toBe(413);
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('logs once a minute per code with the suppressed count', () => {
    const { handler, logger, advance } = setup(false);
    handler(raw);
    handler(raw);
    handler(raw);
    expect(logger.error).toHaveBeenCalledTimes(1);
    advance(60_000);
    handler(raw);
    expect(logger.error).toHaveBeenCalledTimes(2);
    expect(logger.error.mock.calls[1]?.[0]).toMatchObject({ code: 'QUEUES_UNAVAILABLE', suppressed: 2 });
    expect(JSON.stringify(logger.error.mock.calls)).not.toContain('10.0.0.5');
  });
});
