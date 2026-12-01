'use client';

import { useEffect, useState } from 'react';
import type { Locale } from '../../i18n/locales';
import { formatClock, formatInstantDate, formatMatchTime } from '../../lib/format-date-time';
import { browserStorage } from '../../lib/followed-players';
import { diffSeen, remember, type ScheduleChange } from '../../lib/public-account/seen-schedule';
import { StatusPill } from '../common/status-pill';
import styles from './account.module.css';

interface Props {
  /** `${eventSlug}:${matchNo}` */
  itemKey: string;
  status: string;
  scheduledAt: string | null;
  /** The table as the card prints it (display name or "Bàn {code}"), so note and card agree. */
  table: string | null;
  timeZone: string;
  locale: Locale;
  /** Dictionary `account.matches`: `{from}` and `{to}` placeholders. */
  copy: { timeChanged: string; tableChanged: string };
}

// Local on purpose: `format` lives in i18n/get-dictionary.ts, which imports both dictionaries and would ship them to the browser.
const fill = (template: string, from: string, to: string) => template.replace('{from}', from).replace('{to}', to);

/** Same day: clock only ("10:40 → 11:10"); another day: date and clock on both sides. */
function timeRange(from: string, to: string, locale: Locale, timeZone: string): [string, string] {
  const sameDay = formatInstantDate(from, locale, timeZone) === formatInstantDate(to, locale, timeZone);
  const show = (iso: string) => (sameDay ? formatClock(iso, locale, timeZone) : formatMatchTime(iso, locale, timeZone));
  return [show(from), show(to)];
}

/**
 * Marks a SCHEDULED match whose time or table differs from what this browser last showed. The snapshot is saved right
 * after, so the note stays until the next reload. Per-browser by design: nothing on the first visit, nothing server-side.
 */
export function ScheduleChangeNotes({ itemKey, status, scheduledAt, table, timeZone, locale, copy }: Props) {
  const [change, setChange] = useState<ScheduleChange | null>(null);
  useEffect(() => {
    if (status !== 'SCHEDULED') return;
    const storage = browserStorage();
    const item = { key: itemKey, scheduledAt, table };
    const found = diffSeen(storage, [item]).get(itemKey);
    // Never reset to null: a dev double-run finds the snapshot already saved and must not hide the note.
    if (found) setChange(found);
    remember(storage, [item]);
  }, [status, itemKey, scheduledAt, table]);
  if (!change) return null;
  return (
    <p role="status" className={styles.changeNotes}>
      {change.timeFrom && change.timeTo && <StatusPill variant="pending" label={fill(copy.timeChanged, ...timeRange(change.timeFrom, change.timeTo, locale, timeZone))} />}
      {change.tableFrom && change.tableTo && <StatusPill variant="pending" label={fill(copy.tableChanged, change.tableFrom, change.tableTo)} />}
    </p>
  );
}
