// The umpire phone page must fit a 360x640 screen without a vertical scroll in every state, keep 48px targets and keep the two
// columns the biggest targets; 390x844 keeps the 40% columns. The point API is the fake in umpire-point-support.mjs.
import { describe, it } from 'node:test';
import { expect } from './request-foundation-support.mjs';
import { useHarness } from './phone-score-entry-support.mjs';
import { fakeServer, openUmpire, pagePos, setNetwork } from './umpire-point-support.mjs';

useHarness();

const left = (page) => page.getByRole('button', { name: 'Cộng 1 điểm cho An Nguyễn' });
const right = (page) => page.getByRole('button', { name: 'Cộng 1 điểm cho Bình Trần' });
const finishBtn = (page) => page.locator('button.ant-btn-block', { hasText: 'Kết thúc trận' });
const metrics = (page) => page.evaluate(() => ({ scrollHeight: document.documentElement.scrollHeight, innerHeight: window.innerHeight }));

/** No vertical scroll, and every button on the page is at least 48px tall (the antd alert's own close glyph is the one existing exception). */
async function expectFits(page, label) {
  const m = await metrics(page);
  expect(m.scrollHeight, `${label}: scrollHeight ${m.scrollHeight} > innerHeight ${m.innerHeight}`).toBeLessThanOrEqual(m.innerHeight);
  const small = await page.evaluate(() => [...document.querySelectorAll('button:not(.ant-alert-close-icon)')].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 47.5).map((b) => `${b.textContent}:${b.getBoundingClientRect().height}`));
  expect(small, `${label}: buttons under 48px`).toEqual([]);
  const side = (await left(page).boundingBox()).height;
  for (const b of await page.locator('button:visible').all()) {
    if (b !== undefined && (await b.boundingBox()).height > side + 0.5) throw new Error(`${label}: a button is taller than the column (${side})`);
  }
}

describe('umpire phone page fits 360x640 in every state', () => {
  it('normal, offline with held alert, finished block, decided banner', async () => {
    const server = fakeServer();
    server.s.lockAfterFinish = true;
    const { page, context } = await openUmpire(server, 360);
    await expect(left(page)).toBeVisible();
    await expectFits(page, 'normal');
    const normal = await pagePos(page, left(page));

    await setNetwork(context, server, false);
    await left(page).click();
    await expect(page.locator('p', { hasText: 'Mất mạng: đã giữ 1 điểm trên máy' })).toBeVisible();
    await expectFits(page, 'offline held');
    expect(await pagePos(page, left(page))).toEqual(normal);
    await setNetwork(context, server, true);
    await expect.poll(() => server.lastSeq()).toBe(1);

    await finishBtn(page).click();
    await page.locator('.ant-popover button.ant-btn-primary').click();
    await expect(page.getByRole('button', { name: 'Hủy kết thúc' })).toBeVisible();
    await expect(page.getByText(/Trận đã được báo kết thúc\. Bấm "Hủy kết thúc"/)).toBeVisible();
    await expectFits(page, 'finished block');
    expect(await pagePos(page, left(page))).toEqual(normal);
    await page.getByRole('button', { name: 'Hủy kết thúc' }).click();
    await expect(left(page)).toBeEnabled();

    for (let i = 0; i < 21; i += 1) await left(page).click();
    await expect(page.getByText('Trận đã đủ ván thắng')).toBeVisible();
    await expectFits(page, 'decided banner');
    expect((await left(page).boundingBox()).height).toBeGreaterThanOrEqual(2 * 48);

    // A message arriving under the banner (Chốt kết quả refused) floats over the columns: no scroll, "Hoàn tác" stays put.
    const undo = page.getByRole('button', { name: /Hoàn tác/ });
    const undoBefore = await pagePos(page, undo);
    await page.route('**/api/v1/admin/matches/m1/confirm', (route) => route.fulfill({ status: 422, json: { error: { code: 'SCORE_INVALID', message: 'Kết quả không hợp lệ' } } }));
    await page.getByRole('button', { name: 'Chốt kết quả' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Chốt kết quả' }).click();
    await expect(page.getByRole('alert').first()).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expectFits(page, 'decided banner + refused confirm');
    expect(await pagePos(page, undo)).toEqual(undoBefore);
    await context.close();
  });

  it('390x844 keeps the 40% columns', async () => {
    const { page, context } = await openUmpire(fakeServer(), 390);
    await expect(left(page)).toBeVisible();
    expect((await left(page).boundingBox()).height).toBeGreaterThanOrEqual(0.4 * 844 - 1);
    expect((await right(page).boundingBox()).height).toBeGreaterThanOrEqual(0.4 * 844 - 1);
    await context.close();
  });
});
