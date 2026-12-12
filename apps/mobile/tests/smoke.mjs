import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '../../client/node_modules/@playwright/test/index.mjs';

const root = new URL('../../../', import.meta.url);
const origin = process.env.MOBILE_PREVIEW_URL || 'http://localhost:8082';
const site = process.env.MOBILE_SITE_URL || 'http://localhost:3101';
const output = new URL('test-results/mobile-mvp/', root);
await mkdir(output, { recursive: true });
const read = async (path) => {
  const response = await fetch(`${site}/api/mobile/v1${path}`);
  if (!response.ok) throw new Error(`Read ${path}: ${response.status}`);
  return (await response.json()).data;
};
const browser = await chromium.launch({ headless: true });
const checks = [];
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'vi-VN' });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('button', { name: 'Chuyển sang English' })).toBeVisible();
  await expect(page.getByText('Đang tải…', { exact: true })).toBeHidden({ timeout: 30000 });
  await page.screenshot({ path: fileURLToPath(new URL('home-390.png', output)), fullPage: true });
  checks.push('Vietnamese home at 390px loads public data');
  await page.getByRole('button', { name: 'Chuyển sang English' }).click();
  await expect(page.getByRole('tab', { name: /Events/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('tab', { name: /Events/ })).toBeVisible();
  checks.push('English locale persists after reload');
  const events = await read('/events');
  const event = events.items[0];
  if (!event) throw new Error('A published event is required for this smoke check');
  await page.getByRole('tab', { name: /Events/ }).click();
  await page.waitForURL('**/events');
  await expect(page.getByRole('link', { name: new RegExp(event.nameEn || event.name) }).last()).toBeVisible({
    timeout: 20000,
  });
  await page
    .getByRole('link', { name: new RegExp(event.nameEn || event.name) })
    .last()
    .click();
  await expect(page.getByText('Disciplines', { exact: true })).toBeVisible();
  checks.push('Events tab opens event detail');
  await page.screenshot({ path: fileURLToPath(new URL('event-390.png', output)), fullPage: true });
  const detail = await read(`/events/${event.slug}`);
  if (detail.tabs.matches) {
    await page.getByRole('link', { name: 'Matches', exact: true }).click();
    await page.getByRole('button', { name: 'Result', exact: true }).click();
    const completed = await read(`/events/${event.slug}/matches?state=completed&page=1`);
    if (completed.items[0]) {
      await page
        .getByRole('link', { name: new RegExp(`#${completed.items[0].matchNo} `) })
        .first()
        .click();
      await expect(page.getByText('Game scores', { exact: true })).toBeVisible();
      checks.push('Completed match opens with game scores');
    }
  }
  await page.goto(`${origin}/events/${event.slug}/schedule`);
  const schedule = await read(`/events/${event.slug}/schedule`);
  if (schedule.sessions.length) {
    await expect(
      page
        .getByText(schedule.sessions[0].tables[0].displayName || schedule.sessions[0].tables[0].code, {
          exact: true,
        })
        .first(),
    ).toBeVisible();
    checks.push('Published schedule renders by session and table');
  }
  const main = detail.subEvents.find((sub) => sub.drawKinds.includes('MAIN'));
  if (main) {
    await page.goto(`${origin}/events/${event.slug}/draws?code=${main.code}`);
    await expect(page.getByRole('heading', { name: 'Draws 1', exact: true })).toBeVisible();
    checks.push('Published knockout draw renders matches by round');
  }
  const groupSub = detail.subEvents.find((sub) => sub.hasGroups);
  if (groupSub) {
    await page.goto(`${origin}/events/${event.slug}/groups?code=${groupSub.code}`);
    const groups = await read(`/events/${event.slug}/groups/${groupSub.code}`);
    await expect(
      page.getByRole('heading', { name: `Group ${groups.groups[0].code}`, exact: true }),
    ).toBeVisible();
    checks.push('Published groups render standings and matches');
  }
  await page.goto(`${origin}/rankings`);
  const rankings = await read('/rankings');
  await expect(
    page.getByText(rankings.items[0].list.nameEn || rankings.items[0].list.name, { exact: true }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'View all', exact: true }).first().click();
  await page.waitForURL(/\/rankings\/.+/);
  await expect(
    page
      .getByText(/Rankings as of:/)
      .filter({ visible: true })
      .last(),
  ).toBeVisible();
  checks.push('Rankings overview opens published list');
  await page.goto(`${origin}/players`);
  const players = await read('/players?page=1');
  const player = players.items[0];
  await page
    .getByRole('link', { name: new RegExp(player.nameEn || player.name) })
    .first()
    .click();
  await expect(page.getByRole('link', { name: 'Match history' })).toBeVisible();
  await page.getByRole('link', { name: 'Match history' }).click();
  await expect(page.getByRole('heading', { name: 'Match history', exact: true })).toBeVisible();
  checks.push('Player opens profile and match history');
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.goto(origin);
  await expect(page.getByText('Vietnam table tennis', { exact: true }).first()).toBeVisible();
  await page.screenshot({ path: fileURLToPath(new URL('home-820.png', output)), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  checks.push('Tablet layout fits viewport');
  await page.route('**/api/mobile/v1/events?*', (route) => route.abort());
  await page.goto(`${origin}/events`);
  await expect(
    page.getByText('Unable to load. Check your connection and try again.', { exact: true }),
  ).toBeVisible({ timeout: 20000 });
  await page.unroute('**/api/mobile/v1/events?*');
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.getByRole('link', { name: new RegExp(event.nameEn || event.name) })).toBeVisible();
  checks.push('Network failure shows retry and recovers');
  const liveMatches = await read(`/events/${event.slug}/matches?state=live&page=1`);
  if (liveMatches.items[0]) {
    const number = liveMatches.items[0].matchNo;
    let liveReads = 0;
    await page.route(`**/api/mobile/v1/events/${event.slug}/matches/${number}/live`, (route) => {
      liveReads++;
      return route.fulfill({
        json: {
          data: {
            matchNo: number,
            status: 'LIVE',
            mode: 'POINT',
            games1: 0,
            games2: 0,
            games: [],
            current: { gameNo: 1, score1: liveReads, score2: 7 },
            seq: liveReads,
            updatedAt: new Date().toISOString(),
          },
        },
      });
    });
    await page.goto(`${origin}/events/${event.slug}/matches/${number}`);
    await expect(page.getByText('1 – 7', { exact: true })).toBeVisible();
    await expect(page.getByText('2 – 7', { exact: true })).toBeVisible({ timeout: 8000 });
    await page.getByRole('link', { name: 'Back', exact: true }).click();
    const readsOnLeave = liveReads;
    await page.waitForTimeout(3500);
    expect(liveReads).toBe(readsOnLeave);
    checks.push('Point scoring updates while focused and stops after leaving');
  }
  expect(errors).toEqual([]);
  const receipt = {
    checkedAt: new Date().toISOString(),
    status: 'pass',
    checks,
    errors,
    platforms: ['Chromium web preview'],
    nativeDevices: 'not tested',
  };
  await writeFile(new URL('browser-smoke.json', output), JSON.stringify(receipt, null, 2));
  console.log(JSON.stringify(receipt, null, 2));
} finally {
  await browser.close();
}
