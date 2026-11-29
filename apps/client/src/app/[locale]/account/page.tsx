import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { AccountPanel } from '../../../components/auth/account-panel';
import { getDictionary } from '../../../i18n/get-dictionary';
import { isLocale } from '../../../i18n/locales';
import { updateNameAction } from '../../../lib/public-auth/account-actions';
import { signOutAction } from '../../../lib/public-auth/auth-actions';
import { getPublicSession } from '../../../lib/public-auth/public-session';
import { noindexPageMetadata } from '../../../lib/page-metadata';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return noindexPageMetadata(getDictionary(locale).auth.account.metaTitle);
}

export default async function AccountPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const user = await getPublicSession();
  if (!user) redirect(`/${locale}/sign-in`);
  const t = getDictionary(locale).auth;
  return (
    <main id="content" className="container">
      <h1 className="page-title">{t.account.title}</h1>
      <AccountPanel locale={locale} copy={t} action={updateNameAction} user={user} signOutAction={signOutAction} />
    </main>
  );
}
