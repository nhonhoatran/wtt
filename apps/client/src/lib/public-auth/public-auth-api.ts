import {
  API_GLOBAL_PREFIX,
  PUBLIC_AUTH_SEGMENT,
  PUBLIC_SESSION_COOKIE,
  SSR_SECRET_HEADER,
  VERIFIED_CLIENT_IP_HEADER,
  type PUBLIC_AUTH_ROUTES,
} from '@kamito/shared';
import { serverEnv } from '../server-env';

export type PublicAuthRoute = (typeof PUBLIC_AUTH_ROUTES)[keyof typeof PUBLIC_AUTH_ROUTES];

export interface PublicAuthCall {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT';
  body?: unknown;
  /** Raw bytes sent as-is (receipt upload); wins over `body`. Fetch sets Content-Length from the buffer. */
  raw?: { bytes: Uint8Array; contentType: string };
  /** Verified client IP; required by the API on every write except sign-out. */
  ip?: string;
  /** Decoded public session cookie value; it is the only cookie ever forwarded. */
  sessionCookie?: string;
}

/**
 * Server-only call into an internal public API path (the SSR secret is read here, so never import this from
 * a client component). Never cached and never routed through publicGet(); network errors and timeouts
 * reject, so callers map them to a generic message.
 */
export async function callInternalPublicApi(path: string, { method = 'POST', body, raw, ip, sessionCookie }: PublicAuthCall = {}): Promise<Response> {
  const base = serverEnv.apiInternalUrl().replace(/\/+$/, '');
  const headers: Record<string, string> = { [SSR_SECRET_HEADER]: serverEnv.ssrSecret() };
  if (raw) headers['content-type'] = raw.contentType;
  else if (body !== undefined) headers['content-type'] = 'application/json';
  if (ip) headers[VERIFIED_CLIENT_IP_HEADER] = ip;
  if (sessionCookie) headers.cookie = `${PUBLIC_SESSION_COOKIE}=${encodeURIComponent(sessionCookie)}`;
  return fetch(`${base}/${API_GLOBAL_PREFIX}/${path}`, {
    method,
    headers,
    ...(raw ? { body: Buffer.from(raw.bytes) } : body !== undefined ? { body: JSON.stringify(body) } : {}),
    cache: 'no-store',
    redirect: 'manual',
    signal: AbortSignal.timeout(serverEnv.apiTimeoutMs()),
  });
}

export const callPublicAuth = (route: PublicAuthRoute, call: PublicAuthCall = {}): Promise<Response> =>
  callInternalPublicApi(`${PUBLIC_AUTH_SEGMENT}/${route}`, call);
