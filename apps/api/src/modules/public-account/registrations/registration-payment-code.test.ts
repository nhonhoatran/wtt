import { describe, expect, it } from 'vitest';
import type { Prisma } from '@kamito/db';
import { allocatePaymentCode, generatePaymentCode } from './registration-payment-code.js';

describe('generatePaymentCode', () => {
  it('always matches the unambiguous KMT shape', () => {
    for (let i = 0; i < 2000; i += 1) expect(generatePaymentCode()).toMatch(/^KMT[2-9A-HJKMNP-TV-Z]{6}$/);
  });

  it('rarely repeats in a small sample', () => {
    // 100 draws from 7e8 codes: the odds of even one repeat are about 7e-6, so allow at most one.
    expect(100 - new Set(Array.from({ length: 100 }, generatePaymentCode)).size).toBeLessThanOrEqual(1);
  });
});

describe('allocatePaymentCode', () => {
  const tx = (taken: boolean) => ({ registration: { count: async () => (taken ? 1 : 0) } }) as unknown as Prisma.TransactionClient;

  it('returns a free code', async () => {
    await expect(allocatePaymentCode(tx(false))).resolves.toMatch(/^KMT/);
  });

  it('gives up with a visitor error after five taken draws', async () => {
    await expect(allocatePaymentCode(tx(true))).rejects.toMatchObject({ status: 503 });
  });
});
