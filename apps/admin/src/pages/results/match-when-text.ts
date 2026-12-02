import { gamesToWin } from '@kamito/competition-engine';
import { timeInZone } from '../event-hub/schedule-types';
import { matchTableLabel } from '../event-hub/table-display-name';
import { infoLine } from './match-conflict-text';
import type { MatchDetail } from './match-types';

/** Wall-clock time with seconds in the event's timezone, like the "Giờ" column. */
export const clockInZone = (timestamp: number, timeZone: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(timestamp);

/** "HH:mm, Thứ Tư 12/11/2025" in the event timezone. */
export function whenText(iso: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('vi-VN', { timeZone, weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' }).formatToParts(new Date(iso));
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
  const weekday = part('weekday').replace(/^./, (char) => char.toUpperCase());
  return `${timeInZone(iso, timeZone)}, ${weekday} ${part('day')}/${part('month')}/${part('year')}`;
}

/** Table and time, the umpire when there is one, then the rules of the match, all taken from the match data. */
export function matchInfoLine(detail: MatchDetail, timeZone: string): string {
  const { bestOf, pointsPerGame, winBy } = detail.format;
  return infoLine({
    table: matchTableLabel(detail),
    when: detail.scheduledAt ? whenText(detail.scheduledAt, timeZone) : null,
    umpire: detail.umpire?.name ?? null,
    rules: `Thắng ${gamesToWin(detail.format)}/${bestOf} ván · Ván ${pointsPerGame} điểm, cách ${winBy}`,
  });
}
