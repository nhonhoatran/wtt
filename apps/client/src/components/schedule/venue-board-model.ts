import type { PublicMatchCard, PublicSchedule, PublicScheduleTable } from '@kamito/shared';

type Session = PublicSchedule['sessions'][number];

export interface BoardRow { match: PublicMatchCard; matchesAhead: number }
export interface BoardLane { table: PublicScheduleTable; live: BoardRow[]; next: BoardRow | null; then: BoardRow | null }

/**
 * One lane per table in the served order. Every LIVE match is "on now", whatever its order; finished matches are skipped.
 * `matchesAhead` of a queued match = LIVE matches on the table + SCHEDULED matches before it.
 */
export function boardLanes(session: Session): BoardLane[] {
  return session.tables.map((table) => {
    const open = table.matches.filter((match) => match.status !== 'OFFICIAL');
    const live = open.filter((match) => match.status === 'LIVE').map((match): BoardRow => ({ match, matchesAhead: 0 }));
    const queue = open.filter((match) => match.status !== 'LIVE').map((match, index): BoardRow => ({ match, matchesAhead: live.length + index }));
    return { table, live, next: queue[0] ?? null, then: queue[1] ?? null };
  });
}

/**
 * Which session a screen without `?session=` shows. A listed requested code wins. Otherwise, among today's sessions
 * (event timezone): the one running now, else the next one today, else the last one today. With none today: the next
 * upcoming session, else the last one. A session with no end runs until the next one starts.
 */
export function pickBoardSession(schedule: PublicSchedule, requested: string | null, today: string, now: Date = new Date()): string | null {
  const sessions = [...schedule.sessions].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const listed = requested ? sessions.find((s) => s.code === requested) : undefined;
  if (listed) return listed.code;
  const at = now.getTime();
  const todays = sessions.filter((s) => s.date === today);
  if (todays.length > 0) {
    const running = todays.find((s, i) => {
      const end = s.endsAt ?? todays[i + 1]?.startsAt;
      return Date.parse(s.startsAt) <= at && (end === undefined || at < Date.parse(end));
    });
    return (running ?? todays.find((s) => Date.parse(s.startsAt) > at) ?? todays[todays.length - 1]!).code;
  }
  return (sessions.find((s) => s.date > today) ?? sessions[sessions.length - 1])?.code ?? null;
}
