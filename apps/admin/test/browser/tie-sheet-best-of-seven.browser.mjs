// A printed tie sheet of a best-of-7 format (9 game columns in the grid) must fit its half page like the best-of-5 one:
// the sheet clips what does not fit (fixed height, overflow hidden), so any overflow here is lost ink on paper.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { useHarness } from './phone-score-entry-support.mjs';
import { expect } from './request-foundation-support.mjs';
import { openTie } from './tie-score-entry-support.mjs';

useHarness();
const PRINT = '/events/e1/print/match-sheets?sessionId=ss1';

/** Overflow of the tie sheet and of its grid: the section itself, the table inside the content box, every header text inside its cell. */
const overflowOf = (tie) =>
  tie.evaluate((section) => {
    const table = section.querySelector('table');
    const box = section.getBoundingClientRect();
    const style = getComputedStyle(section);
    const clipped = [...table.querySelectorAll('thead th')].filter((th) => th.scrollWidth > th.clientWidth).map((th) => th.textContent);
    return {
      horizontal: section.scrollWidth > section.clientWidth,
      vertical: section.scrollHeight > section.clientHeight,
      tableOutside: table.getBoundingClientRect().right > box.right - parseFloat(style.paddingRight) + 0.5,
      clipped,
    };
  });

for (const media of ['screen', 'print']) {
  test(`a best-of-7 tie sheet fits its half page (${media}), headed Ván 1 to Ván 7; best-of-5 keeps five game columns`, { timeout: 60_000 }, async () => {
    const seven = await openTie(1280, { url: PRINT, bestOf: 7 });
    try {
      await seven.page.emulateMedia({ media });
      const tie = seven.page.locator('section').filter({ hasText: 'Trận #7' });
      for (const number of [1, 7]) await expect(tie.getByRole('columnheader', { name: `Ván ${number}`, exact: true })).toBeVisible();
      await expect(tie.getByRole('columnheader', { name: /^Ván \d$/ })).toHaveCount(7);
      await expect(tie.getByRole('columnheader', { name: 'Ván 8', exact: true })).toHaveCount(0);
      assert.deepEqual(await overflowOf(tie), { horizontal: false, vertical: false, tableOutside: false, clipped: [] });
      assert.deepEqual(seven.server.errors, []);
    } finally {
      await seven.context.close();
    }
    const five = await openTie(1280, { url: PRINT });
    try {
      await five.page.emulateMedia({ media });
      const tie = five.page.locator('section').filter({ hasText: 'Trận #7' });
      await expect(tie.getByRole('columnheader', { name: /^Ván \d$/ })).toHaveCount(5);
      await expect(tie.getByRole('columnheader', { name: 'Ván 6', exact: true })).toHaveCount(0);
      assert.deepEqual(await overflowOf(tie), { horizontal: false, vertical: false, tableOutside: false, clipped: [] });
    } finally {
      await five.context.close();
    }
  });
}
