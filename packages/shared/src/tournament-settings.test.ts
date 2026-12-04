import { describe, expect, it } from 'vitest';
import { findAppSetting } from './app-setting-registry.js';

describe('draw.defaultGroupSize setting', () => {
  const def = findAppSetting('draw.defaultGroupSize');

  it('keeps default 4 and accepts 3..20', () => {
    expect(def?.defaultValue).toBe(4);
    expect(def?.schema.safeParse(3).success).toBe(true);
    expect(def?.schema.safeParse(20).success).toBe(true);
  });

  it('rejects 21 and 2', () => {
    expect(def?.schema.safeParse(21).success).toBe(false);
    expect(def?.schema.safeParse(2).success).toBe(false);
  });
});
