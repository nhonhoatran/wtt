import { ADMIN_BACKGROUND_HEADER } from '@kamito/shared';

/** Error shape Refine understands: statusCode + message, field errors under `errors`. */
/**
 * Transport failures are worded here, not in `request-copy.ts`, so the public client (which also compiles this file) needs none of the admin
 * language store: the admin keeps `html[lang]` in step with its language, and that is what picks the wording.
 */
const FAILURE_TEXT = {
  vi: {
    timeout: 'Máy chủ không phản hồi kịp. Thao tác có thể đã được lưu, kiểm tra lại trước khi gửi lại.',
    network: 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.',
  },
  en: {
    timeout: 'The server did not respond in time. The change may have been saved, so check before sending it again.',
    network: 'Could not reach the server. Check your connection and try again.',
  },
};
const failureText = () => FAILURE_TEXT[typeof document !== 'undefined' && document.documentElement.lang === 'en' ? 'en' : 'vi'];

export class ApiError extends Error {
  // Explicit fields (not parameter properties) so Node type stripping can load this file in tests.
  readonly statusCode: number;
  readonly code: string;
  readonly errors?: Record<string, string>;
  readonly retryAfterSeconds?: number;
  readonly dependants?: Record<string, number>;
  readonly issues?: { code: string; message: string; playerId?: string; overridable: boolean }[];
  readonly preview?: unknown;
  /** Server state sent with a 409 (live point scoring), so the caller can show it without another read. */
  readonly state?: unknown;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    errors?: Record<string, string>,
    retryAfterSeconds?: number,
    dependants?: Record<string, number>,
    issues?: { code: string; message: string; playerId?: string; overridable: boolean }[],
    preview?: unknown,
    state?: unknown,
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.errors = errors;
    this.retryAfterSeconds = retryAfterSeconds;
    this.dependants = dependants;
    this.issues = issues;
    this.preview = preview;
    this.state = state;
  }
}

let apiBase = '/api/v1';

export function setApiBase(base: string): void {
  apiBase = base.replace(/\/$/, '');
}

/** Match-day writes opt into this; the server's slowest transactions (60 s) keep the 75 s default. */
export const MATCH_DAY_WRITE_TIMEOUT_MS = 20_000;
const READ_TIMEOUT_MS = 30_000;
const WRITE_TIMEOUT_MS = 75_000;

export const defaultTimeoutMs = (method: string): number => (method === 'GET' || method === 'HEAD' ? READ_TIMEOUT_MS : WRITE_TIMEOUT_MS);

export interface ApiFetchInit {
  method?: string;
  body?: unknown;
  /** 0 = no timeout; default 30 s for GET/HEAD, 75 s otherwise. */
  timeoutMs?: number;
  /** Caller cancel (e.g. React Query): rethrows the AbortError, never a TIMEOUT. */
  signal?: AbortSignal;
  /** GET/HEAD only: polling that must not extend the session idle window. */
  background?: boolean;
}

// "The last request never reached the server": drives the offline banner when the browser still says online.
let networkFailed = false;
const networkListeners = new Set<() => void>();

function setNetworkFailed(next: boolean): void {
  if (networkFailed === next) return;
  networkFailed = next;
  networkListeners.forEach((listener) => listener());
}

// The browser regaining a connection ends the doubt at once; the next request sets it again if the server is still unreachable.
if (typeof window !== 'undefined') window.addEventListener('online', () => setNetworkFailed(false));

export const hasNetworkFailure = (): boolean => networkFailed;

export function subscribeNetworkFailure(listener: () => void): () => void {
  networkListeners.add(listener);
  return () => void networkListeners.delete(listener);
}

interface ErrorBody {
  error?: { code?: string; message?: string; fields?: Record<string, string>; dependants?: Record<string, number>; issues?: ApiError['issues']; preview?: unknown; state?: unknown };
  code?: string;
  message?: string;
}

/** Same-origin JSON calls; the session is an HttpOnly cookie, so no token ever touches JS. */
export async function apiFetch<T>(path: string, init: ApiFetchInit = {}): Promise<T> {
  const method = init.method ?? 'GET';
  const timeoutMs = init.timeoutMs ?? defaultTimeoutMs(method);
  const headers: Record<string, string> = {};
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  if (init.background && (method === 'GET' || method === 'HEAD')) headers[ADMIN_BACKGROUND_HEADER] = '1';

  // Own controller + timer (no AbortSignal.any / AbortSignal.timeout: older iOS lacks them).
  const controller = new AbortController();
  let timedOut = false;
  const timer = timeoutMs > 0 ? setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs) : undefined;
  const onCallerAbort = () => controller.abort();
  if (init.signal?.aborted) controller.abort();
  else init.signal?.addEventListener('abort', onCallerAbort, { once: true });

  const failure = (): Error => {
    if (init.signal?.aborted) return init.signal.reason instanceof Error ? init.signal.reason : new DOMException('The operation was aborted.', 'AbortError');
    if (timedOut) return new ApiError(0, 'TIMEOUT', failureText().timeout);
    setNetworkFailed(true);
    return new ApiError(0, 'NETWORK_ERROR', failureText().network);
  };

  try {
    let res: Response;
    try {
      res = await fetch(`${apiBase}${path}`, {
        method,
        credentials: 'same-origin',
        headers: Object.keys(headers).length > 0 ? headers : undefined,
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        signal: controller.signal,
      });
    } catch {
      throw failure();
    }
    let parsed: unknown;
    try {
      parsed = await res.json();
    } catch {
      // An aborted body read is a timeout/cancel; an empty or non-JSON body is just `{}`.
      if (controller.signal.aborted) throw failure();
      parsed = {};
    }
    const body = parsed as T & ErrorBody;
    // A gateway page (502/503/504 from nginx) proves nothing about the API; only an answer from the API clears the flag.
    if (res.status < 500 || body.error !== undefined) setNetworkFailed(false);
    if (res.ok) return body;
    // Our API nests errors under `error`; Better Auth's raw routes return { code, message }.
    const error = body.error ?? { code: body.code, message: body.message };
    const retryAfter = Number(res.headers.get('retry-after')) || undefined;
    throw new ApiError(res.status, error.code ?? `HTTP_${res.status}`, error.message ?? res.statusText, error.fields, retryAfter, error.dependants, 'issues' in error ? error.issues : undefined, 'preview' in error ? error.preview : undefined, 'state' in error ? error.state : undefined);
  } finally {
    clearTimeout(timer);
    init.signal?.removeEventListener('abort', onCallerAbort);
  }
}
