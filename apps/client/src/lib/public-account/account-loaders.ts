import {
  PUBLIC_ACCOUNT_ROUTES,
  PUBLIC_SESSION_COOKIE,
  type PublicAccountMatches,
  type PublicClaimView,
  type PublicMembershipView,
  type PublicRegistrationContext,
  type PublicRegistrationView,
} from '@kamito/shared';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { isAccountsClosedResponse, PublicAccountsClosedError } from './accounts-closed-error';
import { callPublicAccount } from './public-account-api';

/**
 * Per-request loaders for the signed-in visitor pages. Memoised by React `cache` only; they never touch
 * publicGet() or the shared Redis cache. No cookie or a 401 means signed out (null); other failures throw
 * so the page error boundary shows them instead of an empty list. A closed-switch refusal throws
 * `PublicAccountsClosedError`, which the account pages turn into the closed notice.
 */
async function loadAccountData<T>(path: string): Promise<{ notFound: boolean; data: T | null } | null> {
  const sessionCookie = (await cookies()).get(PUBLIC_SESSION_COOKIE)?.value;
  if (!sessionCookie) return null;
  const response = await callPublicAccount(path, { method: 'GET', sessionCookie });
  if (response.status === 401) return null;
  if (await isAccountsClosedResponse(response)) throw new PublicAccountsClosedError();
  if (response.status === 404) return { notFound: true, data: null };
  if (!response.ok) throw new Error(`public account ${path.split('/')[0]} answered ${response.status}`);
  const body = (await response.json()) as { data?: T | null };
  return { notFound: false, data: body.data ?? null };
}

export const getMyClaims = cache(async (): Promise<PublicClaimView[] | null> => {
  const result = await loadAccountData<PublicClaimView[]>(PUBLIC_ACCOUNT_ROUTES.claims);
  return result ? (result.data ?? []) : null;
});

export const getMyRegistrations = cache(async (): Promise<PublicRegistrationView[] | null> => {
  const result = await loadAccountData<PublicRegistrationView[]>(PUBLIC_ACCOUNT_ROUTES.registrations);
  return result ? (result.data ?? []) : null;
});

export const getMyMemberships = cache(async (): Promise<PublicMembershipView[] | null> => {
  const result = await loadAccountData<PublicMembershipView[]>(PUBLIC_ACCOUNT_ROUTES.memberships);
  return result ? (result.data ?? []) : null;
});

export const getMyMatches = cache(async (): Promise<PublicAccountMatches | null> => {
  const result = await loadAccountData<PublicAccountMatches>(PUBLIC_ACCOUNT_ROUTES.matches);
  return result ? (result.data ?? { items: [] }) : null;
});

export const getRegistrationContext = cache(async (slug: string): Promise<PublicRegistrationContext | null | 'not-found'> => {
  const result = await loadAccountData<PublicRegistrationContext>(PUBLIC_ACCOUNT_ROUTES.registrationContext(encodeURIComponent(slug)));
  if (!result) return null;
  if (result.notFound || !result.data) return 'not-found';
  return result.data;
});
