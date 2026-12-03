import { describe, expect, it } from 'vitest';
import { autoRound, toAutoSide } from './auto-schedule-data.js';

type Entry = Parameters<typeof toAutoSide>[0];
const confirmed = { id: 'e1', status: 'CONFIRMED', competitor: { id: 'c1', player: { id: 'p1', fullName: 'An' }, pair: null } } as unknown as Entry;
const withdrawn = { ...confirmed, status: 'WITHDRAWN' } as unknown as Entry;

describe('toAutoSide', () => {
  it('maps WINNER_OF to a winner feeder', () => {
    expect(toAutoSide(null, { type: 'WINNER_OF', matchNo: 5 })).toEqual({ players: [], feederNo: 5, takes: 'WINNER' });
  });

  it('maps LOSER_OF to a loser feeder', () => {
    expect(toAutoSide(null, { type: 'LOSER_OF', matchNo: 6 })).toEqual({ players: [], feederNo: 6, takes: 'LOSER' });
  });

  it('has no feeder for other sources, malformed numbers or a non-confirmed entry', () => {
    expect(toAutoSide(null, { type: 'GROUP_PLACE', group: 'A', place: 1 }).feederNo).toBeNull();
    expect(toAutoSide(null, { type: 'LOSER_OF', matchNo: '6' }).feederNo).toBeNull();
    expect(toAutoSide(withdrawn, { type: 'LOSER_OF', matchNo: 6 })).toMatchObject({ players: [], feederNo: null });
  });

  it('keeps the players of a confirmed entry', () => {
    expect(toAutoSide(confirmed, null).players).toEqual([{ id: 'p1', name: 'An' }]);
  });

  it('gives a team side its whole roster', () => {
    const team = { id: 'e2', status: 'CONFIRMED', competitor: { id: 'c2', teamId: 't1', player: null, pair: null } } as unknown as Entry;
    const rosters = new Map([['t1', [{ id: 'p2', fullName: 'Bình' }, { id: 'p3', fullName: 'Chi' }]]]);
    expect(toAutoSide(team, null, rosters).players).toEqual([{ id: 'p2', name: 'Bình' }, { id: 'p3', name: 'Chi' }]);
  });
});

describe('autoRound', () => {
  it('sorts the third-place round between the semifinals and the final', () => {
    expect(autoRound('3P', 5)).toBe(3.5);
    expect(autoRound('SF', 3)).toBe(3);
    expect(autoRound('F', 4)).toBe(4);
  });
});
