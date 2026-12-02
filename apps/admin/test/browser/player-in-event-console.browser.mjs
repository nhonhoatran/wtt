// Real admin routes /events/:id/... and the print page; Playwright routes stand in for the HTTP server only.
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium, expect } from './request-foundation-support.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const artifacts = path.join(root, 'test-results/player-in-event-console');
const EVENT = {
  id: 'e1', slug: 'giai-qa', name: 'Giải QA', nameEn: null, shortName: null, eventTypeId: 't1', venueId: null, city: null, startDate: '2026-11-30', endDate: '2026-12-02',
  timezone: 'Asia/Ho_Chi_Minh', publishStatus: 'PUBLISHED', isCancelled: false, isFeatured: false, ticketUrl: null, showTicket: false, presentedBy: null, bannerMediaId: null,
  summary: null, summaryEn: null, infoBody: null, infoBodyEn: null, showInfoTab: true, updatedAt: '2026-11-30T00:00:00.000Z', lifecycle: 'ONGOING',
  eventType: { id: 't1', name: 'Giải mở rộng', colorHex: null, tier: { colorHex: '#1677ff' } }, venue: null, bannerMedia: null, _count: { subEvents: 2 },
};
const PROGRESS = { subEvents: 2, entries: { confirmed: 8, subEventsReady: 2 }, draws: { subEventsDone: 2, subEventsStarted: 2, total: 2 }, matches: { total: 8, scheduled: 4, official: 0 } };
const BRIEF = { id: 'p1', code: 'KMT001', name: 'Nguyễn Văn An', gender: 'MALE', birthYear: 1990, club: 'CLB Hà Nội' };
const HIT = { ...BRIEF, checkedInAt: null };
const entry = (id, code, patch = {}) => ({ id, subEventId: `s-${code}`, subEventCode: code, subEventName: code, status: 'CONFIRMED', stage: 'MAIN', seed: null, type: 'PLAYER', displayName: 'Nguyễn Văn An', players: [], inPublishedDraw: false, ...patch });
const OVERVIEW = {
  player: BRIEF,
  checkIn: null,
  entries: [entry('en1', 'MS', { inPublishedDraw: true }), entry('en2', 'WD', { inPublishedDraw: true }), entry('en3', 'XD')],
  slots: [
    { kind: 'BRACKET', entryId: 'en1', positionId: 'pos1', groupId: null, groupCode: null, drawId: 'd1', drawKind: 'MAIN', drawStatus: 'PUBLISHED', drawVersion: 4, subEventId: 's-MS' },
    { kind: 'GROUP', entryId: 'en2', positionId: null, groupId: 'g1', groupCode: 'A', drawId: 'd2', drawKind: 'GROUP', drawStatus: 'PUBLISHED', drawVersion: 2, subEventId: 's-WD' },
  ],
  openMatches: [{ id: 'm1', eventId: 'e1', matchNo: 12, status: 'SCHEDULED', subEventCode: 'MS', tableName: 'Bàn 3', scheduledAt: '2026-12-01T02:30:00.000Z', ready: true, version: 0 }],
};
const LONG = (name) => ({ name: `${name} / ${name} Hoàng Thị Thanh Thảo Nguyên`, club: 'Câu lạc bộ bóng bàn Thành phố Hồ Chí Minh' });
const sheet = (n, bestOf = 5, long = false) => ({ matchId: `m${n}`, matchNo: n, sessionCode: 'S1', tableCode: 'T1', tableName: 'Bàn 1', scheduledAt: '2026-12-01T02:30:00.000Z', subEventCode: 'MS', subEventName: 'Đơn nam', roundCode: 'R1', roundNumber: 1, groupCode: null, umpireName: long ? 'Nguyễn Thị Hoàng Thanh Thảo Nguyên' : null, bestOf, pointsPerGame: 11, winBy: 2, side1: long ? LONG('An Nguyễn') : { name: 'An Nguyễn', club: 'CLB A' }, side2: long ? LONG('Bình Trần') : { name: 'Bình Trần', club: 'CLB B' } });
const SESSION = { id: 's1', eventId: 'e1', venueId: null, date: '2026-12-01', code: 'S1', name: null, nameEn: null, startTime: '09:30', endTime: null, tables: [], matchCount: 3 };
const ME = { id: 'admin', name: 'Browser QA', email: 'browser@example.test', role: 'ADMIN', permissions: [], mustChangePassword: false, listDefaultPageSize: 20, siteName: { vi: 'QA', en: 'QA' } };
const harness = {};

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

