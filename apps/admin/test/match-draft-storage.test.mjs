import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clearAllStoredDrafts, clearStoredDraft, DRAFT_MAX_AGE_MS, draftKey, readStoredDraft, sweepExpiredDrafts, writeStoredDraft } from '../src/pages/results/match-draft-storage.ts';

const memory = () => {
  const map = new Map();
  return { map, get length() { return map.size; }, key: (i) => [...map.keys()][i] ?? null, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) };
};
const games = [{ a: '11', b: '5' }, { a: '', b: '' }];

test('a stored draft comes back with its version and games', () => {
  const storage = memory();
  writeStoredDraft(storage, 'm1', 7, games, 1000);
  assert.equal(draftKey('m1'), 'kamito.admin.results.draft.m1');
  assert.deepEqual(readStoredDraft(storage, 'm1', 2000), { version: 7, games, savedAt: 1000 });
  assert.equal(readStoredDraft(storage, 'other', 2000), null);
});

test('a draft older than 24 hours is dropped and removed', () => {
  const storage = memory();
  writeStoredDraft(storage, 'm1', 7, games, 0);
  assert.notEqual(readStoredDraft(storage, 'm1', DRAFT_MAX_AGE_MS), null);
  assert.equal(readStoredDraft(storage, 'm1', DRAFT_MAX_AGE_MS + 1), null);
  assert.equal(storage.map.size, 0);
});

test('malformed entries read as none and are removed', () => {
  for (const raw of ['not json', '{"version":"7","games":[],"savedAt":1}', '{"version":7,"games":[{"a":1,"b":2}],"savedAt":1}', 'null']) {
    const storage = memory();
    storage.map.set(draftKey('m1'), raw);
    assert.equal(readStoredDraft(storage, 'm1', 2), null, raw);
    assert.equal(storage.map.size, 0, raw);
  }
});

test('clear removes the entry', () => {
  const storage = memory();
  writeStoredDraft(storage, 'm1', 1, games);
  clearStoredDraft(storage, 'm1');
  assert.equal(readStoredDraft(storage, 'm1'), null);
});

test('blocked storage never throws and keeps nothing', () => {
  const deny = () => {
    throw new Error('denied');
  };
  const blocked = { getItem: deny, setItem: deny, removeItem: deny };
  assert.doesNotThrow(() => writeStoredDraft(blocked, 'm1', 1, games));
  assert.equal(readStoredDraft(blocked, 'm1'), null);
  assert.doesNotThrow(() => clearStoredDraft(blocked, 'm1'));
  assert.equal(readStoredDraft(null, 'm1'), null);
});

test('sign-out clears every stored draft and nothing else', () => {
  const storage = memory();
  writeStoredDraft(storage, 'm1', 1, games);
  writeStoredDraft(storage, 'm2', 2, games);
  storage.setItem('kamito.admin.results.eventId', 'e1');
  clearAllStoredDrafts(storage);
  assert.deepEqual([...storage.map.keys()], ['kamito.admin.results.eventId']);
});

test('the sweep drops expired and unreadable drafts and keeps fresh ones', () => {
  const storage = memory();
  writeStoredDraft(storage, 'old', 1, games, 0);
  writeStoredDraft(storage, 'new', 1, games, DRAFT_MAX_AGE_MS);
  storage.setItem(draftKey('bad'), 'oops');
  storage.setItem('other', 'x');
  sweepExpiredDrafts(storage, DRAFT_MAX_AGE_MS + 5);
  assert.deepEqual([...storage.map.keys()].sort(), [draftKey('new'), 'other'].sort());
  assert.doesNotThrow(() => sweepExpiredDrafts(null));
});
