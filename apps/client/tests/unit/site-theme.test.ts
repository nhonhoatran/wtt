import { describe, expect, it } from 'vitest';
import { SITE_THEMES, tokens } from '@kamito/ui-tokens';
import { getSiteTheme, themeAttribute, themeTokens } from '../../src/lib/site-theme';
import { buildWebAppManifest } from '../../src/lib/pwa/web-app-manifest';
import { offlinePageHtml } from '../../src/lib/pwa/offline-page-html';
import { workerVersion } from '../../src/lib/pwa/service-worker-script';
import { readableTextColor } from '../../src/lib/readable-text-color';

describe('site theme resolution and generated resources', () => {
  it('keeps the CLASSIC html attribute absent for old/unknown names', () => {
    for (const value of [undefined, null, 'CLASSIC', 'future']) expect(themeAttribute(value)).toBeUndefined();
    expect(themeAttribute('NATIONAL')).toBe('national');
    expect(themeTokens()).toBe(tokens);
  });
  it('loads the configured theme, falling back on old payloads and temporary API failure', async () => {
    expect(await getSiteTheme(async () => ({ display: { theme: 'NATIONAL' } }) as never)).toBe('NATIONAL');
    expect(await getSiteTheme(async () => ({ display: {} }) as never)).toBe('CLASSIC');
    expect(await getSiteTheme(async () => { throw Error('offline'); })).toBe('CLASSIC');
  });
  it('uses the same palette in the manifest and offline HTML and versions the worker on a theme change', () => {
    const palette = SITE_THEMES.NATIONAL;
    const manifest = buildWebAppManifest({ siteName: 'VTTF', shortName: '', palette });
    expect(manifest.theme_color).toBe(palette.color.ink);
    expect(manifest.background_color).toBe(palette.color.surface);
    const html = offlinePageHtml(palette);
    expect(html).toContain(`content="${palette.color.ink}"`);
    expect(html).toContain(`background:${palette.color.surfaceMuted}`);
    expect(html).toContain(`border-radius:${palette.radius.card}px`);
    expect(workerVersion(html)).not.toBe(workerVersion(offlinePageHtml()));
  });
  it('chooses readable white or the current theme ink for arbitrary tier colours', () => {
    const palette = SITE_THEMES.NATIONAL;
    expect(readableTextColor('#FFFFFF', palette)).toBe(palette.color.ink);
    expect(readableTextColor('#7A1712', palette)).toBe(palette.color.surface);
    expect(readableTextColor('invalid', palette)).toBe(palette.color.ink);
  });
});
