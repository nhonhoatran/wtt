import assert from 'node:assert/strict';
import { test } from 'node:test';
import { warningLabel } from '../src/api/write-warnings.ts';

test('the first-round rematch placement warning is a sentence, not a code', () => {
  assert.notEqual(warningLabel('FIRST_ROUND_REMATCH'), 'FIRST_ROUND_REMATCH');
  assert.match(warningLabel('FIRST_ROUND_REMATCH'), /cùng bảng/);
  assert.equal(warningLabel('SOMETHING_ELSE'), 'SOMETHING_ELSE');
});
