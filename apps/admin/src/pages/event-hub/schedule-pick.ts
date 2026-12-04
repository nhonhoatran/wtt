import type { ScheduleMatch } from './schedule-types';

export interface PickReconcile {
  /** The selection to keep: the fresh copy of the picked match, or null when it can no longer be placed. */
  picked: ScheduleMatch | null;
  /** Set when the selection was dropped because the match is no longer SCHEDULED (started, finished...). */
  dropped: ScheduleMatch | null;
}

const slotSignature = (match: ScheduleMatch) =>
  JSON.stringify([match.scheduleVersion, match.status, match.sessionId, match.tableId, match.orderInSession, match.conflicts ?? []]);

/**
 * The operator's pick is local UI state (a match id and the copy they clicked); the grid rows, slots, versions and
 * conflicts are server-derived and replaced on every 15 s refresh. After a refresh the pick follows the fresh copy of
 * the same match, so the next move sends the version the screen now shows, and a conflict warning recomputes.
 * A match that is not in the refreshed session grid (still unscheduled, or in another session) is left as picked.
 * Returns the same `picked` reference when nothing about it changed, so effects that call this cannot loop.
 */
export function reconcilePick(picked: ScheduleMatch | null, gridMatches: readonly ScheduleMatch[]): PickReconcile {
  if (!picked) return { picked: null, dropped: null };
  const fresh = gridMatches.find((match) => match.id === picked.id);
  if (!fresh) return { picked, dropped: null };
  if (fresh.status !== 'SCHEDULED') return { picked: null, dropped: fresh };
  return { picked: slotSignature(fresh) === slotSignature(picked) ? picked : fresh, dropped: null };
}
