import { ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';

/** Signed session values only. A raw database token never becomes a cookie. */
export function mobileBearerCookie(authorization: unknown, cookieName: string): string {
  if (typeof authorization !== 'string' || authorization.length > 1024) throw invalidSession();
  const match = /^Bearer ([A-Za-z0-9._%+/=~-]+)$/i.exec(authorization);
  if (!match) throw invalidSession();
  let token: string;
  try {
    token = decodeURIComponent(match[1]!);
  } catch {
    throw invalidSession();
  }
  if (!/^[A-Za-z0-9_-]{16,256}\.[A-Za-z0-9+/=_-]{20,128}$/.test(token)) throw invalidSession();
  return `${cookieName}=${encodeURIComponent(token)}`;
}

export function mobileTokenFromCookies(cookies: string[], cookieName: string): string {
  const value = cookies.find((cookie) => cookie.startsWith(`${cookieName}=`))?.split(';')[0]?.slice(cookieName.length + 1);
  if (!value) throw new ServiceUnavailableException({ code: 'SERVICE_UNAVAILABLE', message: 'Session unavailable' });
  // Canonicalise transport without ever returning Better Auth's unsigned response-body token.
  return mobileBearerCookie(`Bearer ${value}`, cookieName).slice(cookieName.length + 1);
}

export const invalidSession = () => new UnauthorizedException({ code: 'UNAUTHORIZED', message: 'Not signed in' });
