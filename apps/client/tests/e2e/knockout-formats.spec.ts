import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { withContentAdmin } from './support/content-admin';
import { expect, test } from './support/content-fixture';
import { createKnockoutWorld, refreshKnockoutPages, type KnockoutWorld } from './support/knockout-formats-world';

const TABLE = 'section[aria-labelledby="best-placed"]';
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
}

test('best-placed table and third-place match follow the draw from the first group result to the champion', async ({ page, request, cms }, testInfo) => {
  test.setTimeout(300_000);
  const phone = testInfo.project.name === 'mobile';
  await withContentAdmin(cms, request, async (cookie) => {
    const world: KnockoutWorld = await createKnockoutWorld(cms, cookie);
    try {
      const groups = `/vi/events/${world.slug}/groups/${world.code}`;
      const bracket = `/vi/events/${world.slug}/draws/${world.code}`;
      const refresh = () => refreshKnockoutPages(world.slug, world.code);
      const third = page.locator('[data-third-place]');

      await test.step('no table before any group has a result', async () => {
        await refresh();
        await page.goto(groups);
        await expect(page.getByRole('heading', { level: 3, name: 'Bảng A' })).toBeVisible();
        await expect(page.locator(TABLE)).toHaveCount(0);
      });

      const matches = await world.groupMatches();
      const firstOfEach = [...new Map(matches.map((m) => [m.group, m])).values()];
      for (const m of firstOfEach) await world.win(m.id, m.lowerSlotSide);

      await test.step('provisional table: note, group column, no qualifier marks', async () => {
        await refresh();
        await page.goto(groups);
        const table = page.locator(TABLE);
        await expect(table.getByRole('heading', { level: 3, name: 'Nhì bảng tốt nhất' })).toBeVisible();
        await expect(table.getByText('Xếp hạng chốt khi tất cả các bảng đấu xong.')).toBeVisible();
        if (!phone) await expect(table.getByRole('columnheader', { name: 'Bảng' })).toBeVisible();
        await expect(table.getByRole('table', { name: 'Nhì bảng tốt nhất' })).toBeVisible();
        await expect(table).not.toContainText('Đi tiếp');
        await expectNoAxeViolations(page);
      });

      for (const m of matches.filter((x) => !firstOfEach.includes(x))) await world.win(m.id, m.lowerSlotSide);

      await test.step('final table: marks the qualifier, explains the draw of lots, keeps one legend', async () => {
        await refresh();
        await page.goto(groups);
        const table = page.locator(TABLE);
        await expect(table.getByText('Xếp hạng chốt khi tất cả các bảng đấu xong.')).toHaveCount(0);
        await expect(table.getByText('Bằng chỉ số, xếp bằng bốc thăm.')).toBeVisible();
        await expect(table.locator('tbody tr')).toHaveCount(3);
        await expect(table.locator('tbody tr', { hasText: 'Đi tiếp' })).toHaveCount(1);
        if (phone) {
          // Points stay in view: the group letter moves under the name and the Bảng column is hidden.
          await expect(table.getByRole('columnheader', { name: 'Bảng' })).toBeHidden();
          await expect(table.getByRole('columnheader', { name: 'Điểm' })).toBeVisible();
          expect(await table.locator('table').evaluate((el) => el.parentElement!.scrollWidth <= el.parentElement!.clientWidth)).toBe(true);
          await expect(table.locator('tbody tr').first()).toContainText(/Bảng [A-C]/);
          await table.screenshot({ path: process.env.P27E_SHOT_DIR ? `${process.env.P27E_SHOT_DIR}/groups-final-vi-390-table.png` : undefined });
        }
        await page.goto(groups.replace('/vi/', '/en/'));
        await expect(page.getByRole('heading', { level: 3, name: 'Best runners-up' })).toBeVisible();
        await expect(page.locator(TABLE).getByText('Equal on every figure, ranked by lot.')).toBeVisible();
      });

      await test.step('bracket before the semifinals: third-place match waits for the two losers', async () => {
        await world.place();
        await refresh();
        await page.goto(phone ? `${bracket}?round=3` : bracket);
        await expect(third).toBeVisible();
        await expect(third.getByRole('heading', { name: 'Tranh hạng Ba' })).toBeAttached();
        await expect(third.getByText(/^Thua trận #\d+$/)).toHaveCount(2);
        if (phone) {
          await expect(page.getByRole('link', { name: 'Tranh hạng Ba' })).toHaveAttribute('aria-current', 'true');
        } else {
          const final = await page.getByRole('heading', { level: 3, name: 'Chung kết' }).boundingBox();
          const box = await third.boundingBox();
          expect(box!.y).toBeGreaterThan(final!.y);
          expect(Math.abs(box!.x - final!.x)).toBeLessThan(2);
        }
        await expectNoAxeViolations(page);
      });

      const [sf1, sf2] = await world.knockout('SF');
      await world.win(sf1!.id, 1);
      await world.win(sf2!.id, 2);
      const [finalMatch] = await world.knockout('F');
      const [thirdMatch] = await world.knockout('3P');

      await test.step('both semifinal losers fill the third-place match; the final stays the final', async () => {
        await refresh();
        await page.goto(phone ? `${bracket}?round=3` : bracket);
        await expect(third.getByText(/^Thua trận #\d+$/)).toHaveCount(0);
        await expect(third.locator('[data-match-number]')).toHaveCount(1);
        for (const entryId of [sf1!.side2EntryId!, sf2!.side1EntryId!]) {
          const loser = await cms.db.entry.findUniqueOrThrow({ where: { id: entryId }, include: { competitor: true } });
          await expect(third).toContainText(loser.competitor.displayName);
        }
        await expect(page.locator('[data-champion]')).toContainText('Chưa xác định');
        await page.goto(`/vi/events/${world.slug}/matches/${thirdMatch!.matchNo}`);
        await expect(page.getByText('Tranh hạng Ba').first()).toBeVisible();
      });

      await world.win(thirdMatch!.id, 1);
      await world.win(finalMatch!.id, 1);
      const final = (await world.knockout('F'))[0]!;
      const winner = await cms.db.entry.findUniqueOrThrow({ where: { id: final.side1EntryId! }, include: { competitor: true } });

      await test.step('champion is the final winner, not the third-place winner', async () => {
        await refresh();
        await page.goto(phone ? `${bracket}?round=${3}` : bracket);
        if (phone) await page.getByRole('link', { name: 'Chung kết' }).click();
        await expect(page.locator('[data-champion]')).toContainText(winner.competitor.displayName);
      });
    } finally {
      await world.cleanup();
    }
  });
});
