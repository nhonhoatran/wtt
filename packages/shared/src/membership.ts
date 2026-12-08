import { PAYMENT_CODE_ALPHABET, PAYMENT_CODE_PREFIX, PAYMENT_CODE_RANDOM_LENGTH } from './registration-payment.js';

/** Annual membership (D3): one row per player and calendar year, marked by hand (no bank webhook). */

export const MEMBERSHIP_STATUSES = ['PENDING', 'PAID', 'WAIVED'] as const;
export type MembershipStatusName = (typeof MEMBERSHIP_STATUSES)[number];
/** What a year looks like for one player: a stored status, or no row at all. */
export type MembershipDisplayStatus = MembershipStatusName | 'NONE';
/** Admin list filter values (`filter[status]`). */
export const MEMBERSHIP_FILTER_STATUSES = ['PAID', 'WAIVED', 'PENDING', 'NONE'] as const;

/** Memo tag between the prefix and the random part: `KMT` + `HV` + 6 characters (11) vs a registration `KMT` + 6 (9). */
export const MEMBERSHIP_CODE_TAG = 'HV';
export const MEMBERSHIP_YEAR_MIN = 2000;
export const MEMBERSHIP_YEAR_MAX = 2100;
export const MEMBERSHIP_NOTE_MIN = 3;
export const MEMBERSHIP_NOTE_MAX = 500;
export const MEMBERSHIP_BULK_MAX = 200;
const DEFAULT_TIME_ZONE = 'Asia/Ho_Chi_Minh';

/** Paid or waived counts as a member for the year. */
export const isMembershipValid = (status: MembershipDisplayStatus): boolean => status === 'PAID' || status === 'WAIVED';

/** Year of an event's start: the DATE column is read as UTC so the local zone never shifts it. */
export function membershipYearOf(startDate: Date | string): number {
  return (startDate instanceof Date ? startDate : new Date(startDate)).getUTCFullYear();
}

/** Calendar year of `now` in the zone (an unknown zone falls back to Vietnam time). */
export function currentMembershipYear(now: Date, timeZone: string = DEFAULT_TIME_ZONE): number {
  const year = (zone: string) => Number(new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric' }).format(now));
  try {
    return year(timeZone);
  } catch {
    return year(DEFAULT_TIME_ZONE);
  }
}

const compact = (input: string): string => input.replace(/[\s-]+/g, '').toUpperCase();
const RANDOM = `[${PAYMENT_CODE_ALPHABET}]{${PAYMENT_CODE_RANDOM_LENGTH}}`;
const STORED_CODE = new RegExp(`^[A-Z0-9]{2,6}${MEMBERSHIP_CODE_TAG}${RANDOM}$`);

/** ' kmt hv 7f3k-9q ' and 'HV7F3K9Q' both give 'KMTHV7F3K9Q' with the current prefix; anything else gives null. */
export function normalizeMembershipCode(input: string, prefix: string = PAYMENT_CODE_PREFIX): string | null {
  const text = compact(input);
  const body = text.startsWith(prefix) && text.length === prefix.length + MEMBERSHIP_CODE_TAG.length + PAYMENT_CODE_RANDOM_LENGTH ? text.slice(prefix.length) : text;
  return new RegExp(`^${MEMBERSHIP_CODE_TAG}${RANDOM}$`).test(body) ? `${prefix}${body}` : null;
}

/** A full code of any earlier prefix, as typed (search keeps finding codes issued before the prefix setting changed). */
export function normalizeStoredMembershipCode(input: string): string | null {
  const text = compact(input);
  return STORED_CODE.test(text) ? text : null;
}

/** First membership code inside free text (a pasted bank-statement line), or null. */
export function membershipCodeInText(text: string, prefix: string = PAYMENT_CODE_PREFIX): string | null {
  const match = new RegExp(`${prefix}${MEMBERSHIP_CODE_TAG}${RANDOM}(?![A-Za-z0-9])`, 'i').exec(text);
  return match ? match[0].toUpperCase() : null;
}

/** The calendar day (YYYY-MM-DD) of an instant in a zone; an unknown zone falls back to Vietnam time. */
export function membershipDayOf(instant: Date, timeZone: string = DEFAULT_TIME_ZONE): string {
  const day = (zone: string) => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant);
  try {
    return day(timeZone);
  } catch {
    return day(DEFAULT_TIME_ZONE);
  }
}
