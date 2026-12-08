// Flips the global `site.pwa.enabled` switch: must run with --workers=1 (CI does), on the desktop project only.
// Service workers need a production server (`E2E_NEXT_MODE=start`); the registrar does nothing under `next dev`.
import type { Page } from '@playwright/test';
import { expect, test } from './support/content-fixture';
import { withPwaEnabled } from './support/content-settings';

test.describe.configure({ mode: 'serial' });
test.skip(({ isMobile }) => isMobile, 'Global PWA switch is exercised once per run on desktop');

const registrations = (page: Page) => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length);
const cachedUrls = (page: Page) => page.evaluate(async () => {
  const urls: string[] = [];
  for (const name of await caches.keys()) for (const request of await (await caches.open(name)).keys()) urls.push(new URL(request.url).pathname);
  return urls;
});
const cacheNames = (page: Page) => page.evaluate(() => caches.keys());
const STATIC_ALLOWLIST = /^(\/_next\/static\/|\/pwa\/|\/icon\.svg$|\/apple-icon\.png$|\/favicon\.ico$|\/offline\.html$)/;

test.describe('installable public site (real API)', () => {
  test('off by default: no manifest link, manifest 404, retire worker, no registration', async ({ page, request }) => {
    await page.goto('/vi');
    await expect(page.locator('link[rel="manifest"]')).toHaveCount(0);
    await expect(page.locator('meta[name="theme-color"]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Cài ứng dụng' })).toHaveCount(0);
    expect((await request.get('/manifest.webmanifest')).status()).toBe(404);
    const worker = await request.get('/sw.js');
    expect(worker.status()).toBe(200);
    expect(await worker.text()).not.toContain("addEventListener('fetch'");
    expect(await registrations(page)).toBe(0);
  });

  test('on: manifest, icons, worker control and no installability errors', async ({ page, request, cms, context }) => {
    await withPwaEnabled(cms, true, async () => {
      await page.goto('/vi');
      await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.webmanifest');
      await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#0A0A0A');
      const manifestResponse = await request.get('/manifest.webmanifest', { maxRedirects: 0 });
      expect(manifestResponse.status()).toBe(200);
      expect(manifestResponse.headers()['content-type']).toContain('application/manifest+json');
      const manifest = await manifestResponse.json() as { icons: { src: string }[] };
      for (const icon of manifest.icons) {
        const response = await request.get(icon.src, { maxRedirects: 0 });
        expect(response.status(), icon.src).toBe(200);
        expect(response.headers()['content-type'], icon.src).toMatch(/image\/(png|svg\+xml)/);
      }
      await page.evaluate(() => navigator.serviceWorker.ready);
      await page.reload();
      expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
      const client = await context.newCDPSession(page);
      const { installabilityErrors } = await client.send('Page.getInstallabilityErrors');
      expect(installabilityErrors).toEqual([]);
    });
  });

  test('on: pages, API and live data are never stored in a cache', async ({ page, cms }) => {
    await withPwaEnabled(cms, true, async () => {
      await page.goto('/vi');
      await page.evaluate(() => navigator.serviceWorker.ready);
      await page.reload();
      for (const path of ['/vi/news', '/vi/events', '/vi/sign-in', '/en']) await page.goto(path);
      await page.evaluate(() => fetch('/api/health'));
      const urls = await cachedUrls(page);
      expect(urls.length).toBeGreaterThan(0);
      for (const url of urls) expect(url, url).toMatch(STATIC_ALLOWLIST);
      expect(urls.some((url) => /^\/(vi|en)(\/|$)|^\/api\//.test(url))).toBe(false);
    });
  });

  test('on: offline navigation shows the bilingual offline page, retry loads the real page', async ({ page, context, cms }) => {
    await withPwaEnabled(cms, true, async () => {
      await page.goto('/vi');
      await page.evaluate(() => navigator.serviceWorker.ready);
      await page.reload();
      await context.setOffline(true);
      await page.goto('/vi/news').catch(() => undefined);
      await expect(page.getByRole('heading', { name: 'Không có kết nối mạng' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'You are offline' })).toBeVisible();
      await context.setOffline(false);
      await page.getByRole('link', { name: 'Thử lại' }).first().click();
      await expect(page.getByRole('heading', { name: 'Không có kết nối mạng' })).toHaveCount(0);
      await expect(page).toHaveURL(/\/vi\/news$/);
    });
  });

  test('switching off retires the worker and deletes its caches within two visits', async ({ page, cms }) => {
    await withPwaEnabled(cms, true, async () => {
      await page.goto('/vi');
      await page.evaluate(() => navigator.serviceWorker.ready);
    });
    await page.goto('/vi');
    await page.reload();
    await page.waitForFunction(async () => (await navigator.serviceWorker.getRegistrations()).length === 0);
    await page.goto('/vi');
    expect(await registrations(page)).toBe(0);
    expect((await cacheNames(page)).filter((name) => name.startsWith('vttf-'))).toEqual([]);
  });

  test('footer install button: absent when off, shows the how-to when no prompt event exists', async ({ page, cms }) => {
    await page.goto('/vi');
    await expect(page.getByRole('button', { name: 'Cài ứng dụng' })).toHaveCount(0);
    await withPwaEnabled(cms, true, async () => {
      await page.goto('/vi');
      const button = page.getByRole('contentinfo').getByRole('button', { name: 'Cài ứng dụng' });
      await expect(button).toBeVisible();
      await expect(button).toHaveAttribute('aria-expanded', 'false');
      await button.click();
      await expect(button).toHaveAttribute('aria-expanded', 'true');
      await expect(page.getByRole('note')).toBeVisible();
    });
  });
});
