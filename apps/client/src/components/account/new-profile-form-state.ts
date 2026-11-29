import { PERSON_MIN_BIRTH_DATE, PUBLIC_NEW_PROFILE_NAME_MAX, PUBLIC_NEW_PROFILE_NAME_MIN, isRealCalendarDate } from '@kamito/shared';

export interface NewProfileValues {
  fullName: string;
  gender: string;
  birthDate: string;
}

/** Today as YYYY-MM-DD (UTC, the same day the API compares against); used for the date input `max`. */
export const todayIso = (now: Date = new Date()): string => now.toISOString().slice(0, 10);

export function isBirthDateValid(birthDate: string, today: string): boolean {
  return isRealCalendarDate(birthDate) && birthDate >= PERSON_MIN_BIRTH_DATE && birthDate <= today;
}

/** Submit stays disabled until every required field would pass the server's check. */
export function isNewProfileValid(values: NewProfileValues, today: string): boolean {
  const name = values.fullName.trim();
  return (
    name.length >= PUBLIC_NEW_PROFILE_NAME_MIN &&
    name.length <= PUBLIC_NEW_PROFILE_NAME_MAX &&
    (values.gender === 'MALE' || values.gender === 'FEMALE') &&
    isBirthDateValid(values.birthDate, today)
  );
}

/** "2010-03-07" -> "07/03/2010"; anything else is returned unchanged. */
export function formatBirthDate(birthDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : birthDate;
}
