import assert from 'node:assert/strict';
import { test } from 'node:test';
import { warningLabel } from '../src/api/write-warnings.ts';

test('the first-round rematch placement warning is a sentence, not a code', () => {
  assert.notEqual(warningLabel('FIRST_ROUND_REMATCH'), 'FIRST_ROUND_REMATCH');
  assert.match(warningLabel('FIRST_ROUND_REMATCH'), /cùng bảng/);
  assert.equal(warningLabel('SOMETHING_ELSE'), 'SOMETHING_ELSE');
});

test('a main draw first-round unit pair has its own words, not the group ones', () => {
  assert.equal(warningLabel('UNIT_SEPARATION_FIRST_ROUND'), 'Có VĐV cùng đơn vị gặp nhau ngay ở vòng đầu nhánh chính');
  assert.doesNotMatch(warningLabel('UNIT_SEPARATION_FIRST_ROUND'), /bảng/);
});

test('the seed pin warnings read like the other labels, without a closing full stop', () => {
  for (const code of ['PIN_OFF_PATTERN', 'PIN_OUTSIDE_TIER']) {
    assert.notEqual(warningLabel(code), code);
    assert.doesNotMatch(warningLabel(code), /\.$/);
  }
});
