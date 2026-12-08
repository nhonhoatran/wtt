// Visual draw reveal page (V5a): keys, step in URL, BYE labels, stale guard, reduced motion, projector sizes. Real routes; mocked HTTP.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect, useHarness } from './request-foundation-support.mjs';
import { open as openApp, placed, groupPlan, bracketPlan, REVEAL_G, REVEAL_M } from './draw-reveal-support.mjs';

const harness = useHarness();
const open = (path, options) => openApp(harness, path, options);

test('B3 B4 keys place the balls in plan order; Lùi takes the last back; "Hiện hết nhóm này" ends the pot', { timeout: 90_000 }, async () => {
  const plan = groupPlan();
  const { page, state } = await open(REVEAL_G);
  try {
    await expect(page.getByText('Lượt 0/16')).toBeVisible();
    await expect(placed(page)).toHaveCount(0);
    for (let i = 0; i < 5; i++) await page.keyboard.press('Space');
    await expect(page.getByText('Lượt 5/16')).toBeVisible();
    await expect(placed(page)).toHaveCount(5);
    for (const ball of plan.steps.slice(0, 5)) {
      const key = `g:${ball.target.group}:${ball.target.row}`;
      await expect(page.locator(`[data-slot="${key}"]`)).toContainText(ball.name);
    }
    await page.keyboard.press('ArrowLeft');
    await expect(placed(page)).toHaveCount(4);
    await page.getByRole('button', { name: 'Hiện hết nhóm này' }).click();
    await expect(page.getByText('Lượt 8/16')).toBeVisible();
    assert.equal(state.writes, 0);
    assert.deepEqual(state.errors, []);
  } finally {
    await page.close();
  }
});

test('B5 a reload with ?step=7 restores seven placed names', { timeout: 90_000 }, async () => {
  const { page } = await open(`${REVEAL_G}?step=7`);
  try {
    await expect(page.getByText('Lượt 7/16')).toBeVisible();
    await expect(placed(page)).toHaveCount(7);
    await page.keyboard.press('PageDown');
    await expect(page).toHaveURL(/step=8/);
    await page.reload();
    await expect(placed(page)).toHaveCount(8);
  } finally {
    await page.close();
  }
});

test('B6 knockout of 16 with 3 BYE: BYE slots labelled from step 0, final board matches the stored positions', { timeout: 90_000 }, async () => {
  const plan = bracketPlan();
  const { page } = await open(REVEAL_M);
  try {
    await expect(page.getByText('Lượt 0/13')).toBeVisible();
    for (const position of [2, 7, 10]) await expect(page.locator(`[data-slot="s:1:${position}"]`)).toContainText('BYE');
    await page.keyboard.press('Space');
    await expect(page.getByRole('heading', { name: 'Hạt giống số 2' })).toBeVisible();
    await page.getByRole('button', { name: 'Hiện hết nhóm này' }).click();
    for (let i = 0; i < 13; i++) await page.keyboard.press('Space');
    await expect(page.getByText('Lượt 13/13')).toBeVisible();
    for (const ball of plan.steps) await expect(page.locator(`[data-slot="s:1:${ball.target.position}"]`)).toContainText(ball.name);
    await expect(page.getByText('Đã công bố xong 13 VĐV')).toBeVisible();
  } finally {
    await page.close();
  }
});

for (const small of [false, true]) {
  test(`B7 a changed draw${small ? ' with fewer players' : ''} shows the warning and "Tải lại" starts again from step 0 after key presses`, { timeout: 90_000 }, async () => {
    const { page, state } = await open(`${REVEAL_M}?step=4`);
    try {
      await expect(placed(page)).toHaveCount(4);
      for (let i = 0; i < 3; i++) await page.keyboard.press('PageDown');
      await expect(placed(page)).toHaveCount(7);
      state.mainVersion = 2;
      state.mainShift = true;
      state.mainSmall = small;
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
      await expect(page.getByText('Kết quả bốc thăm đã thay đổi (bốc lại hoặc đổi chỗ). Tải lại để công bố từ đầu.')).toBeVisible();
      await expect(placed(page)).toHaveCount(7);
      await page.getByRole('button', { name: 'Tải lại' }).click();
      await expect(page.getByText(small ? 'Lượt 0/6' : 'Lượt 0/13')).toBeVisible();
      await expect(placed(page)).toHaveCount(0);
      await expect(page.getByText('Kết quả bốc thăm đã thay đổi')).toHaveCount(0);
      await expect(page).not.toHaveURL(/step=/);
    } finally {
      await page.close();
    }
  });
}

test('B8 reduced motion: no reveal animation keeps running after a step', { timeout: 90_000 }, async () => {
  const { page } = await open(REVEAL_G, { reducedMotion: 'reduce' });
  try {
    await expect(page.getByText('Lượt 0/16')).toBeVisible();
    await page.keyboard.press('Space');
    await expect(placed(page)).toHaveCount(1);
    const running = await page.evaluate(() => document.getAnimations().filter((a) => 'animationName' in a && ['ball-in', 'landed'].includes(a.animationName)).length);
    assert.equal(running, 0);
  } finally {
    await page.close();
  }
});

for (const [width, height] of [[1920, 1080], [1366, 768]]) {
  test(`B9 ${width}x${height}: no horizontal scroll, readable type, no page errors`, { timeout: 90_000 }, async () => {
    const { page, state } = await open(`${REVEAL_G}?step=3`, { viewport: { width, height } });
    try {
      await expect(placed(page)).toHaveCount(3);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true);
      const sizes = await page.evaluate(() => ({
        ball: parseFloat(getComputedStyle(document.querySelector('[data-testid="current-ball"] span')).fontSize),
        board: parseFloat(getComputedStyle(document.querySelector('[data-slot] strong')).fontSize),
      }));
      if (width === 1920) assert.ok(sizes.ball >= 56, `ball name ${sizes.ball}px`);
      assert.ok(sizes.board >= 20, `board name ${sizes.board}px`);
      await page.screenshot({ path: `test-results/draw-reveal-${width}x${height}.png` });
      assert.deepEqual(state.errors, []);
    } finally {
      await page.close();
    }
  });
}
