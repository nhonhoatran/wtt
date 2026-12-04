// Phone score entry: quick mode (winner tap, loser points, memory, Enter, paste).
import { describe, it } from 'node:test';
import { expect } from './request-foundation-support.mjs';
import { cell, confirmResult, detailOf, drawer, fmt, game, noOverflow, open, refocus, shot, strictWrites, taps, type, typeGameInto, useHarness } from './phone-score-entry-support.mjs';

useHarness();

for (const width of [360, 390]) {
  describe(`quick score entry at ${width}px`, () => {
    it('quick mode follows the scores: a game changed in full mode shows its real winner', async () => {
      const { page, context } = await open(width, { detail: detailOf({ status: 'LIVE' }) });
      const toggle = page.getByRole('switch', { name: 'Nhập nhanh' });
      await toggle.click();
      await drawer(page).locator('.ant-segmented').first().getByText('An Nguyễn').click();
      await expect(cell(page, 0, 1)).toBeFocused();
      await type(page, '9');
      await toggle.click();
      await page.getByRole('textbox', { name: 'Ván 1: điểm An Nguyễn' }).fill('9');
      await page.getByRole('textbox', { name: 'Ván 1: điểm Bình Trần' }).fill('11');
      await toggle.click();
      await expect(drawer(page).locator('.ant-segmented').first().locator('.ant-segmented-item-selected')).toContainText('Bình Trần');
      await expect(cell(page, 0, 1)).toHaveValue('9');
      await context.close();
    });

    it('quick mode is remembered on this device, and Enter moves to the next game or submits', async () => {
      const { page, context } = await open(width, { detail: detailOf({ status: 'LIVE', format: fmt(3) }) });
      await page.getByRole('switch', { name: 'Nhập nhanh' }).click();
      await page.reload();
      await expect(page.getByRole('switch', { name: 'Nhập nhanh' })).toBeChecked();
      const winner = (index, name) => drawer(page).locator('.ant-segmented').nth(index).getByText(name).click();
      await winner(0, 'An Nguyễn');
      await expect(cell(page, 0, 1)).toBeFocused();
      await type(page, '9');
      await expect(drawer(page).getByText(/11.{1}9/)).toBeVisible();
      await page.keyboard.press('Enter');
      await expect.poll(() => page.evaluate(() => document.activeElement?.closest('.ant-segmented') === document.querySelectorAll('.ant-segmented')[1])).toBe(true);
      await winner(1, 'An Nguyễn');
      await expect(cell(page, 1, 1)).toBeFocused();
      await type(page, '7');
      await expect(cell(page, 1, 1)).toHaveValue('7');
      await expect(drawer(page).getByText(/11.{1}7/)).toBeVisible();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('dialog').filter({ hasText: 'Xác nhận kết quả?' })).toBeVisible();
      await expect(drawer(page).getByText(/11.{1}7/)).toBeVisible();
      await expect(cell(page, 1, 1)).toHaveAttribute('aria-invalid', 'false');
      await context.close();
    });

    it('11-5 inserted by a keyboard into the loser input or a cell is a whole game, not 115', async () => {
      const { page, context } = await open(width, { detail: detailOf({ status: 'LIVE' }) });
      // A cell in full mode (insertText fires a change event, like a phone keyboard's clipboard).
      await cell(page, 0, 0).focus();
      await page.keyboard.insertText('11-5');
      await expect(cell(page, 0, 0)).toHaveValue('11');
      await expect(cell(page, 0, 1)).toHaveValue('5');
      await page.getByRole('switch', { name: 'Nhập nhanh' }).click();
      await drawer(page).locator('.ant-segmented').nth(1).getByText('Bình Trần').click();
      await expect(cell(page, 1, 1)).toBeFocused();
      await page.keyboard.insertText('11-8');
      await expect(page.getByText('Ván 2: 11–8')).toBeVisible();
      await expect(cell(page, 1, 1)).toHaveValue('8');
      await context.close();
    });

    it('a pasted 11-5 fills both sides of the game', async () => {
      const { page, context } = await open(width, { detail: detailOf({ status: 'LIVE' }) });
      await cell(page, 0, 0).evaluate((el) => {
        const data = new DataTransfer();
        data.setData('text', '11-5');
        el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
      });
      await expect(cell(page, 0, 0)).toHaveValue('11');
      await expect(cell(page, 0, 1)).toHaveValue('5');
      await context.close();
    });

  });
}
