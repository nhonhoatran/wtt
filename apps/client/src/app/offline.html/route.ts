import { OFFLINE_PAGE_CSP, offlinePageHtml } from '../../lib/pwa/offline-page-html';
import { getSiteTheme, themeTokens } from '../../lib/site-theme';

export const dynamic = 'force-dynamic';

export async function GET() {
  return new Response(offlinePageHtml(themeTokens(await getSiteTheme())), {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-cache',
      'Content-Security-Policy': OFFLINE_PAGE_CSP,
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex',
    },
  });
}
