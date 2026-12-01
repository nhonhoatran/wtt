import assert from 'node:assert/strict';
import { test } from 'node:test';
import { quickGame, shouldAdvance, splitPastedScore } from '../src/pages/results/game-quick-entry.ts';

const ELEVEN = { pointsPerGame: 11, winBy: 2 };
const TWENTY_ONE = { pointsPerGame: 21, winBy: 2 };

test('quickGame gives the winner the target, or two clear of a close loser', () => {
  assert.deepEqual(quickGame(ELEVEN, 1, 9), { a: '11', b: '9' });
  assert.deepEqual(quickGame(ELEVEN, 1, 10), { a: '12', b: '10' });
  assert.deepEqual(quickGame(ELEVEN, 1, 0), { a: '11', b: '0' });
  assert.deepEqual(quickGame(TWENTY_ONE, 1, 19), { a: '21', b: '19' });
  assert.deepEqual(quickGame(TWENTY_ONE, 1, 20), { a: '22', b: '20' });
});

test('quickGame puts the winner on the chosen side', () => {
  assert.deepEqual(quickGame(ELEVEN, 2, 9), { a: '9', b: '11' });
  assert.deepEqual(quickGame(ELEVEN, 2, 12), { a: '12', b: '14' });
});

test('shouldAdvance waits while a value can still grow into a legal score', () => {
  assert.equal(shouldAdvance('', 11), false);
  assert.equal(shouldAdvance('1', 11), false);
  assert.equal(shouldAdvance('2', 11), false);
  assert.equal(shouldAdvance('3', 11), true);
  assert.equal(shouldAdvance('9', 11), true);
});

test('shouldAdvance moves on at two digits', () => {
  assert.equal(shouldAdvance('11', 11), true);
  assert.equal(shouldAdvance('10', 11), true);
  assert.equal(shouldAdvance('21', 21), true);
});

test('shouldAdvance in a 21-point format waits longer on one digit', () => {
  assert.equal(shouldAdvance('3', 21), false);
  assert.equal(shouldAdvance('4', 21), true);
});

test('shouldAdvance ignores anything that is not digits', () => {
  assert.equal(shouldAdvance('a', 11), false);
  assert.equal(shouldAdvance('1a', 11), false);
});

test('shouldAdvance treats a lone 0 as done: nothing can follow it', () => {
  assert.equal(shouldAdvance('0', 11), true);
  assert.equal(shouldAdvance('0', 21), true);
});

test('splitPastedScore reads both sides of a pasted game', () => {
  assert.deepEqual(splitPastedScore('11-5'), { a: '11', b: '5' });
  assert.deepEqual(splitPastedScore(' 11 5 '), { a: '11', b: '5' });
  assert.deepEqual(splitPastedScore('9–11'), { a: '9', b: '11' });
  assert.deepEqual(splitPastedScore('12:10'), { a: '12', b: '10' });
});

test('splitPastedScore leaves a single number or other text to the cell', () => {
  assert.equal(splitPastedScore('11'), null);
  assert.equal(splitPastedScore('a-b'), null);
  assert.equal(splitPastedScore('1-2-3'), null);
  assert.equal(splitPastedScore(''), null);
});
