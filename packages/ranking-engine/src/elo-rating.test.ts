import { describe, expect, it } from 'vitest';
import { expectedScore, isRatedResult, replayElo, type EloEventInfo, type EloMatchInput } from './elo-rating.js';

const params = { k: 32, initialRating: 1500 };

function match(over: Partial<EloMatchInput> & { matchId: string }): EloMatchInput {
  return {
    matchNo: 1,
    eventId: 'e1',
    resultType: 'NORMAL',
    winnerSide: 1,
    games1: 3,
    games2: 1,
    side1PlayerId: 'a',
    side2PlayerId: 'b',
    ...over,
  };
}

function event(eventId: string, startDate: string, endDate: string): EloEventInfo {
  return { eventId, startDate, endDate, eventSlug: eventId, eventName: eventId, eventNameEn: null, eventTypeCode: 'A' };
}

const events = new Map([event('e1', '2026-01-01', '2026-01-03'), event('e2', '2026-02-01', '2026-02-03')].map((e) => [e.eventId, e]));

describe('expectedScore', () => {
  it('is 0.5 for equal ratings and favours the stronger player', () => {
    expect(expectedScore(1500, 1500)).toBe(0.5);
    expect(expectedScore(1700, 1500)).toBeGreaterThan(0.75);
    expect(expectedScore(1500, 1700) + expectedScore(1700, 1500)).toBeCloseTo(1, 10);
  });
});

describe('isRatedResult', () => {
  it('counts NORMAL results', () => expect(isRatedResult(match({ matchId: 'm' }))).toBe(true));
  it('counts RETIRED only after at least one finished game', () => {
    expect(isRatedResult(match({ matchId: 'm', resultType: 'RETIRED', games1: 0, games2: 0 }))).toBe(false);
    expect(isRatedResult(match({ matchId: 'm', resultType: 'RETIRED', games1: null, games2: null }))).toBe(false);
    expect(isRatedResult(match({ matchId: 'm', resultType: 'RETIRED', games1: 1, games2: 0 }))).toBe(true);
  });
  it.each(['WALKOVER', 'DISQUALIFIED', 'BYE', null])('ignores result type %s', (resultType) => {
    expect(isRatedResult(match({ matchId: 'm', resultType }))).toBe(false);
  });
  it('ignores voided, unofficial, missing side, same player and no winner', () => {
    expect(isRatedResult(match({ matchId: 'm', isVoided: true }))).toBe(false);
    expect(isRatedResult(match({ matchId: 'm', status: 'IN_PROGRESS' }))).toBe(false);
    expect(isRatedResult(match({ matchId: 'm', side2PlayerId: null }))).toBe(false);
    expect(isRatedResult(match({ matchId: 'm', side2PlayerId: 'a' }))).toBe(false);
    expect(isRatedResult(match({ matchId: 'm', winnerSide: null }))).toBe(false);
  });
});

describe('replayElo', () => {
  it('moves equal players by K/2 each way', () => {
    const state = replayElo([match({ matchId: 'm' })], events, params);
    expect(state.get('a')!.rating).toBe(1516);
    expect(state.get('b')!.rating).toBe(1484);
    expect(state.get('a')!.history[0]).toMatchObject({ points: 16, matches: 1, wins: 1, ratingAfter: 1516, ledgerId: 'elo:e1', stageCode: null });
    expect(state.get('b')!.history[0]).toMatchObject({ points: -16, wins: 0 });
  });

  it('uses pre-event ratings for every match of an event, in any input order', () => {
    const ms = [
      match({ matchId: 'm1', matchNo: 1 }),
      match({ matchId: 'm2', matchNo: 2, side1PlayerId: 'a', side2PlayerId: 'c' }),
      match({ matchId: 'm3', matchNo: 3, side1PlayerId: 'b', side2PlayerId: 'c', winnerSide: 2 }),
    ];
    const forward = replayElo(ms, events, params);
    const reversed = replayElo([...ms].reverse(), events, params);
    expect([...reversed].sort()).toEqual([...forward].sort());
    expect(forward.get('a')!.rating).toBe(1532);
    expect(forward.get('c')!.rating).toBe(1500 - 16 + 16);
    expect(forward.get('a')!.matches).toBe(2);
  });

  it('orders events by endDate, then startDate, then eventId regardless of input order', () => {
    const evs = new Map([
      event('e1', '2026-01-01', '2026-01-03'),
      event('e2', '2026-02-01', '2026-02-03'),
      event('e3', '2026-02-02', '2026-02-03'),
      event('e4', '2026-02-02', '2026-02-03'),
    ].map((e) => [e.eventId, e]));
    const ms = ['e4', 'e3', 'e2', 'e1'].map((eventId, i) =>
      match({ matchId: `m${i}`, eventId, side1PlayerId: i % 2 ? 'b' : 'a', side2PlayerId: i % 2 ? 'a' : 'b' }),
    );
    const a = replayElo(ms, evs, params);
    const b = replayElo([...ms].reverse(), evs, params);
    expect(a.get('a')!.history.map((h) => h.ledgerId)).toEqual(['elo:e1', 'elo:e2', 'elo:e3', 'elo:e4']);
    expect(b.get('a')!.history).toEqual(a.get('a')!.history);
    expect(b.get('a')!.rating).toBe(a.get('a')!.rating);
  });

  it('keeps rounded event deltas summing to the displayed rating', () => {
    const ms = [
      match({ matchId: 'm1', eventId: 'e1' }),
      match({ matchId: 'm2', eventId: 'e2', winnerSide: 2, side1PlayerId: 'a', side2PlayerId: 'c' }),
    ];
    const s = replayElo(ms, events, { k: 20, initialRating: 1500 });
    for (const st of s.values()) {
      expect(1500 + st.history.reduce((n, h) => n + h.points, 0)).toBe(Math.round(st.rating));
    }
  });

  it('skips matches of unknown events and unrated results', () => {
    const s = replayElo([match({ matchId: 'x', eventId: 'zz' }), match({ matchId: 'y', resultType: 'WALKOVER' })], events, params);
    expect(s.size).toBe(0);
  });
});
