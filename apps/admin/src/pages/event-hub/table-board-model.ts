import type { ScheduleMatch, SessionRecord } from './schedule-types';

export type BoardBadge = { kind: 'busy'; playerName: string; tableLabel: string } | { kind: 'free' } | { kind: 'late'; minutes: number } | { kind: 'delay'; minutes: number };

export interface TableLane {
  tableId: string;
  label: string;
  /** Every LIVE match of the table, newest start first (a start on a busy table is only a warning, so there can be two). */
  live: ScheduleMatch[];
  next: ScheduleMatch | null;
  then: ScheduleMatch | null;
  /** The table has matches in this session, though none is left to play. */
  finished: boolean;
  badges: BoardBadge[];
  /** Umpire of the table for this session; null when none is assigned. */
  umpireName: string | null;
}

const MS_PER_MINUTE = 60_000;
// Same text as tableLabel() in schedule-types; kept local so this model loads without runtime imports.
const labelOf = (table: { code: string; displayName: string | null }) => table.displayName ?? table.code;
const byTurn = (a: ScheduleMatch, b: ScheduleMatch) => (a.orderInSession ?? Infinity) - (b.orderInSession ?? Infinity) || a.matchNo - b.matchNo;
const byStart = (a: ScheduleMatch, b: ScheduleMatch) => (b.startedAt ?? '').localeCompare(a.startedAt ?? '') || byTurn(a, b);
const playersOf = (match: ScheduleMatch) => [match.side1, match.side2].flatMap((side) => side?.players ?? []);

/** First player of `next` who plays a LIVE match on another table, with that table's label. */
function busyBadge(next: ScheduleMatch, tableId: string, live: ScheduleMatch[], labels: Map<string, string>): BoardBadge | null {
  const mine = playersOf(next);
  for (const other of live) {
    if (other.tableId === tableId) continue;
    const clash = playersOf(other).find((player) => mine.some((own) => own.id === player.id));
    if (clash) return { kind: 'busy', playerName: clash.fullName, tableLabel: labels.get(other.tableId ?? '') ?? 'bàn khác' };
  }
  return null;
}

/**
 * One lane per table in session order: every LIVE match, the next two SCHEDULED ones in turn order, and the badges HQ acts on. OFFICIAL matches are skipped.
 * `late` is false for a session that is not today's: unplayed matches of another day are not "late".
 */
export function tableLanes(session: Pick<SessionRecord, 'tables'>, matches: ScheduleMatch[], now: Date, late = true): TableLane[] {
  const labels = new Map(session.tables.map((table) => [table.tableId, labelOf(table)]));
  const liveAll = matches.filter((match) => match.status === 'LIVE');
  return session.tables.map((table) => {
    const own = matches.filter((match) => match.tableId === table.tableId).sort(byTurn);
    const live = own.filter((match) => match.status === 'LIVE').sort(byStart);
    const [next = null, then = null] = own.filter((match) => match.status === 'SCHEDULED');
    const badges: BoardBadge[] = [];
    const busy = next && busyBadge(next, table.tableId, liveAll, labels);
    if (busy) badges.push(busy);
    const minutes = late && next?.scheduledAt ? Math.floor((now.getTime() - new Date(next.scheduledAt).getTime()) / MS_PER_MINUTE) : 0;
    if (minutes >= 1) badges.push({ kind: 'late', minutes });
    if ((table.delayMinutes ?? 0) > 0) badges.push({ kind: 'delay', minutes: table.delayMinutes! });
    if (live.length === 0) badges.push({ kind: 'free' });
    return { tableId: table.tableId, label: labelOf(table), live, next, then, finished: own.length > 0 && live.length === 0 && !next, badges, umpireName: table.umpire?.name ?? null };
  });
}
