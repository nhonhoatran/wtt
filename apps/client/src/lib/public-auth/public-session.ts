import { PUBLIC_AUTH_ROUTES, PUBLIC_SESSION_COOKIE, type PublicAccountUser } from '@kamito/shared';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { isAccountsClosedResponse } from '../public-account/accounts-closed-error';
import { callPublicAuth } from './public-auth-api';

/**
 * Current public account for this request, or null when signed out. Per-request memoised by React `cache`
 * only; the answer never touches publicGet() or the shared Redis cache. A broken API throws (the page
 * error boundary shows it) rather than pretending the visitor is signed out.
 */
export const getPublicSession = cache(async (): Promise<PublicAccountUser | null> => {
  const sessionCookie = (await cookies()).get(PUBLIC_SESSION_COOKIE)?.value;
  if (!sessionCookie) return null;
  const response = await callPublicAuth(PUBLIC_AUTH_ROUTES.me, { method: 'GET', sessionCookie });
  if (response.status === 401 || await isAccountsClosedResponse(response)) return null; // closed: sessions are dormant
  if (!response.ok) throw new Error(`public auth /me answered ${response.status}`);
  const body = (await response.json()) as { data?: PublicAccountUser | null };
  return body.data ?? null;
});
