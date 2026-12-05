import type { Locale } from '../i18n/locales';

const INTL_LOCALE: Record<Locale, string> = { vi: 'vi-VN', en: 'en-GB' };

const matchTimeFormat = (locale: Locale, timeZone: string) => new Intl.DateTimeFormat(INTL_LOCALE[locale], {
  timeZone,
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/**
 * Short date and time in the event's own time zone, whatever zone the server runs in. Vietnamese is always "dd/MM HH:mm"
 * (built from parts: vi-VN prints "HH:mm dd-MM" under current ICU); English keeps its locale's own order.
 */
export function formatMatchTime(iso: string, locale: Locale, timeZone: string): string {
  const format = matchTimeFormat(locale, timeZone);
  const date = new Date(iso);
  if (locale !== 'vi') return format.format(date);
  const parts = format.formatToParts(date);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  // Some ICU builds print midnight as "24"; a match time is 00 then.
  const hour = part('hour') === '24' ? '00' : part('hour');
  return `${part('day')}/${part('month')} ${hour}:${part('minute')}`;
}

// Calendar dates (YYYY-MM-DD) carry no zone; formatting them in UTC keeps the day as written.
const dayFormat = (locale: Locale, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(INTL_LOCALE[locale], { timeZone: 'UTC', ...opts });

const asDate = (day: string) => new Date(`${day}T00:00:00Z`);

/** "12/03 – 15/03/2026"; one day prints once. */
export function formatDateRange(start: string, end: string, locale: Locale): string {
  const full = dayFormat(locale, { day: '2-digit', month: '2-digit', year: 'numeric' });
  if (start === end) return full.format(asDate(start));
  const short = dayFormat(locale, { day: '2-digit', month: '2-digit' });
  return `${(start.slice(0, 4) === end.slice(0, 4) ? short : full).format(asDate(start))} – ${full.format(asDate(end))}`;
}

/** "Tháng 3 năm 2026" / "March 2026" from YYYY-MM. */
export function formatMonth(month: string, locale: Locale): string {
  return dayFormat(locale, { month: 'long', year: 'numeric' }).format(asDate(`${month}-01`));
}

/** "03/2026": month and year of a calendar date (YYYY-MM-DD), independent of the server time zone. */
export function formatMonthYear(day: string, locale: Locale): string {
  // Built from parts: vi-VN prints "tháng 03, 2026" for this pattern.
  const parts = dayFormat(locale, { month: '2-digit', year: 'numeric' }).formatToParts(asDate(day));
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${part('month')}/${part('year')}`;
}

/** Short day label for a date chooser: "T7 14/11" / "Sat 14/11". */
export function formatDay(day: string, locale: Locale): string {
  return dayFormat(locale, { weekday: 'short', day: '2-digit', month: '2-digit' }).format(asDate(day));
}

/** Full calendar date, independent of the server's time zone. */
export function formatFullDate(day: string, locale: Locale): string {
  return dayFormat(locale, { day: '2-digit', month: '2-digit', year: 'numeric' }).format(asDate(day));
}

/** "14/03": day and month of a calendar date (YYYY-MM-DD), independent of the server time zone. */
export function formatShortDay(day: string, locale: Locale): string {
  const parts = dayFormat(locale, { day: '2-digit', month: '2-digit' }).formatToParts(asDate(day));
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${part('day')}/${part('month')}`;
}

/** "14:30" in the event time zone. */
export function formatClock(iso: string, locale: Locale, timeZone: string): string {
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], { timeZone, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
}

/** "14/03/2027" of an instant, read in the event time zone. */
export function formatInstantDate(iso: string, locale: Locale, timeZone: string): string {
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], { timeZone, day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(iso));
}
