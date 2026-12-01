import AxeBuilder from '@axe-core/playwright';
import { publicPlayerSlug } from '@kamito/shared';
import { signInThroughForm, test } from './support/online-registration-world';
import { expect } from './support/content-fixture';
import { createUpcomingWorld, type UpcomingWorld } from './support/player-upcoming-world';

/** Own event, players and match (the P19 upcoming world, read-only reuse); every visitor and claim is created and removed here. */
let seeded: UpcomingWorld;
let playerId: string;
let playerSlug: string;

test.describe.configure({ mode: 'serial' });
test.beforeAll(async ({ cms, world }) => {
  seeded = await createUpcomingWorld(cms, world);
  const player = await cms.db.player.findFirstOrThrow({ where: { slug: { endsWith: '-up-a' }, fullName: seeded.name }, select: { id: true } });
  // The public profile URL carries the id-based slug, never the legal-name slug stored on the player.
  [playerId, playerSlug] = [player.id, publicPlayerSlug(player.id)];
});
test.afterAll(async () => { await seeded?.cleanup(); });

const section = (page: import('@playwright/test').Page) => page.getByRole('region', { name: 'Lịch thi đấu của tôi' });

test('an approved visitor sees the match with its event link, between the player and registration sections', async ({ page, cms, visitor }, testInfo) => {
  await cms.db.playerClaim.create({ data: { publicUserId: visitor.id, playerId, kind: 'CLAIM_EXISTING', status: 'APPROVED', locale: 'vi' } });
  try {
    await signInThroughForm(page, visitor.email);
    await expect(page).toHaveURL(/\/vi\/account$/);
    await expect(section(page).getByRole('heading', { level: 2, name: 'Lịch thi đấu của tôi' })).toBeVisible();
    await expect(section(page).getByRole('link', { name: seeded.eventName })).toHaveAttribute('href', /^\/vi\/events\/cms-.+-up$/);
    await expect(section(page).locator('li')).toHaveCount(1);
    await expect(section(page).getByText('Đổi giờ')).toHaveCount(0);
    const headings = await page.locator('#content h2').allTextContents();
    expect(headings.indexOf('Hồ sơ VĐV của bạn')).toBeLessThan(headings.indexOf('Lịch thi đấu của tôi'));
    expect(headings.indexOf('Lịch thi đấu của tôi')).toBeLessThan(headings.indexOf('Đăng ký thi đấu'));
    await expect(page.getByRole('link', { name: seeded.name, exact: true }).first()).toHaveAttribute('href', `/vi/players/${playerSlug}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
    await page.screenshot({ path: testInfo.outputPath(`account-matches-${testInfo.project.name}.png`), fullPage: true });
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  } finally {
    await cms.db.playerClaim.deleteMany({ where: { publicUserId: visitor.id } });
  }
});

test('a moved match is marked "Đổi giờ" on the next visit of the same browser', async ({ page, cms, visitor }, testInfo) => {
  await cms.db.playerClaim.create({ data: { publicUserId: visitor.id, playerId, kind: 'CLAIM_EXISTING', status: 'APPROVED', locale: 'vi' } });
  const before = await cms.db.match.findUniqueOrThrow({ where: { id: seeded.matchId }, select: { scheduledAt: true } });
  try {
    await signInThroughForm(page, visitor.email);
    await expect(section(page).locator('li')).toHaveCount(1);
    await page.reload();
    await expect(section(page).getByText('Đổi giờ')).toHaveCount(0);
    await cms.db.match.update({ where: { id: seeded.matchId }, data: { scheduledAt: new Date(before.scheduledAt!.getTime() + 30 * 60_000) } });
    await page.reload();
    await expect(section(page).getByText(/^Đổi giờ: \d{2}:\d{2} → \d{2}:\d{2}$/)).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath(`account-matches-changed-${testInfo.project.name}.png`), fullPage: true });
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.reload();
    await expect(section(page).getByText('Đổi giờ')).toHaveCount(0);
  } finally {
    await cms.db.match.update({ where: { id: seeded.matchId }, data: { scheduledAt: before.scheduledAt } });
    await cms.db.playerClaim.deleteMany({ where: { publicUserId: visitor.id } });
  }
});

test('a visitor without an approved player sees the empty text', async ({ page, visitor }) => {
  await signInThroughForm(page, visitor.email);
  await expect(page).toHaveURL(/\/vi\/account$/);
  await expect(section(page).getByText('Chưa có trận nào của các VĐV bạn đã liên kết.')).toBeVisible();
  await expect(section(page).locator('li')).toHaveCount(0);
});
