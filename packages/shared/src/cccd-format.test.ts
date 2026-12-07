import { describe, expect, it } from 'vitest';
import { CCCD_MASK_BULLETS, maskCccd, normalizeCccd } from './cccd-format.js';

describe('normalizeCccd', () => {
  it('strips spaces, dots and dashes', () => {
    expect(normalizeCccd('001 099.123-456')).toBe('001099123456');
    expect(normalizeCccd(' 079203001234 ')).toBe('079203001234');
  });
  it('rejects non-12-digit input', () => {
    for (const bad of ['123456789', '0010991234567', '00109912345a', '', '   ', null, undefined]) {
      expect(normalizeCccd(bad as string | null | undefined)).toBeNull();
    }
  });
});

describe('maskCccd', () => {
  it('prefixes eight bullets', () => {
    expect(CCCD_MASK_BULLETS).toHaveLength(8);
    expect(maskCccd('1234')).toBe('\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u20221234');
  });
});
