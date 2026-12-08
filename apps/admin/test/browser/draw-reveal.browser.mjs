// Visual draw reveal (V5a): real admin routes (draw panel button, full-screen reveal page); Playwright routes stand in for the HTTP server only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildBracketReveal, buildGroupReveal } from '../../src/pages/draw-reveal/draw-reveal-plan.ts';
import { expect, useHarness } from './request-foundation-support.mjs';

const harness = useHarness();

const EVENT = { id: 'e1', name: 'Giải QA', slug: 'giai-qa', lifecycle: 'ONGOING', publishStatus: 'DRAFT', isCancelled: false, eventType: { id: 'et', name: 'Giải', colorHex: null, tier: { colorHex: '#123456' } }, venue: null, bannerMedia: null, _count: { subEvents: 2 }, timezone: 'Asia/Ho_Chi_Minh', startDate: '2026-11-30', endDate: '2026-12-01' };
const PROGRESS = { subEvents: 2, entries: { confirmed: 0, subEventsReady: 0 }, draws: { subEventsDone: 0, subEventsStarted: 0, total: 0 }, matches: { total: 0, scheduled: 0, official: 0 } };

const subEvent = (id, code, name, format) => ({
  id, code, name, format, hasQualifying: false, hasThirdPlaceMatch: false, maxEntries: null, entryFeeVnd: 0, matchFormatId: 'mf', groupScoringRuleId: null, rankingListId: null,
  discipline: { id: `d-${id}`, code, name, competitorKind: 'SINGLES', genderRule: 'MEN' }, category: null,
  matchFormat: { id: 'mf', name: 'BO3', bestOf: 3, pointsPerGame: 21, winBy: 2 }, groupScoringRule: null, rankingList: null,
});

const entry = (id, name, seed, club) => ({ id, seed, status: 'CONFIRMED', stage: 'MAIN', type: 'SINGLES', displayName: name, players: [{ id: `${id}-p`, fullName: name, club }] });
const draft = (id, kind, subEventId, version, status = 'DRAFT') => ({ id, kind, status, locked: false, version, subEventId, size: null, seedCount: 0, qualifierCount: null, groupCount: null, advancePerGroup: null, publishedAt: null });

/** 4 groups x 4 rows; the four seeds sit in row 1. */
function groupsView(version, revealScreen) {
  const groups = ['A', 'B', 'C', 'D'].map((code, g) => ({
    id: `g${code}`, code, order: g, version: 1, standings: [], matches: [],
    members: [1, 2, 3, 4].map((slot) => {
      const e = entry(`${code}${slot}`, `VĐV ${code}${slot}`, slot === 1 ? g + 1 : null, `CLB ${code}`);
      return { entryId: e.id, slot, entry: e };
    }),
  }));
  return { ...draft('dG', 'GROUP', 's1', version), groupCount: 4, advancePerGroup: 2, revealScreen, groups, bestPlaced: null };
}

/** Bracket of 16: 13 entries (3 seeds), BYE on 2, 7 and 10. `shift` swaps two names so a refetch shows a different result. */
function bracketView(drawId, version, status, revealScreen, shift = false) {
  const positions = [];
  let n = 0;
  for (let position = 1; position <= 16; position++) {
    if ([2, 7, 10].includes(position)) { positions.push({ id: `p${position}`, section: '1', position, source: 'BYE', sourceRef: null, entry: null }); continue; }
    n += 1;
    const label = shift && n === 1 ? 'VĐV 2' : shift && n === 2 ? 'VĐV 1' : `VĐV ${n}`;
    positions.push({ id: `p${position}`, section: '1', position, source: 'ENTRY', sourceRef: null, entry: entry(`k${n}`, label, n <= 3 ? n : null, `CLB ${n}`) });
  }
  return { ...draft(drawId, 'MAIN', 's2', version, status), size: 16, seedCount: 3, revealScreen, positions, rounds: [], matches: [] };
}

/** MAIN draw fed by groups that were not placed yet: no balls. */
const emptyMain = (revealScreen) => ({ ...draft('dE', 'MAIN', 's1', 1), size: 4, revealScreen, positions: [1, 2, 3, 4].map((position) => ({ id: `q${position}`, section: '1', position, source: 'GROUP_PLACE', sourceRef: null, entry: null })), rounds: [], matches: [] });

