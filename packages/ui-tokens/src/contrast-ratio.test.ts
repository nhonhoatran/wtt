import { describe, expect, it } from 'vitest';
import { contrastRatio } from './contrast-ratio.js';

describe('contrastRatio', () => {
  it('returns 21 for white/black, 1 for identical colours, independent of order/case', () => {
    expect(contrastRatio('#FFFFFF', '#000000')).toBe(21);
    expect(contrastRatio('#123456', '#123456')).toBe(1);
    expect(contrastRatio('#aBcDeF', '#123456')).toBe(contrastRatio('#123456', '#ABCDEF'));
  });
});
