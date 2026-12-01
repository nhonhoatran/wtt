import type { FollowStorage } from '../followed-players';

/** The time and table each match had when this browser last showed it on /account; public data only, no PII. */
export const SEEN_SCHEDULE_KEY = 'kamito.seenSchedule';
export const MAX_SEEN = 200;

export interface SeenItem {
  /** `${eventSlug}:${matchNo}` */
  key: string;
  scheduledAt: string | null;
  /** The table as the card prints it. */
  table: string | null;
}

export interface ScheduleChange {
  timeFrom?: string;
  timeTo?: string;
  tableFrom?: string;
  tableTo?: string;
}

type SeenEntry = [key: string, scheduledAt: string | null, table: string | null];

const isEntry = (value: unknown): value is SeenEntry =>
  Array.isArray(value) && value.length === 3 && typeof value[0] === 'string'
  && (value[1] === null || typeof value[1] === 'string') && (value[2] === null || typeof value[2] === 'string');

/** Oldest first; anything unreadable (missing, malformed, throwing storage) is an empty list. */
function readSeen(storage: FollowStorage | null): SeenEntry[] {
  if (!storage) return [];
  try {
    const parsed: unknown = JSON.parse(storage.getItem(SEEN_SCHEDULE_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter(isEntry).slice(-MAX_SEEN) : [];
  } catch {
    return [];
  }
}

/** What moved since the last visit; a match never shown before has no change. Both sides must be set to count as a move. */
export function diffSeen(storage: FollowStorage | null, items: SeenItem[]): Map<string, ScheduleChange> {
  const stored = new Map(readSeen(storage).map(([key, scheduledAt, table]) => [key, { scheduledAt, table }]));
  const changes = new Map<string, ScheduleChange>();
  for (const item of items) {
    const before = stored.get(item.key);
    if (!before) continue;
    const change: ScheduleChange = {};
    if (before.scheduledAt && item.scheduledAt && Date.parse(before.scheduledAt) !== Date.parse(item.scheduledAt)) {
      change.timeFrom = before.scheduledAt;
      change.timeTo = item.scheduledAt;
    }
    if (before.table && item.table && before.table !== item.table) {
      change.tableFrom = before.table;
      change.tableTo = item.table;
    }
    if (Object.keys(change).length > 0) changes.set(item.key, change);
  }
  return changes;
}

/** Saves what is shown now; the newest 200 matches are kept. Storage failures are ignored. */
export function remember(storage: FollowStorage | null, items: SeenItem[]): void {
  if (!storage) return;
  const keys = new Set(items.map((item) => item.key));
  const kept = readSeen(storage).filter(([key]) => !keys.has(key));
  const next = [...kept, ...items.map((item): SeenEntry => [item.key, item.scheduledAt, item.table])].slice(-MAX_SEEN);
  try {
    storage.setItem(SEEN_SCHEDULE_KEY, JSON.stringify(next));
  } catch {
    // Blocked or full: the next visit simply shows no note.
  }
}
