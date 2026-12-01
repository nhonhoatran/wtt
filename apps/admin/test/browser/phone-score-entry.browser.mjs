// Phone score entry: layout, focus, auto-advance, taps, and the grid kept on wide screens.
import { describe, it } from 'node:test';
import { expect } from './request-foundation-support.mjs';
import { cell, confirmResult, detailOf, drawer, fmt, game, noOverflow, open, refocus, shot, strictWrites, taps, type, typeGameInto, useHarness } from './phone-score-entry-support.mjs';

useHarness();

for (const width of [360, 390]) {
  describe(`phone score entry at ${width}px`, () => {
    it('one row per game and no sideways scroll for a best of 7', async () => {
      const { page, context, server } = await open(width, { detail: detailOf({ status: 'LIVE', format: fmt(7) }) });
      await expect(cell(page, 6, 1)).toBeVisible();
      for (let index = 0; index < 7; index += 1) {
        const [a, b] = await Promise.all([cell(page, index, 0).boundingBox(), cell(page, index, 1).boundingBox()]);
        expect(Math.abs(a.y - b.y)).toBeLessThan(2);
        expect(a.height).toBeGreaterThanOrEqual(38);
      }
      expect(await noOverflow(page)).toBe(true);
      await expect(cell(page, 0, 0)).toHaveAttribute('inputmode', 'numeric');
      await expect(cell(page, 0, 0)).toHaveAttribute('enterkeyhint', 'next');
      await shot(page, `${width}-bo7-rows`);
      expect(server.errors).toEqual([]);
      await context.close();
    });

    it('no focus on open while SCHEDULED, focus on the first cell while LIVE', async () => {
      const scheduled = await open(width);
      await expect(cell(scheduled.page, 0, 0)).toBeVisible();
      await scheduled.page.waitForTimeout(400);
      await expect(cell(scheduled.page, 0, 0)).not.toBeFocused();
      await scheduled.context.close();
      const live = await open(width, { detail: detailOf({ status: 'LIVE' }) });
      await expect(cell(live.page, 0, 0)).toBeFocused();
      await live.context.close();
    });

    it('typing 11 moves on to the other side, a lone 1 waits', async () => {
      const { page, context } = await open(width, { detail: detailOf({ status: 'LIVE' }) });
      await expect(cell(page, 0, 0)).toBeFocused();
      await type(page, '1');
      await expect(cell(page, 0, 0)).toBeFocused();
      await type(page, '1');
      await expect(cell(page, 0, 1)).toBeFocused();
      await type(page, '5');
      await expect(cell(page, 1, 0)).toBeFocused();
      await context.close();
    });

    it('full entry of a 3-1 win takes at most 9 taps, quick entry at most 7', async () => {
      const full = await open(width, { detail: detailOf({ status: 'LIVE' }) });
      await cell(full.page, 0, 0).click();
      // Wait for each cell to take focus before typing into it: auto-advance moves focus after the render, a person never outruns it.
      for (const [index, value] of ['11', '5', '8', '11', '11', '6', '11', '9'].entries()) {
        await expect(cell(full.page, Math.floor(index / 2), index % 2)).toBeFocused();
        await type(full.page, value);
      }
      // Each finished game was saved on the way (P11); the last save may carry the deciding game too.
      await expect.poll(() => full.server.detail.games.length).toBeGreaterThanOrEqual(3);
      await expect(full.page.getByText('Người thắng: An Nguyễn')).toBeVisible();
      await confirmResult(full.page);
      await expect.poll(() => full.server.detail.status).toBe('OFFICIAL');
      const fullTaps = await taps(full.page);
      expect(fullTaps).toBeLessThanOrEqual(9);
      await full.context.close();

      const quick = await open(width, { detail: detailOf({ status: 'LIVE' }) });
      await quick.page.getByRole('switch', { name: 'Nhập nhanh' }).click();
      const winners = ['An Nguyễn', 'Bình Trần', 'An Nguyễn', 'An Nguyễn'];
      const losers = ['9', '4', '6', '10'];
      for (const [index, winner] of winners.entries()) {
        await quick.page.locator('.ant-segmented').nth(index).getByText(winner).click();
        await expect(cell(quick.page, index, 1)).toBeFocused();
        await type(quick.page, losers[index]);
      }
      await shot(quick.page, `${width}-quick-entry`);
      await expect.poll(() => quick.server.detail.games.length).toBeGreaterThanOrEqual(3);
      await confirmResult(quick.page);
      await expect.poll(() => quick.server.detail.status).toBe('OFFICIAL');
      expect(quick.server.detail.games.map((g) => [g.score1, g.score2])).toEqual([[11, 9], [4, 11], [11, 6], [12, 10]]);
      const quickTaps = await taps(quick.page);
      expect(quickTaps).toBeLessThanOrEqual(7);
      await quick.context.close();
    });

    it('quick mode fills 11-9 and full entry keeps the values', async () => {
      const { page, context } = await open(width, { detail: detailOf({ status: 'LIVE' }) });
      await page.getByRole('switch', { name: 'Nhập nhanh' }).click();
      await expect(cell(page, 0, 1)).toBeDisabled();
      await drawer(page).locator('.ant-segmented').first().getByText('An Nguyễn').click();
      await type(page, '9');
      await page.getByRole('switch', { name: 'Nhập nhanh' }).click();
      await expect(page.getByRole('textbox', { name: 'Ván 1: điểm An Nguyễn' })).toHaveValue('11');
      await expect(page.getByRole('textbox', { name: 'Ván 1: điểm Bình Trần' })).toHaveValue('9');
      await context.close();
    });

  });
}

