import type { BreakdownItem, IsoDate } from './types.js';

export interface EloParams {
  k: number;
  initialRating: number;
}

export interface EloMatchInput {
  matchId: string;
  matchNo: number;
  eventId: string;
  resultType: string | null;
  winnerSide: number | null;
  games1: number | null;
  games2: number | null;
  side1PlayerId: string | null;
  side2PlayerId: string | null;
  /** Optional guards; the worker loader already filters them in SQL. Absent = counted. */
  status?: string;
  isVoided?: boolean;
}

export interface EloEventInfo {
  eventId: string;
  startDate: IsoDate;
  endDate: IsoDate;
  eventSlug: string | null;
  eventName: string | null;
  eventNameEn: string | null;
  eventTypeCode: string | null;
}

export interface EloBreakdownItem extends BreakdownItem {
  matches: number;
  wins: number;
  ratingAfter: number;
}

export interface EloPlayerState {
  rating: number;
  matches: number;
  /** Oldest event first. */
  history: EloBreakdownItem[];
}

/** Standard Elo expectation: 1 / (1 + 10^((opponent - rating) / 400)). */
export function expectedScore(rating: number, opponent: number): number {
  return 1 / (1 + 10 ** ((opponent - rating) / 400));
}

/** E3: NORMAL counts; RETIRED counts once at least one game was finished; everything else does not. */
export function isRatedResult(m: EloMatchInput): boolean {
  if (m.isVoided === true) return false;
  if (m.status !== undefined && m.status !== 'OFFICIAL') return false;
  if (!m.side1PlayerId || !m.side2PlayerId || m.side1PlayerId === m.side2PlayerId) return false;
  if (m.winnerSide !== 1 && m.winnerSide !== 2) return false;
  if (m.resultType === 'NORMAL') return true;
  if (m.resultType === 'RETIRED') return (m.games1 ?? 0) + (m.games2 ?? 0) >= 1;
  return false;
}

/** Code-unit comparison: the order never depends on ICU locale data. */
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function compareEvents(a: EloEventInfo, b: EloEventInfo): number {
  return cmp(a.endDate, b.endDate) || cmp(a.startDate, b.startDate) || cmp(a.eventId, b.eventId);
}

function compareMatches(a: EloMatchInput, b: EloMatchInput): number {
  return a.matchNo - b.matchNo || cmp(a.matchId, b.matchId);
}

/**
 * Replays rated matches event by event (E2): every match of an event uses the ratings from before the event,
 * deltas are summed and applied at the end of the event. Ratings stay real numbers; rounding is for output only (E10).
 */
export function replayElo(
  matches: EloMatchInput[],
  events: ReadonlyMap<string, EloEventInfo>,
  params: EloParams,
): Map<string, EloPlayerState> {
  const byEvent = new Map<string, EloMatchInput[]>();
  for (const m of matches) {
    if (!events.has(m.eventId) || !isRatedResult(m)) continue;
    const list = byEvent.get(m.eventId);
    if (list) list.push(m);
    else byEvent.set(m.eventId, [m]);
  }

  const players = new Map<string, EloPlayerState>();
  const ratingOf = (id: string): number => players.get(id)?.rating ?? params.initialRating;
  const orderedEvents = [...byEvent.keys()].map((id) => events.get(id)!).sort(compareEvents);

  for (const event of orderedEvents) {
    const delta = new Map<string, number>();
    const played = new Map<string, { matches: number; wins: number }>();
    for (const m of byEvent.get(event.eventId)!.sort(compareMatches)) {
      const p1 = m.side1PlayerId!;
      const p2 = m.side2PlayerId!;
      const s1 = m.winnerSide === 1 ? 1 : 0;
      const change = params.k * (s1 - expectedScore(ratingOf(p1), ratingOf(p2)));
      delta.set(p1, (delta.get(p1) ?? 0) + change);
      delta.set(p2, (delta.get(p2) ?? 0) - change);
      for (const [id, won] of [[p1, s1 === 1], [p2, s1 === 0]] as const) {
        const rec = played.get(id) ?? { matches: 0, wins: 0 };
        rec.matches += 1;
        if (won) rec.wins += 1;
        played.set(id, rec);
      }
    }
    for (const [id, change] of delta) {
      const state = players.get(id) ?? { rating: params.initialRating, matches: 0, history: [] };
      const before = Math.round(state.rating);
      state.rating += change;
      const rec = played.get(id)!;
      state.matches += rec.matches;
      state.history.push({
        ledgerId: `elo:${event.eventId}`,
        eventId: event.eventId,
        eventSlug: event.eventSlug,
        eventName: event.eventName,
        eventNameEn: event.eventNameEn,
        eventTypeCode: event.eventTypeCode,
        stageCode: null,
        points: Math.round(state.rating) - before,
        earnedAt: event.endDate,
        expiresAt: event.endDate,
        matches: rec.matches,
        wins: rec.wins,
        ratingAfter: Math.round(state.rating),
      });
      players.set(id, state);
    }
  }
  return players;
}
