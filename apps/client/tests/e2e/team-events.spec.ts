import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './support/content-fixture';
import { publicSiteDisplaySettings } from '@kamito/shared';
import { withContentAdmin } from './support/content-admin';
import { withAppSetting } from './support/content-settings';
import { GROUP_CODE, KO_CODE, createTeamEventsWorld, type TeamEventsWorld } from './support/team-events-world';

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];
let w: TeamEventsWorld;

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
}

// One world per worker; only the last test changes it (its own LIVE tie), so the tests do not depend on each other.
test.beforeAll(async ({ cms }) => { w = await createTeamEventsWorld(cms); });
test.afterAll(async () => { await w?.cleanup(); });

test('the bracket and the overview name teams, never their rosters', async ({ page }) => {
  await page.goto(`/vi/events/${w.slug}/draws/${KO_CODE}`);
  for (const team of w.teams) await expect(page.getByText(team.name, { exact: true }).first()).toBeVisible();
  await expect(page.locator(`[data-match-number="${w.officialNo}"]`)).not.toContainText(' / ');
  await expect(page.getByText(w.teams[0]!.members[0]!)).toHaveCount(0);
  await page.locator(`[data-match-number="${w.officialNo}"]`).getByRole('link', { name: w.winner.name, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/vi/events/${w.slug}/teams/${w.winner.slug}$`));
  await page.goto(`/vi/events/${w.slug}`);
  await expect(page.getByText('4 đội', { exact: true })).toBeVisible();
  await expect(page.getByText('3 đội', { exact: true })).toBeVisible();
});

test('an official tie lists its five rubbers, the unplayed ones, and both orders of play', async ({ page }, testInfo) => {
  await page.goto(`/vi/events/${w.slug}/matches/${w.officialNo}`);
  const rows = page.getByRole('table', { name: 'Các trận' }).locator('tbody tr');
  await expect(rows).toHaveCount(5);
  for (const i of [0, 1, 2]) await expect(rows.nth(i)).toContainText('3 – 0');
  for (const i of [3, 4]) await expect(rows.nth(i)).toContainText('Không thi đấu');
  await expect(page.getByRole('heading', { level: 2, name: 'Thứ tự thi đấu' })).toBeVisible();
  const lineups = page.locator('dl[aria-labelledby^="lineup-"]');
  await expect(lineups).toHaveCount(2);
  await expect(lineups.first()).toContainText(w.winner.members[0]!);
  await expect(lineups.first().locator('dt')).toHaveText(['A', 'B', 'C']);
  await expect(lineups.nth(1).locator('dt')).toHaveText(['X', 'Y', 'Z']);
  if (testInfo.project.name === 'desktop') await expect(page.getByText('Tính theo số trận thắng')).toBeVisible();
  await expect(page.getByRole('link', { name: w.winner.name }).first()).toHaveAttribute('href', `/vi/events/${w.slug}/teams/${w.winner.slug}`);
  await expectNoAxeViolations(page);
});

test('a scheduled tie keeps its order of play private', async ({ page }) => {
  await page.goto(`/vi/events/${w.slug}/matches/${w.finalNo}`);
  const rows = page.getByRole('table', { name: 'Các trận' }).locator('tbody tr');
  await expect(rows).toHaveCount(5);
  await expect(rows.first()).toContainText('Sắp đấu');
  await expect(page.getByRole('heading', { name: 'Thứ tự thi đấu' })).toHaveCount(0);
  // Side 1's order of play (A/B/C = all three members) is saved for this tie, yet none of them is named.
  for (const member of w.winner.members) await expect(page.getByText(member)).toHaveCount(0);
});

test('the entries tab lists teams and leads to a team page with members, captain and ties', async ({ page, request }) => {
  await page.goto(`/vi/events/${w.slug}/players/${KO_CODE}`);
  await expect(page.getByText('4 đội', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Đội · Đồng đội nam' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Đội' })).toBeVisible();
  await page.getByRole('link', { name: w.winner.name, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/vi/events/${w.slug}/teams/${w.winner.slug}$`));
  await expect(page.getByRole('heading', { level: 2, name: `${w.winner.name} · Đồng đội nam` })).toBeVisible();
  const roster = page.getByRole('table', { name: `Thành viên · ${w.winner.name}` });
  await expect(roster.locator('tbody tr')).toHaveCount(3);
  await expect(roster.locator('tbody tr', { hasText: w.winner.members[0]! })).toContainText('Đội trưởng');
  await expect(roster.locator('tbody tr', { hasText: 'Đội trưởng' })).toHaveCount(1);
  await expect(page.getByRole('heading', { level: 2, name: 'Các trận đồng đội' })).toBeVisible();
  for (const no of [w.officialNo, w.finalNo]) await expect(page.locator(`#content a[href="/vi/events/${w.slug}/matches/${no}"]:visible`).first()).toBeVisible();
  await expectNoAxeViolations(page);
  expect((await request.get(`/vi/events/${w.slug}/teams/no-such-team`)).status()).toBe(404);
});

test('a withdrawn team page answers 404', async ({ request }) => {
  expect((await request.get(`/vi/events/${w.slug}/teams/${w.withdrawn.slug}`)).status()).toBe(404);
  expect((await request.get(`/vi/events/${w.slug}/teams/${w.winner.slug}`)).status()).toBe(200);
});

