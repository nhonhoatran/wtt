import type { PublicPlayerLookupItem } from '@kamito/shared';
import type { Locale } from '../../i18n/locales';
import type { AuthAction } from '../public-auth/auth-action-state';

export type LookupPurpose = 'claim' | 'partner';

export type LookupResult = { ok: true; items: PublicPlayerLookupItem[] } | { ok: false; message: string };

export type PlayerLookupAction = (input: { q: string; purpose: LookupPurpose; subEventId?: string; locale: Locale }) => Promise<LookupResult>;

/** Form fields: locale, playerId. */
export type ClaimAction = AuthAction;
/** Form fields: locale, fullName, gender, birthDate, club (optional). */
export type NewProfileClaimAction = AuthAction;
/** Form fields: locale, eventSlug, subEventId, playerId, then either partnerId or a typed partner (partnerMode=typed, partnerFullName, partnerGender, partnerBirthDate, partnerClub optional, partnerConsent). */
export type RegistrationAction = AuthAction;
/** Form fields: locale, registrationId. */
export type CancelRegistrationAction = AuthAction;
/** Form fields: locale, playerId (asks for the membership memo code of an owned player). */
export type MembershipCodeAction = AuthAction;
/** Form fields: locale, registrationId, receipt (an image File, already downscaled by the browser). */
export type ReceiptUploadAction = AuthAction;