async function open(path, { revealScreen = true, viewport = { width: 1440, height: 900 }, reducedMotion } = {}) {
  const page = await harness.browser.newPage({ viewport, ...(reducedMotion && { reducedMotion }) });
  const state = { errors: [], revealScreen, groupsVersion: 1, mainVersion: 1, mainShift: false, writes: 0 };
  page.on('pageerror', (error) => state.errors.push(error.message));
  await page.route('**/config.json', (route) => route.fulfill({ json: { API_BASE_PATH: '/api/v1' } }));
  await page.route('**/api/v1/**', (route) => {
    const request = route.request();
    if (request.method() !== 'GET') state.writes += 1;
    const endpoint = new URL(request.url()).pathname.replace('/api/v1', '');
    const reply = (data) => route.fulfill({ json: { data } });
    if (endpoint === '/auth/me') return reply({ id: 'a', name: 'QA', email: 'qa@example.test', role: 'ADMIN', permissions: [], mustChangePassword: false, listDefaultPageSize: 20, siteName: { vi: 'Giải VTTF', en: 'VTTF' } });
    if (endpoint === '/admin/events/e1') return reply(EVENT);
    if (endpoint === '/admin/events/e1/progress') return reply(PROGRESS);
    if (endpoint === '/admin/events/e1/sub-events') return reply([subEvent('s1', 'MS', 'Đơn nam', 'GROUP_KNOCKOUT'), subEvent('s2', 'WS', 'Đơn nữ', 'KNOCKOUT')]);
    if (endpoint === '/admin/events/e1/draws') {
      return reply([
        { subEventId: 's1', code: 'MS', name: 'Đơn nam', format: 'GROUP_KNOCKOUT', hasQualifying: false, draws: [{ id: 'dG', kind: 'GROUP', status: 'DRAFT', locked: false, version: state.groupsVersion }, { id: 'dE', kind: 'MAIN', status: 'DRAFT', locked: false, version: 1 }] },
        { subEventId: 's2', code: 'WS', name: 'Đơn nữ', format: 'KNOCKOUT', hasQualifying: false, draws: [{ id: 'dM', kind: 'MAIN', status: 'PUBLISHED', locked: false, version: state.mainVersion }] },
      ]);
    }
    if (endpoint === '/admin/draws/dG/groups') return reply(groupsView(state.groupsVersion, state.revealScreen));
    if (endpoint === '/admin/draws/dE/bracket') return reply(emptyMain(state.revealScreen));
    if (endpoint === '/admin/draws/dM/bracket') return reply(bracketView('dM', state.mainVersion, 'PUBLISHED', state.revealScreen, state.mainShift));
    return route.fulfill({ json: { data: [], total: 0 } });
  });
  await page.goto(`${harness.origin}${path}`);
  return { page, state };
}

const placed = (page) => page.locator('[data-slot] strong');
const groupPlan = () => buildGroupReveal(groupsView(1, true));
const bracketPlan = () => buildBracketReveal(bracketView('dM', 1, 'PUBLISHED', true));
const REVEAL_G = '/events/e1/draws/dG/reveal';
const REVEAL_M = '/events/e1/draws/dM/reveal';

test('B1 switch off: no button in the draw panel, the direct URL says the screen is off', { timeout: 90_000 }, async () => {
  const { page, state } = await open('/events/e1/draws', { revealScreen: false });
  try {
    await expect(page.getByRole('heading', { name: 'Vòng bảng' })).toBeVisible();
    await expect(page.getByText('Bốc thăm trực quan')).toHaveCount(0);
    await page.goto(`${harness.origin}${REVEAL_G}`);
    await expect(page.getByText('Màn hình bốc thăm trực quan đang tắt')).toBeVisible();
    assert.equal(state.writes, 0);
    assert.deepEqual(state.errors, []);
  } finally {
    await page.close();
  }
});

test('B2 switch on: new-tab button for draft and published draws, disabled with a tooltip on a draw with no balls', { timeout: 90_000 }, async () => {
  const { page, state } = await open('/events/e1/draws');
  try {
    const groupLink = page.locator('section[data-draw-kind="GROUP"] a', { hasText: 'Bốc thăm trực quan' });
    await expect(groupLink).toHaveAttribute('target', '_blank');
    await expect(groupLink).toHaveAttribute('href', REVEAL_G);
    const empty = page.locator('section[data-draw-kind="MAIN"] button', { hasText: 'Bốc thăm trực quan' });
    await expect(empty).toBeDisabled();
    await empty.locator('xpath=..').hover();
    await expect(page.getByText('Nhánh này chưa có VĐV để bốc')).toBeVisible();
    await page.goto(`${harness.origin}/events/e1/draws?subEvent=s2`);
    await expect(page.locator('section[data-draw-kind="MAIN"] a', { hasText: 'Bốc thăm trực quan' })).toHaveAttribute('href', REVEAL_M);
    assert.deepEqual(state.errors, []);
  } finally {
    await page.close();
  }
});

