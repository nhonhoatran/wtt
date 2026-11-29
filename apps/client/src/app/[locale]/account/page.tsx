import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { MyPlayersSection } from '../../../components/account/my-players-section';
import { MyRegistrationsSection } from '../../../components/account/my-registrations-section';
import { AccountPanel } from '../../../components/auth/account-panel';
import { getDictionary } from '../../../i18n/get-dictionary';
import { isLocale } from '../../../i18n/locales';
import { noindexPageMetadata } from '../../../lib/page-metadata';
import { getMyClaims, getMyRegistrations } from '../../../lib/public-account/account-loaders';
import { claimPlayerAction, requestNewProfileAction } from '../../../lib/public-account/claim-actions';
import { lookupPlayersAction } from '../../../lib/public-account/player-lookup-action';
import { cancelRegistrationAction } from '../../../lib/public-account/registration-actions';
import { updateNameAction } from '../../../lib/public-auth/account-actions';
import { signOutAction } from '../../../lib/public-auth/auth-actions';
import { getPublicSession } from '../../../lib/public-auth/public-session';

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ registered?: string | string[]; review?: string | string[] }> };

export async function generateMetadata({ params }: Pick<Props, 'params'>): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return noindexPageMetadata(getDictionary(locale).auth.account.metaTitle);
}

export default async function AccountPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const user = await getPublicSession();
  if (!user) redirect(`/${locale}/sign-in`);
  const [{ registered, review }, claims, registrations] = await Promise.all([searchParams, getMyClaims(), getMyRegistrations()]);
  // A 401 between the session check and the loaders means the session just ended.
  if (!claims || !registrations) redirect(`/${locale}/sign-in`);
  const dictionary = getDictionary(locale);
  const flash = registered === '1' ? (review === '1' ? 'review' : 'registered') : undefined;
  return (
    <main id="content" className="container">
      <h1 className="page-title">{dictionary.auth.account.title}</h1>
      <AccountPanel locale={locale} copy={dictionary.auth} action={updateNameAction} user={user} signOutAction={signOutAction} />
      <MyPlayersSection
        locale={locale} copy={dictionary.account} authCopy={dictionary.auth} claims={claims}
        lookupAction={lookupPlayersAction} claimAction={claimPlayerAction} newProfileAction={requestNewProfileAction}
      />
      <MyRegistrationsSection
        locale={locale} copy={dictionary.account} authCopy={dictionary.auth} registrations={registrations}
        cancelAction={cancelRegistrationAction} flash={flash}
      />
    </main>
  );
}
