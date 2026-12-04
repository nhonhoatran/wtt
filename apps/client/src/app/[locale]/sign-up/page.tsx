import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { SignUpForm } from '../../../components/auth/sign-up-form';
import { closedAccountsNotice } from '../../../components/auth/public-accounts-closed-gate';
import { getDictionary } from '../../../i18n/get-dictionary';
import { isLocale } from '../../../i18n/locales';
import { signUpAction } from '../../../lib/public-auth/auth-actions';
import { resendVerificationAction } from '../../../lib/public-auth/email-token-actions';
import { getPublicSession } from '../../../lib/public-auth/public-session';
import { noindexPageMetadata } from '../../../lib/page-metadata';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return noindexPageMetadata(getDictionary(locale).auth.signUp.metaTitle);
}

export default async function SignUpPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const closed = await closedAccountsNotice(locale);
  if (closed) return closed;
  if (await getPublicSession()) redirect(`/${locale}/account`);
  const dictionary = getDictionary(locale);
  const t = dictionary.auth;
  return (
    <main id="content" className="container">
      <h1 className="page-title">{t.signUp.title}</h1>
      <SignUpForm locale={locale} copy={t} action={signUpAction} resendAction={resendVerificationAction} newTabLabel={dictionary.nav.opensInNewTab} />
    </main>
  );
}
