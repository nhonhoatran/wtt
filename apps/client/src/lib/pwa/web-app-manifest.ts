import type { MetadataRoute } from 'next';
import { tokens, type Tokens } from '@kamito/ui-tokens';

/** Web app manifest of the installable public site. `shortName` '' falls back to the site name. */
export function buildWebAppManifest({ siteName, shortName, palette = tokens }: { siteName: string; shortName: string; palette?: Tokens }): MetadataRoute.Manifest {
  return {
    id: '/',
    name: siteName,
    short_name: shortName.trim() || siteName,
    start_url: '/',
    scope: '/',
    display: 'standalone',
    lang: 'vi',
    theme_color: palette.color.ink,
    background_color: palette.color.surface,
    icons: [
      { src: '/pwa/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/pwa/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/pwa/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
    ],
  };
}
