import assert from 'node:assert/strict';
import { test } from 'node:test';
import { infoLine } from '../src/pages/results/match-conflict-text.ts';

const RULES = 'Thắng 3/5 ván · Ván 11 điểm, cách 2';

test('the umpire follows the table and the time and comes before the rules', () => {
  assert.equal(infoLine({ table: 'Bàn T1', when: '14:00', umpire: 'Lan', rules: RULES }), `Bàn T1 · 14:00 · Trọng tài Lan · ${RULES}`);
  assert.equal(infoLine({ table: null, when: null, umpire: 'Lan', rules: RULES }), `Chưa xếp lịch · Trọng tài Lan · ${RULES}`);
});

test('without an umpire the line carries no umpire text', () => {
  assert.equal(infoLine({ table: 'Bàn T1', when: '14:00', umpire: null, rules: RULES }), `Bàn T1 · 14:00 · ${RULES}`);
  assert.equal(infoLine({ table: null, when: null, umpire: null, rules: RULES }), `Chưa xếp lịch · ${RULES}`);
});
