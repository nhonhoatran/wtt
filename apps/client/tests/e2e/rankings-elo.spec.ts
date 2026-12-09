import { readFileSync } from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { runApiSeed } from './support/api-world-runner';

/** Mirror of EloWorldFile in apps/api/test/playwright/ranking-elo.seed.ts (only what this spec reads). */
interface EloWorld {
  elo: { code: string; name: string; topName: string; topSlug: string; secondName: string; eventName: string };
  placement: { code: string; name: string };
}

// One worker owns the seed so the world is created and removed exactly once.
test.describe.configure({ mode: 'serial' });

let world: EloWorld;

test.beforeAll(() => {
  process.env.E2E_ELO_FILE = path.join(process.cwd(), 'test-results', 'ranking-elo-world.json');
  runApiSeed('ranking-elo.seed.ts');
  world = JSON.parse(readFileSync(process.env.E2E_ELO_FILE, 'utf8')) as EloWorld;
});

test.afterAll(() => {
  runApiSeed('ranking-elo.cleanup.seed.ts');
});

const noSideScroll = (page: import('@playwright/test').Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test.describe('ELO ranking method', () => {
  test('an ELO list names its score and count columns, states the rule and opens a rating breakdown', async ({ page }) => {
    const { code, name, topName, eventName } = world.elo;
    await page.goto(`/vi/rankings/${code}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
    await expect(page.getByText('Xếp hạng theo điểm ELO: mỗi VĐV bắt đầu 1500 điểm, hệ số K 32.', { exact: false })).toBeVisible();
    const row = page.getByRole('list', { name }).getByRole('listitem').filter({ hasText: topName });
    // The column header row is hidden on phones; every row summary carries the same labels for screen readers at any width.
    await expect(row.locator('summary')).toContainText('Số trận');
    await expect(row.locator('summary')).toContainText('Điểm ELO');
    await row.locator('summary').click();
    await expect(row.getByRole('heading', { name: `Điểm ELO theo từng giải – ${topName}` })).toBeVisible();
    const table = row.getByRole('table');
    await expect(table.getByRole('columnheader', { name: 'Thay đổi' })).toBeVisible();
    await expect(table.getByRole('cell', { name: /^\+32$/ })).toBeVisible();
    await expect(table.getByRole('cell', { name: /^[-−]16$/ })).toBeVisible();
    await expect(table.getByRole('rowheader', { name: new RegExp(eventName) }).first()).toBeVisible();
    await expect(table.locator('tfoot')).toContainText('Điểm hiện tại');
  });

  test('a placement list keeps the points wording and has no rule note', async ({ page }) => {
    const { code, name } = world.placement;
    await page.goto(`/vi/rankings/${code}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
    // Row summaries carry the column labels at every width (the header row is hidden on phones).
    const summary = page.getByRole('list', { name }).getByRole('listitem').first().locator('summary');
    await expect(summary).toContainText('Số giải');
    await expect(summary).toContainText('Điểm');
    await expect(page.getByText('Điểm ELO')).toHaveCount(0);
    await expect(page.getByText('Xếp hạng theo điểm ELO')).toHaveCount(0);
  });

  test('the English page uses the English wording', async ({ page }) => {
    await page.goto(`/en/rankings/${world.elo.code}`);
    await expect(page.getByText('Ranked by Elo rating: every player starts at 1500, K factor 32.', { exact: false })).toBeVisible();
    // Scope to the ranking list: the site header also uses a details/summary menu.
    await expect(page.locator('ol details > summary').first()).toContainText('Matches');
  });

  test('home and player profile relabel the score for an ELO list', async ({ page }) => {
    const { code, topSlug } = world.elo;
    // The seed writes straight to the database, so the home payload (matchday cache, 30 s) may predate it: reload until it catches up.
    await expect(async () => {
      await page.goto(`/vi?ranking=${encodeURIComponent(code)}`);
      await expect(page.getByRole('columnheader', { name: 'Điểm ELO' })).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 60_000, intervals: [2_000, 5_000, 10_000] });
    await page.goto(`/vi/players/${topSlug}`);
    await expect(page.getByText('1.516 điểm ELO', { exact: false })).toBeVisible();
    await expect(page.locator('dl dt', { hasText: 'Điểm ELO' }).first()).toBeVisible();
  });

  test('fits a 390px phone without horizontal scroll and has no axe violations', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const { code, topName } = world.elo;
    await page.goto(`/vi/rankings/${code}`);
    await expect(page.locator('main')).toBeVisible();
    expect(await noSideScroll(page)).toBe(true);
    await page.locator('summary').filter({ hasText: topName }).click();
    expect(await noSideScroll(page)).toBe(true);
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect(results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) }))).toEqual([]);
  });
});
