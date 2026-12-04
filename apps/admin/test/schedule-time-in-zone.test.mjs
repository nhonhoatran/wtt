import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchTimeText, todayText } from '../src/pages/dashboard/pending-match-status.ts';
import { timeInZone, todayInZone } from '../src/pages/event-hub/schedule-types.ts';

test('todayInZone is the calendar date of the event zone, not the browser zone', () => {
  assert.equal(todayInZone('Asia/Ho_Chi_Minh', new Date('2026-12-04T16:59:59Z')), '2026-12-04');
  assert.equal(todayInZone('Asia/Ho_Chi_Minh', new Date('2026-12-04T17:00:00Z')), '2026-12-05');
  assert.equal(todayInZone('UTC', new Date('2026-12-04T23:59:59Z')), '2026-12-04');
});

test('todayInZone follows a daylight-saving boundary', () => {
  assert.equal(todayInZone('America/New_York', new Date('2026-03-08T04:59:59Z')), '2026-03-07');
  assert.equal(todayInZone('America/New_York', new Date('2026-03-08T05:00:00Z')), '2026-03-08');
});

test('clock text is 24-hour in the event zone and the dashboard shares it', () => {
  assert.equal(timeInZone('2026-11-25T02:40:00Z', 'Asia/Ho_Chi_Minh'), '09:40');
  assert.equal(timeInZone('2026-07-01T13:05:00Z', 'America/New_York'), '09:05');
  assert.equal(matchTimeText('2026-11-25T02:40:00Z', 'Asia/Ho_Chi_Minh'), timeInZone('2026-11-25T02:40:00Z', 'Asia/Ho_Chi_Minh'));
  assert.equal(matchTimeText(null, 'Asia/Ho_Chi_Minh'), '—');
});

test('malformed input throws instead of printing a wrong time, and weekday stays capitalized', () => {
  assert.throws(() => timeInZone('not a time', 'UTC'), RangeError);
  assert.throws(() => todayInZone('Mars/Base'), RangeError);
  assert.equal(todayText(new Date('2026-11-25T03:00:00Z'), 'Asia/Ho_Chi_Minh'), 'Thứ Tư, 25/11/2026');
});
