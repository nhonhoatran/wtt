import type { ScheduleMatch } from './schedule-types';

export interface PickReconcile {
  /** The selection to keep: the fresh copy of the picked match, or null when it can no longer be placed. */
  picked: ScheduleMatch | null;
  /** Set when the selection was dropped because the match is no longer SCHEDULED (started, finished...). */
  dropped: ScheduleMatch | null;
  /** Why the pick ended: it left the session (moved away or removed) or it is no longer SCHEDULED. */
  reason: 'gone' | 'not-scheduled' | null;
}

export interface GridContext {
  /** Session the grid shows. */
  sessionId: string;
  /** The grid list was cut short, so a missing match proves nothing. */
  truncated?: boolean;
}

const slotSignature = (match: ScheduleMatch) =>
  JSON.stringify([match.scheduleVersion, match.status, match.sessionId, match.tableId, match.orderInSession, match.conflicts ?? []]);

/**
 * The operator's pick is local UI state (a match id and the copy they clicked); the grid rows, slots, versions and
 * conflicts are server-derived and replaced on every 15 s refresh. After a refresh the pick follows the fresh copy of
 * the same match, so the next move sends the version the screen now shows, and a conflict warning recomputes.
 * A pick that was placed in this session but is missing from a complete grid is dropped (moved away or removed).
 * A match that is not in the grid for another reason (still unscheduled, or in another session) is left as picked.
 * Returns the same `picked` reference when nothing about it changed, so effects that call this cannot loop.
 */
export function reconcilePick(picked: ScheduleMatch | null, gridMatches: readonly ScheduleMatch[], context?: GridContext): PickReconcile {
  if (!picked) return { picked: null, dropped: null, reason: null };
  const fresh = gridMatches.find((match) => match.id === picked.id);
  if (!fresh) {
    const gone = context && !context.truncated && picked.sessionId === context.sessionId;
    return gone ? { picked: null, dropped: picked, reason: 'gone' } : { picked, dropped: null, reason: null };
  }
  if (fresh.status !== 'SCHEDULED') return { picked: null, dropped: fresh, reason: 'not-scheduled' };
  return { picked: slotSignature(fresh) === slotSignature(picked) ? picked : fresh, dropped: null, reason: null };
}
