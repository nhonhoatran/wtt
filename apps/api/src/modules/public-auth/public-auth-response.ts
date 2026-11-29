import { Logger } from '@nestjs/common';
import { PUBLIC_SESSION_COOKIE, safeErrorSummary, type PublicAccountUser, type PublicAuthLocale } from '@kamito/shared';
import { isAPIError } from 'better-auth/api';
import type { Response as ExpressResponse } from 'express';
import { publicAuthRequestContext } from './public-auth-request-context.js';

const logger = new Logger('PublicAuthCall');

export interface AuthCall {
  status: number;
  json: Record<string, unknown> | null;
  setCookies: string[];
}

/** Headers for an in-process `auth.api` call; the IP is the verified one, never copied from the incoming request. */
export function authHeaders(origin: string, ip: string, cookie?: string): Headers {
  const headers = new Headers({ origin, 'x-forwarded-for': ip });
  if (cookie) headers.set('cookie', cookie);
  return headers;
}

/**
 * Runs one Better Auth endpoint (called with `asResponse: true`) inside the request context and flattens the
 * result. Errors never escape: callers normalise by status so the outcome is the same however Better Auth reports it.
 */
export async function callAuth(locale: PublicAuthLocale | undefined, run: () => Promise<globalThis.Response>): Promise<AuthCall> {
  const execute = async (): Promise<AuthCall> => {
    try {
      const response = await run();
      const json = await response.json().catch(() => null);
      return { status: response.status, json: isRecord(json) ? json : null, setCookies: response.headers.getSetCookie() };
    } catch (error) {
      if (isAPIError(error)) return { status: error.statusCode, json: isRecord(error.body) ? error.body : null, setCookies: [] };
      logger.error({ msg: 'public auth call failed', err: safeErrorSummary(error) });
      return { status: 500, json: null, setCookies: [] };
    }
  };
  return locale ? publicAuthRequestContext.run({ locale }, execute) : execute();
}

export const isOk = (call: AuthCall): boolean => call.status >= 200 && call.status < 300;

export function relaySetCookies(setCookies: string[], res: ExpressResponse): void {
  for (const cookie of setCookies) res.append('set-cookie', cookie);
}

/** Expires the session cookie when Better Auth had nothing to clear (no/invalid session on sign-out). */
export function clearSessionCookie(res: ExpressResponse): void {
  res.append('set-cookie', `${PUBLIC_SESSION_COOKIE}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax`);
}

/** The `name=value` pair of the session cookie among Set-Cookie headers, or undefined. */
export function sessionCookiePair(setCookies: string[]): string | undefined {
  const cookie = setCookies.find((value) => value.startsWith(`${PUBLIC_SESSION_COOKIE}=`));
  const pair = cookie?.split(';')[0];
  return pair && !pair.endsWith('=') ? pair : undefined;
}

export function toAccountUser(raw: unknown): PublicAccountUser | null {
  if (!isRecord(raw)) return null;
  const { id, email, name, emailVerified, createdAt } = raw;
  if (typeof id !== 'string' || typeof email !== 'string' || typeof name !== 'string' || typeof emailVerified !== 'boolean') return null;
  const created = createdAt instanceof Date ? createdAt.toISOString() : typeof createdAt === 'string' ? createdAt : null;
  return created ? { id, email, name, emailVerified, createdAt: created } : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
