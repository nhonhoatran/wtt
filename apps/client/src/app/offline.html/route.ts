import { OFFLINE_PAGE_CSP, offlinePageHtml } from '../../lib/pwa/offline-page-html';

export const dynamic = 'force-static';

export function GET() {
  return new Response(offlinePageHtml(), {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-cache',
      'Content-Security-Policy': OFFLINE_PAGE_CSP,
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex',
    },
  });
}
