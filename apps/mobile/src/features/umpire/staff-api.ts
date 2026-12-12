import { SITE_URL } from '../../lib/api';

export class StaffError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly retryAfterSeconds: number;
  readonly state?: unknown;
  constructor(statusCode: number, code: string, retry = 0, state?: unknown) {
    super(code);
    this.statusCode = statusCode;
    this.code = code;
    this.retryAfterSeconds = retry;
    this.state = state;
  }
}
export function sessionExpired(error: unknown): boolean {
  return error instanceof StaffError && (error.statusCode === 401 || error.code === 'PASSWORD_CHANGE_REQUIRED');
}
export async function staffRequest<T>(path: string, token: string | null, options: {
  method?: 'GET' | 'POST' | 'DELETE'; body?: unknown; signal?: AbortSignal; background?: boolean;
} = {}): Promise<T> {
  if (!SITE_URL || !path.startsWith('/') || path.includes('..')) throw new StaffError(0, 'UNAVAILABLE');
  const controller = new AbortController();
  const abort = () => controller.abort();
  options.signal?.addEventListener('abort', abort, { once: true });
  if (options.signal?.aborted) controller.abort();
  const deadline = setTimeout(abort, 20_000);
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (options.background) headers['x-kamito-background'] = '1';
    const response = await fetch(`${SITE_URL}/api/mobile/staff/v1${path}`, {
      method: options.method ?? 'GET', headers, credentials: 'omit', cache: 'no-store',
      body: options.body === undefined ? undefined : JSON.stringify(options.body), signal: controller.signal,
    });
    let body: unknown;
    try { body = await response.json(); }
    catch { if (response.ok) throw new StaffError(502, 'UNAVAILABLE'); }
    const value = body && typeof body === 'object' ? body as { error?: unknown; code?: unknown } : null;
    const failure = value?.error && typeof value.error === 'object'
      ? value.error as { code?: unknown; state?: unknown } : null;
    const code = failure?.code ?? value?.code;
    if (!response.ok) throw new StaffError(response.status, typeof code === 'string' ? code
      : response.status === 401 ? 'UNAUTHORIZED' : response.status === 403 ? 'FORBIDDEN' : 'UNAVAILABLE',
      Math.max(0, Number(response.headers.get('Retry-After')) || 0), failure?.state);
    return value as T;
  } catch (error) {
    if (options.signal?.aborted || error instanceof StaffError) throw error;
    throw new StaffError(0, 'NETWORK');
  } finally {
    clearTimeout(deadline);
    options.signal?.removeEventListener('abort', abort);
  }
}
