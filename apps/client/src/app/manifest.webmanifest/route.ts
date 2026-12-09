import { getPwaState } from '../../lib/pwa/pwa-config';
import { buildWebAppManifest } from '../../lib/pwa/web-app-manifest';
import { getSiteTheme, themeTokens } from '../../lib/site-theme';

// A file-convention manifest.ts cannot be switched off, so the manifest is a route that answers 404 while off.
export const dynamic = 'force-dynamic';

export async function GET() {
  const pwa = await getPwaState();
  if (pwa.state === 'unknown') return new Response('Service unavailable', { status: 503, headers: { 'Retry-After': '60', 'Cache-Control': 'no-store' } });
  if (pwa.state === 'off') return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  const manifest = buildWebAppManifest({ siteName: pwa.siteName.vi, shortName: pwa.shortName, palette: themeTokens(await getSiteTheme()) });
  return new Response(JSON.stringify(manifest), {
    headers: { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'public, max-age=300' },
  });
}
