import type { Locale } from '../../i18n/locales';
import type { FormSchema } from '../public-auth/auth-form-fields';
import { formText } from '../public-auth/auth-form-fields';

/**
 * Raw schema input for the account server actions. Each builder reads an explicit allow-list of fields, so
 * extra posted keys (a forged `playerIds`, `playerId` on a new profile, `isPublicProfile`, ...) are dropped.
 */

export const claimRaw = (data: FormData, locale: Locale) => ({ playerId: formText(data, 'playerId'), locale });

export const newProfileRaw = (data: FormData, locale: Locale) => ({
  fullName: formText(data, 'fullName'),
  gender: formText(data, 'gender'),
  birthDate: formText(data, 'birthDate').trim(),
  club: formText(data, 'club').trim() || undefined,
  locale,
});

/** A failed schema key (or API field) that belongs to the typed partner: `partner` itself or `partner.<field>`. */
export const isPartnerKey = (key: string): boolean => key === 'partner' || key.startsWith('partner.');

/** True when an API 422 body (`error.fields` as a list or a map) names a typed-partner field. */
export function mentionsPartner(body: unknown): boolean {
  const fields = (body as { error?: { fields?: unknown } } | null)?.error?.fields;
  const keys = Array.isArray(fields) ? fields.map(String) : fields && typeof fields === 'object' ? Object.keys(fields) : [];
  return keys.some(isPartnerKey);
}

/** A typed doubles partner exists only while the form's disclosure was open (`partnerMode`) and the consent tick was on. */
const typedPartnerRaw = (data: FormData) =>
  formText(data, 'partnerMode') === 'typed' && formText(data, 'partnerConsent') === 'on'
    ? {
        fullName: formText(data, 'partnerFullName'),
        gender: formText(data, 'partnerGender'),
        birthDate: formText(data, 'partnerBirthDate').trim(),
        club: formText(data, 'partnerClub').trim() || undefined,
        consent: true as const,
      }
    : undefined;

/** `playerIds` is assembled here from the single-value fields; a posted array is never trusted. A typed partner replaces the second player. */
export const registrationRaw = (data: FormData, locale: Locale) => {
  const partner = typedPartnerRaw(data);
  const partnerId = partner ? '' : formText(data, 'partnerId');
  return {
    subEventId: formText(data, 'subEventId'),
    playerIds: [formText(data, 'playerId'), ...(partnerId ? [partnerId] : [])],
    ...(partner ? { partner } : {}),
    locale,
  };
};

export const cancelRegistrationRaw = (data: FormData) => ({ registrationId: formText(data, 'registrationId') });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The cancel route carries the id in its path, so the id is checked as a UUID before any request; the body is empty. */
export const cancelRegistrationSchema: FormSchema<Record<string, never>> = {
  safeParse: (value) => {
    const id = (value as { registrationId?: unknown }).registrationId;
    return typeof id === 'string' && UUID.test(id)
      ? { success: true, data: {} }
      : { success: false, error: { issues: [{ path: ['registrationId'] }] } };
  },
};

const NEW_PROFILE_FIELDS = ['fullName', 'gender', 'birthDate', 'club'] as const;

/** Failed new-profile keys to one form-level message built from `account.newProfile.fields.*` (no echoed values). */
export function newProfileInvalidMessage(keys: readonly string[], fields: Record<(typeof NEW_PROFILE_FIELDS)[number], string>, fallback: string): string {
  const messages = NEW_PROFILE_FIELDS.filter((field) => keys.includes(field)).map((field) => fields[field]);
  return messages.length > 0 ? messages.join(' ') : fallback;
}
