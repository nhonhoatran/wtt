import assert from 'node:assert/strict';
import dayjs from 'dayjs';
import { test } from 'node:test';
import { createPlayerBody, formValuesFromProposed } from '../src/resources/player-claims/new-profile-form-values.ts';
import {
  CLAIM_ERROR_MESSAGES, CLAIM_KIND_LABELS, CLAIM_KIND_OPTIONS, CLAIM_STATUS_COLORS, CLAIM_STATUS_LABELS, CLAIM_STATUS_OPTIONS, DECISION_TEXT,
} from '../src/resources/player-claims/player-claim-labels.ts';

test('every status and kind has a label and options follow the label maps', () => {
  for (const status of ['PENDING', 'APPROVED', 'REJECTED', 'REVOKED', 'CANCELLED']) assert.ok(CLAIM_STATUS_LABELS[status], status);
  assert.deepEqual(CLAIM_STATUS_OPTIONS.map((option) => option.value), Object.keys(CLAIM_STATUS_LABELS));
  assert.deepEqual(CLAIM_KIND_OPTIONS.map((option) => option.label), Object.values(CLAIM_KIND_LABELS));
  assert.equal(CLAIM_STATUS_COLORS.REVOKED, undefined);
  assert.equal(CLAIM_STATUS_COLORS.PENDING, 'gold');
});

test('API conflict codes have Vietnamese messages and every decision has copy', () => {
  for (const code of ['CLAIM_KIND_MISMATCH', 'ALREADY_LINKED', 'PLAYER_ALREADY_CLAIMED', 'PLAYER_UNAVAILABLE', 'PLAYER_CONFLICT', 'CLAIM_NOT_PENDING', 'CLAIM_NOT_APPROVED']) {
    assert.ok(CLAIM_ERROR_MESSAGES[code], code);
  }
  assert.deepEqual(Object.keys(DECISION_TEXT), ['approve', 'reject', 'revoke']);
});

test('proposed values prefill the form, tolerating nulls', () => {
  const values = formValuesFromProposed({ fullName: 'Nguyễn An', gender: 'MALE', birthDate: '2010-05-04', club: 'CLB A' });
  assert.equal(values.fullName, 'Nguyễn An');
  assert.equal(values.birthDate.format('DD/MM/YYYY'), '04/05/2010');
  const empty = formValuesFromProposed({ fullName: 'B', gender: null, birthDate: null, club: null });
  assert.equal(empty.gender, undefined);
  assert.equal(empty.birthDate, undefined);
  assert.equal(empty.club, '');
});

test('create-player body trims, nulls a blank club, formats the date and drops an empty note', () => {
  const body = createPlayerBody({ fullName: '  Lê Bình ', gender: 'FEMALE', birthDate: dayjs('2010-05-04'), club: '   ', note: ' ' });
  assert.deepEqual(body, { fullName: 'Lê Bình', gender: 'FEMALE', birthDate: '2010-05-04', club: null });
  const withNote = createPlayerBody({ fullName: 'A B', gender: 'MALE', birthDate: dayjs('2010-05-04'), club: ' CLB ', note: ' ok ' });
  assert.equal(withNote.club, 'CLB');
  assert.equal(withNote.note, 'ok');
});

test('create-player body refuses missing gender or birth date', () => {
  assert.throws(() => createPlayerBody({ fullName: 'A B', club: '', note: '' }));
});
