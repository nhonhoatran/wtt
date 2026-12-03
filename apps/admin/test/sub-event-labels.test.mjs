import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchFormatSummary, SUB_EVENT_RULES_LOCKED_TEXT, subEventFormatNotes, subEventRulesLockedText } from '../src/pages/event-hub/sub-event-labels.ts';

test('matchFormatSummary builds the text from the numbers', () => {
  assert.equal(matchFormatSummary({ bestOf: 5, pointsPerGame: 11, winBy: 2 }), '5 ván, ván 11 điểm, cách biệt 2');
  assert.equal(matchFormatSummary({ bestOf: 3, pointsPerGame: 21, winBy: 1 }), '3 ván, ván 21 điểm, cách biệt 1');
});

test('the format notes list the optional rounds in the order of the edit form', () => {
  assert.deepEqual(subEventFormatNotes({ hasQualifying: false, hasThirdPlaceMatch: false }), []);
  assert.deepEqual(subEventFormatNotes({ hasQualifying: true, hasThirdPlaceMatch: true }), ['Có vòng loại', 'Có tranh hạng Ba']);
  assert.deepEqual(subEventFormatNotes({ hasQualifying: false }), []);
  assert.deepEqual(subEventFormatNotes({ hasQualifying: false, hasThirdPlaceMatch: true }), ['Có tranh hạng Ba']);
  assert.deepEqual(subEventFormatNotes({ hasQualifying: false, hasThirdPlaceMatch: true, teamFormat: 'FIVE_SINGLES' }), ['5 đơn', 'Có tranh hạng Ba']);
  assert.deepEqual(subEventFormatNotes({ hasQualifying: false, teamFormat: null }), []);
});

test('subEventRulesLockedText adds the delete-the-draft hint only for draft-only sub-events', () => {
  assert.equal(subEventRulesLockedText([{ status: 'PUBLISHED' }, { status: 'DRAFT' }]), SUB_EVENT_RULES_LOCKED_TEXT);
  assert.equal(subEventRulesLockedText([{ status: 'DRAFT' }]), SUB_EVENT_RULES_LOCKED_TEXT + ' Bấm “Xóa bản nháp” ở tab Bốc thăm rồi đổi thể thức.');
});
