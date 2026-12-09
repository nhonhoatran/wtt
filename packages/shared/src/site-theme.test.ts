import { describe, expect, it } from 'vitest';
import { findAppSetting, resolveAppSetting } from './app-setting-registry.js';
import { publicSiteDisplaySettings } from './public-site-display-settings.js';
import { resolveSiteTheme } from './site-theme.js';

describe('site.theme', () => {
  const def = publicSiteDisplaySettings.theme;
  it('is an audited display choice defaulting to CLASSIC', () => {
    expect(findAppSetting('site.theme')).toBe(def);
    expect(def.group).toBe('display');
    expect(def.defaultValue).toBe('CLASSIC');
    expect(def.editor.kind).toBe('choice');
    expect(def.schema.parse('NATIONAL')).toBe('NATIONAL');
  });
  it('rejects arbitrary CSS, other themes and non-string values', () => {
    for (const invalid of ['night', 'national', 'red;display:none', '', 1, null]) expect(def.schema.safeParse(invalid).success).toBe(false);
    expect(resolveAppSetting(def, 'future')).toBe('CLASSIC');
  });
  it('resolves older cached API payloads without a theme to CLASSIC', () => {
    expect(resolveSiteTheme()).toBe('CLASSIC');
    expect(resolveSiteTheme('future')).toBe('CLASSIC');
    expect(resolveSiteTheme('NATIONAL')).toBe('NATIONAL');
  });
});
