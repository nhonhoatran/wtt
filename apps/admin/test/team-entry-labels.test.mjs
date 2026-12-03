import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RANKING_KIND_LABELS, RANKING_KIND_OPTIONS } from '../src/pages/ranking/ranking-labels.ts';
import { COMPETITOR_KIND_LABELS, COMPETITOR_KIND_OPTIONS } from '../src/resources/disciplines/discipline-labels.ts';
import { ENTRY_NAME_TITLES, ENTRY_UNIT_LABELS, feeExtraText } from '../src/pages/event-hub/sub-event-labels.ts';

const KINDS = ['SINGLES', 'DOUBLES', 'TEAM'];

test('every competitor kind has an entry unit and a name-column title, and a team is never "VĐV"', () => {
  assert.deepEqual(Object.keys(ENTRY_UNIT_LABELS).sort(), [...KINDS].sort());
  assert.deepEqual(Object.keys(ENTRY_NAME_TITLES).sort(), [...KINDS].sort());
  assert.deepEqual(ENTRY_UNIT_LABELS, { SINGLES: 'VĐV', DOUBLES: 'cặp', TEAM: 'đội' });
  assert.deepEqual(ENTRY_NAME_TITLES, { SINGLES: 'VĐV', DOUBLES: 'Cặp', TEAM: 'Đội' });
});

test('disciplines offer the team kind; ranking screens keep only singles and doubles', () => {
  assert.equal(COMPETITOR_KIND_LABELS.TEAM, 'Đồng đội');
  assert.deepEqual(COMPETITOR_KIND_OPTIONS.map((option) => option.value), KINDS);
  assert.deepEqual(RANKING_KIND_OPTIONS, [{ value: 'SINGLES', label: 'Đơn' }, { value: 'DOUBLES', label: 'Đôi' }]);
  assert.equal('TEAM' in RANKING_KIND_LABELS, false);
});

test('the fee hint names the team unit only for team sub-events', () => {
  assert.equal(feeExtraText(false), 'Mỗi VĐV với nội dung đơn, mỗi cặp với nội dung đôi. Để 0 nếu miễn phí.');
  assert.equal(feeExtraText(true), 'Mỗi VĐV với nội dung đơn, mỗi cặp với nội dung đôi, mỗi đội với nội dung đồng đội. Để 0 nếu miễn phí.');
});
