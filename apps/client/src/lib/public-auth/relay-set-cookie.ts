import { PUBLIC_AUTH_COOKIE_PREFIX } from '@kamito/shared';

const COOKIE_NAME_PREFIX = `__Secure-${PUBLIC_AUTH_COOKIE_PREFIX}.`;
type SameSite = 'lax' | 'strict' | 'none';

export interface RelayedCookie {
  name: string;
  value: string;
  path: string;
  httpOnly: boolean;
  sameSite?: SameSite;
  maxAge?: number;
  expires?: Date;
  /** Max-Age <= 0 or an Expires in the past: the API is clearing the cookie. */
  remove: boolean;
}

/** Minimal slice of Next's mutable cookie store, so the relay is testable without a request scope. */
export interface CookieWriter {
  set(options: { name: string; value: string; path: string; httpOnly: boolean; secure: boolean; sameSite?: SameSite; maxAge?: number; expires?: Date }): unknown;
  delete(options: { name: string; path: string; secure: boolean; httpOnly: boolean }): unknown;
}

const decode = (value: string): string => {
  try { return decodeURIComponent(value); } catch { return value; }
};

/** Parses one Set-Cookie string. Returns null for foreign cookie names; `Domain` is dropped on purpose (host-only). */
export function parseSetCookie(header: string, now = Date.now()): RelayedCookie | null {
  const [pair = '', ...attributes] = header.split(';');
  const eq = pair.indexOf('=');
  if (eq < 1) return null;
  const name = pair.slice(0, eq).trim();
  if (!name.startsWith(COOKIE_NAME_PREFIX)) return null;
  const cookie: RelayedCookie = { name, value: decode(pair.slice(eq + 1).trim()), path: '/', httpOnly: true, sameSite: 'lax', remove: false };
  // httpOnly + sameSite=lax are fixed here whatever upstream sent; Secure is forced when relaying, Domain is never kept.
  for (const attribute of attributes) {
    const separator = attribute.indexOf('=');
    const key = (separator < 0 ? attribute : attribute.slice(0, separator)).trim().toLowerCase();
    const value = separator < 0 ? '' : attribute.slice(separator + 1).trim();
    if (key === 'path' && value.startsWith('/')) cookie.path = value;
    else if (key === 'max-age' && /^-?\d+$/.test(value)) cookie.maxAge = Number(value);
    else if (key === 'expires') {
      const date = new Date(value);
      if (!Number.isNaN(date.getTime())) cookie.expires = date;
    }
  }
  // Max-Age wins over Expires (RFC 6265).
  cookie.remove = cookie.maxAge !== undefined ? cookie.maxAge <= 0 : cookie.expires !== undefined && cookie.expires.getTime() <= now;
  return cookie;
}

/** Copies the API's public-session cookies onto the browser response (always Secure: the name carries __Secure-). */
export function relaySetCookies(response: Response, store: CookieWriter): number {
  let applied = 0;
  for (const header of response.headers.getSetCookie()) {
    const cookie = parseSetCookie(header);
    if (!cookie) continue;
    if (cookie.remove) {
      store.delete({ name: cookie.name, path: cookie.path, secure: true, httpOnly: cookie.httpOnly });
    } else {
      store.set({
        name: cookie.name, value: cookie.value, path: cookie.path, httpOnly: cookie.httpOnly, secure: true,
        ...(cookie.sameSite ? { sameSite: cookie.sameSite } : {}),
        ...(cookie.maxAge !== undefined ? { maxAge: cookie.maxAge } : {}),
        ...(cookie.expires && cookie.maxAge === undefined ? { expires: cookie.expires } : {}),
      });
    }
    applied += 1;
  }
  return applied;
}