describe('wide screens keep the grid', () => {
  it('1440px: the column grid, no quick switch, filters inline', async () => {
    const { page, context } = await open(1440, { detail: detailOf({ status: 'LIVE' }), url: '/results?event=e1&match=m1' });
    await expect(page.getByText('Ván thắng')).toBeVisible();
    await expect(page.getByRole('switch', { name: 'Nhập nhanh' })).toHaveCount(0);
    await expect(page.getByRole('combobox', { name: 'Trạng thái' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Bộ lọc/ })).toHaveCount(0);
    await shot(page, '1440-grid');
    await context.close();
  });
});

for (const width of [390, 1440]) {
  describe(`a match not yet started at ${width}px`, () => {
    it('the first save starting it does not pull focus back to game 1, and game 1 stays as typed', async () => {
      // The save is held so it lands while the next game is being typed.
      const slowSave = async (action, body, server) => {
        if (action === 'save-progress') await new Promise((resolve) => setTimeout(resolve, 300));
        return strictWrites()(action, body, server);
      };
      const { page, context, server } = await open(width, { write: slowSave });
      await expect(cell(page, 0, 0)).toBeVisible();
      await expect(cell(page, 0, 0)).not.toBeFocused();
      if (width < 576) {
        await cell(page, 0, 0).click();
        await typeGameInto(page, 0, '11', '5');
      } else {
        await cell(page, 0, 0).fill('11');
        await cell(page, 0, 1).fill('5');
        await cell(page, 1, 0).click();
      }
      await expect(cell(page, 1, 0)).toBeFocused();
      await expect.poll(() => server.detail.status).toBe('LIVE');
      // Past the 80 ms the old focus rule waited before jumping back.
      await page.waitForTimeout(250);
      await expect(cell(page, 1, 0)).toBeFocused();
      if (width < 576) {
        await typeGameInto(page, 1, '11', '7');
      } else {
        await type(page, '11');
        await page.keyboard.press('Tab');
        await type(page, '7');
      }
      await cell(page, 2, 0).click();
      await expect.poll(() => server.detail.games.length).toBe(2);
      expect(server.detail.games.map((g) => [g.score1, g.score2])).toEqual([[11, 5], [11, 7]]);
      await expect(cell(page, 0, 0)).toHaveValue('11');
      await expect(cell(page, 0, 1)).toHaveValue('5');
      await context.close();
    });
  });
}
