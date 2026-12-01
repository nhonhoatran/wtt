import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './support/content-fixture';
import { createUpcomingWorld, revalidatePlayer, type UpcomingWorld } from './support/player-upcoming-world';

let seeded: UpcomingWorld;

test.describe.configure({ mode: 'serial' });
test.beforeAll(async ({ cms, world }) => { seeded = await createUpcomingWorld(cms, world); });
test.afterAll(async () => { await seeded?.cleanup(); });

const profile = (slug: string) => `/vi/players/${slug}`;

test('the profile lists the next match with its event link, ahead of the results', async ({ page }, testInfo) => {
  await page.goto(profile(seeded.slug));
  const heading = page.getByRole('heading', { level: 2, name: 'Trận kế tiếp' });
  await expect(heading).toBeVisible();
  const section = page.locator('section[aria-labelledby="upcoming"]');
  await expect(section.getByRole('link', { name: seeded.eventName })).toHaveAttribute('href', /^\/vi\/events\/cms-.+-up$/);
  await expect(section.locator('li')).toHaveCount(1);
  await expect(page.getByText('Cập nhật lúc')).toBeVisible();
  const order = await page.locator('#content h2').allTextContents();
  expect(order.indexOf('Trận kế tiếp')).toBeLessThan(order.indexOf('Kết quả thi đấu'));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.screenshot({ path: testInfo.outputPath(`upcoming-${testInfo.project.name}.png`), fullPage: true });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('a started match shows as LIVE once the player cache tag is revalidated', async ({ page, cms }) => {
  await cms.db.match.update({ where: { id: seeded.matchId }, data: { status: 'LIVE', startedAt: new Date() } });
  try {
    await revalidatePlayer(seeded.slug);
    await page.goto(profile(seeded.slug));
    await expect(page.locator('section[aria-labelledby="upcoming"]').getByText('LIVE', { exact: true })).toBeVisible();
  } finally {
    await cms.db.match.update({ where: { id: seeded.matchId }, data: { status: 'SCHEDULED', startedAt: null } });
    await revalidatePlayer(seeded.slug);
  }
});

test('a player without open matches still shows the section, with its empty text', async ({ page }) => {
  await page.goto(profile(seeded.idleSlug));
  const section = page.locator('section[aria-labelledby="upcoming"]');
  await expect(section.getByRole('heading', { level: 2, name: 'Trận kế tiếp' })).toBeVisible();
  await expect(section.getByText('Không có trận nào sắp tới.')).toBeVisible();
  await expect(page.getByText('Cập nhật lúc')).toHaveCount(0);
});

test('following needs no login, survives a reload and shows as a chip on /players', async ({ page }, testInfo) => {
  await page.goto('/vi/players');
  await expect(page.getByRole('heading', { level: 2, name: 'VĐV đang theo dõi' })).toHaveCount(0);

  await page.goto(profile(seeded.slug));
  const follow = page.getByRole('button', { name: 'Theo dõi', exact: true });
  await expect(follow).toHaveAttribute('aria-pressed', 'false');
  await follow.click();
  const following = page.getByRole('button', { name: 'Theo dõi', exact: true });
  await expect(following).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Theo dõi', exact: true })).toHaveAttribute('aria-pressed', 'true');

  await page.goto('/vi/players');
  const chips = page.locator('section[aria-labelledby="followed-players"]');
  await expect(chips.getByRole('heading', { name: 'VĐV đang theo dõi' })).toBeVisible();
  await expect(chips.getByRole('link', { name: seeded.name })).toHaveAttribute('href', profile(seeded.slug));
  await page.screenshot({ path: testInfo.outputPath(`followed-chips-${testInfo.project.name}.png`) });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await chips.getByRole('link', { name: seeded.name }).click();
  await expect(page).toHaveURL(new RegExp(`${seeded.slug}$`));
  await page.getByRole('button', { name: 'Theo dõi', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Theo dõi', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await page.goto('/vi/players');
  await expect(page.locator('section[aria-labelledby="followed-players"]')).toHaveCount(0);
});

test('blocked browser storage leaves the button usable without errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } });
  });
  await page.goto(profile(seeded.slug));
  const follow = page.getByRole('button', { name: 'Theo dõi', exact: true });
  await follow.click();
  await expect(follow).toHaveAttribute('aria-pressed', 'false');
  expect(errors).toEqual([]);
});
