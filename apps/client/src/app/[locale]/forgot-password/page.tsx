import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { ForgotPasswordForm } from '../../../components/auth/forgot-password-form';
import { closedAccountsNotice } from '../../../components/auth/public-accounts-closed-gate';
import { getDictionary } from '../../../i18n/get-dictionary';
import { isLocale } from '../../../i18n/locales';
import { forgotPasswordAction } from '../../../lib/public-auth/email-token-actions';
import { getPublicSession } from '../../../lib/public-auth/public-session';
import { noindexPageMetadata } from '../../../lib/page-metadata';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return noindexPageMetadata(getDictionary(locale).auth.forgot.metaTitle);
}

export default async function ForgotPasswordPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const closed = await closedAccountsNotice(locale);
  if (closed) return closed;
  if (await getPublicSession()) redirect(`/${locale}/account`);
  const t = getDictionary(locale).auth;
  return (
    <main id="content" className="container">
      <h1 className="page-title">{t.forgot.title}</h1>
      <p>{t.forgot.intro}</p>
      <ForgotPasswordForm locale={locale} copy={t} action={forgotPasswordAction} />
    </main>
  );
}
