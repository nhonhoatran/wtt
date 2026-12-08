import { describe, expect, it } from 'vitest';
import { getDictionary } from '../../src/i18n/get-dictionary';
import { accountErrorMessage } from '../../src/lib/public-account/account-error-copy';

/** Codes the UI explains itself; the rest (401/429/503/422) are mapped by status in the runner. */
const COPIED_CODES = [
  'PLAYER_NOT_FOUND', 'PLAYER_UNAVAILABLE', 'CLAIM_EXISTS', 'CLAIM_LIMIT', 'REGISTRATION_CLOSED', 'PLAYER_NOT_OWNED',
  'ENTRY_INELIGIBLE', 'ALREADY_ENTERED', 'REGISTRATION_EXISTS', 'REGISTRATION_LIMIT', 'REGISTRATION_NOT_FOUND',
  'REGISTRATION_NOT_PENDING', 'SUB_EVENT_NOT_FOUND', 'EVENT_NOT_FOUND', 'TEAM_REGISTRATION_UNSUPPORTED',
  'MEMBERSHIP_REQUIRED',
] as const;

describe.each(['vi', 'en'] as const)('accountErrorMessage (%s)', (locale) => {
  const errors = getDictionary(locale).account.errors;

  it('has its own copy for every domain error code', () => {
    for (const code of COPIED_CODES) {
      const message = accountErrorMessage(errors, code);
      expect(message, code).toBeTruthy();
      expect(message, code).not.toBe(errors.generic);
    }
  });

  it('falls back to the generic copy for unknown, missing or inherited keys', () => {
    for (const code of ['NOPE', '', undefined, null, 42, 'toString', '__proto__', 'generic']) {
      expect(accountErrorMessage(errors, code)).toBe(errors.generic);
    }
  });
});
