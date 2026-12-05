import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ADVANCE_PER_GROUP_OPTIONS, bestPlacedFieldLabel, MAX_GROUP_SIZE, MIN_GROUP_SIZE, bestPlacedTitle, mainEntryCount, roundTitle, sideSourceLabel, thirdPlaceTooSmall } from '../src/pages/event-hub/draw-labels.ts';
import { MAX_GROUP_SIZE as ENGINE_MAX_GROUP_SIZE, MIN_GROUP_SIZE as ENGINE_MIN_GROUP_SIZE } from '@kamito/competition-engine';
import { drawSummaryText, drawViewSummaryText } from '../src/pages/event-hub/draw-summary-text.ts';

test('qualifying decider is named, other qualifying rounds use the round number', () => {
  assert.equal(roundTitle('QF-1'), 'Vòng loại · Lượt quyết định');
  assert.equal(roundTitle('QF-2', 1), 'Vòng loại · Lượt 1');
  assert.equal(roundTitle('QF-2'), 'Vòng loại');
});

test('knockout, group and unknown codes', () => {
  assert.equal(roundTitle('F'), 'Chung kết');
  assert.equal(roundTitle('SF'), 'Bán kết');
  assert.equal(roundTitle('QF'), 'Tứ kết');
  assert.equal(roundTitle('R16'), 'Vòng 16');
  assert.equal(roundTitle('GR3'), 'Lượt 3');
  assert.equal(roundTitle('X9'), 'X9');
});

test('custom R codes the parser rejects keep their title; other unknown codes stay raw', () => {
  assert.equal(roundTitle('R12'), 'Vòng 12');
  assert.equal(roundTitle('R8'), 'Vòng 8');
  assert.equal(roundTitle('GR0'), 'GR0');
});

test('inSection drops the qualifying prefix only', () => {
  assert.equal(roundTitle('QF-1', undefined, { inSection: true }), 'Lượt quyết định');
  assert.equal(roundTitle('QF-2', 2, { inSection: true }), 'Lượt 2');
  assert.equal(roundTitle('QF-2', undefined, { inSection: true }), 'Vòng loại');
  assert.equal(roundTitle('SF', 1, { inSection: true }), 'Bán kết');
});

test('third-place round and the new side sources', () => {
  assert.equal(roundTitle('3P'), 'Tranh hạng Ba');
  assert.equal(sideSourceLabel({ type: 'LOSER_OF', matchNo: 12 }), 'Thua #12');
  assert.equal(sideSourceLabel({ type: 'BEST_PLACED', place: 3, index: 1 }), 'Hạng 3 tốt nhất #1');
  assert.equal(sideSourceLabel({ type: 'BEST_PLACED', place: 2, index: 2 }), 'Nhì bảng tốt nhất #2');
});

test('advance options run from 1 to 4 and read like the first two', () => {
  assert.deepEqual(ADVANCE_PER_GROUP_OPTIONS.map((option) => option.value), [1, 2, 3, 4]);
  assert.equal(ADVANCE_PER_GROUP_OPTIONS[2].label, 'Nhất đến hạng 3 (3)');
  assert.equal(ADVANCE_PER_GROUP_OPTIONS[3].label, 'Nhất đến hạng 4 (4)');
});

test('best-placed labels follow the place right after those who advance', () => {
  assert.equal(bestPlacedFieldLabel(1), 'Số suất nhì bảng tốt nhất');
  assert.equal(bestPlacedFieldLabel(2), 'Số suất hạng 3 tốt nhất');
  assert.equal(bestPlacedFieldLabel(3), 'Số suất hạng 4 tốt nhất');
  assert.equal(bestPlacedTitle(2), 'Nhì bảng tốt nhất');
  assert.equal(bestPlacedTitle(3), 'Hạng 3 tốt nhất');
});

test('the third-place hint fires only when the knockout would have fewer than 4 players', () => {
  assert.equal(mainEntryCount({ groupCount: 2, advancePerGroup: 1, bestPlacedCount: 1 }), 3);
  assert.equal(thirdPlaceTooSmall({ groupCount: 2, advancePerGroup: 1, bestPlacedCount: 1 }), true);
  assert.equal(thirdPlaceTooSmall({ groupCount: 2, advancePerGroup: 2, bestPlacedCount: null }), false);
  assert.equal(thirdPlaceTooSmall({ groupCount: null, advancePerGroup: 2, bestPlacedCount: 0 }), false);
});

