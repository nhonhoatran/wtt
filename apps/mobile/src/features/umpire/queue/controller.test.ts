import { afterEach, describe, expect, it } from 'vitest';
import { PointQueue } from './controller';
import { queueKey } from './storage';
import { setup, state } from './test-support';

const active: PointQueue[] = [];
afterEach(() => { for (const queue of active.splice(0)) queue.stop(); });
const make = () => { const test = setup(); active.push(test.queue); return test; };

describe('native point queue', () => {
  it('persists each point and attempted key before its request, then clears acknowledged points', async () => {
    const t = make();
    await t.queue.start();
    await t.queue.tap(1);
    const before = t.queue.getSnapshot();
    expect(before.view?.current?.score1).toBe(1);
    expect(before.pending).toBe(1);
    const send = t.transport.send;
    t.transport.send = async (items, signal) => {
      const saved = JSON.parse((await t.storage.getItem(queueKey(t.options.scope)))!);
      expect(saved.items).toEqual(items);
      expect(saved.sentKeys).toContain(items[0]!.clientKey);
      return send(items, signal);
    };
    await t.queue.flush();
    expect(t.queue.getSnapshot()).toMatchObject({ pending: 0, problem: null, server: { lastSeq: 1 } });
    expect(t.queue.getSnapshot().view?.current?.score1).toBe(1);
  });
  it('blocks taps and transport when local persistence fails', async () => {
    const t = make();
    await t.queue.start();
    t.storage.failWrites = true;
    expect(await t.queue.tap(1)).toBe(false);
    await t.queue.flush();
    expect(t.sends).toHaveLength(0);
    expect(t.queue.getSnapshot()).toMatchObject({ pending: 0, block: 'storage', problem: 'storage' });
    t.storage.failWrites = false;
    expect(await t.queue.reload()).toBe(true);
    expect(await t.queue.tap(1)).toBe(true);
  });
  it('keeps an offline queue across controller restart, separate from another account and origin', async () => {
    const t = make();
    await t.queue.start();
    await t.queue.tap(2);
    const key = t.queue.getSnapshot().queue[0]!.clientKey;
    t.queue.stop();
    const restored = new PointQueue(t.options);
    active.push(restored);
    await restored.start();
    expect(restored.getSnapshot().queue[0]!.clientKey).toBe(key);
    expect(restored.getSnapshot().view?.current?.score2).toBe(1);
    const other = new PointQueue({ ...t.options, scope: { ...t.options.scope, userId: 'other-user' } });
    active.push(other);
    await other.start();
    expect(other.getSnapshot().pending).toBe(0);
    const otherOrigin = new PointQueue({ ...t.options, scope: { ...t.options.scope, origin: 'https://other.test' } });
    active.push(otherOrigin);
    await otherOrigin.start();
    expect(otherOrigin.getSnapshot().pending).toBe(0);
    expect(t.sends).toHaveLength(0);
  });
  it('holds foreign sequence changes without rebasing or discarding pending operations', async () => {
    const t = make();
    await t.queue.start();
    await t.queue.tap(1);
    const original = [...t.queue.getSnapshot().queue];
    t.setServer(state({ lastSeq: 9, current: { gameNo: 1, score1: 5, score2: 4 } }));
    await t.queue.reload();
    expect(t.queue.getSnapshot()).toMatchObject({ block: 'conflict', pending: 1 });
    expect(t.queue.getSnapshot().queue).toEqual(original);
    expect(t.queue.getSnapshot().view?.current?.score1).toBe(5);
    await t.queue.flush();
    expect(t.sends).toHaveLength(0);
    expect(await t.queue.discard()).toBe(true);
    expect(t.queue.getSnapshot()).toMatchObject({ pending: 0, block: null });
  });
  it('holds a finished-match batch and sends original keys only after the finish is cancelled', async () => {
    const t = make();
    await t.queue.start();
    await t.queue.tap(1);
    const saved = [...t.queue.getSnapshot().queue];
    const send = t.transport.send;
    t.transport.send = async () => {
      throw { statusCode: 409, code: 'MATCH_FINISHED', state: state({ lockedAfterFinish: true, finishedAt: '2026-12-11T09:00:00Z' }) };
    };
    await t.queue.flush();
    expect(t.queue.getSnapshot()).toMatchObject({ block: 'finished', pending: 1, held: 1 });
    expect(await t.queue.tap(2)).toBe(false);
    t.transport.send = send;
    await t.queue.reload();
    expect(t.queue.getSnapshot().queue).toEqual(saved);
    await t.queue.flush();
    expect(t.queue.getSnapshot().pending).toBe(0);
    expect(t.sends[0]).toEqual(saved);
  });
  it('retains denied and invalid batches until explicit discard', async () => {
    for (const failure of [{ statusCode: 403, code: 'MATCH_NOT_ASSIGNED', block: 'denied' },
      { statusCode: 422, code: 'SCORE_INVALID', block: 'invalid' }]) {
      const t = make();
      await t.queue.start();
      await t.queue.tap(1);
      t.transport.send = async () => { throw failure; };
      await t.queue.flush();
      expect(t.queue.getSnapshot()).toMatchObject({ block: failure.block, pending: 1 });
      await t.queue.reload();
      if (failure.block === 'invalid') expect(t.queue.getSnapshot().block).toBe('invalid');
      expect(t.queue.getSnapshot().pending).toBe(1);
    }
  });
  it('only one active controller owns an origin/account/match', async () => {
    const t = make();
    await t.queue.start();
    const other = new PointQueue(t.options);
    active.push(other);
    await other.start();
    expect(other.getSnapshot()).toMatchObject({ block: 'owner', active: false });
    expect(await other.tap(1)).toBe(false);
    t.queue.stop();
    await other.start();
    expect(other.getSnapshot()).toMatchObject({ block: null, active: true });
  });
  it('supports local undo and validates game edits via the shared engine', async () => {
    const t = make();
    await t.queue.start();
    await t.queue.tap(1);
    expect(await t.queue.undo()).toBe(true);
    expect(t.queue.getSnapshot()).toMatchObject({ pending: 0, view: { current: { score1: 0, score2: 0 } } });
    expect(await t.queue.setGame(12, 0)).toBe(false);
    expect(await t.queue.setGame(9, 8)).toBe(true);
    expect(t.queue.getSnapshot()).toMatchObject({ pending: 1, view: { current: { score1: 9, score2: 8 } } });
  });
});
