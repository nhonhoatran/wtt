import { PUBLIC_AUTH_PAGES } from '@kamito/shared';
import type { MetadataRoute } from 'next';
import { LOCALES } from '../i18n/locales';
import { serverEnv } from '../lib/server-env';

export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  const base = serverEnv.publicSiteUrl().replace(/\/+$/, '');
  const accountPaths = LOCALES.flatMap((locale) => PUBLIC_AUTH_PAGES.map((page) => `/${locale}/${page}`));
  return { rules: { userAgent: '*', allow: '/', disallow: ['/api', '/api/', ...accountPaths] }, sitemap: `${base}/sitemap.xml` };
}