const groupPreview = (params) => ({ sectionSizes: [], seedCount: 0, groupCount: 4, params: { entryCount: 16, ...params } });

test('summaries add the best-placed count and the third-place match', () => {
  assert.equal(drawSummaryText('GROUP', groupPreview({ advancePerGroup: 2, bestPlacedCount: 2 })), '16 VĐV → 4 bảng · 2 đi tiếp mỗi bảng · 2 hạng 3 tốt nhất · 0 hạt giống');
  assert.equal(drawSummaryText('GROUP', groupPreview({ advancePerGroup: 1, bestPlacedCount: 1 })), '16 VĐV → 4 bảng · 1 đi tiếp mỗi bảng · 1 nhì bảng tốt nhất · 0 hạt giống');
  assert.equal(drawSummaryText('GROUP', groupPreview({ advancePerGroup: 2, bestPlacedCount: null })), '16 VĐV → 4 bảng · 2 đi tiếp mỗi bảng · 0 hạt giống');
  const main = { size: 8, byeCount: 0, seedCount: 2, qualifierSlots: 0, params: { entryCount: 8, thirdPlaceMatch: true } };
  assert.equal(drawSummaryText('MAIN', main), '8 VĐV → nhánh 8 · 0 BYE · 2 hạt giống · có tranh hạng Ba');
  assert.equal(drawSummaryText('MAIN', { ...main, params: { entryCount: 8 } }), '8 VĐV → nhánh 8 · 0 BYE · 2 hạt giống');
});

test('the summary of an existing draw reads the stored best-placed count and the 3P round', () => {
  const groups = [{ members: [1, 2, 3, 4] }, { members: [1, 2, 3, 4] }];
  assert.match(drawViewSummaryText('GROUP', { groups, advancePerGroup: 2, bestPlacedCount: 1 }), /2 đi tiếp mỗi bảng · 1 hạng 3 tốt nhất$/);
  assert.doesNotMatch(drawViewSummaryText('GROUP', { groups, advancePerGroup: 2, bestPlacedCount: null }), /tốt nhất/);
  assert.match(drawViewSummaryText('MAIN', { size: 8, positions: [], rounds: [{ code: '3P' }] }), /nhánh 8 · có tranh hạng Ba$/);
});

test('group size bounds mirror the engine', () => {
  assert.equal(MIN_GROUP_SIZE, ENGINE_MIN_GROUP_SIZE);
  assert.equal(MAX_GROUP_SIZE, ENGINE_MAX_GROUP_SIZE);
});

test('a redraw seed drops a group count that now makes a group above the cap', async () => {
  const { seedWithoutOversizedGroupCount } = await import('../src/pages/event-hub/draw-preview-fallback.ts');
  const seed = { kind: 'GROUP', groupCount: 2, advancePerGroup: 2 };
  assert.deepEqual(seedWithoutOversizedGroupCount(seed, { code: 'GROUP_TOO_LARGE' }), { kind: 'GROUP', advancePerGroup: 2 });
  assert.equal(seedWithoutOversizedGroupCount(seed, { code: 'ADVANCE_TOO_LARGE' }), null);
  assert.equal(seedWithoutOversizedGroupCount({ kind: 'GROUP' }, { code: 'GROUP_TOO_LARGE' }), null);
  assert.equal(seedWithoutOversizedGroupCount(seed, null), null);
});

test('only the first preview hides the oversized-draft refusal; a refused edit stays visible', async () => {
  const { isDraftSizingFallback } = await import('../src/pages/event-hub/draw-preview-fallback.ts');
  const seed = { kind: 'GROUP', groupCount: 2 };
  const tooLarge = { code: 'GROUP_TOO_LARGE' };
  assert.equal(isDraftSizingFallback(null, seed, tooLarge), true);
  assert.equal(isDraftSizingFallback({ kind: 'GROUP', groupSize: 25 }, seed, tooLarge), false);
  assert.equal(isDraftSizingFallback(null, seed, { code: 'OTHER' }), false);
  assert.equal(isDraftSizingFallback(null, { kind: 'GROUP' }, tooLarge), false);
});
