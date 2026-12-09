import { describe, expect, it } from 'vitest';
import { APP_SETTING_GROUPS, appSettingRegistry, listEditableAppSettings } from './app-setting-registry.js';

describe('admin ui settings', () => {
  it('admin.englishEnabled is a boolean switch that defaults to off', () => {
    const def = appSettingRegistry.adminEnglishEnabled;
    expect(def.key).toBe('admin.englishEnabled');
    expect(def.defaultValue).toBe(false);
    expect(def.editor).toEqual({ kind: 'boolean' });
    expect(def.schema.safeParse(true).success).toBe(true);
    expect(def.schema.safeParse('yes').success).toBe(false);
  });

  it('has its own group right before payments, and it is editable', () => {
    const keys = APP_SETTING_GROUPS.map((group) => group.key);
    expect(keys.indexOf('adminUi')).toBe(keys.indexOf('payments') - 1);
    expect(listEditableAppSettings().filter((def) => def.group === 'adminUi').map((def) => def.key)).toEqual(['admin.englishEnabled']);
  });
});
