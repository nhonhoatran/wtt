import { describe, expect, it } from 'vitest';
import { findAppSetting } from './app-setting-registry.js';
import { dataRetentionSettings } from './data-retention-settings.js';

describe('dataRetention.pendingPurge settings', () => {
  it('are registered, off by default, 365 days', () => {
    const mode = findAppSetting('dataRetention.pendingPurge.mode');
    const days = findAppSetting('dataRetention.pendingPurge.days');
    expect(mode).toBe(dataRetentionSettings.pendingPurgeMode);
    expect(days).toBe(dataRetentionSettings.pendingPurgeDays);
    expect(mode?.defaultValue).toBe('off');
    expect(days?.defaultValue).toBe(365);
  });

  it('accept only the three modes', () => {
    const { schema } = dataRetentionSettings.pendingPurgeMode;
    for (const ok of ['off', 'dry-run', 'apply']) expect(schema.safeParse(ok).success).toBe(true);
    for (const bad of ['on', true, '', null]) expect(schema.safeParse(bad).success).toBe(false);
  });

  it('keep days between 30 and 3650', () => {
    const { schema } = dataRetentionSettings.pendingPurgeDays;
    expect(schema.safeParse(29).success).toBe(false);
    expect(schema.safeParse(30).success).toBe(true);
    expect(schema.safeParse(3650).success).toBe(true);
    expect(schema.safeParse(3651).success).toBe(false);
    expect(schema.safeParse(30.5).success).toBe(false);
  });
});
