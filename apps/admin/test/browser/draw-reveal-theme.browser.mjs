// Draw reveal stage theme and logo (phase 08 lane G): light default, Sáng/Tối button + key T + ?theme=, contrast, logo with fallback.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect, useHarness } from './request-foundation-support.mjs';
import { open as openApp, placed, REVEAL_G, REVEAL_M } from './draw-reveal-support.mjs';

const harness = useHarness();
const open = (path, options) => openApp(harness, path, options);
const OPTIONS = { theme: 'light', showLogo: true, logo: null, logoStyle: 'WORDMARK' };
// 1x1 transparent PNG: a real, loadable image for the logo case.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

/** A real PNG of the given size, drawn in the page, so the logo renders at its natural proportions. */
const realPng = async (page, width, height) => Buffer.from(await page.evaluate(([w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#c00'; g.fillRect(0, 0, w, h); return c.toDataURL('image/png').split(',')[1]; }, [width, height]), 'base64');
const themeOf = (page) => page.locator('[data-theme]').first().getAttribute('data-theme');
const rgb = (css) => css.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);
const lum = ([r, g, b]) => [r, g, b].map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((acc, v, i) => acc + v * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => { const [hi, lo] = [lum(rgb(a)), lum(rgb(b))].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };

test('G1 no revealOptions (older API) and the light default: light stage, wordmark logo not shown without the field', { timeout: 90_000 }, async () => {
  const { page } = await open(REVEAL_G);
  try {
    await expect(page.getByText('Lượt 0/16')).toBeVisible();
    assert.equal(await themeOf(page), 'light');
    await expect(page.getByTestId('reveal-logo')).toHaveCount(0);
  } finally { await page.close(); }
});

test('G2 saved dark theme opens dark; button and key T flip only this screen and mirror ?theme=; step state stays', { timeout: 90_000 }, async () => {
  const { page, state } = await open(REVEAL_G, { revealOptions: { ...OPTIONS, theme: 'dark' } });
  try {
    await expect(page.getByText('Lượt 0/16')).toBeVisible();
    assert.equal(await themeOf(page), 'dark');
    for (let i = 0; i < 3; i++) await page.keyboard.press('Space');
    await expect(placed(page)).toHaveCount(3);
    await page.keyboard.press('t');
    await expect.poll(() => themeOf(page)).toBe('light');
    await expect(page).toHaveURL(/theme=light/);
    await expect(page).toHaveURL(/step=3/);
    await page.getByRole('radiogroup', { name: /Giao diện/ }).getByText('Tối', { exact: true }).click();
    await expect.poll(() => themeOf(page)).toBe('dark');
    await expect(page).toHaveURL(/theme=dark/);
    await page.keyboard.press('T');
    await expect.poll(() => themeOf(page)).toBe('light');
    // A held T repeats keydown: it must flip once, not strobe.
    await page.keyboard.down('t');
    for (let i = 0; i < 4; i++) await page.keyboard.down('t');
    await page.keyboard.up('t');
    await expect.poll(() => themeOf(page)).toBe('dark');
    await page.waitForTimeout(300);
    assert.equal(await themeOf(page), 'dark');
    await page.keyboard.press('t');
    await expect.poll(() => themeOf(page)).toBe('light');
    await page.keyboard.press('Space');
    await expect(placed(page)).toHaveCount(4);
    await page.reload();
    await expect(placed(page)).toHaveCount(4);
    assert.equal(await themeOf(page), 'light');
    assert.equal(state.writes, 0, 'toggle never writes the setting');
  } finally { await page.close(); }
});

test('G3 ?theme=dark wins over a light setting; junk value is ignored', { timeout: 90_000 }, async () => {
  const dark = await open(`${REVEAL_M}?theme=dark`, { revealOptions: OPTIONS });
  try {
    await expect(dark.page.getByText('Lượt 0/13')).toBeVisible();
    assert.equal(await themeOf(dark.page), 'dark');
    for (const position of [2, 7, 10]) await expect(dark.page.locator(`[data-slot="s:1:${position}"]`)).toContainText('BYE');
  } finally { await dark.page.close(); }
  const junk = await open(`${REVEAL_M}?theme=purple`, { revealOptions: OPTIONS });
  try {
    await expect(junk.page.getByText('Lượt 0/13')).toBeVisible();
    assert.equal(await themeOf(junk.page), 'light');
  } finally { await junk.page.close(); }
});

test('G4 dark stage: name chip, heading, pot label and BYE / empty states pass AA and stay distinguishable', { timeout: 90_000 }, async () => {
  const { page } = await open(`${REVEAL_M}?theme=dark&step=2`, { revealOptions: OPTIONS });
  try {
    await expect(placed(page)).toHaveCount(2);
    const read = (selector, prop = 'color') => page.locator(selector).first().evaluate((el, key) => getComputedStyle(el)[key], prop);
    const pageBg = await read('[data-theme]', 'backgroundColor');
    const cardBg = await read('section:has([data-slot])', 'backgroundColor');
    // Measured right after the step, so the 600 ms landing flash is covered too.
    const chipBg = await read('[data-slot][data-new]', 'backgroundColor');
    for (const [label, color, bg] of [
      ['name chip', await read('[data-slot] strong'), cardBg],
      ['new-name chip', await read('[data-slot][data-new] strong'), chipBg],
      ['pot heading', await read('h2'), cardBg],
      ['title', await read('h1'), pageBg],
      ['BYE label', await read('[data-slot="s:1:2"] span:last-child'), cardBg],
    ]) assert.ok(ratio(color, bg) >= 4.5, `${label} ${color} on ${bg} = ${ratio(color, bg).toFixed(2)}`);
    const bye = await read('[data-slot="s:1:2"] span:last-child');
    const name = await read('[data-slot] strong');
    assert.notEqual(bye, name, 'BYE is dimmer than a placed name');
    assert.equal(await page.locator('[data-slot="s:1:2"] span:last-child').evaluate((el) => getComputedStyle(el).fontStyle), 'italic');
    const empty = await read('[data-slot="s:1:3"] span:last-child, [data-slot="s:1:4"] span:last-child');
    assert.notEqual(empty, bye, 'empty seat differs from a fixed seat');
    // Keyboard focus must be visible on the stage: outline >= 3:1 against the page (WCAG 1.4.11).
    for (const name of ['Tiếp', 'Hiện hết nhóm này']) {
      await page.getByRole('button', { name }).focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      const ring = await page.getByRole('button', { name }).evaluate((el) => { const css = getComputedStyle(el); return { color: css.outlineColor, width: parseFloat(css.outlineWidth), style: css.outlineStyle }; });
      assert.ok(ring.style !== 'none' && ring.width >= 2, `${name} outline ${JSON.stringify(ring)}`);
      assert.ok(ratio(ring.color, pageBg) >= 3, `${name} focus ring ${ring.color} on ${pageBg} = ${ratio(ring.color, pageBg).toFixed(2)}`);
    }
  } finally { await page.close(); }
});

test('G5 logo: uploaded image, wordmark fallback, text style, hidden by showLogo=false, broken image falls back', { timeout: 120_000 }, async () => {
  const cases = [
    ['image', { ...OPTIONS, logo: { url: '/media/site-logo.png', width: 320, height: 90 } }, 'image'],
    ['wordmark', OPTIONS, 'wordmark'],
    ['text', { ...OPTIONS, logoStyle: 'TEXT' }, 'text'],
    ['broken image', { ...OPTIONS, logo: { url: '/media/missing.png', width: 320, height: 90 } }, 'wordmark'],
  ];
  for (const [name, options, kind] of cases) {
    const { page } = await open(`${REVEAL_G}?theme=dark`, { revealOptions: options });
    try {
      await page.route('**/media/site-logo.png', (route) => route.fulfill({ body: PNG, contentType: 'image/png' }));
      await page.route('**/media/missing.png', (route) => route.fulfill({ status: 404, body: '' }));
      await page.reload();
      await expect(page.getByText('Lượt 0/16')).toBeVisible();
      await expect(page.getByTestId('reveal-logo'), name).toHaveAttribute('data-kind', kind);
    } finally { await page.close(); }
  }
  const { page } = await open(REVEAL_G, { revealOptions: { ...OPTIONS, showLogo: false } });
  try {
    await expect(page.getByText('Lượt 0/16')).toBeVisible();
    await expect(page.getByTestId('reveal-logo')).toHaveCount(0);
  } finally { await page.close(); }
});

for (const [width, height] of [[1366, 768], [1920, 1080]]) {
  test(`G6 ${width}x${height} dark with a wide logo: no horizontal scroll, header and controls inside the screen`, { timeout: 90_000 }, async () => {
    const { page, state } = await open(`${REVEAL_G}?theme=dark&step=3`, { viewport: { width, height }, revealOptions: { ...OPTIONS, logo: { url: '/media/wide.png', width: 1600, height: 200 } } });
    try {
      const wide = await realPng(page, 1600, 200);
      await page.route('**/media/wide.png', (route) => route.fulfill({ body: wide, contentType: 'image/png' }));
      await page.reload();
      await expect(placed(page)).toHaveCount(3);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true);
      const box = await page.locator('header').boundingBox();
      assert.ok(box && box.x >= 0 && box.x + box.width <= width, 'header inside the viewport');
      const logo = await page.getByTestId('reveal-logo').boundingBox();
      assert.ok(logo && logo.height <= 64 && logo.width <= 256 && logo.width >= 100, `logo plate ${logo?.width}x${logo?.height}`);
      const img = await page.locator('[data-testid="reveal-logo"] img').evaluate((el) => ({ w: el.getBoundingClientRect().width, h: el.getBoundingClientRect().height }));
      assert.ok(img.w <= 240 && img.w >= 100 && img.h >= 12, `logo image ${img.w}x${img.h}`);
      await expect(page.getByRole('button', { name: 'Tiếp' })).toBeVisible();
      await page.screenshot({ path: `test-results/draw-reveal-dark-${width}x${height}.png` });
      assert.deepEqual(state.errors, []);
    } finally { await page.close(); }
  });
}
