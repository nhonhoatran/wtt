import { ANSWER_ERROR_CODES, REGISTRATION_QUESTION_ID, REGISTRATION_QUESTIONS_MAX, type AnswerErrorCode } from '@kamito/shared';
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

const idsOf = (data: FormData, name: string): string[] => [...new Set(formText(data, name).split(/\s+/).filter((id) => REGISTRATION_QUESTION_ID.test(id)))].slice(0, REGISTRATION_QUESTIONS_MAX);

/**
 * Answers exist only for the question ids the form listed in `answerIds` (the API drops any other id anyway); `answerYesNo` marks the ones
 * that are a tick, where an absent box means "no". An empty text answer is left out.
 */
function answersRaw(data: FormData): Record<string, string | boolean> | undefined {
  const ids = idsOf(data, 'answerIds');
  if (ids.length === 0) return undefined;
  const ticks = new Set(idsOf(data, 'answerYesNo'));
  const answers: Record<string, string | boolean> = {};
  for (const id of ids) {
    // A form post carries CRLF for every line break of a paragraph; the API counts and stores LF.
    const value = formText(data, `answer.${id}`).replace(/\r\n?/g, '\n');
    if (ticks.has(id)) answers[id] = value === 'on';
    else if (value.trim()) answers[id] = value;
  }
  return answers;
}

/** Question id -> code from an API 422 body (`answers.<id>` keys of the `fields` map); anything else is ignored. */
export function answerErrorsOf(body: unknown): Record<string, AnswerErrorCode> {
  const fields = (body as { error?: { fields?: unknown } } | null)?.error?.fields;
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) return {};
  const errors: Record<string, AnswerErrorCode> = {};
  for (const [key, code] of Object.entries(fields)) {
    const known = ANSWER_ERROR_CODES.find((candidate) => candidate === code);
    if (key.startsWith('answers.') && known) errors[key.slice('answers.'.length)] = known;
  }
  return errors;
}

/** `playerIds` is assembled here from the single-value fields; a posted array is never trusted. A typed partner replaces the second player. */
export const registrationRaw = (data: FormData, locale: Locale) => {
  const partner = typedPartnerRaw(data);
  const partnerId = partner ? '' : formText(data, 'partnerId');
  const answers = answersRaw(data);
  return {
    subEventId: formText(data, 'subEventId'),
    playerIds: [formText(data, 'playerId'), ...(partnerId ? [partnerId] : [])],
    ...(partner ? { partner } : {}),
    ...(answers ? { answers } : {}),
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
