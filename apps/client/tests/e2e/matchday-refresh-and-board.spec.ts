import type { Page } from '@playwright/test';
import { randomInt } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { API_GLOBAL_PREFIX, PUBLIC_API_SEGMENT, SSR_SECRET_HEADER, type PublicSiteConfig } from '@kamito/shared';
import { withContentAdmin } from './support/content-admin';
import { expect, test } from './support/content-fixture';
import { startFaultStack, type FaultStack } from './support/api-fault-stack';
import { BOARD_TABLES, createBoardWorld, revalidateEvent, type BoardWorld } from './support/matchday-board-world';

let seeded: BoardWorld;

test.describe.configure({ mode: 'serial' });
test.beforeAll(async ({ cms, world }) => { seeded = await createBoardWorld(cms, world); });
test.afterAll(async () => { await seeded?.cleanup(); });

const STRIP_KEY = 'header.resultsStrip.enabled';
const LANE = (table: string) => `main[data-kiosk] [data-board-table="${table}"]`;

test('an ongoing event page shows its update time and picks up a game saved through the API without a reload', async ({ page, request, cms }) => {
  await page.clock.install();
  const base = `/vi/events/${seeded.slug}/matches`;
  await page.goto(`${base}?state=live`);
  await expect(page.getByText('Cập nhật lúc')).toBeVisible();
  await expect(page.getByText('Không có trận nào đang đấu.', { exact: true })).toBeVisible();
  await page.evaluate(() => { (window as unknown as { keep: string }).keep = 'same document'; });

  await withContentAdmin(cms, request, async (cookie) => {
    const api = `${process.env.API_INTERNAL_URL!.replace(/\/+$/, '')}/api/v1/admin/matches/${seeded.liveId}`;
    const headers = { Cookie: cookie, Origin: new URL(process.env.ADMIN_PUBLIC_URL!).origin };
    const version = async () => (await cms.db.match.findUniqueOrThrow({ where: { id: seeded.liveId } })).version;
    expect((await request.post(`${api}/start`, { headers, data: { expectedVersion: await version() } })).status()).toBe(200);
    expect((await request.post(`${api}/save-progress`, { headers, data: { expectedVersion: await version(), games: [{ score1: 11, score2: 5 }] } })).status()).toBe(200);
  });
  // The real path: API save -> outbox -> worker -> /api/revalidate. Wait until the server serves the new state.
  const link = `${base}/${seeded.liveNo}`;
  await expect.poll(async () => (await request.get(`${base}?state=live`)).text(), { timeout: 30_000 }).toContain(`href="${link}"`);

  // One period (matchday TTL 30 s, +20 % jitter) later the open page refreshes itself.
  await page.clock.fastForward(40_000);
  await expect(page.locator(`#content a[href="${link}"]:visible`)).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { keep?: string }).keep)).toBe('same document');
});

test('a completed event renders no update line', async ({ page }) => {
  await page.goto(`/vi/events/${seeded.completedSlug}`);
  await expect(page.locator('#content h1').first()).toBeVisible();
  await expect(page.getByText('Cập nhật lúc')).toHaveCount(0);
});

test('the venue board hides every piece of site chrome, even the results strip, and is not indexed', async ({ page, request, cms }, testInfo) => {
  const setting = await cms.db.appSetting.upsert({ where: { key: STRIP_KEY }, create: { key: STRIP_KEY, value: true }, update: { value: true } });
  try {
    await cms.refresh(['settings']);
    await revalidateEvent(seeded.slug, [seeded.liveNo]);
    await page.goto('/vi');
    await expect(page.locator('body > section#results-strip-title, body > section[aria-labelledby="results-strip-title"]')).toBeVisible();

    const url = `/vi/events/${seeded.slug}/board`;
    expect(await (await request.get(url)).text()).toContain('name="robots" content="noindex');
    await page.goto(url);
    const board = page.locator('main[data-kiosk]');
    await expect(board.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(board.locator('[data-board-table]')).toHaveCount(BOARD_TABLES);
    await expect(board.getByText('Cập nhật lúc')).toBeVisible();
    for (const chrome of ['body > header', 'body > section', 'body > footer']) await expect(page.locator(chrome)).toBeHidden();
    await expect(board.locator('a')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
    await page.screenshot({ path: testInfo.outputPath(`board-${testInfo.project.name}.png`), fullPage: true });
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  } finally {
    await cms.db.appSetting.updateMany({ where: { key: STRIP_KEY, updatedAt: setting.updatedAt }, data: { value: false } });
    await cms.refresh(['settings']);
  }
});

test('eight tables stay legible on one 1920x1080 screen, LIVE once, no "then" row', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'TV size is checked once, on desktop');
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto(`/en/events/${seeded.slug}/board?session=nope`);
  const board = page.locator('main[data-kiosk]');
  await expect(board.locator('[data-board-table]')).toHaveCount(BOARD_TABLES);
  await expect(board).toContainText('Morning session');
  await expect(page.locator(LANE('T1'))).toContainText('Live');
  await expect(board.getByText('Now playing')).toHaveCount(0);
  await expect(board.getByText('Then', { exact: true })).toHaveCount(0);
  await expect(board.getByText('Up next', { exact: true })).toHaveCount(BOARD_TABLES);
  await expect(board.locator('li').first()).toContainText('Match 1 ·');
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(1080);
  await page.screenshot({ path: testInfo.outputPath('board-8-tables-1920x1080.png') });
});

