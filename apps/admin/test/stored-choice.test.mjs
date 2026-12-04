import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { readStoredChoice, writeStoredChoice } from '../src/components/stored-choice.ts';

const install = (storage) => Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
const memory = () => {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) };
};
const blocked = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); }, removeItem: () => { throw new Error('denied'); } };
const isOpen = (value) => value === 'OPEN' || value === 'DONE';

afterEach(() => delete globalThis.localStorage);

test('a stored value is returned, an unknown key is undefined', () => {
  install(memory());
  writeStoredChoice('k', 'abc');
  assert.equal(readStoredChoice('k'), 'abc');
  assert.equal(readStoredChoice('other'), undefined);
});

test('a stored value the screen no longer offers is ignored', () => {
  install(memory());
  writeStoredChoice('status', 'GONE');
  assert.equal(readStoredChoice('status', isOpen), undefined);
  writeStoredChoice('status', 'DONE');
  assert.equal(readStoredChoice('status', isOpen), 'DONE');
});

test('writing an empty value forgets the key', () => {
  install(memory());
  writeStoredChoice('k', 'abc');
  writeStoredChoice('k', undefined);
  assert.equal(readStoredChoice('k'), undefined);
});

test('blocked storage neither throws nor remembers', () => {
  install(blocked);
  assert.doesNotThrow(() => writeStoredChoice('k', 'abc'));
  assert.equal(readStoredChoice('k'), undefined);
});
