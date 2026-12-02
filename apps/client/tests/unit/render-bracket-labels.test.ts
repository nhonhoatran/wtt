import { describe, expect, it } from 'vitest';
import { getDictionary } from '../../src/i18n/get-dictionary';
import { roundLabel, sideSourceLabel } from '../../src/i18n/render-bracket-labels';

describe.each([
  ['vi', { GR2: 'Lượt 2', decider: 'Lượt quyết định', qual: 'Lượt 1', F: 'Chung kết', SF: 'Bán kết', QF: 'Tứ kết', R32: 'Vòng 32', R12: 'Vòng 12', third: 'Tranh hạng Ba', loser: 'Thua trận #7', best2: 'Nhì bảng tốt nhất #2', best3: 'Hạng 3 tốt nhất #1' }],
  ['en', { GR2: 'Matchday 2', decider: 'Qualifying final', qual: 'Round 1', F: 'Final', SF: 'Semifinals', QF: 'Quarterfinals', R32: 'Round of 32', R12: 'Round of 12', third: 'Third-place match', loser: 'Loser of match 7', best2: 'Best runner-up #2', best3: 'Best place-3 #1' }],
] as const)('roundLabel (%s)', (locale, want) => {
  const t = getDictionary(locale).bracket;

  it('labels group matchdays', () => {
    expect(roundLabel(t, 'GR2', 2)).toBe(want.GR2);
  });

  it('labels the qualifying decider and numbers the other rounds by round number', () => {
    expect(roundLabel(t, 'QF-1', 3)).toBe(want.decider);
    expect(roundLabel(t, 'QF-3', 1)).toBe(want.qual);
  });

  it('labels knockout rounds', () => {
    expect(roundLabel(t, 'F', 1)).toBe(want.F);
    expect(roundLabel(t, 'SF', 1)).toBe(want.SF);
    expect(roundLabel(t, 'QF', 1)).toBe(want.QF);
    expect(roundLabel(t, 'R32', 1)).toBe(want.R32);
  });

  it('shows unknown codes as sent', () => {
    expect(roundLabel(t, 'X9', 1)).toBe('X9');
    expect(roundLabel(t, 'GR0', 1)).toBe('GR0');
  });

  it('labels the third-place round and the loser and best-placed sources', () => {
    expect(roundLabel(t, '3P', 4)).toBe(want.third);
    expect(sideSourceLabel(t, { type: 'LOSER_OF', matchNo: 7 })).toBe(want.loser);
    expect(sideSourceLabel(t, { type: 'BEST_PLACED', place: 2, index: 2 })).toBe(want.best2);
    expect(sideSourceLabel(t, { type: 'BEST_PLACED', place: 3, index: 1 })).toBe(want.best3);
  });

  it('keeps translating custom R codes', () => {
    expect(roundLabel(t, 'R12', 1)).toBe(want.R12);
  });
});
