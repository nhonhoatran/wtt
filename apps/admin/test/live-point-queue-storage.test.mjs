import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appendItem, clearQueue, dropSent, loadQueue, newClientKey, QUEUE_MAX_AGE_MS, QUEUE_MAX_ITEMS, queueKey, readSwapped, saveQueue, writeSwapped } from '../src/pages/umpire/live-point-queue-storage.ts';

const memory = () => {
  const map = new Map();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) };
};
const item = (n, over = {}) => ({ clientKey: `k${n}`, expectedSeq: n, gameNo: 1, action: 'POINT', side: 1, ...over });

test('a saved queue comes back in order under the per-match key', () => {
  const storage = memory();
  saveQueue(storage, 'm1', [item(1), item(2)], 1000);
  assert.equal(queueKey('m1'), 'kamito.admin.umpire.queue.m1');
  assert.deepEqual(loadQueue(storage, 'm1', 2000), [item(1), item(2)]);
  assert.deepEqual(loadQueue(storage, 'other', 2000), []);
});

test('an empty queue removes the stored entry', () => {
  const storage = memory();
  saveQueue(storage, 'm1', [item(1)], 1000);
  saveQueue(storage, 'm1', [], 1500);
  assert.equal(storage.map.size, 0);
});

test('append keeps order, refuses a duplicate clientKey and caps the length', () => {
  assert.deepEqual(appendItem([item(1)], item(2)), [item(1), item(2)]);
  assert.deepEqual(appendItem([item(1)], item(1)), [item(1)]);
  const full = Array.from({ length: QUEUE_MAX_ITEMS }, (_, i) => item(i));
  assert.equal(appendItem(full, item(999)), full);
});

test('dropSent removes the sent items by key only', () => {
  assert.deepEqual(dropSent([item(1), item(2), item(3)], [item(1), item(2)]), [item(3)]);
  assert.deepEqual(dropSent([item(1)], [item(1), item(9)]), []);
  assert.deepEqual(dropSent([item(1)], []), [item(1)]);
  // Queue pruned to [b] by a read while batch [a, b] was in flight, then tap c added: c must survive.
  assert.deepEqual(dropSent([item(2), item(3)], [item(1), item(2)]), [item(3)]);
});

test('a queue older than 24 hours is dropped and removed', () => {
  const storage = memory();
  saveQueue(storage, 'm1', [item(1)], 0);
  assert.equal(loadQueue(storage, 'm1', QUEUE_MAX_AGE_MS).length, 1);
  assert.deepEqual(loadQueue(storage, 'm1', QUEUE_MAX_AGE_MS + 1), []);
  assert.equal(storage.map.size, 0);
});

test('corrupt entries read as an empty queue and are removed', () => {
  const bad = ['not json', 'null', '{"items":"x","savedAt":1}', '{"items":[{"clientKey":1}],"savedAt":1}', '{"items":[{"clientKey":"a","expectedSeq":1,"gameNo":1,"action":"DROP"}],"savedAt":1}', '{"items":[],"savedAt":"x"}'];
  for (const raw of bad) {
    const storage = memory();
    storage.map.set(queueKey('m1'), raw);
    assert.deepEqual(loadQueue(storage, 'm1', 10), [], raw);
    assert.equal(storage.map.size, 0, raw);
  }
});

test('blocked storage never throws', () => {
  const blocked = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('full'); }, removeItem: () => { throw new Error('denied'); } };
  assert.deepEqual(loadQueue(blocked, 'm1', 1), []);
  assert.doesNotThrow(() => saveQueue(blocked, 'm1', [item(1)], 1));
  assert.doesNotThrow(() => clearQueue(blocked, 'm1'));
  assert.equal(readSwapped(blocked, 'm1'), false);
  assert.doesNotThrow(() => writeSwapped(blocked, 'm1', true));
  assert.deepEqual(loadQueue(null, 'm1', 1), []);
});

test('swap side is remembered per match', () => {
  const storage = memory();
  writeSwapped(storage, 'm1', true);
  assert.equal(readSwapped(storage, 'm1'), true);
  assert.equal(readSwapped(storage, 'm2'), false);
  writeSwapped(storage, 'm1', false);
  assert.equal(readSwapped(storage, 'm1'), false);
});

test('client keys are uuid-shaped and unique', () => {
  const a = newClientKey();
  assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.notEqual(a, newClientKey());
});
