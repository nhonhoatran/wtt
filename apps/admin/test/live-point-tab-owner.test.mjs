import assert from 'node:assert/strict';
import { test } from 'node:test';
import { encodeHeartbeat, heartbeatKey, heartbeatOwner, lockName, OWNER_STALE_MS } from '../src/pages/umpire/live-point-tab-owner.ts';

test('names are per match', () => {
  assert.equal(lockName('m1'), 'live-point:m1');
  assert.equal(heartbeatKey('m1'), 'kamito.admin.umpire.owner.m1');
  assert.notEqual(lockName('m1'), lockName('m2'));
});

test('a match nobody holds is free; my own beat is mine; another tab\'s fresh beat blocks me', () => {
  assert.equal(heartbeatOwner(null, 'a', 1000), 'free');
  assert.equal(heartbeatOwner(encodeHeartbeat('a', 1000), 'a', 2000), 'mine');
  assert.equal(heartbeatOwner(encodeHeartbeat('b', 1000), 'a', 2000), 'other');
});

test('a stale or garbled beat means the owner is gone', () => {
  assert.equal(heartbeatOwner(encodeHeartbeat('b', 0), 'a', OWNER_STALE_MS), 'other');
  assert.equal(heartbeatOwner(encodeHeartbeat('b', 0), 'a', OWNER_STALE_MS + 1), 'free');
  for (const raw of ['not json', 'null', '{"tab":1,"at":2}', '{"tab":"b"}']) assert.equal(heartbeatOwner(raw, 'a', 10), 'free', raw);
});