test.describe('the board recovers by itself', () => {
  test.skip(({ isMobile }) => isMobile, 'Recovery does not depend on the viewport');
  const board = (page: Page) => page.locator('main[data-kiosk]').getByRole('heading', { level: 1 });
  const refreshes = (page: Page) => {
    const seen: string[] = [];
    page.on('request', (r) => { if (r.headers().rsc === '1' && !r.headers()['next-router-prefetch']) seen.push(r.url()); });
    return seen;
  };

  test('offline for a tick, then back online', async ({ page, context }) => {
    await page.clock.install();
    await page.goto(`/vi/events/${seeded.slug}/board`);
    await expect(board(page)).toBeVisible();
    const url = page.url();
    const seen = refreshes(page);
    await context.setOffline(true);
    await page.clock.fastForward(40_000);
    await expect(board(page)).toBeVisible();
    expect(page.url()).toBe(url);
    expect(seen).toHaveLength(0);
    await context.setOffline(false);
    // The online event triggers one gated refresh at once; no clock advance needed.
    await expect.poll(() => seen.length).toBeGreaterThan(0);
    await expect(board(page)).toBeVisible();
  });

  test('429 on a refresh reloads itself once the window is over', async ({ page, request }) => {
    test.setTimeout(180_000);
    const api = process.env.API_INTERNAL_URL!.replace(/\/+$/, '');
    const site = await request.get(`${api}/${API_GLOBAL_PREFIX}/${PUBLIC_API_SEGMENT}/site`, { headers: { [SSR_SECRET_HEADER]: process.env.SSR_INTERNAL_SECRET! } });
    const { rateLimit } = ((await site.json()) as { data: PublicSiteConfig }).data;
    test.skip(rateLimit.maxRequests > 1500, 'Page limit too high to exhaust in a test');
    const ip = `198.18.${randomInt(1, 255)}.${randomInt(1, 255)}`;
    await page.setExtraHTTPHeaders({ 'x-real-ip': ip });
    await page.clock.install();
    await page.goto(`/vi/events/${seeded.slug}/board`);
    await expect(board(page)).toBeVisible();
    for (let sent = 0; sent < rateLimit.maxRequests; sent += 25) {
      await Promise.all(Array.from({ length: 25 }, () => request.get('/vi/rate-limit-probe', { headers: { 'x-real-ip': ip } })));
    }
    await page.clock.fastForward(40_000);
    await expect(page.getByText('Too many requests')).toBeVisible({ timeout: 30_000 });
    // The window is fixed and refused requests do not extend it: a probe tells how long is left. The 429 text page reloads itself
    // through its Refresh header in real time, so the board is awaited for exactly that long plus a margin; no clock advance.
    const probe = await request.get('/vi/rate-limit-probe', { headers: { 'x-real-ip': ip } });
    expect(probe.status()).toBe(429);
    const retryAfter = Number(probe.headers()['retry-after']);
    expect(Number.isInteger(retryAfter) && retryAfter > 0).toBe(true);
    await expect(board(page)).toBeVisible({ timeout: (retryAfter + 10) * 1000 });
  });

  // The API fails through a path-scoped fault proxy in front of a second Next server (no shared state is touched).
  test.describe('upstream failure', () => {
    let stack: FaultStack;
    test.beforeAll(async () => { stack = await startFaultStack(); });
    test.afterAll(async () => { await stack?.stop(); });

    const failingBoard = async (page: Page) => {
      await page.clock.install();
      await page.goto(`${stack.siteUrl}/vi/events/${seeded.slug}/board`);
      await expect(page.locator('main[data-kiosk] [data-board-table]')).toHaveCount(BOARD_TABLES);
      stack.fail(`/events/${seeded.slug}/schedule`, 500, 180_000);
      await revalidateEvent(seeded.slug, [seeded.liveNo], stack.siteUrl);
      await page.clock.fastForward(40_000);
      await expect(errorHeading(page)).toBeVisible();
      await expect(page.locator('main[data-kiosk]')).toBeVisible();
      await expect(page.locator('body > header')).toBeHidden();
    };
    const errorHeading = (page: Page) => page.getByRole('heading', { name: 'Đã có lỗi khi tải trang' });
    const recovered = async (page: Page) => {
      await expect(errorHeading(page)).toHaveCount(0, { timeout: 30_000 });
      await expect(page.locator('main[data-kiosk] [data-board-table]')).toHaveCount(BOARD_TABLES, { timeout: 30_000 });
    };

    test.afterEach(() => stack.clear());

    test('API failing longer than the cache shows the board error page, then the board returns', async ({ page }) => {
      test.setTimeout(150_000);
      await failingBoard(page);
      stack.clear();
      await page.clock.fastForward(150_000);
      await recovered(page);
    });

    test('the error page retry waits while offline and recovers the moment the network is back', async ({ page, context }) => {
      test.setTimeout(150_000);
      await failingBoard(page);
      const url = page.url();
      await context.setOffline(true);
      await page.clock.fastForward(150_000);
      await expect(errorHeading(page)).toBeVisible();
      expect(page.url()).toBe(url);
      stack.clear();
      await context.setOffline(false);
      await recovered(page);
    });
  });
});
