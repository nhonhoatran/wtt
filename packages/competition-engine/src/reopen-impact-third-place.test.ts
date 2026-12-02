import { describe, expect, it } from 'vitest';
import { computeReopenImpact, type ImpactMatch, type ImpactSeat } from './reopen-impact.js';

let counter = 0;
const match = (id: string, over: Partial<ImpactMatch> = {}): ImpactMatch => ({
  id,
  matchNo: ++counter,
  status: 'SCHEDULED',
  resultType: null,
  winnerSide: null,
  officialById: 'u1',
  side1EntryId: null,
  side2EntryId: null,
  nextMatchId: null,
  nextMatchSide: null,
  loserNextMatchId: null,
  loserNextMatchSide: null,
  ...over,
});
const official = (id: string, over: Partial<ImpactMatch> = {}) => match(id, { status: 'OFFICIAL', resultType: 'NORMAL', winnerSide: 1, ...over });

describe('computeReopenImpact with a third-place match', () => {
  const sf = (over: Partial<ImpactMatch> = {}) =>
    official('sf1', { side1EntryId: 'A', side2EntryId: 'B', nextMatchId: 'f', nextMatchSide: 1, loserNextMatchId: 'tp', loserNextMatchSide: 1, ...over });
  const run = (rootId: string, matches: ImpactMatch[]) => computeReopenImpact({ rootId, rootIsGroupMatch: false, seats: [], matches });

  it('pulls the semifinal loser out of an unplayed third-place match as well as the winner out of the final', () => {
    const impact = run('sf1', [sf(), match('f', { side1EntryId: 'A' }), match('tp', { side1EntryId: 'B' })]);
    expect(impact.blocking).toEqual([]);
    expect(impact.affected).toMatchObject([
      { matchId: 'f', entryId: 'A', effect: 'CLEAR_SIDE', viaLoser: false, fromMatchId: 'sf1' },
      { matchId: 'tp', side: 1, entryId: 'B', effect: 'CLEAR_SIDE', viaLoser: true, fromMatchId: 'sf1' },
    ]);
  });

  it('blocks on a played third-place match', () => {
    const impact = run('sf1', [sf({ winnerSide: 2 }), match('f', { side1EntryId: 'B' }), official('tp', { side1EntryId: 'A', side2EntryId: 'C' })]);
    expect(impact.blocking).toMatchObject([{ matchId: 'tp', entryId: 'A', effect: 'RESET_RESULT', viaLoser: true }]);
  });

  it('reverts a settled walkover in the third-place match', () => {
    const walkover = official('tp', { resultType: 'WALKOVER', officialById: null, side1EntryId: 'B', side2EntryId: 'GONE' });
    const impact = run('sf1', [sf(), match('f', { side1EntryId: 'A' }), walkover]);
    expect(impact.blocking).toEqual([]);
    expect(impact.affected.find((c) => c.matchId === 'tp')).toMatchObject({ effect: 'REVERT_AUTO', viaLoser: true });
  });

  it('cascades from a quarterfinal through the semifinal to the final and the third-place match', () => {
    const impact = run('qf', [
      official('qf', { side1EntryId: 'A', side2EntryId: 'Z', nextMatchId: 'sf1', nextMatchSide: 1 }),
      official('sf1', { side1EntryId: 'A', side2EntryId: 'B', winnerSide: 2, nextMatchId: 'f', nextMatchSide: 1, loserNextMatchId: 'tp', loserNextMatchSide: 1 }),
      match('f', { side1EntryId: 'B' }),
      match('tp', { side1EntryId: 'A' }),
    ]);
    expect(impact.blocking.map((c) => c.matchId)).toEqual(['sf1']);
    expect(impact.affected.map((c) => [c.matchId, c.entryId, c.viaLoser])).toEqual([
      ['f', 'B', false],
      ['tp', 'A', true],
    ]);
  });

  it('skips a third-place match that never received the loser', () => {
    expect(run('sf1', [sf(), match('f', { side1EntryId: 'A' }), match('tp')]).cells.map((c) => c.matchId)).toEqual(['f']);
  });
});

describe('computeReopenImpact for a qualifying root with other sections qualifiers', () => {
  const seatOf = (entryId: string, matchId: string, index: number): ImpactSeat => ({ entryId, matchId, side: 2, positionId: `p${index}`, ref: { type: 'QUALIFIER', index } });
  const seatY = seatOf('Y', 'sf1', 1);
  const seats = [seatY, seatOf('W', 'sf2', 2)];
  const q1 = () => official('q1', { side1EntryId: 'Y', side2EntryId: 'Y2' });
  const semis = () => [
    official('sf1', { side1EntryId: 'A', side2EntryId: 'Y', winnerSide: 2, nextMatchId: 'f', nextMatchSide: 1, loserNextMatchId: 'tp', loserNextMatchSide: 1 }),
    official('sf2', { side1EntryId: 'B', side2EntryId: 'W', winnerSide: 1, nextMatchId: 'f', nextMatchSide: 2, loserNextMatchId: 'tp', loserNextMatchSide: 2 }),
  ];
  const run = (matches: ImpactMatch[]) => computeReopenImpact({ rootId: 'q1', rootIsGroupMatch: false, seats, matches });

  it('does not reset the seat of another section qualifier who won the third-place match', () => {
    const impact = run([q1(), ...semis(), match('f', { side1EntryId: 'Y', side2EntryId: 'B' }), official('tp', { side1EntryId: 'A', side2EntryId: 'W', winnerSide: 2 })]);
    expect(impact.cells.some((c) => c.entryId === 'W')).toBe(false);
  });

  it('does not reset the seat of another section qualifier who won the final', () => {
    const impact = run([q1(), ...semis(), official('f', { side1EntryId: 'Y', side2EntryId: 'W', winnerSide: 2 })]);
    expect(impact.cells.some((c) => c.entryId === 'W')).toBe(false);
  });

  it('still produces the seat cell of the root own chain', () => {
    const own = computeReopenImpact({ rootId: 'q1', rootIsGroupMatch: false, seats, matches: [q1(), match('sf1', { side2EntryId: 'Y' })] });
    expect(own.affected).toMatchObject([{ matchId: 'sf1', entryId: 'Y', seat: seatY }]);
  });
});
