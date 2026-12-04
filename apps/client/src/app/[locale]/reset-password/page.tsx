import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ResetPasswordForm } from '../../../components/auth/reset-password-form';
import { closedAccountsNotice } from '../../../components/auth/public-accounts-closed-gate';
import { getDictionary } from '../../../i18n/get-dictionary';
import { isLocale } from '../../../i18n/locales';
import { resetPasswordAction } from '../../../lib/public-auth/email-token-actions';
import { noindexPageMetadata } from '../../../lib/page-metadata';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return noindexPageMetadata(getDictionary(locale).auth.reset.metaTitle);
}

export default async function ResetPasswordPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const closed = await closedAccountsNotice(locale);
  if (closed) return closed;
  const t = getDictionary(locale).auth;
  return (
    <main id="content" className="container">
      <h1 className="page-title">{t.reset.title}</h1>
      <ResetPasswordForm locale={locale} copy={t} action={resetPasswordAction} />
    </main>
  );
}
