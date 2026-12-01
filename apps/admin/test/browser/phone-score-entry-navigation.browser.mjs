// Phone score entry: Back guard and the collapsed filters.
import { describe, it } from 'node:test';
import { expect } from './request-foundation-support.mjs';
import { cell, confirmResult, detailOf, drawer, fmt, game, harness, noOverflow, open, refocus, shot, strictWrites, taps, type, typeGameInto, useHarness } from './phone-score-entry-support.mjs';

useHarness();

for (const width of [360, 390]) {
  describe(`back guard and filters at ${width}px`, () => {
    it('Back while dirty asks first; cancel keeps the drawer, OK leaves', async () => {
      const { page, context } = await open(width, { detail: detailOf({ status: 'LIVE' }), url: '/results?event=e1' });
      // An in-app link pushes a history entry; going back and forth gives router POP navigations.
      await page.getByRole('link', { name: 'Trang chủ' }).first().click();
      await page.waitForURL(`${harness.origin}/`);
      await page.goBack();
      await page.waitForURL((url) => url.pathname === '/results');
      await page.getByRole('button', { name: /Nhập$/ }).first().click();
      await cell(page, 0, 0).fill('11');
      await page.goForward();
      const prompt = page.getByRole('dialog').filter({ hasText: 'Bỏ tỷ số đang nhập?' });
      await expect(prompt).toBeVisible();
      await prompt.getByRole('button', { name: 'Hủy' }).click();
      await expect(prompt).toHaveCount(0);
      await expect(cell(page, 0, 0)).toHaveValue('11');
      await page.goForward();
      await page.getByRole('dialog').filter({ hasText: 'Bỏ tỷ số đang nhập?' }).getByRole('button', { name: 'Bỏ và rời đi' }).click();
      await page.waitForURL(`${harness.origin}/`);
      await context.close();
    });

    it('filters collapse into a chip that opens a bottom sheet', async () => {
      const { page, context } = await open(width, { url: '/results?event=e1' });
      const chip = page.getByRole('button', { name: /Bộ lọc/ });
      await expect(chip).toBeVisible();
      await expect(page.getByRole('combobox', { name: 'Trạng thái' })).toHaveCount(0);
      await chip.click();
      await expect(page.getByRole('combobox', { name: 'Trạng thái' })).toBeVisible();
      await expect(page.getByRole('combobox', { name: 'Nội dung' })).toBeVisible();
      await page.waitForTimeout(500);
      await shot(page, `${width}-filters-sheet`);
      await context.close();
    });
  });
}