async function open(width, url, { role = 'ADMIN' } = {}) {
  const context = await harness.browser.newContext({ viewport: { width, height: 900 }, isMobile: width < 600, hasTouch: width < 600 });
  const page = await context.newPage();
  const server = { overview: structuredClone(OVERVIEW), searches: [], writes: [], errors: [] };
  page.on('pageerror', (error) => server.errors.push(error.message));
  await page.route('**/config.json', (route) => route.fulfill({ json: { API_BASE_PATH: '/api/v1' } }));
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const target = new URL(request.url());
    const endpoint = target.pathname.replace('/api/v1', '');
    if (endpoint === '/auth/me') return route.fulfill({ json: { data: { ...ME, role } } });
    if (endpoint === '/admin/events/e1') return route.fulfill({ json: { data: EVENT } });
    if (endpoint === '/admin/events/e1/progress') return route.fulfill({ json: { data: PROGRESS } });
    if (endpoint === '/admin/events/e1/players') {
      server.searches.push(target.searchParams.get('q'));
      return route.fulfill({ json: { data: [{ ...HIT, checkedInAt: server.overview.checkIn?.at ?? null }] } });
    }
    if (endpoint === '/admin/events/e1/players/p404') return route.fulfill({ status: 404, json: { error: { code: 'PLAYER_NOT_IN_EVENT', message: 'VĐV không có đăng ký trong giải này' } } });
    if (endpoint === '/admin/events/e1/players/p1') return route.fulfill({ json: { data: server.overview } });
    if (endpoint === '/admin/events/e1/players/p1/check-in') {
      const body = request.postDataJSON();
      server.writes.push({ endpoint, body });
      server.overview = { ...server.overview, checkIn: body.present ? { at: '2026-12-01T02:10:00.000Z', byName: 'Browser QA' } : null };
      return route.fulfill({ json: { data: server.overview } });
    }
    if (endpoint === '/admin/draws/d1/withdraw-entry') {
      server.writes.push({ endpoint, body: request.postDataJSON() });
      return route.fulfill({ json: { data: { allowed: true, impacts: [] } } });
    }
    if (endpoint === '/admin/events/e1/sessions') return route.fulfill({ json: { data: [SESSION] } });
    if (endpoint === '/admin/events/e1/match-sheets') return route.fulfill({ json: { data: { event: { timezone: 'Asia/Ho_Chi_Minh' }, sheets: [sheet(1), sheet(2, 7), sheet(3, 7, true), sheet(4, 5, true), sheet(5, 3)], truncated: false } } });
    return route.fulfill({ json: { data: [], total: 0 } });
  });
  await page.goto(`${harness.origin}${url}`);
  return { page, context, server };
}

const drawer = (page) => page.locator('.ant-drawer-content');
const pickPlayer = async (page) => {
  await drawer(page).getByRole('combobox', { name: 'Tìm VĐV trong giải' }).fill('an');
  await expect(page.locator('.ant-select-item-option', { hasText: 'KMT001 – Nguyễn Văn An · CLB Hà Nội · 1990' })).toBeVisible();
  await page.keyboard.press('Enter');
};

