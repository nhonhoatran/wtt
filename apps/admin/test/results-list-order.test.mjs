import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RESULTS_REFRESH_MS, resultsSort } from '../src/pages/results/results-list-order.ts';

test('a session and a table are read in the table turn order', () => {
  assert.equal(resultsSort('s1', 't1'), 'orderInSession:asc');
});

test('a session alone or a table alone is read in time order', () => {
  assert.equal(resultsSort('s1'), 'scheduledAt:asc');
  assert.equal(resultsSort(undefined, 't1'), 'scheduledAt:asc');
});

test('without a session or table the list keeps match-number order', () => {
  assert.equal(resultsSort(), 'matchNo:asc');
  assert.equal(resultsSort(undefined, undefined), 'matchNo:asc');
});

test('lists refresh every 15 seconds', () => {
  assert.equal(RESULTS_REFRESH_MS, 15_000);
});
