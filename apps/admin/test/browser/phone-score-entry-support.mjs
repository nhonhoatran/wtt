// Shared harness of the phone score entry browser tests: the real admin route /results; Playwright routes stand in for the HTTP server only.
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { after, before } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium, expect } from './request-foundation-support.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const artifacts = path.join(root, 'test-results/phone-score-entry');
export const fmt = (bestOf) => ({ name: `BO${bestOf}`, bestOf, pointsPerGame: 11, winBy: 2 });
const EVENT = { id: 'e1', name: 'Giải QA', lifecycle: 'ONGOING', timezone: 'Asia/Ho_Chi_Minh', startDate: '2026-11-30' };
const side = (id, displayName) => ({ id, displayName, players: [] });
const base = { id: 'm1', matchNo: 1, eventId: 'e1', subEventId: 's1', subEventCode: 'MS', subEventName: 'Đơn nam', drawKind: 'MAIN', roundCode: 'R1', roundNumber: 1, groupCode: null, resultType: null, winnerSide: null, games1: null, games2: null, side1: side('a', 'An Nguyễn'), side2: side('b', 'Bình Trần'), ready: true };
export const detailOf = (patch) => ({ ...base, status: 'SCHEDULED', version: 3, games: [], format: fmt(5), ...patch });
export const game = (number, score1, score2) => ({ number, score1, score2 });
const ME = { id: 'admin', name: 'Browser QA', email: 'browser@example.test', role: 'ADMIN', permissions: [], mustChangePassword: false, listDefaultPageSize: 20, siteName: { vi: 'QA', en: 'QA' } };
export const harness = {};

/** Registers the vite server and browser for the test file that calls it. */
export function useHarness() {
before(async () => {
  harness.server = await createServer({ root, configFile: path.join(root, 'vite.config.ts'), server: { host: '127.0.0.1', port: 0, strictPort: false, hmr: false, watch: null }, clearScreen: false });
  await harness.server.listen();
  harness.origin = `http://127.0.0.1:${harness.server.httpServer.address().port}`;
  harness.browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined, headless: true });
  await mkdir(artifacts, { recursive: true });
});
after(async () => {
  await harness.browser?.close();
  await harness.server?.close();
});
}

/** Mock API enforcing expectedVersion like the real one; a save-progress keeps the games, a confirm makes the match official. */
export const strictWrites = () => async (action, body, server) => {
  if (body.expectedVersion !== server.detail.version) return { status: 409, json: { error: { code: 'MATCH_VERSION_CONFLICT', message: 'conflict' } } };
  const games = (body.games ?? []).map((g, i) => ({ number: i + 1, score1: g.score1, score2: g.score2 }));
  const next = action === 'save-progress' ? { status: 'LIVE', games } : action === 'start' ? { status: 'LIVE' } : { status: 'OFFICIAL', resultType: 'NORMAL', winnerSide: 1, games1: 3, games2: 1, games };
  server.detail = { ...server.detail, ...next, version: server.detail.version + 1 };
  return { json: { data: server.detail } };
};

export async function open(width, { detail = detailOf({}), url = '/results?event=e1&match=m1', write = strictWrites() } = {}) {
  const context = await harness.browser.newContext({ viewport: { width, height: 900 }, isMobile: width < 600, hasTouch: width < 600 });
  const page = await context.newPage();
  const server = { detail, writes: [], errors: [], reads: 0 };
  page.on('pageerror', (error) => server.errors.push(error.message));
  await page.addInitScript(() => {
    window.__taps = 0;
    // A tap on a segmented option also clicks its hidden radio input: that second click is not a tap.
    document.addEventListener('click', (event) => event.target.matches('.ant-segmented-item-input') || (window.__taps += 1), true);
  });
  await page.route('**/config.json', (route) => route.fulfill({ json: { API_BASE_PATH: '/api/v1' } }));
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const endpoint = new URL(request.url()).pathname.replace('/api/v1', '');
    if (endpoint === '/auth/me') return route.fulfill({ json: { data: ME } });
    if (endpoint === '/admin/events' || endpoint === '/admin/events/e1') return route.fulfill({ json: endpoint === '/admin/events' ? { data: [EVENT], total: 1 } : { data: EVENT } });
    if (endpoint === '/admin/events/e1/matches') return route.fulfill({ json: { data: [{ ...server.detail, games: undefined, format: undefined }], total: 1 } });
    if (endpoint === '/admin/matches/m1' && request.method() === 'GET') {
      server.reads += 1;
      return route.fulfill({ json: { data: server.detail } });
    }
    const action = endpoint.match(/^\/admin\/matches\/m1\/([a-z-]+)$/)?.[1];
    if (action) {
      const body = request.postDataJSON();
      server.writes.push({ action, body });
      return route.fulfill((await write(action, body, server)) ?? { json: { data: server.detail } });
    }
    return route.fulfill({ json: { data: [], total: 0 } });
  });
  await page.goto(`${harness.origin}${url}`);
  return { page, context, server };
}

export const drawer = (page) => page.locator('.ant-drawer-content').last();
export const cell = (page, index, sideIndex) => page.locator(`[data-cell="${index}-${sideIndex}"]`);
export const taps = (page) => page.evaluate(() => window.__taps);
/** Types a game cell by cell, waiting for auto-advance to hand focus over: a person never outruns it. */
export const typeGameInto = async (page, index, a, b) => {
  await expect(cell(page, index, 0)).toBeFocused();
  await type(page, a);
  await expect(cell(page, index, 1)).toBeFocused();
  await type(page, b);
};
export const refocus = (page) => page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
export const type = (page, text) => page.keyboard.type(text, { delay: 40 });
export const noOverflow = (page) => page.evaluate(() => [...document.querySelectorAll('.ant-drawer-body')].every((el) => el.scrollWidth <= el.clientWidth));
/** The confirm button swallows a click while a save is flying (it shows loading), so wait for it to settle first. */
export const confirmResult = async (page) => {
  const button = page.getByRole('button', { name: 'Xác nhận kết quả' });
  await expect(button).toBeEnabled();
  await expect(button).not.toHaveClass(/ant-btn-loading/);
  await button.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận', exact: true }).click();
};
export const shot = (page, name) => page.screenshot({ path: path.join(artifacts, `${name}.png`) });

