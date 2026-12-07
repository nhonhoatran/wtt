import { PUBLIC_SESSION_COOKIE } from '@kamito/shared';
import { cookies, headers } from 'next/headers';
import { getDictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import { clientIp } from '../public-rate-limit';
import type { AuthActionState } from './auth-action-state';
import { formText, readLocale, validationState, type AuthCopy, type FormSchema } from './auth-form-fields';
import { callPublicAuth, type PublicAuthCall, type PublicAuthRoute } from './public-auth-api';

export interface AuthActionContext {
  locale: Locale;
  copy: AuthCopy;
  cookieStore: Awaited<ReturnType<typeof cookies>>;
}

export interface AuthActionSpec<T> {
  /** Auth route; ignored when `send` is set. */
  route?: PublicAuthRoute;
  /** Alternative transport (account endpoints). Receives the validated body, verified IP and session cookie. */
  send?(call: PublicAuthCall): Promise<Response>;
  /** Copy for an API error code the shared mapping does not know (404/409 account errors). */
  errorCopy?(code: string): string | undefined;
  /** Copy only for codes with their own text (undefined otherwise); a 422 without field errors shows it instead of the validation fallback. */
  ownErrorCopy?(code: string): string | undefined;
  /** Replaces the default mapping of failed schema keys (to field or form messages). */
  onInvalid?(keys: readonly string[]): AuthActionState;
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

interface ApiErrorBody { error?: { code?: unknown; fields?: unknown; issues?: unknown } }

/** Fills `{year}`; without a year the placeholder and the space before it go, so the sentence still reads. */
const withYear = (text: string, year: string): string => (year ? text.replaceAll('{year}', year) : text.replace(/ (?:năm |for the |for )?\{year\}/g, ''));

const yearOf = (error: ApiErrorBody['error']): string => {
  const issues = Array.isArray(error?.issues) ? (error.issues as { code?: unknown; year?: unknown }[]) : [];
  const year = issues.find((issue) => issue?.code === 'MEMBERSHIP_REQUIRED')?.year;
  return typeof year === 'number' ? String(year) : '';
};

/** The membership gate answers ENTRY_INELIGIBLE with issue codes only; that issue has its own visitor copy. */
function ownCopyCode(error: ApiErrorBody['error']): unknown {
  const issues = Array.isArray(error?.issues) ? (error.issues as { code?: unknown }[]) : [];
  return error?.code === 'ENTRY_INELIGIBLE' && issues.some((issue) => issue?.code === 'MEMBERSHIP_REQUIRED') ? 'MEMBERSHIP_REQUIRED' : error?.code;
}

/** Maps a failed API answer to the form state; exported for its unit test. */
export async function failureState(response: Response, copy: AuthCopy, spec: Pick<AuthActionSpec<unknown>, 'invalidToken' | 'unauthorized' | 'errorCopy' | 'ownErrorCopy'>): Promise<AuthActionState> {
  const body = (await response.json().catch(() => null)) as ApiErrorBody | null;
  const code = body?.error?.code;
  if (response.status === 429) return { status: 'error', message: copy.common.rateLimited };
  if (response.status === 503) return { status: 'error', message: copy.common.unavailable };
  if (response.status === 401) return { status: 'error', message: spec.unauthorized?.(copy) ?? copy.common.error };
  if (response.status === 403 && code === 'PUBLIC_ACCOUNTS_CLOSED') return { status: 'error', message: copy.common.accountsClosed };
  if (response.status === 403 && code === 'EMAIL_NOT_VERIFIED') return { status: 'error', code: 'EMAIL_NOT_VERIFIED', message: copy.signIn.notVerified };
  if (response.status === 400 && code === 'INVALID_TOKEN') return { status: 'error', code: 'INVALID_TOKEN', message: spec.invalidToken?.(copy) ?? copy.validation.token };
  if (response.status === 422) {
    const fields = body?.error?.fields;
    const keys = Array.isArray(fields) ? fields.map(String) : fields && typeof fields === 'object' ? Object.keys(fields) : [];
    const ownCode = ownCopyCode(body?.error);
    const own = keys.length === 0 && typeof ownCode === 'string' ? spec.ownErrorCopy?.(ownCode) : undefined;
    // Copy of the membership gate names the year the player needs.
    return own ? { status: 'error', message: withYear(own, yearOf(body?.error)) } : validationState(keys, copy);
  }
  const specific = typeof code === 'string' ? spec.errorCopy?.(code) : undefined;
  if (specific) return { status: 'error', message: specific };
  return { status: 'error', message: copy.common.error };
}

/** Shared pipeline: locale, honeypot, zod validation, verified IP, API call, error mapping, then onSuccess. */
export async function runAuthAction<T>(formData: FormData, spec: AuthActionSpec<T>): Promise<AuthActionState> {
  const locale = readLocale(formData);
  const copy = getDictionary(locale).auth;
  if (spec.honeypotSuccess && formText(formData, 'website').trim()) return { status: 'success', message: spec.honeypotSuccess(copy) };
  const parsed = spec.schema.safeParse(spec.raw(formData, locale));
  if (!parsed.success) {
    const keys = parsed.error.issues.map((issue) => String(issue.path[0] ?? ''));
    return spec.onInvalid?.(keys) ?? validationState(keys, copy);
  }

  const ip = clientIp(await headers());
  if (ip === 'unknown') return { status: 'error', message: copy.common.error };
  const cookieStore = await cookies();
  const sessionCookie = spec.forwardSession ? cookieStore.get(PUBLIC_SESSION_COOKIE)?.value : undefined;

  let response: Response;
  try {
    const call: PublicAuthCall = { method: spec.method ?? 'POST', body: parsed.data, ip, sessionCookie };
    if (spec.send) response = await spec.send(call);
    else if (spec.route) response = await callPublicAuth(spec.route, call);
    else throw new Error('auth action spec needs a route or send');
  } catch {
    return { status: 'error', message: copy.common.unavailable };
  }
  if (!response.ok) return failureState(response, copy, spec);
  return spec.onSuccess(response, { locale, copy, cookieStore });
}
