import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contrastRatio, DARK_PALETTE, paletteVars, parseTheme, resolveTheme } from '../src/pages/draw-reveal/draw-reveal-theme.ts';

test('contrast ratio matches the WCAG reference values', () => {
  assert.equal(contrastRatio('#000000', '#ffffff').toFixed(2), '21.00');
  assert.equal(contrastRatio('#ffffff', '#ffffff').toFixed(2), '1.00');
  assert.equal(contrastRatio('#777777', '#ffffff').toFixed(2), '4.48');
});

test('dark palette: text, muted text and accent are AA (>= 4.5) on the page, the card and the new-name tint', () => {
  const { page, card, accentBg, flash, text, muted, accent } = DARK_PALETTE;
  assert.ok(contrastRatio(text, flash) >= 4.5, `text on the landing flash = ${contrastRatio(text, flash).toFixed(2)}`);
  for (const background of [page, card, accentBg]) {
    for (const [name, colour] of Object.entries({ text, muted, accent })) {
      assert.ok(contrastRatio(colour, background) >= 4.5, `${name} ${colour} on ${background} = ${contrastRatio(colour, background).toFixed(2)}`);
    }
  }
});

test('dark palette keeps empty and fixed seats apart: placeholder dash is dimmer than the italic fixed label', () => {
  const { card, muted, empty, border } = DARK_PALETTE;
  assert.ok(contrastRatio(muted, card) > contrastRatio(empty, card));
  assert.ok(contrastRatio(empty, card) >= 3, 'placeholder visible as a non-text mark (3:1)');
  assert.notEqual(empty, border);
});

test('theme resolution: URL wins, then the saved setting, then light; junk is ignored', () => {
  assert.equal(parseTheme('dark'), 'dark');
  assert.equal(parseTheme('DARK'), null);
  assert.equal(resolveTheme('light', 'dark'), 'light');
  assert.equal(resolveTheme(null, 'dark'), 'dark');
  assert.equal(resolveTheme('purple', 'dark'), 'dark');
  assert.equal(resolveTheme('purple', undefined), 'light');
  assert.equal(resolveTheme(null, undefined), 'light');
});

test('paletteVars exposes every --r-* property the page css reads', () => {
  assert.deepEqual(Object.keys(paletteVars(DARK_PALETTE)).sort(), ['--r-accent', '--r-accent-bg', '--r-border', '--r-card', '--r-empty', '--r-flash', '--r-muted', '--r-page', '--r-text']);
});
