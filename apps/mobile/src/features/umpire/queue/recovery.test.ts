import { afterEach, describe, expect, it, vi } from 'vitest';
import { PointQueue } from './controller';
import { queueKey } from './storage';
import { deferred, setup, state } from './test-support';
import type { QueuedPoint, QueueOptions, QueueRecord } from './types';

const active: PointQueue[] = [];
afterEach(() => { for (const queue of active.splice(0)) queue.stop(); vi.useRealTimers(); });
const make = (change: Partial<QueueOptions> = {}) => {
  const test = setup(change);
  active.push(test.queue);
  return test;
};

describe('point queue delivery recovery', () => {
  it('reconciles recent keys after a lost ACK instead of scoring a committed point twice', async () => {
    vi.useFakeTimers();
    const t = make();
    await t.queue.start();
    await t.queue.tap(1);
    const send = t.transport.send;
    t.transport.send = async (items, signal) => {
      await send(items, signal);
      throw { statusCode: 0, code: 'NETWORK' };
    };
    await t.queue.flush();
    expect(t.queue.getSnapshot()).toMatchObject({ pending: 1, problem: 'network' });
    expect(t.sends).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(t.queue.getSnapshot()).toMatchObject({ pending: 0, server: { lastSeq: 1 } });
    expect(t.queue.getSnapshot().view?.current?.score1).toBe(1);
    expect(t.sends).toHaveLength(1);
    expect(t.reads).toHaveLength(2);
  });

  it('reuses the original key and sequence when a request never committed', async () => {
    vi.useFakeTimers();
    const t = make();
    await t.queue.start();
    await t.queue.tap(2);
    const original = [...t.queue.getSnapshot().queue];
    const attempts: QueuedPoint[][] = [];
    const send = t.transport.send;
    t.transport.send = async (items, signal) => {
      attempts.push([...items]);
      if (attempts.length === 1) throw { statusCode: 0, code: 'NETWORK' };
      return send(items, signal);
    };
    await t.queue.flush();
    await vi.advanceTimersByTimeAsync(1000);
    expect(attempts).toEqual([original, original]);
    expect(t.queue.getSnapshot()).toMatchObject({ pending: 0, view: { current: { score1: 0, score2: 1 } } });
  });

  it('preserves taps saved during an in-flight ACK and delivers them as the next batch', async () => {
    const t = make();
    await t.queue.start();
    await t.queue.tap(1);
    const response = deferred<ReturnType<typeof state>>();
    const arrived = deferred<ReturnType<typeof state>>();
    const send = t.transport.send;
    let calls = 0;
    t.transport.send = async (items, signal) => {
      const value = await send(items, signal);
      if (++calls === 1) { arrived.resolve(value); return response.promise; }
      return value;
    };
    const flushing = t.queue.flush();
    const firstState = await arrived.promise;
    expect(await t.queue.tap(2)).toBe(true);
    const pending = [...t.queue.getSnapshot().queue];
    expect(pending.map((item) => item.expectedSeq)).toEqual([0, 1]);
    response.resolve(firstState);
    await flushing;
    expect(t.sends).toEqual([[pending[0]], [pending[1]]]);
    expect(t.queue.getSnapshot()).toMatchObject({ pending: 0, view: { current: { score1: 1, score2: 1 } } });
  });

  it('keeps a committed point durable when persisting its ACK fails, then reconciles without resending', async () => {
    const t = make();
    await t.queue.start();
    await t.queue.tap(1);
    const original = [...t.queue.getSnapshot().queue];
    const send = t.transport.send;
    t.transport.send = async (items, signal) => {
      const value = await send(items, signal);
      t.storage.failWrites = true;
      return value;
    };
    await t.queue.flush();
    expect(t.queue.getSnapshot()).toMatchObject({ pending: 1, block: 'storage' });
    const persisted = JSON.parse((await t.storage.getItem(queueKey(t.options.scope)))!) as QueueRecord;
    expect(persisted.items).toEqual(original);
    t.storage.failWrites = false;
    expect(await t.queue.reload()).toBe(true);
    expect(t.queue.getSnapshot().pending).toBe(0);
    expect(t.sends).toHaveLength(1);
  });

  it('honors Retry-After despite foreground polling and automatic flush requests', async () => {
    vi.useFakeTimers();
    const t = make({ autoFlush: true, pollMs: 1000 });
    await t.queue.start();
    const send = t.transport.send;
    let calls = 0;
    t.transport.send = async (items, signal) => {
      if (++calls === 1) throw { statusCode: 429, code: 'TOO_MANY_REQUESTS', retryAfterSeconds: 7 };
      return send(items, signal);
    };
    await t.queue.tap(1);
    await t.queue.flush();
    expect(calls).toBe(1);
    await vi.advanceTimersByTimeAsync(6999);
    expect(calls).toBe(1);
    expect(t.queue.getSnapshot().pending).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toBe(2);
    expect(t.queue.getSnapshot().pending).toBe(0);
  });
});
