import { describe, expect, it } from 'vitest';
import { buildCssText, buildCssVariables, buildThemeCssText } from './build-css-variables.js';
import { contrastRatio } from './contrast-ratio.js';
import { REQUIRED_CONTRAST_PAIRS, SITE_THEMES, defineSiteTheme, siteTokens } from './site-themes.js';
import { tokens } from './tokens.js';

describe('public site themes', () => {
  it('keeps CLASSIC by identity and unknown or absent themes use it', () => {
    expect(SITE_THEMES.CLASSIC).toBe(tokens);
    for (const name of [undefined, null, '', 'future', 'national']) expect(siteTokens(name)).toBe(tokens);
    expect(tokens.color.primary).toBe('#EC1E24');
  });

  it('copies every group, merges overrides and keeps the complete token shape', () => {
    const copy = defineSiteTheme({ color: { primary: '#123456' } });
    expect(copy.color.primary).toBe('#123456');
    expect(copy.color.ink).toBe(tokens.color.ink);
    for (const key of Object.keys(tokens) as (keyof typeof tokens)[]) {
      expect(Object.keys(copy[key])).toEqual(Object.keys(tokens[key]));
      expect(copy[key]).not.toBe(tokens[key]);
    }
    expect(Object.keys(buildCssVariables(SITE_THEMES.NATIONAL))).toEqual(Object.keys(buildCssVariables(tokens)));
  });

  it.each(REQUIRED_CONTRAST_PAIRS)('%s on %s reaches contrast %s', (foreground, background, minimum) => {
    const { color } = SITE_THEMES.NATIONAL;
    expect(contrastRatio(color[foreground], color[background])).toBeGreaterThanOrEqual(minimum);
  });

  it('keeps CLASSIC CSS untouched except for a disabled shadow token, and scopes every new declaration', () => {
    expect(buildCssVariables()['--shadow-card']).toBe('none');
    const variant = buildThemeCssText('NATIONAL');
    expect(variant).toMatch(/^:root\[data-site-theme="national"\] \{/);
    expect(variant).toContain('--color-primary: #DA251D');
    expect(variant).not.toContain('--color-surface:'); // unchanged white is inherited
    expect(variant).toContain('font-family: var(--font-family)');
    expect(buildCssText()).not.toContain('national');
  });
});
