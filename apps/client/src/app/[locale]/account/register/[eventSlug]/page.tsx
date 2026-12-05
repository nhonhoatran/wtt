import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { RegistrationForm } from '../../../../../components/account/registration-form';
import { accountsClosedNotice, closedAccountsNotice } from '../../../../../components/auth/public-accounts-closed-gate';
import { format, getDictionary } from '../../../../../i18n/get-dictionary';
import { isLocale } from '../../../../../i18n/locales';
import { pickLocalized } from '../../../../../i18n/pick-localized';
import { noindexPageMetadata } from '../../../../../lib/page-metadata';
import { lookupPlayersAction } from '../../../../../lib/public-account/player-lookup-action';
import { PublicAccountsClosedError } from '../../../../../lib/public-account/accounts-closed-error';
import { getRegistrationContext } from '../../../../../lib/public-account/account-loaders';
import { submitRegistrationAction } from '../../../../../lib/public-account/registration-actions';

type Props = { params: Promise<{ locale: string; eventSlug: string }> };

const SLUG = /^[a-z0-9-]{1,120}$/;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return noindexPageMetadata(getDictionary(locale).account.register.metaTitle);
}

export default async function RegisterPage({ params }: Props) {
  const { locale, eventSlug } = await params;
  if (!isLocale(locale) || !SLUG.test(eventSlug)) notFound();
  const closed = await closedAccountsNotice(locale);
  if (closed) return closed;
  let context;
  try {
    context = await getRegistrationContext(eventSlug);
  } catch (error) {
    if (error instanceof PublicAccountsClosedError) return accountsClosedNotice(locale);
    throw error;
  }
  if (context === null) redirect(`/${locale}/sign-in?next=${encodeURIComponent(`/${locale}/account/register/${eventSlug}`)}`);
  if (context === 'not-found') notFound();
  const dictionary = getDictionary(locale);
  const t = dictionary.account;
  const eventName = pickLocalized(locale, context.event.name, context.event.nameEn);
  return (
    <main id="content" className="container">
      <h1 className="page-title">{format(t.register.title, { event: eventName })}</h1>
      <RegistrationForm
        locale={locale} copy={t} authCopy={dictionary.auth} context={context}
        lookupAction={lookupPlayersAction} submitAction={submitRegistrationAction}
      />
      <p><Link href={`/${locale}/events/${context.event.slug}`} className="text-link">{t.register.backToEvent}</Link></p>
    </main>
  );
}
