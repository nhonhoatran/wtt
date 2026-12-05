import { EventEmitter } from 'node:events';
import type { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('bullmq', () => ({ Queue: class FakeQueue extends EventEmitter {} }));

const { createProducerQueue } = await import('./producer-queue.js');

const ENV = { REDIS_URL: 'redis://127.0.0.1:1', QUEUE_PREFIX: 'kamito-tt:test' };
const fakeLogger = () => ({ warn: vi.fn() });
const asLogger = (logger: ReturnType<typeof fakeLogger>) => logger as unknown as Logger;
const fail = (queue: unknown, times: number) => {
  for (let i = 0; i < times; i += 1) (queue as EventEmitter).emit('error', new Error('connect ECONNREFUSED'));
};

describe('createProducerQueue connection log throttle', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('logs the first error, holds the rest for a minute, then logs with the suppressed count', () => {
    const logger = fakeLogger();
    const queue = createProducerQueue('import', ENV, asLogger(logger));
    fail(queue, 4);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn.mock.calls[0]?.[0]).toMatchObject({ msg: 'queue connection error', queue: 'import' });
    expect(logger.warn.mock.calls[0]?.[0]).not.toHaveProperty('suppressed');
    vi.setSystemTime(Date.now() + 60_000);
    fail(queue, 1);
    expect(logger.warn).toHaveBeenCalledTimes(2);
    expect(logger.warn.mock.calls[1]?.[0]).toMatchObject({ suppressed: 3 });
  });

  it('keeps queue names independent', () => {
    const logger = fakeLogger();
    fail(createProducerQueue('import', ENV, asLogger(logger)), 2);
    fail(createProducerQueue('media', ENV, asLogger(logger)), 2);
    expect(logger.warn.mock.calls.map(([line]) => (line as { queue: string }).queue)).toEqual(['import', 'media']);
  });

  it('does not let one logger context hide another for the same queue name', () => {
    const importLogger = fakeLogger();
    const boardLogger = fakeLogger();
    fail(createProducerQueue('import', ENV, asLogger(importLogger)), 2);
    fail(createProducerQueue('import', ENV, asLogger(boardLogger)), 2);
    expect(importLogger.warn).toHaveBeenCalledTimes(1);
    expect(boardLogger.warn).toHaveBeenCalledTimes(1);
  });
});
