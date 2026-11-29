import type { AuthActionState, AuthField } from './auth-action-state';
import { DEFAULT_LOCALE, isLocale, type Locale } from '../../i18n/locales';
import type { getDictionary } from '../../i18n/get-dictionary';

export type AuthCopy = ReturnType<typeof getDictionary>['auth'];

/** Structural subset of a zod schema; the client does not depend on zod directly. */
export interface FormSchema<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false; error: { issues: readonly { path: readonly PropertyKey[] }[] } };
}

export type ParsedForm<T> = { ok: true; data: T } | { ok: false; state: AuthActionState };

export const readLocale = (formData: FormData): Locale => {
  const value = formData.get('locale');
  return typeof value === 'string' && isLocale(value) ? value : DEFAULT_LOCALE;
};

/** Raw text field; passwords and tokens are never trimmed here (the schemas trim names and emails). */
export const formText = (formData: FormData, name: string): string => {
  const value = formData.get(name);
  return typeof value === 'string' ? value : '';
};

const FIELD_BY_KEY: Record<string, AuthField> = { name: 'name', email: 'email', password: 'password', newPassword: 'password', token: 'token' };

/** Maps schema issues (or API `fields` keys) to dictionary messages. Unknown keys become a form-level message. */
export function validationState(keys: readonly string[], copy: AuthCopy): AuthActionState {
  const fieldErrors: Partial<Record<AuthField, string>> = {};
  let message: string | undefined;
  for (const key of keys) {
    const field = FIELD_BY_KEY[key];
    if (field) fieldErrors[field] = copy.validation[field];
    else if (key === 'acceptPrivacy') message = copy.validation.privacyRequired;
  }
  const hasFields = Object.keys(fieldErrors).length > 0;
  if (!hasFields && !message) message = copy.common.error;
  return { status: 'error', ...(message ? { message } : {}), ...(hasFields ? { fieldErrors } : {}) };
}

export function parseAuthForm<T>(schema: FormSchema<T>, raw: Record<string, unknown>, copy: AuthCopy): ParsedForm<T> {
  const result = schema.safeParse(raw);
  if (result.success) return { ok: true, data: result.data };
  const keys = result.error.issues.map((issue) => String(issue.path[0] ?? ''));
  return { ok: false, state: validationState(keys, copy) };
}
