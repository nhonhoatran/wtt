import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { SignInForm } from '../../../components/auth/sign-in-form';
import { closedAccountsNotice } from '../../../components/auth/public-accounts-closed-gate';
import { getDictionary } from '../../../i18n/get-dictionary';
import { isLocale } from '../../../i18n/locales';
import { signInAction } from '../../../lib/public-auth/auth-actions';
import { resendVerificationAction } from '../../../lib/public-auth/email-token-actions';
import { safeRegisterNext } from '../../../lib/public-account/safe-next-path';
import { getPublicSession } from '../../../lib/public-auth/public-session';
import { noindexPageMetadata } from '../../../lib/page-metadata';

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ reset?: string | string[]; next?: string | string[] }> };

export async function generateMetadata({ params }: Pick<Props, 'params'>): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return noindexPageMetadata(getDictionary(locale).auth.signIn.metaTitle);
}

export default async function SignInPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const closed = await closedAccountsNotice(locale);
  if (closed) return closed;
  if (await getPublicSession()) redirect(`/${locale}/account`);
  const { reset, next } = await searchParams;
  const t = getDictionary(locale).auth;
  return (
    <main id="content" className="container">
      <h1 className="page-title">{t.signIn.title}</h1>
      <SignInForm locale={locale} copy={t} action={signInAction} resendAction={resendVerificationAction} resetDone={reset === '1'} next={safeRegisterNext(locale, typeof next === 'string' ? next : null) ?? undefined} />
    </main>
  );
}
