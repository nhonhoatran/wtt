export type ApiErrorKind = 'not_found' | 'rate_limited' | 'unavailable';
export class ApiError extends Error {
  constructor(
    public kind: ApiErrorKind,
    public retryAfterMs = 0,
  ) {
    super(kind);
  }
}

export function siteUrl(value: string | undefined, development: boolean): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.username || url.password || url.search || url.hash || url.pathname !== '/') return null;
    if (url.protocol !== 'https:' && !(development && url.protocol === 'http:')) return null;
    return url.origin;
  } catch {
    return null;
  }
}

const isDevelopment = typeof __DEV__ === 'boolean' ? __DEV__ : process.env.NODE_ENV !== 'production';
export const SITE_URL = siteUrl(process.env.EXPO_PUBLIC_SITE_URL, isDevelopment);
export const query = (values: Record<string, string | number | undefined>): string => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values))
    if (value !== undefined && value !== '') params.set(key, String(value));
  return params.size ? `?${params}` : '';
};

export async function readPublic<T>(path: string, signal: AbortSignal): Promise<T> {
  if (!SITE_URL) throw new ApiError('unavailable');
  const response = await fetch(`${SITE_URL}/api/mobile/v1${path}`, {
    signal,
    credentials: 'omit',
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });
  if (!response.ok) {
    const retry = Math.max(0, Number(response.headers.get('Retry-After')) || 0) * 1000;
    throw new ApiError(
      response.status === 404 ? 'not_found' : response.status === 429 ? 'rate_limited' : 'unavailable',
      retry,
    );
  }
  const body: unknown = await response.json();
  if (!body || typeof body !== 'object' || !('data' in body) || body.data == null)
    throw new ApiError('not_found');
  return body.data as T;
}
