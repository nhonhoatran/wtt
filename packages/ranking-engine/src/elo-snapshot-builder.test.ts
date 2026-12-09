import { describe, expect, it } from 'vitest';
import { buildEloSnapshotRows, ELO_BREAKDOWN_MAX } from './elo-snapshot-builder.js';
import type { EloEventInfo, EloMatchInput } from './elo-rating.js';

const params = { k: 32, initialRating: 1500 };
const names = new Map([['a', 'An'], ['b', 'Binh'], ['c', 'Cuong'], ['d', 'Dung']]);

function ev(n: number): EloEventInfo {
  const day = String(n).padStart(2, '0');
  return { eventId: `e${day}`, startDate: `2026-01-${day}`, endDate: `2026-01-${day}`, eventSlug: `e${day}`, eventName: `E${day}`, eventNameEn: null, eventTypeCode: 'A' };
}
function m(id: string, eventId: string, p1: string, p2: string, winnerSide = 1): EloMatchInput {
  return { matchId: id, matchNo: 1, eventId, resultType: 'NORMAL', winnerSide, games1: 3, games2: 0, side1PlayerId: p1, side2PlayerId: p2 };
}

describe('buildEloSnapshotRows', () => {
  it('returns [] without matches', () => {
    expect(buildEloSnapshotRows({ matches: [], events: new Map(), params, playerNames: names, previousRanks: new Map() })).toEqual([]);
  });

  it('ranks 1,2,2,4 with competition ranking and movement', () => {
    const events = new Map([['e01', ev(1)]]);
    const rows = buildEloSnapshotRows({
      matches: [m('1', 'e01', 'a', 'b'), m('2', 'e01', 'c', 'd')],
      events,
      params,
      playerNames: names,
      previousRanks: new Map([['b', 1], ['a', 4]]),
    });
    expect(rows.map((r) => [r.playerId, r.rank, r.points])).toEqual([
      ['a', 1, 1516], ['c', 1, 1516], ['b', 3, 1484], ['d', 3, 1484],
    ]);
    const a = rows.find((r) => r.playerId === 'a')!;
    expect(a).toMatchObject({ previousRank: 4, movement: 3, resultsCounted: 1 });
    expect(rows.find((r) => r.playerId === 'c')!.previousRank).toBeNull();
  });

  it('skips ranks after a tie', () => {
    const events = new Map([['e01', ev(1)]]);
    const five = new Map([...names, ['e', 'Em']]);
    const rows = buildEloSnapshotRows({
      matches: [m('1', 'e01', 'a', 'b'), m('2', 'e01', 'a', 'c'), m('3', 'e01', 'd', 'e'), m('4', 'e01', 'd', 'b')],
      events, params, playerNames: five, previousRanks: new Map(),
    });
    // a and d 1532; c and e 1484; b 1468
    expect(rows.map((r) => r.rank)).toEqual([1, 1, 3, 3, 5]);
  });

  it('keeps at most 20 events newest first and omits players with no rated match', () => {
    const events = new Map<string, EloEventInfo>();
    const matches: EloMatchInput[] = [];
    for (let i = 1; i <= 25; i++) {
      const e = ev(i);
      events.set(e.eventId, e);
      matches.push(m(`m${i}`, e.eventId, 'a', 'b'));
    }
    matches.push({ ...m('w', 'e01', 'c', 'd'), resultType: 'WALKOVER' });
    const rows = buildEloSnapshotRows({ matches, events, params, playerNames: names, previousRanks: new Map() });
    expect(rows.map((r) => r.playerId).sort()).toEqual(['a', 'b']);
    const a = rows.find((r) => r.playerId === 'a')!;
    expect(a.resultsCounted).toBe(25);
    expect(a.breakdown).toHaveLength(ELO_BREAKDOWN_MAX);
    expect(a.breakdown[0]!.earnedAt).toBe('2026-01-25');
    expect(a.breakdown[19]!.earnedAt).toBe('2026-01-06');
  });
});
