import { PUBLIC_SESSION_COOKIE } from '@kamito/shared';
import { cookies, headers } from 'next/headers';
import { getDictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import { clientIp } from '../public-rate-limit';
import type { AuthActionState } from './auth-action-state';
import { formText, parseAuthForm, readLocale, validationState, type AuthCopy, type FormSchema } from './auth-form-fields';
import { callPublicAuth, type PublicAuthRoute } from './public-auth-api';

export interface AuthActionContext {
  locale: Locale;
  copy: AuthCopy;
  cookieStore: Awaited<ReturnType<typeof cookies>>;
}

export interface AuthActionSpec<T> {
  route: PublicAuthRoute;
  method?: 'POST' | 'PATCH';
  schema: FormSchema<T>;
  /** Raw schema input; `locale` is already validated and passed in. */
  raw(formData: FormData, locale: Locale): Record<string, unknown>;
  /** Forward the public session cookie to the API (update-name). */
  forwardSession?: boolean;
  /** Set for enumeration-safe forms: a filled honeypot answers success without calling the API. */
  honeypotSuccess?(copy: AuthCopy): string;
  /** Copy for a 400 INVALID_TOKEN answer. */
  invalidToken?(copy: AuthCopy): string;
  /** Copy for a 401 answer; defaults to the generic error. */
  unauthorized?(copy: AuthCopy): string;
  /** Runs only after an OK answer, outside any try/catch so redirect() may throw NEXT_REDIRECT. */
  onSuccess(response: Response, context: AuthActionContext): Promise<AuthActionState> | AuthActionState;
}

interface ApiErrorBody { error?: { code?: unknown; fields?: unknown } }

async function failureState(response: Response, copy: AuthCopy, spec: { invalidToken?(copy: AuthCopy): string; unauthorized?(copy: AuthCopy): string }): Promise<AuthActionState> {
  const body = (await response.json().catch(() => null)) as ApiErrorBody | null;
  const code = body?.error?.code;
  if (response.status === 429) return { status: 'error', message: copy.common.rateLimited };
  if (response.status === 503) return { status: 'error', message: copy.common.unavailable };
  if (response.status === 401) return { status: 'error', message: spec.unauthorized?.(copy) ?? copy.common.error };
  if (response.status === 403 && code === 'EMAIL_NOT_VERIFIED') return { status: 'error', code: 'EMAIL_NOT_VERIFIED', message: copy.signIn.notVerified };
  if (response.status === 400 && code === 'INVALID_TOKEN') return { status: 'error', code: 'INVALID_TOKEN', message: spec.invalidToken?.(copy) ?? copy.validation.token };
  if (response.status === 422) {
    const fields = body?.error?.fields;
    const keys = Array.isArray(fields) ? fields.map(String) : fields && typeof fields === 'object' ? Object.keys(fields) : [];
    return validationState(keys, copy);
  }
  return { status: 'error', message: copy.common.error };
}

/** Shared pipeline: locale, honeypot, zod validation, verified IP, API call, error mapping, then onSuccess. */
export async function runAuthAction<T>(formData: FormData, spec: AuthActionSpec<T>): Promise<AuthActionState> {
  const locale = readLocale(formData);
  const copy = getDictionary(locale).auth;
  if (spec.honeypotSuccess && formText(formData, 'website').trim()) return { status: 'success', message: spec.honeypotSuccess(copy) };
  const parsed = parseAuthForm(spec.schema, spec.raw(formData, locale), copy);
  if (!parsed.ok) return parsed.state;

  const ip = clientIp(await headers());
  if (ip === 'unknown') return { status: 'error', message: copy.common.error };
  const cookieStore = await cookies();
  const sessionCookie = spec.forwardSession ? cookieStore.get(PUBLIC_SESSION_COOKIE)?.value : undefined;

  let response: Response;
  try {
    response = await callPublicAuth(spec.route, { method: spec.method ?? 'POST', body: parsed.data, ip, sessionCookie });
  } catch {
    return { status: 'error', message: copy.common.unavailable };
  }
  if (!response.ok) return failureState(response, copy, spec);
  return spec.onSuccess(response, { locale, copy, cookieStore });
}
