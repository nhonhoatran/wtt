import { describe, expect, it } from 'vitest';
import { getDictionary } from '../../src/i18n/get-dictionary';
import { rankingStageLabel } from '../../src/i18n/ranking-stage-label';
import { roundLabel } from '../../src/i18n/render-bracket-labels';

describe('published ranking stage labels', () => {
  it('distinguishes the winner, final, knockout and ranked group finishes', () => {
    const t = getDictionary('vi');
    expect(rankingStageLabel(t, 'W')).toBe('Vô địch');
    expect(rankingStageLabel(t, 'F')).toBe('Chung kết');
    expect(rankingStageLabel(t, 'R16')).toBe('Vòng 16');
    expect(rankingStageLabel(t, 'GROUP')).toBe('Vòng bảng');
    expect(rankingStageLabel(t, 'GROUP-3')).toBe('Hạng 3 vòng bảng');
  });

  it('keeps the qualifying decider distinct and supports English and custom stages', () => {
    const t = getDictionary('en');
    expect(rankingStageLabel(t, 'QF-1')).toBe(t.bracket.rounds.QUAL_FINAL);
    expect(rankingStageLabel(t, 'QF-3')).toBe('Round 3');
    expect(rankingStageLabel(t, 'W')).toBe('Winner');
    expect(rankingStageLabel(t, 'GROUP-2')).toBe('Group stage, place 2');
    expect(rankingStageLabel(t, 'CUSTOM-FINISH')).toBe('CUSTOM-FINISH');
  });

  it('pins every stage kind in both languages', () => {
    const vi = getDictionary('vi');
    const en = getDictionary('en');
    const rows: [string, string, string][] = [
      ['QF-1', vi.bracket.rounds.QUAL_FINAL, en.bracket.rounds.QUAL_FINAL],
      ['QF-2', 'Lượt 2', 'Round 2'],
      ['QF-3', 'Lượt 3', 'Round 3'],
      ['QF-12', 'Lượt 12', 'Round 12'],
      ['R16', 'Vòng 16', 'Round of 16'],
      ['R32', 'Vòng 32', 'Round of 32'],
      ['QF', vi.bracket.rounds.QF, en.bracket.rounds.QF],
      ['SF', vi.bracket.rounds.SF, en.bracket.rounds.SF],
      ['F', 'Chung kết', 'Final'],
      ['W', 'Vô địch', 'Winner'],
      ['GROUP', 'Vòng bảng', 'Group stage'],
      ['GROUP-1', 'Hạng 1 vòng bảng', 'Group stage, place 1'],
      ['3P', vi.bracket.rounds.THIRD, en.bracket.rounds.THIRD],
      ['QF-1234567890', 'QF-1234567890', 'QF-1234567890'],
      ['QF-0', 'QF-0', 'QF-0'],
      ['QF-x', 'QF-x', 'QF-x'],
      ['CUSTOM-FINISH', 'CUSTOM-FINISH', 'CUSTOM-FINISH'],
    ];
    for (const [code, viLabel, enLabel] of rows) {
      expect([code, rankingStageLabel(vi, code)]).toEqual([code, viLabel]);
      expect([code, rankingStageLabel(en, code)]).toEqual([code, enLabel]);
    }
  });

  // Known difference, deliberately kept (owner decision pending, see phase 40d): a match card names QF-k by its place in
  // its own section (roundLabel(code, round.number): QF-3 in a 3-round section is the first round, "Lượt 1"), while a ranking
  // row has no section to count in and shows the code's own number, counted back from the decider (QF-3 -> "Lượt 3").
  it('shows the code number for QF-k even where a match card shows the section-forward round number', () => {
    const t = getDictionary('vi');
    expect(roundLabel(t.bracket, 'QF-3', 1)).toBe('Lượt 1');
    expect(rankingStageLabel(t, 'QF-3')).toBe('Lượt 3');
  });
});
