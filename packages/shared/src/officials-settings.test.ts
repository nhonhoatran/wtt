import { describe, expect, it } from 'vitest';
import { findAppSetting } from './app-setting-registry.js';
import { officialsSettings } from './officials-settings.js';

describe('exports.umpireColumn setting', () => {
  it('is registered, boolean, off by default and editable', () => {
    const def = findAppSetting('exports.umpireColumn');
    expect(def).toBe(officialsSettings.exportUmpireColumn);
    expect(def?.defaultValue).toBe(false);
    expect(def?.editor).toEqual({ kind: 'boolean' });
    expect(def?.schema.safeParse(true).success).toBe(true);
    expect(def?.schema.safeParse('yes').success).toBe(false);
  });
});
