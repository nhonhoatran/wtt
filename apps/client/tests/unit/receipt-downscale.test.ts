import { PAYMENT_RECEIPT_MAX_BYTES } from '@kamito/shared';
import { describe, expect, it } from 'vitest';
import { RECEIPT_STEPS, RECEIPT_TARGET_BYTES, fitWithin, isReceiptType } from '../../src/lib/public-account/receipt-downscale';

describe('fitWithin', () => {
  it('scales the longest side down and keeps the ratio', () => {
    expect(fitWithin(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000, 1600)).toEqual({ width: 1200, height: 1600 });
  });

  it('leaves images that already fit untouched', () => {
    expect(fitWithin(800, 600, 1600)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(1600, 1600, 1600)).toEqual({ width: 1600, height: 1600 });
  });

  it('never returns a zero side for a very thin image', () => {
    expect(fitWithin(10_000, 3, 1600)).toEqual({ width: 1600, height: 1 });
  });
});

describe('receipt limits', () => {
  it('aims below the API limit and each retry shrinks harder', () => {
    expect(RECEIPT_TARGET_BYTES).toBeLessThan(PAYMENT_RECEIPT_MAX_BYTES);
    expect(RECEIPT_STEPS.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < RECEIPT_STEPS.length; i += 1) {
      expect(RECEIPT_STEPS[i]!.maxSide).toBeLessThan(RECEIPT_STEPS[i - 1]!.maxSide);
      expect(RECEIPT_STEPS[i]!.quality).toBeLessThan(RECEIPT_STEPS[i - 1]!.quality);
    }
    for (const { maxSide, quality } of RECEIPT_STEPS) {
      const { width, height } = fitWithin(4000, 3000, maxSide);
      expect(Math.max(width, height)).toBe(maxSide);
      expect(quality).toBeGreaterThan(0);
      expect(quality).toBeLessThan(1);
    }
  });

  it('accepts only the three image types of the picker', () => {
    expect(['image/jpeg', 'image/png', 'image/webp'].every(isReceiptType)).toBe(true);
    expect(['image/heic', 'image/gif', 'application/pdf', ''].some(isReceiptType)).toBe(false);
  });
});