test('B3 B4 keys place the balls in plan order; Lùi takes the last back; "Hiện hết nhóm này" ends the pot', { timeout: 90_000 }, async () => {
  const plan = groupPlan();
  const { page, state } = await open(REVEAL_G);
  try {
    await expect(page.getByText('Lượt 0/16')).toBeVisible();
    await expect(placed(page)).toHaveCount(0);
    for (let i = 0; i < 5; i++) await page.keyboard.press('Space');
    await expect(page.getByText('Lượt 5/16')).toBeVisible();
    await expect(placed(page)).toHaveCount(5);
    for (const ball of plan.steps.slice(0, 5)) {
      const key = `g:${ball.target.group}:${ball.target.row}`;
      await expect(page.locator(`[data-slot="${key}"]`)).toContainText(ball.name);
    }
    await page.keyboard.press('ArrowLeft');
    await expect(placed(page)).toHaveCount(4);
    await page.getByRole('button', { name: 'Hiện hết nhóm này' }).click();
    await expect(page.getByText('Lượt 8/16')).toBeVisible();
    assert.equal(state.writes, 0);
    assert.deepEqual(state.errors, []);
  } finally {
    await page.close();
  }
});

test('B5 a reload with ?step=7 restores seven placed names', { timeout: 90_000 }, async () => {
  const { page } = await open(`${REVEAL_G}?step=7`);
  try {
    await expect(page.getByText('Lượt 7/16')).toBeVisible();
    await expect(placed(page)).toHaveCount(7);
    await page.keyboard.press('PageDown');
    await expect(page).toHaveURL(/step=8/);
    await page.reload();
    await expect(placed(page)).toHaveCount(8);
  } finally {
    await page.close();
  }
});

test('B6 knockout of 16 with 3 BYE: BYE slots labelled from step 0, final board matches the stored positions', { timeout: 90_000 }, async () => {
  const plan = bracketPlan();
  const { page } = await open(REVEAL_M);
  try {
    await expect(page.getByText('Lượt 0/13')).toBeVisible();
    for (const position of [2, 7, 10]) await expect(page.locator(`[data-slot="s:1:${position}"]`)).toContainText('BYE');
    await page.keyboard.press('Space');
    await expect(page.getByText('Hạt giống số 1', { exact: true }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Hiện hết nhóm này' }).click();
    for (let i = 0; i < 13; i++) await page.keyboard.press('Space');
    await expect(page.getByText('Lượt 13/13')).toBeVisible();
    for (const ball of plan.steps) await expect(page.locator(`[data-slot="s:1:${ball.target.position}"]`)).toContainText(ball.name);
    await expect(page.getByText('Đã công bố xong 13 VĐV')).toBeVisible();
  } finally {
    await page.close();
  }
});

test('B7 a changed draw shows the warning and "Tải lại" starts again from step 0', { timeout: 90_000 }, async () => {
  const { page, state } = await open(`${REVEAL_M}?step=4`);
  try {
    await expect(placed(page)).toHaveCount(4);
    state.mainVersion = 2;
    state.mainShift = true;
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(page.getByText('Kết quả bốc thăm đã thay đổi (bốc lại hoặc đổi chỗ). Tải lại để công bố từ đầu.')).toBeVisible();
    await expect(placed(page)).toHaveCount(4);
    await page.getByRole('button', { name: 'Tải lại' }).click();
    await expect(page.getByText('Lượt 0/13')).toBeVisible();
    await expect(page.getByText('Kết quả bốc thăm đã thay đổi')).toHaveCount(0);
  } finally {
    await page.close();
  }
});

test('B8 reduced motion: no reveal animation keeps running after a step', { timeout: 90_000 }, async () => {
  const { page } = await open(REVEAL_G, { reducedMotion: 'reduce' });
  try {
    await page.keyboard.press('Space');
    await expect(placed(page)).toHaveCount(1);
    const running = await page.evaluate(() => document.getAnimations().filter((a) => 'animationName' in a && ['ball-in', 'landed'].includes(a.animationName)).length);
    assert.equal(running, 0);
  } finally {
    await page.close();
  }
});

for (const [width, height] of [[1920, 1080], [1366, 768]]) {
  test(`B9 ${width}x${height}: no horizontal scroll, readable type, no page errors`, { timeout: 90_000 }, async () => {
    const { page, state } = await open(`${REVEAL_G}?step=3`, { viewport: { width, height } });
    try {
      await expect(placed(page)).toHaveCount(3);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true);
      const sizes = await page.evaluate(() => ({
        ball: parseFloat(getComputedStyle(document.querySelector('[data-testid="current-ball"] span')).fontSize),
        board: parseFloat(getComputedStyle(document.querySelector('[data-slot] strong')).fontSize),
      }));
      if (width === 1920) assert.ok(sizes.ball >= 56, `ball name ${sizes.ball}px`);
      assert.ok(sizes.board >= 20, `board name ${sizes.board}px`);
      await page.screenshot({ path: `test-results/draw-reveal-${width}x${height}.png` });
      assert.deepEqual(state.errors, []);
    } finally {
      await page.close();
    }
  });
}
