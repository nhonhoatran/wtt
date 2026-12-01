import { z } from 'zod';
import { PUBLIC_AUTH_LOCALES } from './public-auth-contract.js';
import { PLAYER_CLUB_MAX_LENGTH } from './public-player-slug.js';

/** Contract of the signed-in visitor endpoints (lookup, claims, registrations); base `/api/v1/public/account`. */

export const PUBLIC_ACCOUNT_SEGMENT = 'public/account';

export const PUBLIC_ACCOUNT_ROUTES = {
  lookup: 'players/lookup',
  claims: 'claims',
  newProfile: 'claims/new-profile',
  registrations: 'registrations',
  matches: 'matches',
  registrationContext: (slug: string) => `events/${slug}/registration`,
  cancel: (id: string) => `registrations/${id}/cancel`,
  receipt: (id: string) => `registrations/${id}/receipt`,
} as const;

export const PUBLIC_LOOKUP_LIMIT = 10;
export const PUBLIC_LOOKUP_MIN = 3;
export const PUBLIC_LOOKUP_MAX = 80;
/** Pending CLAIM_EXISTING requests per user. */
export const PUBLIC_CLAIM_PENDING_MAX = 5;
/** Pending NEW_PROFILE requests per user, counted separately; same `CLAIM_LIMIT` code. */
export const PUBLIC_NEW_PROFILE_PENDING_MAX = 5;
export const PUBLIC_REGISTRATION_PENDING_MAX = 20;
export const PUBLIC_ACCOUNT_LIST_MAX = 100;

export const PUBLIC_NEW_PROFILE_NAME_MIN = 2;
export const PUBLIC_NEW_PROFILE_NAME_MAX = 120;
export const PERSON_MIN_BIRTH_DATE = '1900-01-01';

export type PublicAccountErrorCode =
  | 'SUB_EVENT_NOT_FOUND'
  | 'PLAYER_NOT_FOUND'
  | 'PLAYER_UNAVAILABLE'
  | 'CLAIM_EXISTS'
  | 'CLAIM_LIMIT'
  | 'EVENT_NOT_FOUND'
  | 'REGISTRATION_CLOSED'
  | 'ALREADY_ENTERED'
  | 'REGISTRATION_EXISTS'
  | 'REGISTRATION_LIMIT'
  | 'PLAYER_NOT_OWNED'
  | 'ENTRY_INELIGIBLE'
  | 'REGISTRATION_NOT_FOUND'
  | 'REGISTRATION_NOT_PENDING'
  | 'PAYMENT_UNAVAILABLE'
  | 'PAYMENT_NOT_AWAITING'
  | 'RECEIPT_INVALID'
  | 'RECEIPT_TOO_LARGE'
  | 'RECEIPT_UPLOAD_UNAVAILABLE'
  | 'UNAUTHORIZED'
  | 'RATE_LIMITED'
  | 'SERVICE_UNAVAILABLE'
  | 'VALIDATION_FAILED';

/** True for a real calendar day written `YYYY-MM-DD` (rejects 2010-02-30). */
export function isRealCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** Full date of birth: a real day, not before 1900-01-01 and not after today (UTC). */
export const personBirthDateSchema = z
  .string()
  .refine(isRealCalendarDate, 'Ngày sinh phải có dạng YYYY-MM-DD')
  .refine((value) => value >= PERSON_MIN_BIRTH_DATE, 'Ngày sinh không hợp lệ')
  .refine((value) => value <= new Date().toISOString().slice(0, 10), 'Ngày sinh không được ở tương lai');

const localeSchema = z.enum(PUBLIC_AUTH_LOCALES);

const optionalClub = z
  .string()
  .trim()
  .max(PLAYER_CLUB_MAX_LENGTH)
  .optional()
  .transform((value) => value || undefined);

export const playerLookupQuery = z
  .object({
    q: z.string().trim().min(PUBLIC_LOOKUP_MIN).max(PUBLIC_LOOKUP_MAX),
    purpose: z.enum(['claim', 'partner']),
    subEventId: z.uuid().optional(),
  })
  .refine((query) => query.purpose !== 'partner' || query.subEventId !== undefined, { path: ['subEventId'], message: 'subEventId is required for partner lookup' });

export const createClaimBody = z.object({ playerId: z.uuid(), locale: localeSchema });

export const newProfileClaimBody = z.object({
  fullName: z.string().trim().min(PUBLIC_NEW_PROFILE_NAME_MIN).max(PUBLIC_NEW_PROFILE_NAME_MAX),
  gender: z.enum(['MALE', 'FEMALE']),
  birthDate: personBirthDateSchema,
  club: optionalClub,
  locale: localeSchema,
});

export const createRegistrationBody = z.object({
  subEventId: z.uuid(),
  playerIds: z.array(z.uuid()).min(1).max(2),
  locale: localeSchema,
});

export type PlayerLookupQuery = z.infer<typeof playerLookupQuery>;
export type CreateClaimBody = z.infer<typeof createClaimBody>;
export type NewProfileClaimBody = z.infer<typeof newProfileClaimBody>;
export type CreateRegistrationBody = z.infer<typeof createRegistrationBody>;
