import { describe, expect, it } from 'vitest';
import { PUBLIC_TIE_RUBBERS_SELECT, publicGameTotals, publicMatchFormat, publicMatchTotals } from './public-live-games.js';

const BO3 = { bestOf: 3, pointsPerGame: 11, winBy: 2 };
const BO5_21 = { bestOf: 5, pointsPerGame: 21, winBy: 2 };
const g = (score1: number, score2: number) => ({ score1, score2 });
const m = (status: string, games: { score1: number; score2: number }[], games1: number | null = null, games2: number | null = null) => ({ status, games1, games2, games });

describe('publicGameTotals', () => {
  it('keeps SCHEDULED null', () => expect(publicGameTotals(m('SCHEDULED', []), BO3)).toEqual({ games1: null, games2: null }));
  it('returns stored OFFICIAL values, including null for withdrawal walkovers', () => {
    expect(publicGameTotals(m('OFFICIAL', [g(11, 9), g(11, 5)], 2, 0), BO3)).toEqual({ games1: 2, games2: 0 });
    expect(publicGameTotals(m('OFFICIAL', []), BO3)).toEqual({ games1: null, games2: null });
  });
  it('LIVE with no games is 0/0', () => expect(publicGameTotals(m('LIVE', []), BO3)).toEqual({ games1: 0, games2: 0 }));
  it('counts finished games and skips the one in play', () => {
    expect(publicGameTotals(m('LIVE', [g(11, 9), g(7, 5)]), BO3)).toEqual({ games1: 1, games2: 0 });
    expect(publicGameTotals(m('LIVE', [g(11, 9), g(9, 11), g(12, 10)]), BO3)).toEqual({ games1: 2, games2: 1 });
  });
  it('does not count an in-play 10-10', () => expect(publicGameTotals(m('LIVE', [g(10, 10)]), BO3)).toEqual({ games1: 0, games2: 0 }));
  it('uses the format point target', () => {
    expect(publicGameTotals(m('LIVE', [g(11, 9), g(21, 19)]), BO5_21)).toEqual({ games1: 1, games2: 0 });
  });
  it('counts nothing after a side reached gamesToWin', () => {
    expect(publicGameTotals(m('LIVE', [g(11, 1), g(11, 2), g(3, 11)]), BO3)).toEqual({ games1: 2, games2: 0 });
  });
});

describe('publicMatchFormat', () => {
  it('prefers round, then draw, then sub-event', () => {
    const se = { matchFormat: BO3 };
    expect(publicMatchFormat({ round: { matchFormat: BO5_21 }, draw: { matchFormat: null }, subEvent: se })).toBe(BO5_21);
    expect(publicMatchFormat({ round: { matchFormat: null }, draw: { matchFormat: null }, subEvent: se })).toBe(BO3);
  });
});

describe('publicGameTotals with an overridden format', () => {
  it('judges a game by the round override, not the sub-event default', () => {
    const se = { matchFormat: BO3 };
    const round = { matchFormat: BO5_21 };
    const games = [g(15, 13)];
    const override = publicMatchFormat({ round, draw: { matchFormat: null }, subEvent: se });
    expect(publicGameTotals(m('LIVE', games), override)).toEqual({ games1: 0, games2: 0 });
    const fallback = publicMatchFormat({ round: { matchFormat: null }, draw: { matchFormat: null }, subEvent: se });
    expect(publicGameTotals(m('LIVE', games), fallback)).toEqual({ games1: 1, games2: 0 });
  });
});

describe('PUBLIC_TIE_RUBBERS_SELECT', () => {
  it('filters on the rubber status only, never on the tie status', () => {
    expect(PUBLIC_TIE_RUBBERS_SELECT.where).toEqual({ status: 'OFFICIAL' });
  });

  it('a LIVE tie scores from the returned official rubbers whatever else the read saw', () => {
    const rubbers = [{ number: 1, status: 'OFFICIAL', winnerSide: 1 }, { number: 2, status: 'OFFICIAL', winnerSide: 2 }];
    expect(publicMatchTotals({ ...m('LIVE', []), teamRubbers: rubbers } as never, BO3, 'FIVE_SINGLES')).toEqual({ games1: 1, games2: 1 });
  });
});
