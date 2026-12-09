import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './support/content-fixture';
import { withPwaEnabled, withSiteTheme } from './support/content-settings';
import { createBoardWorld, revalidateEvent } from './support/matchday-board-world';

test.describe.configure({ mode: 'serial' }); // Settings are global; use --workers=1.

for (const locale of ['vi', 'en'] as const) {
  test(`${locale} NATIONAL live POINT score stays readable and follows the umpire`, async ({ page, cms, world }, testInfo) => {
    const live = await createBoardWorld(cms, world);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    try {
      await cms.db.event.update({ where: { slug: live.slug }, data: { liveScoringMode: 'POINT' } });
      await cms.db.match.update({ where: { id: live.liveId }, data: { status: 'LIVE', startedAt: new Date() } });
      await cms.db.matchPoint.createMany({ data: [1, 1, 2, 1].map((side, index) => ({
        matchId: live.liveId, seq: index + 1, gameNo: 1, kind: 'POINT', side, clientKey: `theme-${index + 1}`,
      })) });
      await revalidateEvent(live.slug, [live.liveNo]);
      await withSiteTheme(cms, 'NATIONAL', async () => {
        await page.goto(`/${locale}/events/${live.slug}/matches/${live.liveNo}`);
        await expect(page.locator('html')).toHaveAttribute('data-site-theme', 'national');
        const score = page.getByTestId('live-point-score');
        await expect(score).toBeVisible();
        await expect(score.locator('[aria-live="polite"]')).toContainText(locale === 'vi' ? '3 đến 1' : '3 to 1');
        await page.evaluate(() => { (window as unknown as { themeDocument: string }).themeDocument = 'same document'; });
        await cms.db.matchPoint.create({ data: { matchId: live.liveId, seq: 5, gameNo: 1, kind: 'POINT', side: 2, clientKey: 'theme-5' } });
        await expect(score.locator('[aria-live="polite"]')).toContainText(locale === 'vi' ? '3 đến 2' : '3 to 2', { timeout: 15_000 });
        expect(await page.evaluate(() => (window as unknown as { themeDocument?: string }).themeDocument)).toBe('same document');
        const appearance = await score.evaluate((el) => ({
          font: getComputedStyle(el).fontFamily, data: getComputedStyle(el).getPropertyValue('--color-data').trim().toUpperCase(),
          fits: document.documentElement.scrollWidth <= innerWidth,
        }));
        expect(appearance.font).toContain('Be Vietnam Pro');
        expect(appearance.data).toBe('#7A1712');
        expect(appearance.fits).toBe(true);
        await page.evaluate(() => document.fonts.ready);
        const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
        await testInfo.attach(`national-live-axe-${locale}.json`, { body: JSON.stringify(axe, null, 2), contentType: 'application/json' });
        expect(axe.violations).toEqual([]);
        expect(errors).toEqual([]);
        await page.screenshot({ path: testInfo.outputPath(`national-live-${locale}.png`), fullPage: true });
      });
    } finally { await live.cleanup(); }
  });
}

test('installed worker updates the CLASSIC offline cache to NATIONAL colours', async ({ page, cms, context, request }, testInfo) => {
  const namesAt = (target: Page) => target.evaluate(async () => (await caches.keys()).filter((key) => key.startsWith('vttf-offline-')));
  const diagnostics: object[] = [];
  let reopened: Page | undefined;
  try {
    await withPwaEnabled(cms, true, async () => {
      let classicCache = '';
      await withSiteTheme(cms, 'CLASSIC', async () => {
        await page.goto('/vi');
        await page.evaluate(() => navigator.serviceWorker.ready);
        await page.reload();
        await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
        const names = await namesAt(page);
        expect(names).toHaveLength(1);
        classicCache = names[0]!;
        const html = await page.evaluate(async (name) => (await (await caches.open(name)).match('/offline.html'))!.text(), classicCache);
        expect(html).toContain('content="#0A0A0A"');
      });
      await withSiteTheme(cms, 'NATIONAL', async () => {
        const source = await (await request.get('/sw.js')).text();
        const nationalCache = /const OFFLINE_CACHE = "([^"]+)"/.exec(source)?.[1];
        expect(nationalCache).toBeTruthy();
        expect(nationalCache).not.toBe(classicCache);
        await page.goto('/vi');
        await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#1A1210');
        // Request the browser's real update algorithm and wait until the new offline payload is installed.
        await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration())!.update(); });
        await expect.poll(() => namesAt(page)).toContain(nationalCache);
        diagnostics.push(await page.evaluate(async () => {
          const registration = await navigator.serviceWorker.getRegistration();
          return { stage: 'installed', active: registration?.active?.state, waiting: registration?.waiting?.state, caches: await caches.keys() };
        }));
        // Chromium may defer activation while an old worker owns a streamed HTML navigation.
        // Closing only the controlled document preserves the registration/cache in this SAME context.
        await page.close();
        reopened = await context.newPage();
        await reopened.goto('/offline.html');
        await expect.poll(() => namesAt(reopened!)).toEqual([nationalCache]);
        await expect.poll(() => reopened!.evaluate(() => navigator.serviceWorker.controller?.state)).toBe('activated');
        const cached = await reopened.evaluate(async (name) => (await (await caches.open(name!)).match('/offline.html'))!.text(), nationalCache);
        expect(cached).toContain('content="#1A1210"');
        expect(cached).toContain('background:#F4EDE4');
        diagnostics.push({ stage: 'activated', classicCache, nationalCache, caches: await namesAt(reopened) });
        try {
          await context.setOffline(true);
          await reopened.goto('/vi/news');
          await expect(reopened.getByRole('heading', { name: 'Không có kết nối mạng' })).toBeVisible();
          await expect(reopened.getByRole('heading', { name: 'You are offline' })).toBeVisible();
          expect(await reopened.locator('body').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(244, 237, 228)');
          await expect(reopened.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#1A1210');
          await reopened.screenshot({ path: testInfo.outputPath('national-offline.png'), fullPage: true });
        } finally { await context.setOffline(false); }
        await reopened.getByRole('link', { name: 'Thử lại' }).click();
        await expect(reopened.getByRole('heading', { name: 'Không có kết nối mạng' })).toHaveCount(0);
        await expect(reopened.locator('html')).toHaveAttribute('data-site-theme', 'national');
      });
    });
  } finally {
    await reopened?.close();
    await testInfo.attach('offline-theme-cache.json', { body: JSON.stringify(diagnostics, null, 2), contentType: 'application/json' });
  }
});
