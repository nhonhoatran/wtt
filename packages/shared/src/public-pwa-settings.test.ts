import { describe, expect, it } from 'vitest';
import { appSettingRegistry, findAppSetting } from './app-setting-registry.js';
import { publicPwaSettings } from './public-pwa-settings.js';

describe('publicPwaSettings', () => {
  it('registers both keys with off / empty defaults', () => {
    expect(findAppSetting('site.pwa.enabled')).toBe(publicPwaSettings.pwaEnabled);
    expect(findAppSetting('site.pwa.shortName')).toBe(publicPwaSettings.pwaShortName);
    expect(appSettingRegistry.pwaEnabled).toBe(publicPwaSettings.pwaEnabled);
    expect(publicPwaSettings.pwaEnabled.defaultValue).toBe(false);
    expect(publicPwaSettings.pwaShortName.defaultValue).toBe('');
  });

  it('accepts a 12-character short name, trimmed', () => {
    expect(publicPwaSettings.pwaShortName.schema.parse('123456789012')).toBe('123456789012');
    expect(publicPwaSettings.pwaShortName.schema.parse('  VTTF  ')).toBe('VTTF');
    expect(publicPwaSettings.pwaShortName.schema.parse('')).toBe('');
  });

  it('rejects a 13-character short name', () => {
    expect(publicPwaSettings.pwaShortName.schema.safeParse('1234567890123').success).toBe(false);
  });
});
