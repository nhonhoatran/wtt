import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { VerifyEmailForm } from '../../../components/auth/verify-email-form';
import { closedAccountsNotice } from '../../../components/auth/public-accounts-closed-gate';
import { getDictionary } from '../../../i18n/get-dictionary';
import { isLocale } from '../../../i18n/locales';
import { resendVerificationAction, verifyEmailAction } from '../../../lib/public-auth/email-token-actions';
import { noindexPageMetadata } from '../../../lib/page-metadata';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return noindexPageMetadata(getDictionary(locale).auth.verify.metaTitle);
}

export default async function VerifyEmailPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const closed = await closedAccountsNotice(locale);
  if (closed) return closed;
  const t = getDictionary(locale).auth;
  return (
    <main id="content" className="container">
      <h1 className="page-title">{t.verify.title}</h1>
      <p>{t.verify.intro}</p>
      <VerifyEmailForm locale={locale} copy={t} action={verifyEmailAction} resendAction={resendVerificationAction} />
    </main>
  );
}
