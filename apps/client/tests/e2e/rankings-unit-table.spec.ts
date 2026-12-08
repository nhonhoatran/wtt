import { readFileSync } from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { runApiSeed } from './support/api-world-runner';

/** Mirror of UnitTableWorldFile in apps/api/test/playwright/ranking-unit-table.seed.ts (only what this spec reads). */
interface UnitWorld {
  enabled: { code: string; name: string; unitCount: number; firstUnitName: string; firstUnitCode: string; countedName: string; countedSlug: string; notCountedName: string };
  disabled: { code: string; name: string };
}

// One worker owns the seed so the world is created and removed exactly once.
test.describe.configure({ mode: 'serial' });

let world: UnitWorld;

test.beforeAll(() => {
  process.env.E2E_UNIT_TABLE_FILE = path.join(process.cwd(), 'test-results', 'ranking-unit-table-world.json');
  runApiSeed('ranking-unit-table.seed.ts');
  world = JSON.parse(readFileSync(process.env.E2E_UNIT_TABLE_FILE, 'utf8')) as UnitWorld;
});

test.afterAll(() => {
  runApiSeed('ranking-unit-table.cleanup.seed.ts');
});

test.describe('unit ranking table', () => {
  test('a list without the unit table has no view switch and no units page', async ({ page }) => {
    const { code } = world.disabled;
    await page.goto(`/vi/rankings/${code}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(world.disabled.name);
    await expect(page.getByRole('navigation', { name: 'Chọn cách xem' })).toHaveCount(0);
    const response = await page.goto(`/vi/rankings/${code}/units`);
    expect(response?.status()).toBe(404);
  });

  test('both views link to each other and mark the current one', async ({ page }) => {
    const { code, name } = world.enabled;
    await page.goto(`/vi/rankings/${code}`);
    const switchNav = page.getByRole('navigation', { name: 'Chọn cách xem' });
    await expect(switchNav.getByRole('link', { name: 'Vận động viên' })).toHaveAttribute('aria-current', 'page');
    await switchNav.getByRole('link', { name: 'Đơn vị', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/vi/rankings/${code}/units$`));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
    const unitsNav = page.getByRole('navigation', { name: 'Chọn cách xem' });
    await expect(unitsNav.getByRole('link', { name: 'Đơn vị', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(unitsNav.getByRole('link', { name: 'Vận động viên' })).not.toHaveAttribute('aria-current', 'page');
    await expect(page.getByText('Điểm đơn vị là tổng điểm của 1 VĐV cao nhất.')).toBeVisible();
    await expect(page).toHaveTitle(new RegExp(`Bảng xếp hạng đơn vị ${name}`));
  });

  test('unit rows open without JavaScript and show contributors, including the one not counted', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, javaScriptEnabled: false, viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    try {
      const { code, name, firstUnitName, countedName, countedSlug, notCountedName } = world.enabled;
      await page.goto(`/vi/rankings/${code}/units`);
      const row = page.getByRole('list', { name: `Bảng xếp hạng đơn vị ${name}`, exact: true }).getByRole('listitem').filter({ hasText: firstUnitName });
      await row.locator('summary').click();
      await expect(row.locator('details')).toHaveAttribute('open', '');
      await expect(row.getByRole('link', { name: countedName, exact: true })).toHaveAttribute('href', `/vi/players/${countedSlug}`);
      const notCounted = row.getByRole('row').filter({ hasText: notCountedName });
      await expect(notCounted).toContainText('Không tính');
      await expect(row.locator('tfoot')).toContainText('Tổng điểm');
    } finally {
      await context.close();
    }
  });

  test('pages on the server through plain links', async ({ page }) => {
    const { code, unitCount } = world.enabled;
    await page.goto(`/vi/rankings/${code}/units`);
    await expect(page.getByRole('heading', { name: `${unitCount} kết quả`, exact: true })).toBeVisible();
    const pages = page.getByRole('navigation', { name: 'Phân trang' });
    const next = pages.getByRole('link', { name: 'Trang sau', exact: true });
    expect(await next.getAttribute('href')).toContain('page=2');
    await next.click();
    await expect(page).toHaveURL(/page=2/);
    await expect(page.getByRole('list', { name: new RegExp('^Bảng xếp hạng đơn vị') }).locator(':scope > li')).toHaveCount(unitCount - 24);
  });

  test('fits a 390px phone without horizontal scroll and has no axe violations', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const { code, firstUnitName } = world.enabled;
    for (const url of [`/vi/rankings/${code}`, `/vi/rankings/${code}/units`]) {
      await page.goto(url);
      await expect(page.locator('main')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
    await page.locator('summary').filter({ hasText: firstUnitName }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect(results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) }))).toEqual([]);
  });
});
