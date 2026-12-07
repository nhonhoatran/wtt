import type { MatchForecast } from '@kamito/shared';

const MINUTE_MS = 60_000;

/** One match of a table queue, in `orderInSession` order. `minutes` is the planning duration (override or format estimate). */
export interface ForecastQueueItem {
  id: string;
  status: 'SCHEDULED' | 'LIVE' | 'OFFICIAL';
  resultType: string | null;
  minutes: number;
  scheduledAt: Date | null;
  startedAt: Date | null;
  finishedAt: Date | null;
  officialAt: Date | null;
}

export interface ForecastOptions {
  now: Date;
  /** Desk "trễ +N phút" of the table. */
  delayMinutes: number;
  /** `schedule.minRestMinutes`. */
  minRestMinutes: number;
  /** False for a session that has already ended: its not-started matches keep their published time instead of moving to now. Default true. */
  clampToNow?: boolean;
}

const ms = (d: Date | null): number | null => (d ? d.getTime() : null);
const zeroDuration = (m: ForecastQueueItem) => m.resultType === 'WALKOVER' || m.resultType === 'BYE';

/**
 * Expected start of every SCHEDULED match of one table (D6). `scheduledAt` is never touched; this is derived on read.
 *  - the table is free when every LIVE match has ended and every finished one is done: LIVE end = startedAt + duration, never before now
 *    (a match running over must push the next one past now); finished (OFFICIAL, or LIVE with "Kết thúc trận" pressed) = finishedAt, else officialAt;
 *  - the SCHEDULED matches then queue in order from that moment, so a match started out of order delays the ones skipped before it;
 *  - expected start = max(scheduledAt + delay, end of the previous match, now): a match that has not started by its time cannot start in the past,
 *    which also pushes the chain after it (stated extension of D6, like the LIVE clamp). The "now" part applies only while the session is running
 *    (clampToNow); a session that has ended keeps the published times;
 *  - early: only the first SCHEDULED match right after an actually finished match on a table with nothing LIVE,
 *    at previous end + rest (never before now); later matches never move earlier than scheduledAt + delay.
 */
export function forecastTable(queue: readonly ForecastQueueItem[], { now, delayMinutes, minRestMinutes, clampToNow = true }: ForecastOptions): Map<string, MatchForecast> {
  const out = new Map<string, MatchForecast>();
  const nowMs = now.getTime();
  const isFinished = (m: ForecastQueueItem) => m.status === 'OFFICIAL' || (m.status === 'LIVE' && m.finishedAt !== null);
  let liveEnd: number | null = null;
  let finishedEnd: number | null = null;
  for (const m of queue) {
    const duration = zeroDuration(m) ? 0 : m.minutes * MINUTE_MS;
    if (isFinished(m)) {
      // A walkover or BYE never played: it says nothing about when the table became free.
      if (zeroDuration(m) && m.startedAt === null) continue;
      const end = ms(m.finishedAt) ?? ms(m.officialAt) ?? (ms(m.startedAt) ?? ms(m.scheduledAt) ?? nowMs) + duration;
      finishedEnd = Math.max(finishedEnd ?? end, end);
    } else if (m.status === 'LIVE') {
      const end = Math.max((ms(m.startedAt) ?? ms(m.scheduledAt) ?? nowMs) + duration, nowMs);
      liveEnd = Math.max(liveEnd ?? end, end);
    }
  }
  const free = liveEnd === null ? finishedEnd : finishedEnd === null ? liveEnd : Math.max(liveEnd, finishedEnd);
  let prevEnd: number | null = free;
  let prevActual = liveEnd === null && finishedEnd !== null;
  for (const m of queue) {
    if (m.status !== 'SCHEDULED') continue;
    const scheduled = ms(m.scheduledAt);
    if (scheduled === null) continue;
    const duration = zeroDuration(m) ? 0 : m.minutes * MINUTE_MS;
    const base = scheduled + delayMinutes * MINUTE_MS;
    let at = base;
    let early = false;
    if (prevEnd !== null && prevEnd > base) {
      at = prevEnd;
    } else if (prevEnd !== null && prevActual) {
      const pulled = Math.max(prevEnd + minRestMinutes * MINUTE_MS, nowMs);
      if (pulled < scheduled) {
        at = pulled;
        early = true;
      }
    }
    if (clampToNow) at = Math.max(at, nowMs);
    out.set(m.id, { at: new Date(at).toISOString(), early });
    prevEnd = at + duration;
    prevActual = false;
  }
  return out;
}
