import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { MyMembershipSection } from '../../../components/account/my-membership-section';
import { MyMatchesSection } from '../../../components/account/my-matches-section';
import { MyPlayersSection } from '../../../components/account/my-players-section';
import { MyRegistrationsSection } from '../../../components/account/my-registrations-section';
import { AccountPanel } from '../../../components/auth/account-panel';
import { accountsClosedNotice, closedAccountsNotice } from '../../../components/auth/public-accounts-closed-gate';
import { getDictionary } from '../../../i18n/get-dictionary';
import { isLocale } from '../../../i18n/locales';
import { noindexPageMetadata } from '../../../lib/page-metadata';
import { getMyClaims, getMyMatches, getMyMemberships, getMyRegistrations } from '../../../lib/public-account/account-loaders';
import { claimPlayerAction, requestNewProfileAction } from '../../../lib/public-account/claim-actions';
import { requestMembershipCodeAction } from '../../../lib/public-account/membership-actions';
import { lookupPlayersAction } from '../../../lib/public-account/player-lookup-action';
import { uploadReceiptAction } from '../../../lib/public-account/receipt-actions';
import { cancelRegistrationAction } from '../../../lib/public-account/registration-actions';
import { updateNameAction } from '../../../lib/public-auth/account-actions';
import { signOutAction } from '../../../lib/public-auth/auth-actions';
import { PublicAccountsClosedError } from '../../../lib/public-account/accounts-closed-error';
import { getPublicSession } from '../../../lib/public-auth/public-session';

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ registered?: string | string[]; review?: string | string[]; pay?: string | string[] }> };

export async function generateMetadata({ params }: Pick<Props, 'params'>): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return noindexPageMetadata(getDictionary(locale).auth.account.metaTitle);
}

export default async function AccountPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const closed = await closedAccountsNotice(locale);
  if (closed) return closed;
  const user = await getPublicSession();
  // A null session may be an ended one or a dormant one (closed while `/site` still said open): a loader call tells which.
  const closedOr = async <T,>(load: Promise<T>): Promise<T | 'closed'> => load.catch((error: unknown) => {
    if (error instanceof PublicAccountsClosedError) return 'closed' as const;
    throw error;
  });
  if (!user) {
    if (await closedOr(getMyClaims()) === 'closed') return accountsClosedNotice(locale);
    redirect(`/${locale}/sign-in`);
  }
  // A failed matches read only empties that section; claims and registrations (and cancelling) must keep working.
  const [{ registered, review, pay }, claims, registrations, matches, memberships] = await Promise.all([
    searchParams, closedOr(getMyClaims()), closedOr(getMyRegistrations()),
    closedOr(getMyMatches().catch((error: unknown) => {
      if (error instanceof PublicAccountsClosedError) throw error;
      console.error('account matches failed', error);
      return 'failed' as const;
    })),
    // Same rule for membership: a failed read hides only its own section (the error is logged here).
    getMyMemberships().catch((error: unknown) => {
      if (error instanceof PublicAccountsClosedError) return 'closed' as const;
      console.error('account memberships failed', error);
      return 'failed' as const;
    }),
  ]);
  if (claims === 'closed' || registrations === 'closed' || matches === 'closed' || memberships === 'closed') return accountsClosedNotice(locale);
  // A 401 between the session check and the loaders means the session just ended.
  if (!claims || !registrations || !matches || !memberships) redirect(`/${locale}/sign-in`);
  const dictionary = getDictionary(locale);
  // A payment to make wins over the review note; the card still shows its own needs-review line.
  const flash = registered === '1' ? (pay === '1' ? 'pay' : review === '1' ? 'review' : 'registered') : undefined;
  return (
    <main id="content" className="container">
      <h1 className="page-title">{dictionary.auth.account.title}</h1>
      <AccountPanel locale={locale} copy={dictionary.auth} action={updateNameAction} user={user} signOutAction={signOutAction} />
      <MyPlayersSection
        locale={locale} copy={dictionary.account} authCopy={dictionary.auth} claims={claims}
        lookupAction={lookupPlayersAction} claimAction={claimPlayerAction} newProfileAction={requestNewProfileAction}
      />
      <MyMembershipSection
        locale={locale} copy={dictionary.account} authCopy={dictionary.auth}
        memberships={memberships === 'failed' ? null : memberships} requestCodeAction={requestMembershipCodeAction}
      />
      <MyMatchesSection locale={locale} t={dictionary} matches={matches} />
      <MyRegistrationsSection
        locale={locale} copy={dictionary.account} authCopy={dictionary.auth} registrations={registrations}
        cancelAction={cancelRegistrationAction} receiptAction={uploadReceiptAction} flash={flash}
      />
    </main>
  );
}
