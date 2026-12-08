import '@kamito/ui-tokens/tokens.css';
import './global.css';
import { PUBLIC_SESSION_COOKIE } from '@kamito/shared';
import { tokens } from '@kamito/ui-tokens';
import type { Metadata, Viewport } from 'next';
import { Archivo } from 'next/font/google';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import type { ReactNode } from 'react';
import { ErrorTrackingInit } from '../../components/layout/error-tracking-init';
import { SiteFooter } from '../../components/layout/site-footer';
import { SiteHeader } from '../../components/layout/site-header';
import { PwaRegistrar } from '../../components/pwa/pwa-registrar';
import { getDictionary } from '../../i18n/get-dictionary';
import { isLocale } from '../../i18n/locales';
import { arePublicAccountsOpen } from '../../lib/public-accounts-open';
import { getPwaState } from '../../lib/pwa/pwa-config';
import { serverEnv } from '../../lib/server-env';
import { getSiteChromeDisplay } from '../../lib/site-display';
import { getSiteName } from '../../lib/site-name';

const archivo = Archivo({
  subsets: ['latin', 'vietnamese'],
  weight: ['300', '400', '500', '600', '700', '800'],
  display: 'swap',
});

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const [name, pwa] = await Promise.all([getSiteName(locale), getPwaState()]);
  const base: Metadata = { metadataBase: new URL(serverEnv.publicSiteUrl()), title: { default: name, template: `%s · ${name}` }, applicationName: name };
  if (pwa.state !== 'on') return base;
  // Installable site: manifest link and iOS web-app meta only while the switch is on.
  return { ...base, manifest: '/manifest.webmanifest', appleWebApp: { capable: true, title: pwa.shortName.trim() || name, statusBarStyle: 'black-translucent' } };
}

export async function generateViewport(): Promise<Viewport> {
  return (await getPwaState()).state === 'on' ? { themeColor: tokens.color.ink } : {};
}

// Rendered per request: the header reads the results strip from the API, which the Docker build cannot reach.
// Data still comes from the tagged fetch cache. Unknown locales are rejected below.

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  // Every HTML document needs its own CSP nonce; tagged API data remains cached separately.
  await connection();
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const signedIn = (await cookies()).has(PUBLIC_SESSION_COOKIE);
  const t = getDictionary(locale);
  const trackingDsn = serverEnv.errorTrackingBrowserDsn();
  const [siteName, display, accountsOpen, pwa] = await Promise.all([getSiteName(locale), getSiteChromeDisplay(), arePublicAccountsOpen(), getPwaState()]);
  return (
    <html lang={locale} className={archivo.className}>
      <body>
        {trackingDsn && <ErrorTrackingInit dsn={trackingDsn} environment={serverEnv.errorTrackingEnvironment()} />}
        <PwaRegistrar state={pwa.state} />
        <SiteHeader locale={locale} siteName={siteName} t={t} display={display} signedIn={signedIn} accountsOpen={accountsOpen} />
        {children}
        <SiteFooter siteName={siteName} locale={locale} t={t} display={display} pwaEnabled={pwa.state === 'on'} />
      </body>
    </html>
  );
}
