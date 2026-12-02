import assert from 'node:assert/strict';
import { test } from 'node:test';
import { roundTitle, sideSourceLabel } from '../src/pages/event-hub/draw-labels.ts';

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
