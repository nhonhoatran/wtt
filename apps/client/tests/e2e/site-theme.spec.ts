import type { Page } from '@playwright/test';
import { test, expect } from './support/content-fixture';
import { withPwaEnabled, withSiteTheme } from './support/content-settings';

test.describe.configure({ mode: 'serial' }); // Global setting; run with --workers=1.

async function nationalFontUrls(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const urls: string[] = [];
    for (const sheet of document.styleSheets) {
      for (const rule of sheet.cssRules) {
        if (!(rule instanceof CSSFontFaceRule) || !rule.style.fontFamily.includes('Be Vietnam Pro')) continue;
        for (const [, url] of rule.cssText.matchAll(/url\(["']?([^"')]+)["']?\)/g)) urls.push(new URL(url!, sheet.href ?? location.href).href);
      }
    }
    return urls;
  });
}

for (const locale of ['vi', 'en'] as const) {
  test(`${locale} CLASSIC keeps its font and colours without loading the national font`, async ({ page, cms, world }, testInfo) => {
    const requested = new Set<string>();
    page.on('request', (request) => requested.add(request.url()));
    await withSiteTheme(cms, 'CLASSIC', async () => {
      const routes = [`/${locale}`, `/${locale}/events/${world.world.slug}`, `/${locale}/events/${world.world.slug}/matches/${world.groupMatchNo}`, `/${locale}/rankings/${world.ranking.code}`];
      for (const [index, route] of routes.entries()) {
        expect((await page.goto(route))?.status(), route).toBe(200);
        await page.evaluate(() => document.fonts.ready);
        await expect(page.locator('html')).not.toHaveAttribute('data-site-theme');
        expect(await page.locator('html').evaluate((el) => getComputedStyle(el).getPropertyValue('--color-primary').trim().toUpperCase())).toBe('#EC1E24');
        expect(await page.locator('body').evaluate((el) => getComputedStyle(el).fontFamily)).toContain('Archivo');
        const urls = await nationalFontUrls(page);
        expect(urls.length, 'national font declarations are present but unused').toBeGreaterThan(0);
        expect(urls.filter((url) => requested.has(url)), 'CLASSIC requests no Be Vietnam Pro file').toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), route).toBe(true);
        await page.screenshot({ path: testInfo.outputPath(`classic-${locale}-${index}.png`), fullPage: true });
      }
    });
  });

  test(`${locale} NATIONAL covers home, event, live match and rankings without overflow`, async ({ page, cms, world }, testInfo) => {
    await withSiteTheme(cms, 'NATIONAL', async () => {
      const routes = [`/${locale}`, `/${locale}/events/${world.world.slug}`, `/${locale}/events/${world.world.slug}/matches/${world.groupMatchNo}`, `/${locale}/rankings/${world.ranking.code}`];
      for (const [index, route] of routes.entries()) {
        const response = await page.goto(route);
        expect(response?.status(), route).toBe(200);
        await expect(page.locator('html')).toHaveAttribute('data-site-theme', 'national');
        await page.evaluate(() => document.fonts.ready);
        const appearance = await page.locator('body').evaluate((el) => ({
          primary: getComputedStyle(el).getPropertyValue('--color-primary').trim().toUpperCase(),
          font: getComputedStyle(el).fontFamily, width: document.documentElement.scrollWidth,
          viewport: window.innerWidth,
        }));
        expect(appearance.primary).toBe('#DA251D');
        expect(appearance.font).toContain('Be Vietnam Pro');
        expect(appearance.width, route).toBeLessThanOrEqual(appearance.viewport);
        expect(await page.getByRole('banner').evaluate((el) => getComputedStyle(el).borderBottomWidth)).toBe('3px');
        await page.screenshot({ path: testInfo.outputPath(`national-${locale}-${index}.png`), fullPage: true });
      }
      await expect(page.locator('main')).toContainText(locale === 'en' ? world.ranking.nameEn : world.ranking.name);
    });
  });

  test(`${locale} NATIONAL real bracket prints readable names on A4 and A3`, async ({ page, cms, world }, testInfo) => {
    await withSiteTheme(cms, 'NATIONAL', async () => {
      await page.goto(`/${locale}/events/${world.world.slug}/draws/MS`);
      await expect(page.locator('html')).toHaveAttribute('data-site-theme', 'national');
      await page.evaluate(() => document.fonts.ready);
      const metrics = [];
      for (const [paper, width, height] of [['A4', 1047, 718], ['A3', 1511, 1047]] as const) {
        await page.setViewportSize({ width, height });
        await page.emulateMedia({ media: 'print' });
        const result = await page.evaluate(() => {
          const names = [...document.querySelectorAll<HTMLElement>('[data-match-number] [class*="_name"]')].filter((el) => el.getBoundingClientRect().width > 0);
          return {
            font: getComputedStyle(document.body).fontFamily,
            names: names.map((el) => ({ text: el.textContent, clipped: el.scrollWidth > el.clientWidth + 1 })),
            fits: document.documentElement.scrollWidth <= innerWidth,
            headerHidden: getComputedStyle(document.querySelector('header')!).display === 'none',
          };
        });
        expect(result.font).toContain('Be Vietnam Pro');
        expect(result.names.length).toBeGreaterThan(0);
        expect(result.names.filter((name) => name.clipped || !name.text)).toEqual([]);
        expect(result.fits).toBe(true);
        expect(result.headerHidden).toBe(true);
        const pdf = await page.pdf({ path: testInfo.outputPath(`national-${locale}-${paper}.pdf`), format: paper, landscape: true, printBackground: true, preferCSSPageSize: true });
        expect(pdf.length).toBeGreaterThan(1000);
        await page.screenshot({ path: testInfo.outputPath(`national-${locale}-${paper}-print.png`), fullPage: true });
        metrics.push({ paper, ...result, pdfBytes: pdf.length });
      }
      await testInfo.attach('national-print-metrics.json', { body: JSON.stringify(metrics, null, 2), contentType: 'application/json' });
    });
  });
}

test('theme colours reach the manifest and offline fallback and trigger a worker version update', async ({ page, cms, request }) => {
  await withPwaEnabled(cms, true, async () => {
    let classicWorker = '';
    await withSiteTheme(cms, 'CLASSIC', async () => {
      classicWorker = await (await request.get('/sw.js')).text();
      expect((await (await request.get('/manifest.webmanifest')).json()).theme_color).toBe('#0A0A0A');
    });
    await withSiteTheme(cms, 'NATIONAL', async () => {
      await page.goto('/vi');
      await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#1A1210');
      expect((await (await request.get('/manifest.webmanifest')).json()).theme_color).toBe('#1A1210');
      const offline = await (await request.get('/offline.html')).text();
      expect(offline).toContain('content="#1A1210"');
      expect(offline).toContain('background:#F4EDE4');
      const nationalWorker = await (await request.get('/sw.js')).text();
      expect(nationalWorker).not.toBe(classicWorker);
      expect(nationalWorker).toContain("addEventListener('fetch'");
    });
  });
});
