import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  REGISTRATION_FLAG_LABELS,
  REGISTRATION_STATUS_LABELS,
  REGISTRATION_STATUS_OPTIONS,
  capacityText,
  overrideReasonReady,
  pendingOf,
  registrationFlagColor,
  registrationFlagLabel,
  totalPending,
} from '../src/pages/event-hub/online-registration-labels.ts';

test('every status has an option and a label', () => {
  assert.deepEqual(REGISTRATION_STATUS_OPTIONS.map((option) => option.value), Object.keys(REGISTRATION_STATUS_LABELS));
  assert.equal(REGISTRATION_STATUS_LABELS.PENDING, 'Chờ duyệt');
});

test('flag codes use their label; an unknown code is shown raw', () => {
  for (const code of Object.keys(REGISTRATION_FLAG_LABELS)) assert.equal(registrationFlagLabel(code), REGISTRATION_FLAG_LABELS[code]);
  assert.equal(registrationFlagLabel('NEW_RULE'), 'NEW_RULE');
  assert.equal(registrationFlagColor('NEW_RULE'), 'orange');
  assert.equal(registrationFlagColor('CAPACITY'), 'gold');
  assert.equal(registrationFlagLabel('DUPLICATE_PENDING'), 'Trùng yêu cầu chờ duyệt');
  assert.equal(registrationFlagColor('DUPLICATE_PENDING'), 'orange');
});

test('pending counts per content and in total', () => {
  const counts = [{ subEventId: 'a', pending: 2 }, { subEventId: 'b', pending: 3 }];
  assert.equal(pendingOf(counts, 'b'), 3);
  assert.equal(pendingOf(counts, 'missing'), 0);
  assert.equal(pendingOf(undefined, 'a'), 0);
  assert.equal(totalPending(counts), 5);
  assert.equal(totalPending(undefined), 0);
});

test('capacity shows the limit only when there is one', () => {
  assert.equal(capacityText(5, 16), '5/16');
  assert.equal(capacityText(5, null), '5');
  assert.equal(capacityText(0, undefined), '0');
});

test('override reason needs five characters after trimming', () => {
  assert.equal(overrideReasonReady('  abcd  '), false);
  assert.equal(overrideReasonReady('abcde'), true);
  assert.equal(overrideReasonReady(''), false);
});
