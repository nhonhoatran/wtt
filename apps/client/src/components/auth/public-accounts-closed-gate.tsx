import { PUBLIC_SESSION_COOKIE } from '@kamito/shared';
import { cookies } from 'next/headers';
import type { ReactElement } from 'react';
import { getDictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import { arePublicAccountsOpen } from '../../lib/public-accounts-open';
import { signOutAction } from '../../lib/public-auth/auth-actions';
import { PublicAccountsClosedNotice } from './public-accounts-closed-notice';

/**
 * First line of every visitor-account page: the closed notice while the master switch is off, else null.
 * Runs before any session or account API call, so a closed site makes none.
 */
export async function closedAccountsNotice(locale: Locale): Promise<ReactElement | null> {
  return (await arePublicAccountsOpen()) ? null : accountsClosedNotice(locale);
}

/** The notice itself, for pages that learn of the closure from an API refusal while `/site` still said open. */
export async function accountsClosedNotice(locale: Locale): Promise<ReactElement> {
  const signedIn = (await cookies()).has(PUBLIC_SESSION_COOKIE);
  return <PublicAccountsClosedNotice locale={locale} copy={getDictionary(locale).auth} signedIn={signedIn} signOutAction={signOutAction} />;
}
