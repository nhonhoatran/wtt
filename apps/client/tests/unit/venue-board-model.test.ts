import { describe, expect, it } from 'vitest';
import type { PublicMatchCard, PublicSchedule } from '@kamito/shared';
import { boardLanes, pickBoardSession } from '../../src/components/schedule/venue-board-model';

// Only the fields the model reads; the rest of a match card is irrelevant to lane building.
const match = (matchNo: number, status: PublicMatchCard['status']): PublicMatchCard => ({ matchNo, status } as PublicMatchCard);
const table = (code: string, matches: PublicMatchCard[]) => ({ code, displayName: null, matches });
const session = (code: string, date: string, start = '01:00', end: string | null = null, tables: ReturnType<typeof table>[] = []) =>
  ({ code, name: null, nameEn: null, date, startsAt: `${date}T${start}:00Z`, endsAt: end ? `${date}T${end}:00Z` : null, venue: null, tables });
const schedule = (sessions: ReturnType<typeof session>[]) => ({ sessions } as unknown as PublicSchedule);

describe('boardLanes', () => {
  it('keeps the served table order; the LIVE match is on now, the next two SCHEDULED follow', () => {
    const lanes = boardLanes(session('S1', '2026-12-01', '01:00', null, [
      table('T2', [match(4, 'LIVE'), match(5, 'SCHEDULED'), match(6, 'SCHEDULED')]),
      table('T1', [match(1, 'SCHEDULED')]),
    ]));
    expect(lanes.map((l) => l.table.code)).toEqual(['T2', 'T1']);
    expect(lanes[0]!.live.map((r) => r.match.matchNo)).toEqual([4]);
    expect(lanes[0]!.next?.match.matchNo).toBe(5);
    expect(lanes[0]!.then?.match.matchNo).toBe(6);
    expect(lanes[1]!.live).toEqual([]);
    expect(lanes[1]!.next?.match.matchNo).toBe(1);
    expect(lanes[1]!.then).toBeNull();
  });

  it('skips OFFICIAL matches and counts LIVE + earlier SCHEDULED matches ahead', () => {
    const [lane] = boardLanes(session('S1', '2026-12-01', '01:00', null, [
      table('T1', [match(1, 'OFFICIAL'), match(2, 'LIVE'), match(3, 'SCHEDULED'), match(4, 'SCHEDULED'), match(5, 'SCHEDULED')]),
    ]));
    expect(lane!.live[0]).toMatchObject({ matchesAhead: 0, match: { matchNo: 2 } });
    expect(lane!.next).toMatchObject({ matchesAhead: 1, match: { matchNo: 3 } });
    expect(lane!.then).toMatchObject({ matchesAhead: 2, match: { matchNo: 4 } });
  });

  it('shows a LIVE match played out of order, wherever it sits, and every LIVE match on the table', () => {
    const [lane] = boardLanes(session('S1', '2026-12-01', '01:00', null, [
      table('T1', [match(1, 'SCHEDULED'), match(2, 'SCHEDULED'), match(3, 'LIVE'), match(4, 'LIVE')]),
    ]));
    expect(lane!.live.map((r) => r.match.matchNo)).toEqual([3, 4]);
    expect(lane!.next).toMatchObject({ matchesAhead: 2, match: { matchNo: 1 } });
    expect(lane!.then).toMatchObject({ matchesAhead: 3, match: { matchNo: 2 } });
  });

  it('without a LIVE match the first SCHEDULED one has nothing ahead; a finished table is empty', () => {
    const lanes = boardLanes(session('S1', '2026-12-01', '01:00', null, [table('T1', [match(1, 'OFFICIAL'), match(2, 'SCHEDULED')]), table('T2', [match(3, 'OFFICIAL')])]));
    expect(lanes[0]!.next).toMatchObject({ matchesAhead: 0, match: { matchNo: 2 } });
    expect(lanes[1]).toMatchObject({ live: [], next: null, then: null });
  });
});

describe('pickBoardSession', () => {
  const day = '2026-12-01';
  const at = (time: string) => new Date(`${day}T${time}:00Z`);
  const twoSessions = schedule([session('PM', day, '06:00', '10:00'), session('AM', day, '01:00', '05:00'), session('OLD', '2026-11-30', '01:00')]);

  it('uses a listed requested code', () => expect(pickBoardSession(twoSessions, 'OLD', day, at('02:00'))).toBe('OLD'));
  it('picks the session running now', () => {
    expect(pickBoardSession(twoSessions, 'nope', day, at('02:00'))).toBe('AM');
    expect(pickBoardSession(twoSessions, null, day, at('07:00'))).toBe('PM');
  });
  it('picks the next session today between sessions, and before the first', () => {
    expect(pickBoardSession(twoSessions, null, day, at('05:30'))).toBe('PM');
    expect(pickBoardSession(twoSessions, null, day, at('00:10'))).toBe('AM');
  });
  it('picks the last session of today once all are over', () => expect(pickBoardSession(twoSessions, null, day, at('11:00'))).toBe('PM'));
  it('treats a session without an end as running until the next one starts', () => {
    const open = schedule([session('AM', day, '01:00'), session('PM', day, '06:00')]);
    expect(pickBoardSession(open, null, day, at('04:00'))).toBe('AM');
    expect(pickBoardSession(open, null, day, at('06:30'))).toBe('PM');
  });
  it('with nothing today picks the next upcoming session, else the last one', () => {
    const days = schedule([session('D1', '2026-11-30'), session('D3', '2026-12-03'), session('D2', '2026-12-02')]);
    expect(pickBoardSession(days, null, day, at('08:00'))).toBe('D2');
    expect(pickBoardSession(days, null, '2026-12-09', at('08:00'))).toBe('D3');
  });
  it('returns null without sessions', () => expect(pickBoardSession(schedule([]), 'S1', day, at('08:00'))).toBeNull());
});