for (const width of [390, 1440]) {
  describe(`player-in-event console at ${width}px`, () => {
    it('header action opens the drawer; search lists the player and shows entries, slots and the open match', async () => {
      const { page, context, server } = await open(width, '/events/e1/draws');
      await page.getByRole('button', { name: 'VĐV trong giải' }).click();
      await expect(drawer(page).getByText('VĐV trong giải')).toBeVisible();
      await pickPlayer(page);
      await expect.poll(() => server.searches.at(-1)).toBe('an');
      await expect(page).toHaveURL(/player=p1/);
      await expect(drawer(page).getByRole('heading', { name: 'Nguyễn Văn An' })).toBeVisible();
      for (const title of ['Đăng ký', 'Vị trí trong nhánh và bảng', 'Trận chưa đấu']) await expect(drawer(page).getByRole('heading', { name: title })).toBeVisible();
      await expect(drawer(page)).toContainText('WD · Nguyễn Văn An');
      await expect(drawer(page)).toContainText('#12 · MS');
      await expect(drawer(page)).toContainText('Bàn 3 · 09:30');
      // The picked player is shown by name in the search box, never by id.
      await expect(drawer(page).locator('.ant-select-selection-item')).toHaveText('KMT001 – Nguyễn Văn An · CLB Hà Nội · 1990');
      await expect(drawer(page).getByRole('link', { name: /Xử thua WO/ })).toHaveAttribute('href', '/results?event=e1&match=m1');
      // Only the entry outside a published draw offers "Rút"; the published ones are withdrawn through their slot.
      await expect(drawer(page).getByRole('button', { name: /^Rút Nguyễn Văn An khỏi nội dung XD/ })).toHaveCount(1);
      await expect(drawer(page).getByRole('button', { name: /^Rút Nguyễn Văn An khỏi nội dung (MS|WD)/ })).toHaveCount(0);
      await page.waitForTimeout(600); // drawer slide-in
      await page.screenshot({ path: path.join(artifacts, `console-${width}.png`) });
      expect(server.errors).toEqual([]);
      await context.close();
    });

    it('"Rút khỏi nhánh" opens the draw dialog on the withdraw choice', async () => {
      const { page, context } = await open(width, '/events/e1/draws?player=p1');
      await drawer(page).getByRole('button', { name: /^Rút khỏi nhánh/ }).click();
      // Filter by text, not accessible name: under NODE_ENV=test rc-util's useId returns the constant "test-id", so every antd
      // dialog's aria-labelledby points at the first element with that id (the outer drawer title). Production ids are unique.
      const dialog = page.getByRole('dialog').filter({ hasText: 'Thao tác với Nguyễn Văn An' });
      const confirm = dialog.getByRole('button', { name: 'Rút khỏi nhánh' });
      await expect(confirm).toBeVisible();
      await expect(dialog.getByRole('radio')).toHaveCount(0);
      await expect(confirm).toBeDisabled(); // withdraw is preselected but needs a reason
      await dialog.getByRole('textbox').fill('Chấn thương');
      await expect(confirm).toBeEnabled();
      await context.close();
    });

    it('"Có mặt" checks the player in and the tag flips; undo flips it back', async () => {
      const { page, context, server } = await open(width, '/events/e1/draws?player=p1');
      await expect(drawer(page).getByText('Chưa điểm danh')).toBeVisible();
      await drawer(page).getByRole('button', { name: 'Có mặt', exact: true }).click();
      await expect(drawer(page).getByText('Đã có mặt')).toBeVisible();
      expect(server.writes.at(-1)).toEqual({ endpoint: '/admin/events/e1/players/p1/check-in', body: { present: true } });
      await drawer(page).getByRole('button', { name: 'Bỏ điểm danh' }).click();
      await expect(drawer(page).getByText('Chưa điểm danh')).toBeVisible();
      expect(server.writes.at(-1).body).toEqual({ present: false });
      await context.close();
    });

    it('?player= opens the drawer straight on that player', async () => {
      const { page, context } = await open(width, '/events/e1/draws?player=p1');
      await expect(drawer(page).getByRole('heading', { name: 'Nguyễn Văn An' })).toBeVisible();
      await drawer(page).locator('.ant-drawer-close').click();
      await expect(page).not.toHaveURL(/player=/);
      await context.close();
    });

    it('a link to a player outside the event clears ?player= with a message and keeps the console open', async () => {
      const { page, context } = await open(width, '/events/e1/draws?player=p404');
      await expect(page.getByText('VĐV này không có đăng ký trong giải')).toBeVisible();
      await expect(page).not.toHaveURL(/player=/);
      await expect(drawer(page).getByRole('combobox', { name: 'Tìm VĐV trong giải' })).toBeVisible();
      await context.close();
    });

    it('a results operator can check in but sees no withdraw actions', async () => {
      const { page, context } = await open(width, '/events/e1/draws?player=p1', { role: 'RESULTS_OPERATOR' });
      await expect(drawer(page).getByRole('button', { name: 'Có mặt', exact: true })).toBeVisible();
      await expect(drawer(page).getByRole('button', { name: /^Rút/ })).toHaveCount(0);
      await context.close();
    });
  });
}

describe('match sheet QR (print page)', () => {
  it('prints one QR per sheet with the match URL and every sheet still fits its box in print', async () => {
    const { page, context, server } = await open(1280, '/events/e1/print/match-sheets?sessionId=s1');
    await expect(page.locator('[data-qr-url]')).toHaveCount(5);
    const urls = await page.locator('[data-qr-url]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-qr-url')));
    expect(urls).toEqual([1, 2, 3, 4, 5].map((n) => `${harness.origin}/results?event=e1&match=m${n}`));
    await expect(page.locator('[data-qr-url] svg')).toHaveCount(5);
    await page.emulateMedia({ media: 'print' });
    const fits = await page.locator('section').evaluateAll((nodes) => nodes.filter((n) => n.querySelector('[data-qr-url]')).map((n) => n.scrollHeight <= n.clientHeight + 1));
    expect(fits).toEqual([true, true, true, true, true]);
    const fills = await page.locator('[data-qr-url] svg path').evaluateAll((nodes) => [...new Set(nodes.map((node) => getComputedStyle(node).fill))].sort());
    expect(fills).toEqual(['rgb(0, 0, 0)', 'rgb(255, 255, 255)']);
    await page.screenshot({ path: path.join(artifacts, 'match-sheets-print.png'), fullPage: true });
    await page.pdf({ path: path.join(artifacts, 'match-sheets-a4.pdf'), format: 'A4' });
    expect(server.errors).toEqual([]);
    await context.close();
  });
});
