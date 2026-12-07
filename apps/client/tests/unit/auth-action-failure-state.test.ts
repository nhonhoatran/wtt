import { describe, expect, it } from 'vitest';
import { getDictionary } from '../../src/i18n/get-dictionary';
import { failureState } from '../../src/lib/public-auth/auth-action-runner';
import { accountErrorMessage, ownAccountErrorMessage } from '../../src/lib/public-account/account-error-copy';

const locale = 'vi';
const copy = getDictionary(locale).auth;
const errors = getDictionary(locale).account.errors;
const spec = { errorCopy: (c: string) => accountErrorMessage(errors, c), ownErrorCopy: (c: string) => ownAccountErrorMessage(errors, c) };
const answer = (status: number, error: object) => new Response(JSON.stringify({ error }), { status });

describe('failureState for a 422', () => {
  it('shows the code copy when the answer has a known code and no fields', async () => {
    const state = await failureState(answer(422, { code: 'TEAM_REGISTRATION_UNSUPPORTED' }), copy, spec);
    expect(state).toEqual({ status: 'error', message: errors.TEAM_REGISTRATION_UNSUPPORTED });
    expect(await failureState(answer(422, { code: 'TEAM_REGISTRATION_UNSUPPORTED', fields: {} }), copy, spec)).toEqual(state);
  });

  it('keeps the general error for ENTRY_INELIGIBLE (422, no fields), whose copy reads like the review notice', async () => {
    const state = await failureState(answer(422, { code: 'ENTRY_INELIGIBLE' }), copy, spec);
    expect(state).toEqual({ status: 'error', message: copy.common.error });
  });

  it('shows the membership copy when ENTRY_INELIGIBLE carries a MEMBERSHIP_REQUIRED issue', async () => {
    const state = await failureState(answer(422, { code: 'ENTRY_INELIGIBLE', issues: [{ code: 'MEMBERSHIP_REQUIRED', year: 2027 }] }), copy, spec);
    expect(state).toEqual({ status: 'error', message: errors.MEMBERSHIP_REQUIRED.replaceAll('{year}', '2027') });
    expect((state as { message: string }).message).toContain('2027');
    const noYear = await failureState(answer(422, { code: 'ENTRY_INELIGIBLE', issues: [{ code: 'MEMBERSHIP_REQUIRED' }] }), copy, spec);
    expect((noYear as { message: string }).message).not.toContain('{year}');
    const other = await failureState(answer(422, { code: 'ENTRY_INELIGIBLE', issues: [{ code: 'PLAYER_COUNT' }] }), copy, spec);
    expect(other).toEqual({ status: 'error', message: copy.common.error });
  });

  it('keeps the field errors when fields are present', async () => {
    const state = await failureState(answer(422, { code: 'TEAM_REGISTRATION_UNSUPPORTED', fields: { email: 'invalid' } }), copy, spec);
    expect(state).not.toEqual({ status: 'error', message: errors.TEAM_REGISTRATION_UNSUPPORTED });
    expect(state.status).toBe('error');
  });

  it('keeps today\'s validation result for an unknown code, with or without an own-copy hook', async () => {
    const body = answer(422, { code: 'NOPE' });
    const withHook = await failureState(body.clone(), copy, spec);
    const without = await failureState(body.clone(), copy, {});
    expect(withHook).toEqual(without);
    expect(withHook).toEqual({ status: 'error', message: copy.common.error });
  });
});
