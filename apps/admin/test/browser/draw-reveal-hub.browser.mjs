// Draw panel button of the visual draw reveal (V5a): switch off, switch on, disabled with no balls. Real hub route; mocked HTTP.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect, useHarness } from './request-foundation-support.mjs';
import { open as openApp, REVEAL_G, REVEAL_M } from './draw-reveal-support.mjs';

const harness = useHarness();
const open = (path, options) => openApp(harness, path, options);

test('B1 switch off: no button in the draw panel, the direct URL says the screen is off', { timeout: 90_000 }, async () => {
  const { page, state } = await open('/events/e1/draws', { revealScreen: false });
  try {
    await expect(page.getByRole('heading', { name: 'Vòng bảng' })).toBeVisible();
    await expect(page.getByText('Bốc thăm trực quan')).toHaveCount(0);
    await page.goto(`${harness.origin}${REVEAL_G}`);
    await expect(page.getByText('Màn hình bốc thăm trực quan đang tắt')).toBeVisible();
    assert.equal(state.writes, 0);
    assert.deepEqual(state.errors, []);
  } finally {
    await page.close();
  }
});

test('B2 switch on: new-tab button for draft and published draws, disabled with a tooltip on a draw with no balls', { timeout: 90_000 }, async () => {
  const { page, state } = await open('/events/e1/draws');
  try {
    const groupLink = page.locator('section[data-draw-kind="GROUP"] a', { hasText: 'Bốc thăm trực quan' });
    await expect(groupLink).toHaveAttribute('target', '_blank');
    await expect(groupLink).toHaveAttribute('href', REVEAL_G);
    const empty = page.locator('section[data-draw-kind="MAIN"] button', { hasText: 'Bốc thăm trực quan' });
    await expect(empty).toBeDisabled();
    await empty.locator('xpath=..').hover();
    await expect(page.getByText('Nhánh này chưa có VĐV để bốc')).toBeVisible();
    await page.goto(`${harness.origin}/events/e1/draws?subEvent=s2`);
    await expect(page.locator('section[data-draw-kind="MAIN"] a', { hasText: 'Bốc thăm trực quan' })).toHaveAttribute('href', REVEAL_M);
    assert.deepEqual(state.errors, []);
  } finally {
    await page.close();
  }
});

