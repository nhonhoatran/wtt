// Umpire page after "Kết thúc trận" with the server setting on: +1 and "Sửa tỷ số ván" are off with a visible reason, "Hoàn tác" works,
// "Hủy kết thúc" reopens, and a finish made at the desk shows on the phone without a reload. The point API is the fake in umpire-point-support.mjs.
import { describe, it } from 'node:test';
import { expect } from './request-foundation-support.mjs';
import { useHarness } from './phone-score-entry-support.mjs';
import { fakeServer, openUmpire, pagePos } from './umpire-point-support.mjs';

useHarness();

const left = (page) => page.getByRole('button', { name: 'Cộng 1 điểm cho An Nguyễn' });
const right = (page) => page.getByRole('button', { name: 'Cộng 1 điểm cho Bình Trần' });
const undo = (page) => page.getByRole('button', { name: /Hoàn tác/ });
const edit = (page) => page.getByRole('button', { name: /Sửa tỷ số ván/ });
const unfinish = (page) => page.getByRole('button', { name: 'Hủy kết thúc' });
const WARNING = /Trận đã được báo kết thúc\. Bấm "Hủy kết thúc"/;
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

for (const width of [360, 390, 1440]) {
  describe(`umpire finish lock at ${width}px`, () => {
    it('finishing disables +1 and edit with a visible reason; undo works; Hủy kết thúc reopens', async () => {
      const server = fakeServer();
      server.s.lockAfterFinish = true;
      const { page, context, errors } = await openUmpire(server, width);
      await expect(left(page)).toBeVisible();
      await left(page).click();
      await expect.poll(() => server.lastSeq()).toBe(1);
      const before = await pagePos(page, left(page));
      await page.locator('button.ant-btn-block', { hasText: 'Kết thúc trận' }).click();
      await page.locator('.ant-popover button.ant-btn-primary').click();
      await expect(unfinish(page)).toBeVisible();
      await expect(page.getByText(WARNING)).toBeVisible();
      await expect(left(page)).toBeDisabled();
      await expect(right(page)).toBeDisabled();
      await expect(edit(page)).toBeDisabled();
      await expect(undo(page)).toBeEnabled();
      expect(await noOverflow(page)).toBe(true);
      expect(await pagePos(page, left(page))).toEqual(before);
      await undo(page).click();
      await expect.poll(() => server.state().current.score1).toBe(0);
      await unfinish(page).click();
      await expect(left(page)).toBeEnabled();
      await expect(page.getByText(WARNING)).toHaveCount(0);
      expect(errors).toEqual([]);
      await context.close();
    });

    it('a finish made at the desk shows on the phone after the next refresh (bar and block)', async () => {
      const server = fakeServer();
      server.s.lockAfterFinish = true;
      const { page, context } = await openUmpire(server, width);
      await expect(left(page)).toBeVisible();
      await expect(page.locator('button.ant-btn-block', { hasText: 'Kết thúc trận' })).toBeVisible();
      server.s.finishedAt = '2026-12-08T09:00:00.000Z';
      await expect(unfinish(page)).toBeVisible({ timeout: 20_000 });
      await expect(left(page)).toBeDisabled();
      await expect(page.getByText(WARNING)).toBeVisible();
      await context.close();
    });

    it('with the setting off the phone keeps taking points after Kết thúc trận', async () => {
      const server = fakeServer();
      server.s.lockAfterFinish = false;
      const { page, context } = await openUmpire(server, width);
      await expect(left(page)).toBeVisible();
      await page.locator('button.ant-btn-block', { hasText: 'Kết thúc trận' }).click();
      await page.locator('.ant-popover button.ant-btn-primary').click();
      await expect(unfinish(page)).toBeVisible();
      await expect(left(page)).toBeEnabled();
      await left(page).click();
      await expect.poll(() => server.lastSeq()).toBe(1);
      await expect(page.getByText(WARNING)).toHaveCount(0);
      await context.close();
    });
  });
}
