// Real admin route / (dashboard) with mocked HTTP: the failed-jobs card for ADMIN, its failure text, and its absence for a results operator.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const { chromium, expect } = createRequire(new URL('../../../client/package.json', import.meta.url))('@playwright/test');
const root = fileURLToPath(new URL('../../', import.meta.url));
const artifacts = path.join(root, 'test-results/failed-jobs-card');
let server, browser, origin;

const QUEUES = ['maintenance', 'media', 'import', 'revalidate', 'ranking', 'publishing', 'public-mail'];
const health = (failed = {}, worker = 'up') => ({ queues: QUEUES.map((name) => ({ name, failed: failed[name] ?? 0, waiting: 0 })), worker: { status: worker, lastBeatAt: worker === 'up' ? Date.now() : null } });
const summary = { liveEvents: 0, pendingToday: 0, overdueToday: 0, finishedToday: 0, activePlayers: 0, recentActivityLimit: 0, events: [] };
const ADMIN_PERMISSIONS = ['tournaments.list', 'tournaments.update', 'matches.list', 'players.update', 'queues.list', 'queues.read'];

before(async () => {
  server = await createServer({ root, configFile: path.join(root, 'vite.config.ts'), server: { host: '127.0.0.1', port: 0, strictPort: false, hmr: false, watch: null }, clearScreen: false });
  await server.listen();
  origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined, headless: true });
  await mkdir(artifacts, { recursive: true });
});
after(async () => { await browser?.close(); await server?.close(); });

/** `jobHealth` answers GET /admin/job-health; `role` decides the signed-in user. */
async function open(width, { role = 'ADMIN', jobHealth = () => ({ json: { data: health() } }) } = {}) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, isMobile: width < 600, hasTouch: width < 600 });
  const state = { errors: [], jobHealthCalls: 0 };
  page.on('pageerror', (error) => state.errors.push(error.message));
  await page.route('**/config.json', (route) => route.fulfill({ json: { API_BASE_PATH: '/api/v1' } }));
  await page.route('**/api/v1/**', async (route) => {
    const endpoint = new URL(route.request().url()).pathname;
    if (endpoint === '/api/v1/auth/me') {
      const permissions = role === 'ADMIN' ? ADMIN_PERMISSIONS : ['tournaments.list', 'matches.list', 'matches.update'];
      return route.fulfill({ json: { data: { id: 'u1', name: 'Browser QA', email: 'browser@example.test', role, permissions, mustChangePassword: false, listDefaultPageSize: 20, siteName: { vi: 'QA', en: 'QA' } } } });
    }
    if (endpoint === '/api/v1/admin/job-health') { state.jobHealthCalls += 1; return route.fulfill(jobHealth()); }
    if (endpoint === '/api/v1/admin/dashboard/summary') return route.fulfill({ json: { data: summary } });
    return route.fulfill({ json: { data: [], total: 0 } });
  });
  await page.goto(`${origin}/`);
  return { page, state };
}
const card = (page) => page.locator('.ant-card').filter({ has: page.getByText('Hàng đợi xử lý', { exact: true }) });

for (const width of [390, 1440]) {
  test(`ADMIN sees the card with every queue, zero shown as "0 lỗi", and the link to the queue board at ${width}px`, { timeout: 60_000 }, async () => {
    const { page, state } = await open(width);
    try {
      await expect(card(page).getByText('0 lỗi')).toHaveCount(QUEUES.length);
      await expect(card(page).getByText('Xử lý ảnh')).toBeVisible();
      await expect(card(page).getByText('Tiến trình nền không phản hồi.')).toHaveCount(0);
      const board = card(page).getByRole('link', { name: 'Xem tất cả' });
      await expect(board).toHaveAttribute('href', '/api/v1/admin/queues');
      await expect(board).toHaveAttribute('target', '_blank');
      await expect(board).toHaveAttribute('rel', 'noopener noreferrer');
      await expect(card(page).getByRole('link')).toHaveCount(1);
      await page.screenshot({ path: path.join(artifacts, `${width}-zero.png`), fullPage: true });
      assert.deepEqual(state.errors, []);
    } finally { await page.close(); }
  });

  test(`failed counts and a silent worker are shown at ${width}px`, { timeout: 60_000 }, async () => {
    const { page, state } = await open(width, { jobHealth: () => ({ json: { data: health({ media: 3, revalidate: 12 }, 'stale') } }) });
    try {
      await expect(card(page).getByText('3 lỗi')).toBeVisible();
      await expect(card(page).getByText('12 lỗi')).toBeVisible();
      await expect(card(page).getByText('0 lỗi')).toHaveCount(QUEUES.length - 2);
      await expect(card(page).getByText('Tiến trình nền không phản hồi.')).toBeVisible();
      await page.screenshot({ path: path.join(artifacts, `${width}-failed.png`), fullPage: true });
      assert.deepEqual(state.errors, []);
    } finally { await page.close(); }
  });

  test(`a failed request shows the failure text instead of counts at ${width}px`, { timeout: 60_000 }, async () => {
    const { page, state } = await open(width, { jobHealth: () => ({ status: 503, json: { error: { code: 'QUEUES_UNAVAILABLE', message: 'Queue state is unavailable' } } }) });
    try {
      // react-query retries a failed read three times (1 + 2 + 4 s) before the card gives up, as for every dashboard card.
      await expect(card(page).getByText('Không tải được hàng đợi xử lý.')).toBeVisible({ timeout: 15_000 });
      await expect(card(page).getByText(/lỗi$/)).toHaveCount(0);
      assert.deepEqual(state.errors, []);
    } finally { await page.close(); }
  });

  test(`a results operator has no card and the API is not asked at ${width}px`, { timeout: 60_000 }, async () => {
    const { page, state } = await open(width, { role: 'RESULTS_OPERATOR' });
    try {
      await expect(page.getByRole('heading', { name: 'Tổng quan' })).toHaveCount(0);
      await page.waitForLoadState('networkidle');
      await expect(card(page)).toHaveCount(0);
      assert.equal(state.jobHealthCalls, 0);
      assert.deepEqual(state.errors, []);
    } finally { await page.close(); }
  });
}
