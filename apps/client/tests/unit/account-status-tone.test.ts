import { expect, it } from 'vitest';
import { accountStatusTone } from '../../src/components/account/account-status-tone';

it.each([
  ['PENDING', 'pending'],
  ['APPROVED', 'official'],
  ['REJECTED', 'rejected'],
  ['REVOKED', 'rejected'],
  ['CANCELLED', 'scheduled'],
] as const)('%s renders the %s pill', (status, tone) => {
  expect(accountStatusTone(status)).toBe(tone);
});
