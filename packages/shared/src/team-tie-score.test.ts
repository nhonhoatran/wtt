import { describe, expect, it } from 'vitest';
import { tieMajority, tieScore } from './team-tie-score.js';

type Row = { number: number; status: 'SCHEDULED' | 'LIVE' | 'OFFICIAL'; winnerSide: number | null };
const won = (number: number, side: 1 | 2): Row => ({ number, status: 'OFFICIAL', winnerSide: side });
const open = (number: number, status: 'SCHEDULED' | 'LIVE' = 'SCHEDULED'): Row => ({ number, status, winnerSide: null });

describe('tieMajority', () => {
  it('is more than half the rubbers', () => {
    expect(tieMajority(5)).toBe(3);
    expect(tieMajority(3)).toBe(2);
  });
});

describe('tieScore', () => {
  it('3-1 over five rubbers decides side 1 and leaves rubber 5 NOT_PLAYED', () => {
    const result = tieScore([won(1, 1), won(2, 2), won(3, 1), won(4, 1), open(5)], 5);
    expect(result).toMatchObject({ score1: 3, score2: 1, decidedSide: 1, nextRubber: null });
    expect(result.states).toEqual({ 1: 'OFFICIAL', 2: 'OFFICIAL', 3: 'OFFICIAL', 4: 'OFFICIAL', 5: 'NOT_PLAYED' });
  });

  it('2-2 is undecided and rubber 5 is next', () => {
    const result = tieScore([won(1, 1), won(2, 2), won(3, 2), won(4, 1), open(5)], 5);
    expect(result).toMatchObject({ score1: 2, score2: 2, decidedSide: null, nextRubber: 5 });
    expect(result.states[5]).toBe('SCHEDULED');
  });

  it('a three-rubber tie is decided at two', () => {
    const result = tieScore([won(1, 2), won(2, 2)], 3);
    expect(result).toMatchObject({ score1: 0, score2: 2, decidedSide: 2, nextRubber: null });
    expect(result.states[3]).toBe('NOT_PLAYED');
  });

  it('a LIVE rubber keeps its state and is the next rubber', () => {
    const result = tieScore([won(1, 1), open(2, 'LIVE'), open(3)], 5);
    expect(result).toMatchObject({ score1: 1, score2: 0, decidedSide: null, nextRubber: 2 });
    expect(result.states).toEqual({ 1: 'OFFICIAL', 2: 'LIVE', 3: 'SCHEDULED', 4: 'SCHEDULED', 5: 'SCHEDULED' });
  });

  it('rubbers without rows yet count as SCHEDULED; an empty tie starts at rubber 1', () => {
    const result = tieScore([], 5);
    expect(result).toMatchObject({ score1: 0, score2: 0, decidedSide: null, nextRubber: 1 });
    expect(Object.values(result.states)).toEqual(['SCHEDULED', 'SCHEDULED', 'SCHEDULED', 'SCHEDULED', 'SCHEDULED']);
  });

  it('an official tie with no rubbers (whole-team walkover) leaves every rubber NOT_PLAYED', () => {
    const result = tieScore([], 5, { tieOfficial: true });
    expect(result).toMatchObject({ score1: 0, score2: 0, decidedSide: null, nextRubber: null });
    expect(Object.values(result.states)).toEqual(['NOT_PLAYED', 'NOT_PLAYED', 'NOT_PLAYED', 'NOT_PLAYED', 'NOT_PLAYED']);
  });

  it('tieOfficial keeps played and live rubbers as they are', () => {
    const result = tieScore([won(1, 1), open(2, 'LIVE')], 3, { tieOfficial: true });
    expect(result.states).toEqual({ 1: 'OFFICIAL', 2: 'LIVE', 3: 'NOT_PLAYED' });
    expect(result.nextRubber).toBeNull();
    expect(tieScore([won(1, 1)], 3, { tieOfficial: false }).nextRubber).toBe(2);
  });

  it('ignores rows beyond the rubber count and official rows without a winner', () => {
    const result = tieScore([won(1, 1), { number: 2, status: 'OFFICIAL', winnerSide: null }, won(9, 2)], 3);
    expect(result).toMatchObject({ score1: 1, score2: 0, decidedSide: null, nextRubber: 3 });
    expect(Object.keys(result.states)).toEqual(['1', '2', '3']);
  });
});
