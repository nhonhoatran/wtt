import { describe, expect, it } from 'vitest';
import { nextDelayMs } from '../../src/components/common/auto-refresh';

describe('nextDelayMs', () => {
  it('spreads the period by +-20 %', () => {
    expect(nextDelayMs(30, 0, () => 0)).toBe(24_000);
    expect(nextDelayMs(30, 0, () => 0.5)).toBe(30_000);
    expect(nextDelayMs(30, 0, () => 1)).toBe(36_000);
  });

  it('doubles per consecutive failure up to a 300 s cap', () => {
    const mid = () => 0.5;
    expect([0, 1, 2, 3, 4].map((n) => nextDelayMs(30, n, mid))).toEqual([30_000, 60_000, 120_000, 240_000, 300_000]);
    expect(nextDelayMs(30, 20, mid)).toBe(300_000);
    expect(nextDelayMs(30, 20, () => 1)).toBe(360_000);
  });

  it('returns to the plain period after a success (failures back to 0)', () => {
    expect(nextDelayMs(30, 3, () => 0.5)).toBeGreaterThan(nextDelayMs(30, 0, () => 0.5));
    expect(nextDelayMs(30, 0, () => 0.5)).toBe(30_000);
  });

  it('never goes below the period for a long matchday TTL', () => {
    expect(nextDelayMs(600, 0, () => 0.5)).toBe(600_000);
  });
});
