import assert from 'node:assert/strict';
import { test } from 'node:test';
import dayjs from 'dayjs';
import { toWindowBody, toWindowFormValues, windowOrderError, TIME_FORMAT } from '../src/resources/events/event-labels.ts';

// Run under TZ=America/New_York and TZ=Asia/Ho_Chi_Minh: identical output proves the browser zone never leaks into the window.
const time = (text) => dayjs(text, TIME_FORMAT);
const on = (parts) => ({ registrationWindowEnabled: true, ...parts });

test('a 08:00 picker value is sent as 08:00 whatever the browser zone is', () => {
  const body = toWindowBody(on({ opensDate: dayjs('2026-12-01'), opensTime: time('08:00'), closesDate: dayjs('2026-12-05'), closesTime: time('17:30') }));
  assert.deepEqual(body, { opensDate: '2026-12-01', opensTime: '08:00', closesDate: '2026-12-05', closesTime: '17:30' });
});

test('midnight and 23:59 keep their date and time', () => {
  const body = toWindowBody(on({ opensDate: dayjs('2026-12-01'), opensTime: time('00:00'), closesDate: dayjs('2026-12-01'), closesTime: time('23:59') }));
  assert.equal(body.opensDate, '2026-12-01');
  assert.equal(body.opensTime, '00:00');
  assert.equal(body.closesTime, '23:59');
});

test('view -> form values -> body round-trips untouched', () => {
  const view = { opensDate: '2026-12-01', opensTime: '08:00', closesDate: '2026-12-05', closesTime: '17:30' };
  const form = toWindowFormValues({ ...view, opensAt: '2026-12-01T01:00:00.000Z', closesAt: '2026-12-05T10:30:00.000Z' });
  assert.equal(form.registrationWindowEnabled, true);
  assert.deepEqual(toWindowBody(form), view);
});

test('toggle off sends null; no window loads as toggle off', () => {
  assert.equal(toWindowBody({ registrationWindowEnabled: false, opensDate: dayjs('2026-12-01'), opensTime: time('08:00'), closesDate: dayjs('2026-12-02'), closesTime: time('09:00') }), null);
  assert.equal(toWindowBody({}), null);
  assert.deepEqual(toWindowFormValues(null), { registrationWindowEnabled: false });
  assert.deepEqual(toWindowFormValues(undefined), { registrationWindowEnabled: false });
});

test('an incomplete set is no window rather than a half-written body', () => {
  assert.equal(toWindowBody(on({ opensDate: dayjs('2026-12-01'), opensTime: time('08:00') })), null);
});

test('closing must come after opening, on the same or a later day', () => {
  const sameDay = (closes) => windowOrderError(on({ opensDate: dayjs('2026-12-01'), opensTime: time('08:00'), closesDate: dayjs('2026-12-01'), closesTime: time(closes) }));
  assert.equal(sameDay('07:59'), 'Giờ đóng phải sau giờ mở');
  assert.equal(sameDay('08:00'), 'Giờ đóng phải sau giờ mở');
  assert.equal(sameDay('08:01'), null);
  assert.equal(windowOrderError(on({ opensDate: dayjs('2026-12-01'), opensTime: time('08:00'), closesDate: dayjs('2026-12-02'), closesTime: time('07:00') })), null);
  assert.equal(windowOrderError(on({ opensDate: dayjs('2026-12-03'), opensTime: time('08:00'), closesDate: dayjs('2026-12-02'), closesTime: time('09:00') })), 'Giờ đóng phải sau giờ mở');
});

test('the order check waits until all four parts are filled', () => {
  assert.equal(windowOrderError(on({ opensDate: dayjs('2026-12-01'), opensTime: time('08:00') })), null);
});
