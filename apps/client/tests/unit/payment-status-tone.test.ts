import { expect, it } from 'vitest';
import { paymentStatusTone } from '../../src/components/account/account-status-tone';

it.each([
  ['AWAITING', 'pending'],
  ['PAID', 'official'],
  ['REFUND_NEEDED', 'pending'],
  ['REFUNDED', 'scheduled'],
] as const)('%s renders the %s pill', (state, tone) => {
  expect(paymentStatusTone(state)).toBe(tone);
});

it('UNPAID has no pill: the cancelled pill and the expiry line already say it', () => {
  expect(paymentStatusTone('UNPAID')).toBeNull();
});
