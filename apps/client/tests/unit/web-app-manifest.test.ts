import { tokens } from '@kamito/ui-tokens';
import { describe, expect, it } from 'vitest';
import { buildWebAppManifest } from '../../src/lib/pwa/web-app-manifest';

describe('buildWebAppManifest', () => {
  const manifest = buildWebAppManifest({ siteName: 'Giải VTTF', shortName: 'VTTF' });

  it('has the members a browser needs to offer install', () => {
    expect(manifest).toMatchObject({ id: '/', start_url: '/', scope: '/', display: 'standalone', lang: 'vi', name: 'Giải VTTF', short_name: 'VTTF' });
  });

  it('falls back to the site name when the short name is blank', () => {
    expect(buildWebAppManifest({ siteName: 'Giải VTTF', shortName: '' }).short_name).toBe('Giải VTTF');
    expect(buildWebAppManifest({ siteName: 'Giải VTTF', shortName: '   ' }).short_name).toBe('Giải VTTF');
  });

  it('lists 192, 512, maskable and vector icons', () => {
    const icons = manifest.icons ?? [];
    expect(icons.map((icon) => icon.src)).toEqual(['/pwa/icon-192.png', '/pwa/icon-512.png', '/pwa/icon-maskable-512.png', '/icon.svg']);
    expect(icons.find((icon) => icon.src.includes('maskable'))?.purpose).toBe('maskable');
    expect(icons.filter((icon) => icon.purpose === 'any').map((icon) => icon.sizes)).toEqual(['192x192', '512x512']);
  });

  it('takes colours from the theme tokens', () => {
    expect(manifest.theme_color).toBe(tokens.color.ink);
    expect(manifest.background_color).toBe(tokens.color.surface);
  });
});
