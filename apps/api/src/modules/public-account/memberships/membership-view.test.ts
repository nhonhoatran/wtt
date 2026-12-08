import { describe, expect, it } from 'vitest';
import type { BankAccount } from '@kamito/shared';
import { buildMembershipView } from './membership-view.js';

const player = { id: 'p1', name: 'Nguyễn Văn A', club: null };
const bank: BankAccount = { bin: '970436', bankName: 'Vietcombank', accountNumber: '0011001234567', accountName: 'NGUYEN VAN TEST' };
const row = (over: Partial<{ status: 'PENDING' | 'PAID' | 'WAIVED'; amountVnd: number; paidAt: Date | null; paymentCode: string | null }> = {}) => ({
  status: 'PENDING' as const,
  amountVnd: 100_000,
  paidAt: null,
  paymentCode: null,
  ...over,
});

describe('buildMembershipView', () => {
  it('no row: current fee, can ask for a code only with a fee and a bank', () => {
    expect(buildMembershipView(player, 2026, null, 100_000, bank)).toMatchObject({ status: 'NONE', amountVnd: 100_000, canRequestCode: true, transfer: null, code: null });
    expect(buildMembershipView(player, 2026, null, 0, bank).canRequestCode).toBe(false);
    expect(buildMembershipView(player, 2026, null, 100_000, null).canRequestCode).toBe(false);
  });

  it('a code fixes the amount and unlocks the transfer block with a QR of that amount and code', () => {
    const view = buildMembershipView(player, 2026, row({ paymentCode: 'KMTHV7F3K9Q' }), 250_000, bank);
    expect(view).toMatchObject({ amountVnd: 100_000, code: 'KMTHV7F3K9Q', canRequestCode: false });
    expect(view.transfer).toMatchObject({ bankName: 'Vietcombank', accountNumber: '0011001234567' });
    expect(view.transfer!.qrPayload).toContain('5406100000');
    expect(view.transfer!.qrPayload).toContain('KMTHV7F3K9Q');
  });

  it('no bank: a code exists but no account or QR is shown', () => {
    expect(buildMembershipView(player, 2026, row({ paymentCode: 'KMTHV7F3K9Q' }), 100_000, null).transfer).toBeNull();
  });

  it('PAID and WAIVED show no transfer and cannot ask for a code', () => {
    const paid = buildMembershipView(player, 2026, row({ status: 'PAID', paidAt: new Date('2026-03-05T05:00:00Z'), paymentCode: 'KMTHV7F3K9Q' }), 100_000, bank);
    expect(paid).toMatchObject({ status: 'PAID', paidAt: '2026-03-05T05:00:00.000Z', transfer: null, canRequestCode: false });
    expect(buildMembershipView(player, 2026, row({ status: 'WAIVED', amountVnd: 0 }), 100_000, bank)).toMatchObject({ amountVnd: 0, transfer: null, canRequestCode: false });
  });

  it('a PENDING row without a code follows the current fee (an admin undo before any code)', () => {
    expect(buildMembershipView(player, 2026, row({ amountVnd: 0 }), 100_000, bank)).toMatchObject({ amountVnd: 100_000, canRequestCode: true });
  });
});