test('a team in the schedule table links to its team page', async ({ page }) => {
  await page.goto(`/vi/events/${w.slug}/info`);
  const link = page.locator(`[data-schedule-table="T1"] a[href="/vi/events/${w.slug}/teams/${w.winner.slug}"]`);
  await expect(link).toHaveText(w.winner.name);
  await link.click();
  await expect(page).toHaveURL(new RegExp(`/vi/events/${w.slug}/teams/${w.winner.slug}$`));
});

test('the entries tab shows a members line under each team only while its switch is on', async ({ page, cms }) => {
  const url = `/vi/events/${w.slug}/players/${KO_CODE}`;
  await page.goto(url);
  await expect(page.getByText(w.winner.members[0]!)).toHaveCount(0);
  await withAppSetting(cms, publicSiteDisplaySettings.entriesShowTeamRoster.key, true, async () => {
    await page.goto(url);
    const row = page.getByRole('row', { name: new RegExp(w.winner.name) });
    await expect(row).toContainText('Thành viên: ');
    for (const member of w.winner.members) await expect(row).toContainText(member);
    await expect(row.getByRole('link', { name: w.winner.name, exact: true })).toBeVisible();
    await expectNoAxeViolations(page);
  });
  await page.goto(url);
  await expect(page.getByText(w.winner.members[0]!)).toHaveCount(0);
});

test('group standings of a team event count rubbers', async ({ page }) => {
  await page.goto(`/vi/events/${w.slug}/groups/${GROUP_CODE}`);
  await expect(page.getByRole('columnheader', { name: 'Đội', exact: true })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Trận con' })).toBeVisible();
  await expect(page.getByRole('cell', { name: '5–1', exact: true })).toBeVisible();
  await expect(page.locator(`table a[href^="/vi/events/${w.slug}/teams/"]`)).toHaveCount(3);
  await expect(page.getByText('3 đội', { exact: true })).toBeVisible();
});

test('English pages use the English copy and team names', async ({ page }) => {
  await page.goto(`/en/events/${w.slug}/matches/${w.officialNo}`);
  await expect(page.getByRole('heading', { level: 2, name: 'Rubbers' })).toBeVisible();
  await expect(page.getByRole('table', { name: 'Rubbers' }).locator('tbody tr').nth(4)).toContainText('Not played');
  await expect(page.getByRole('heading', { level: 2, name: 'Order of play' })).toBeVisible();
  await page.goto(`/en/events/${w.slug}/teams/${w.winner.slug}`);
  await expect(page.getByRole('heading', { level: 2, name: `${w.winner.nameEn} · Men's Teams` })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Team matches' })).toBeVisible();
  await expect(page.getByText('Captain', { exact: true })).toBeVisible();
  await page.goto(`/en/events/${w.slug}/players/${KO_CODE}`);
  await expect(page.getByText('4 teams', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: "Teams · Men's Teams" })).toBeVisible();
  await page.goto(`/en/events/${w.slug}/groups/${GROUP_CODE}`);
  await expect(page.getByRole('columnheader', { name: 'Team', exact: true })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Rubbers', exact: true })).toBeVisible();
});

test('a confirmed rubber revalidates the open tie and team pages', async ({ page, request, cms }) => {
  const url = `/vi/events/${w.slug}/matches/${w.liveNo}`;
  await page.clock.install();
  await page.goto(url);
  const second = page.getByRole('table', { name: 'C\u00e1c tr\u1eadn' }).locator('tbody tr').nth(1);
  const board = page.getByRole('region', { name: '\u0110ang \u0111\u1ea5u' });
  await expect(second).toContainText('\u0110ang \u0111\u1ea5u');
  await expect(board).toContainText('0 \u2013 1');

  const teamPage = await page.context().newPage();
  await teamPage.clock.install();
  await teamPage.goto(`/vi/events/${w.slug}/teams/${w.teams[2]!.slug}`);
  await expect(teamPage.locator('#content')).toContainText('0 \u2013 1');

  await withContentAdmin(cms, request, async (cookie) => {
    const api = process.env.API_INTERNAL_URL!;
    const headers = { Cookie: cookie, Origin: new URL(process.env.ADMIN_PUBLIC_URL!).origin };
    const detailResponse = await request.get(`${api}/api/v1/admin/matches/${w.liveMatchId}`, { headers });
    expect(detailResponse.status()).toBe(200);
    const { data: detail } = await detailResponse.json() as { data: { version: number } };
    const confirmResponse = await request.put(`${api}/api/v1/admin/matches/${w.liveMatchId}/rubbers/2`, {
      headers,
      data: { expectedVersion: detail.version, confirm: true, resultType: 'NORMAL', games: Array.from({ length: 3 }, () => ({ score1: 11, score2: 5 })) },
    });
    expect(confirmResponse.status()).toBe(200);
  });

  // Both open event pages poll on the match-day interval; advance their clocks instead of revalidating fixture data.
  // 40 s is deliberate: the poll period equals MATCHDAY_REVALIDATE_SECONDS (30 s) and is jittered +-20 % (24-36 s), so 40 s covers any poll.
  // fastForward moves only the browser clock; the server cache TTL runs in real time and has not expired, so the new rubber can only
  // appear through tag revalidation of the confirmed rubber. This assertion therefore proves that path.
  await page.bringToFront();
  await page.clock.fastForward(40_000);
  await expect(second).toContainText('\u0110\u00e3 c\u00f3 k\u1ebft qu\u1ea3');
  await expect(board).toContainText('1 \u2013 1');
  await teamPage.bringToFront();
  await teamPage.clock.fastForward(40_000);
  await expect(teamPage.locator('#content')).toContainText('1 \u2013 1');
});
