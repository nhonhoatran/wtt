import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reconcilePick } from '../src/pages/event-hub/schedule-pick.ts';

const match = (patch = {}) => ({ id: 'm1', matchNo: 1, status: 'SCHEDULED', sessionId: 's1', tableId: 't1', orderInSession: 1, scheduleVersion: 3, conflicts: [], ...patch });

test('no selection stays empty', () => {
  assert.deepEqual(reconcilePick(null, [match()]), { picked: null, dropped: null });
});

test('an unchanged refresh keeps the very same pick object', () => {
  const picked = match();
  assert.equal(reconcilePick(picked, [match()]).picked, picked);
});

test('a refresh that recomputed conflicts or the version keeps the pick but with the fresh copy', () => {
  const picked = match();
  const conflict = { kind: 'TABLE_OVERLAP', withMatchId: 'm2', withMatchNo: 2, tableId: 't1' };
  const fresh = match({ scheduleVersion: 4, conflicts: [conflict] });
  const result = reconcilePick(picked, [match({ id: 'm9' }), fresh]);
  assert.equal(result.picked, fresh);
  assert.equal(result.dropped, null);
});

test('a pick that moved to another slot follows it', () => {
  const fresh = match({ tableId: 't2', orderInSession: 2, scheduleVersion: 4 });
  assert.equal(reconcilePick(match(), [fresh]).picked, fresh);
});

test('a pick that is not in the refreshed grid (still unscheduled) is left alone', () => {
  const picked = match({ sessionId: null, tableId: null, orderInSession: null });
  assert.equal(reconcilePick(picked, [match({ id: 'other' })]).picked, picked);
});

test('a match that started meanwhile ends the selection and says which match', () => {
  const live = match({ status: 'LIVE' });
  assert.deepEqual(reconcilePick(match(), [live]), { picked: null, dropped: live });
});
