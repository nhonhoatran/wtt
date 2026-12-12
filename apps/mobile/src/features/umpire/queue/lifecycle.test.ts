import { afterEach, describe, expect, it } from 'vitest';
import { PointQueue } from './controller';
import { emptyRecord, queueKey } from './storage';
import { deferred, point, setup, state } from './test-support';
import type { QueueOptions, QueueRecord } from './types';

const active: PointQueue[] = [];
afterEach(() => { for (const queue of active.splice(0)) queue.stop(); });
const make = (change: Partial<QueueOptions> = {}) => {
  const test = setup(change);
  active.push(test.queue);
  return test;
};
const replace = (options: QueueOptions) => {
  const queue = new PointQueue(options);
  active.push(queue);
  return queue;
};

describe('point queue lifecycle and persistence ownership', () => {
  it('waits for an outgoing controller durable tap before hydrating its replacement', async () => {
    const t = make();
    await t.queue.start();
    const writing = deferred<void>();
    const release = deferred<void>();
    const write = t.storage.setItem.bind(t.storage);
    t.storage.setItem = async (key, value) => {
      if ((JSON.parse(value) as QueueRecord).items.length === 1) {
        writing.resolve();
        await release.promise;
      }
      await write(key, value);
    };
    const tap = t.queue.tap(1);
    await writing.promise;
    t.queue.stop();
    const next = replace(t.options);
    const starting = next.start();
    // A new controller can run while native storage is still committing the old tap.
    await new Promise((resolve) => setTimeout(resolve, 0));
    release.resolve();
    expect(await tap).toBe(true);
    await starting;
    expect(next.getSnapshot()).toMatchObject({ pending: 1, view: { current: { score1: 1, score2: 0 } } });
    const saved = JSON.parse((await t.storage.getItem(queueKey(t.options.scope)))!) as QueueRecord;
    expect(saved.items).toEqual(next.getSnapshot().queue);
  });

  it('rehydrates a resumed instance after another screen changed the durable queue', async () => {
    const t = make();
    await t.queue.start();
    await t.queue.tap(1);
    t.queue.stop();
    const next = replace(t.options);
    await next.start();
    await next.discard();
    await next.tap(2);
    const replacementItems = [...next.getSnapshot().queue];
    next.stop();
    await t.queue.start();
    expect(t.queue.getSnapshot().queue).toEqual(replacementItems);
    expect(t.queue.getSnapshot().view?.current).toEqual({ gameNo: 1, score1: 0, score2: 1 });
  });

  it('retries a transient storage read without discarding the existing unsent point', async () => {
    const t = make();
    const record = { ...emptyRecord(), base: state(), items: [point(0, 2)] };
    const key = queueKey(t.options.scope);
    await t.storage.setItem(key, JSON.stringify(record));
    const read = t.storage.getItem.bind(t.storage);
    let unavailable = true;
    t.storage.getItem = async (value) => {
      if (unavailable) throw new Error('storage temporarily unavailable');
      return read(value);
    };
    await t.queue.start();
    expect(t.queue.getSnapshot().block).toBe('storage');
    expect(await read(key)).toBe(JSON.stringify(record));
    unavailable = false;
    expect(await t.queue.reload()).toBe(true);
    expect(t.queue.getSnapshot().queue).toEqual(record.items);
    expect(t.queue.getSnapshot().view?.current?.score2).toBe(1);
  });

  it('aborts on blur and reconciles an ignored late ACK on the next foreground start', async () => {
    const t = make();
    await t.queue.start();
    await t.queue.tap(1);
    const completed = deferred<ReturnType<typeof state>>();
    const arrived = deferred<void>();
    const send = t.transport.send;
    let sendingSignal: AbortSignal | undefined;
    t.transport.send = async (items, signal) => {
      sendingSignal = signal;
      await send(items, signal);
      arrived.resolve();
      return completed.promise;
    };
    const flushing = t.queue.flush();
    await arrived.promise;
    t.queue.stop();
    expect(sendingSignal?.aborted).toBe(true);
    expect(t.queue.getSnapshot()).toMatchObject({ active: false, pending: 1, sending: false });
    completed.resolve(t.getServer());
    await flushing;
    expect(t.queue.getSnapshot().pending).toBe(1);
    await t.queue.start();
    expect(t.queue.getSnapshot()).toMatchObject({ pending: 0, server: { lastSeq: 1 } });
    expect(t.sends).toHaveLength(1);
  });

  it('blocks an old account immediately and never sends its queue with the new account', async () => {
    let current = true;
    const t = make({ isCurrent: () => current });
    await t.queue.start();
    await t.queue.tap(1);
    const before = [...t.queue.getSnapshot().queue];
    current = false;
    await t.queue.flush();
    expect(t.queue.getSnapshot()).toMatchObject({ active: false, block: 'session', pending: 1 });
    expect(await t.queue.tap(2)).toBe(false);
    expect(t.sends).toHaveLength(0);
    const other = replace({ ...t.options, isCurrent: () => true,
      scope: { ...t.options.scope, userId: 'other-user' } });
    await other.start();
    await other.flush();
    expect(other.getSnapshot().pending).toBe(0);
    const persisted = JSON.parse((await t.storage.getItem(queueKey(t.options.scope)))!) as QueueRecord;
    expect(persisted.items).toEqual(before);
    expect(t.sends).toHaveLength(0);
  });

  it('keeps unassigned operations paused after access returns until explicit discard', async () => {
    const t = make();
    await t.queue.start();
    await t.queue.tap(1);
    t.transport.send = async () => { throw { statusCode: 403, code: 'MATCH_NOT_ASSIGNED' }; };
    await t.queue.flush();
    const original = [...t.queue.getSnapshot().queue];
    await t.queue.reload();
    expect(t.queue.getSnapshot()).toMatchObject({ pending: 1, block: 'denied' });
    expect(t.queue.getSnapshot().queue).toEqual(original);
    expect(await t.queue.tap(2)).toBe(false);
    expect(await t.queue.discard()).toBe(true);
    expect(t.queue.getSnapshot()).toMatchObject({ pending: 0, block: null });
  });
});
