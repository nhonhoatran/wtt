import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDay, sessionByTime } from '../src/pages/event-hub/schedule-day-pick.ts';

const sessions = [
  { id: 'am', startTime: '08:00', endTime: '12:00' },
  { id: 'pm', startTime: '13:30', endTime: null },
];

test('default day is today while ongoing and present, else the first day', () => {
  assert.equal(defaultDay(['a', 'b'], true, 'b'), 'b');
  assert.equal(defaultDay(['a', 'b'], false, 'b'), 'a');
  assert.equal(defaultDay(['a', 'b'], true, 'z'), 'a');
  assert.equal(defaultDay([], true, 'z'), undefined);
});

test('the board picks the running session, else the next one, else the last', () => {
  assert.equal(sessionByTime(sessions, '09:15').id, 'am');
  assert.equal(sessionByTime(sessions, '12:30').id, 'pm');
  assert.equal(sessionByTime(sessions, '07:00').id, 'am');
  assert.equal(sessionByTime(sessions, '15:00').id, 'pm');
  assert.equal(sessionByTime([], '15:00'), undefined);
});
