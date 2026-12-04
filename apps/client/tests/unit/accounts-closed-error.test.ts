import { describe, expect, it } from 'vitest';
import { isAccountsClosedResponse } from '../../src/lib/public-account/accounts-closed-error';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('isAccountsClosedResponse', () => {
  it('is true only for 403 with the closed code', async () => {
    expect(await isAccountsClosedResponse(json(403, { error: { code: 'PUBLIC_ACCOUNTS_CLOSED' } }))).toBe(true);
    expect(await isAccountsClosedResponse(json(403, { error: { code: 'EMAIL_NOT_VERIFIED' } }))).toBe(false);
    expect(await isAccountsClosedResponse(json(403, { error: { code: 'PLAYER_NOT_OWNED' } }))).toBe(false);
    expect(await isAccountsClosedResponse(json(401, { error: { code: 'PUBLIC_ACCOUNTS_CLOSED' } }))).toBe(false);
  });

  it('is false for a non-JSON 403 and leaves the body readable', async () => {
    expect(await isAccountsClosedResponse(new Response('Forbidden', { status: 403 }))).toBe(false);
    const closed = json(403, { error: { code: 'PUBLIC_ACCOUNTS_CLOSED' } });
    await isAccountsClosedResponse(closed);
    expect(await closed.json()).toEqual({ error: { code: 'PUBLIC_ACCOUNTS_CLOSED' } });
  });
});
