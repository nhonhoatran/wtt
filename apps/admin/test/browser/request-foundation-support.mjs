// Shared harness of the request-foundation browser tests: real admin route /player-claims, Playwright routes stand in for the HTTP server only.
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { after, before } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

export const { chromium, expect } = createRequire(new URL('../../../client/package.json', import.meta.url))('@playwright/test');
const root = fileURLToPath(new URL('../../', import.meta.url));
export const artifacts = path.join(root, 'test-results/request-foundation');
export const NOTE = 'Đã xác minh qua điện thoại';
const ME = { id: 'admin', name: 'Browser QA', email: 'browser@example.test', role: 'ADMIN', permissions: [], mustChangePassword: false, listDefaultPageSize: 20, siteName: { vi: 'QA', en: 'QA' } };
const row = { id: 'c1', kind: 'CLAIM_EXISTING', status: 'PENDING', createdAt: '2026-11-28T03:00:00.000Z', reviewedAt: null, note: null, publicUser: { id: 'u1', email: 'visitor1@example.test', name: 'Visitor 1' }, player: { id: 'p1', code: 'KMT001', fullName: 'Nguyễn Văn An', publicDisplayName: null, club: 'CLB A', birthYear: 1990, isActive: true, merged: false }, proposed: null, otherActiveClaims: 0 };
const lost = (code) => ({ status: 401, json: { error: { code, message: 'Session is gone' } } });

/** Registers before/after hooks of the calling test file; `harness.origin` and `harness.browser` are set once they ran. */
export function useHarness() {
  const harness = {};
  before(async () => {
    harness.server = await createServer({ root, configFile: path.join(root, 'vite.config.ts'), server: { host: '127.0.0.1', port: 0, strictPort: false, hmr: false, watch: null }, clearScreen: false });
    await harness.server.listen();
    harness.origin = `http://127.0.0.1:${harness.server.httpServer.address().port}`;
    harness.browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined, headless: true });
    await mkdir(artifacts, { recursive: true });
  });
  after(async () => { await harness.browser?.close(); await harness.server?.close(); });
  return harness;
}

/**
 * `approve` queues replies for POST /c1/approve (the last one repeats): a response object, a function(route), or
 * 'IDLE' / 'UNAUTHORIZED' (401 and the session is dead until the next sign-in) / 'LATE_401' (401 while the session is still alive).
 */
export async function open(harness, width, { approve = [{ json: { data: {} } }], clock = false } = {}) {
  const context = await harness.browser.newContext({ viewport: { width, height: 900 }, isMobile: width < 600, hasTouch: width < 600 });
  const page = await context.newPage();
  const state = { errors: [], writes: [], signIns: 0, signOuts: 0, lists: 0, dead: false, holdList: null, approve };
  page.on('pageerror', (error) => state.errors.push(error.message));
  if (clock) await page.clock.install();
  await page.route('**/config.json', (route) => route.fulfill({ json: { API_BASE_PATH: '/api/v1' } }));
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const endpoint = new URL(request.url()).pathname;
    if (endpoint === '/api/v1/auth/me') return route.fulfill(state.dead ? lost('SESSION_IDLE_TIMEOUT') : { json: { data: ME } });
    if (endpoint === '/api/v1/auth/sign-in/email') { state.signIns += 1; state.signInBody = request.postDataJSON(); state.dead = false; return route.fulfill({ json: {} }); }
    if (endpoint === '/api/v1/auth/sign-out') { state.signOuts += 1; return route.fulfill({ json: {} }); }
    if (endpoint === '/api/v1/admin/player-claims' && request.method() === 'GET') {
      state.lists += 1;
      if (state.holdList) await state.holdList;
      return route.fulfill(state.dead ? lost('SESSION_IDLE_TIMEOUT') : { json: { data: [row], total: 1 } });
    }
    if (endpoint === '/api/v1/admin/player-claims/c1/approve') {
      state.writes.push({ body: request.postDataJSON(), background: request.headers()['x-kamito-background'] });
      const reply = state.approve.length > 1 ? state.approve.shift() : state.approve[0];
      if (reply === 'IDLE' || reply === 'UNAUTHORIZED') { state.dead = true; return route.fulfill(lost(reply === 'IDLE' ? 'SESSION_IDLE_TIMEOUT' : 'UNAUTHORIZED')); }
      if (reply === 'LATE_401') return route.fulfill(lost('SESSION_IDLE_TIMEOUT'));
      return typeof reply === 'function' ? reply(route) : route.fulfill(reply);
    }
    return route.fulfill({ json: { data: [], total: 0 } });
  });
  await page.goto(`${harness.origin}/player-claims`);
  await page.getByText('Visitor 1').waitFor();
  return { page, context, state };
}

// antd gives stacked modals the same aria-labelledby id, so dialogs are told apart by their content, not their accessible name.
export const decision = (page) => page.getByRole('dialog').filter({ hasText: 'Ghi chú gửi người xem' });
export const relogin = (page) => page.getByRole('dialog').filter({ hasText: 'Tài khoản:' });
export const banner = (page) => page.getByText('Mất kết nối', { exact: true });
export const signInButton = (page) => relogin(page).getByRole('button', { name: 'Đăng nhập', exact: true });

/** Presses `button` until `sent()` turns true: a click can be lost while a modal footer shifts, so retry only while nothing was sent. */
export async function pressUntil(button, sent) {
  await expect(async () => {
    if (!sent()) await button.click({ timeout: 4000 });
    await expect.poll(sent, { timeout: 2000 }).toBe(true);
  }).toPass({ timeout: 25_000 });
}

/** Opens the approve dialog (unless open), types the note and sends one more approval request. antd leaves "loading" in a button's name while its icon leaves, so the button is matched by trailing text. */
export async function sendApproval(page, state) {
  const before = state.writes.length;
  if (!(await decision(page).isVisible())) {
    await page.getByRole('row').filter({ hasText: 'KMT001' }).getByRole('button', { name: 'Duyệt', exact: true }).click();
    await decision(page).getByRole('textbox').fill(NOTE);
  }
  await pressUntil(decision(page).getByRole('button', { name: /Duyệt$/ }), () => state.writes.length > before);
}
