import { todayInTimezone, type AdminRegistrationWindowView, type RegistrationWindowInput } from '@kamito/shared';
import { fieldError } from '../../common/validation/parse-body.js';
import { instantToHhmm, zonedTimeToInstant } from '../sessions/session-time.js';

export interface WindowColumns {
  registrationOpensAt: Date | null;
  registrationClosesAt: Date | null;
}

export const WINDOW_COLUMN_KEYS = ['registrationOpensAt', 'registrationClosesAt'] as const;

function assertOrdered(columns: WindowColumns): WindowColumns {
  const { registrationOpensAt: opens, registrationClosesAt: closes } = columns;
  if (opens && closes && opens.getTime() >= closes.getTime()) {
    throw fieldError('registrationWindow', 'Giờ đóng phải sau giờ mở');
  }
  return columns;
}

/** Wall clock typed in the event timezone -> UTC instants; `null` clears both. Re-checks the order after DST conversion. */
export function windowColumns(input: RegistrationWindowInput, timezone: string): WindowColumns {
  if (!input) return { registrationOpensAt: null, registrationClosesAt: null };
  return assertOrdered({
    registrationOpensAt: zonedTimeToInstant(input.opensDate, input.opensTime, timezone),
    registrationClosesAt: zonedTimeToInstant(input.closesDate, input.closesTime, timezone),
  });
}

/** Timezone change without a new window: keep the wall clock (08:00 stays 08:00), like the sessions do. */
export function reconvertWindow(current: WindowColumns, from: string, to: string): WindowColumns | null {
  const { registrationOpensAt: opens, registrationClosesAt: closes } = current;
  if (!opens || !closes || from === to) return null;
  const move = (instant: Date) => zonedTimeToInstant(todayInTimezone(from, instant), instantToHhmm(instant, from), to);
  return assertOrdered({ registrationOpensAt: move(opens), registrationClosesAt: move(closes) });
}

/** Stored instants -> what the admin typed (wall clock in the event timezone) plus the ISO instants. */
export function windowView(row: WindowColumns, timezone: string): AdminRegistrationWindowView | null {
  const { registrationOpensAt: opens, registrationClosesAt: closes } = row;
  if (!opens || !closes) return null;
  return {
    opensDate: todayInTimezone(timezone, opens),
    opensTime: instantToHhmm(opens, timezone),
    closesDate: todayInTimezone(timezone, closes),
    closesTime: instantToHhmm(closes, timezone),
    opensAt: opens.toISOString(),
    closesAt: closes.toISOString(),
  };
}
