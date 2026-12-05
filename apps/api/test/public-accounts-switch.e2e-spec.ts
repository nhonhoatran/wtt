import { PUBLIC_ACCOUNT_ROUTES as R, publicAuthSettings, SSR_SECRET_HEADER } from '@kamito/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PublicAccountKit, PUBLIC_ACCOUNT_BASE, type Visitor } from './support/public-account-kit.js';
import { PASSWORD } from './support/public-auth-kit.js';

const KEY = publicAuthSettings.publicAccountsEnabled.key;
const FAKE_ID = '00000000-0000-4000-8000-000000000000';

describe('public accounts master switch (real Postgres + Redis)', () => {
  let kit: PublicAccountKit;
  let visitor: Visitor;
  const setOpen = (open: boolean) => kit.auth.setSetting(KEY, open);
  const expectClosed = (res: { status: number; body: { error?: { code?: string } } }) => {
    expect(res.status).toBe(403);
    expect(res.body.error?.code).toBe('PUBLIC_ACCOUNTS_CLOSED');
  };

  beforeAll(async () => {
    kit = await PublicAccountKit.start();
    visitor = await kit.visitor('sw');
  }, 90_000);

  afterAll(async () => {
    if (kit) await kit.close(); // restores the setting row
  }, 60_000);

  it('is open by default: the visitor session works', async () => {
    await kit.auth.get('me', { cookie: visitor.cookie }).expect(200);
  });

  it('refuses every auth route except sign-out, before any body or session check, and creates no user', async () => {
    await setOpen(false);
    const email = kit.auth.email('closed');
    const a = kit.auth;
    expectClosed(await a.post('sign-up', a.signUpBody(email)));
    expectClosed(await a.post('sign-up', {})); // invalid body is not parsed first
    expectClosed(await a.post('sign-in', { email: visitor.email, password: PASSWORD, locale: 'vi' }));
    expectClosed(await a.post('verify-email', { token: 'x' }));
    expectClosed(await a.post('resend-verification', { email, locale: 'vi' }));
    expectClosed(await a.post('forgot-password', { email, locale: 'vi' }));
    expectClosed(await a.post('reset-password', { token: 'x', password: PASSWORD }));
    expectClosed(await a.get('me'));
    expectClosed(await a.get('me', { cookie: visitor.cookie }));
    expectClosed(await a.patch('me', { name: 'New Name' }, { cookie: visitor.cookie }));
    expect(await kit.prisma.publicUser.count({ where: { email } })).toBe(0);
    expect((await kit.prisma.publicUser.findUniqueOrThrow({ where: { id: visitor.id } })).name).not.toBe('New Name');
  });

  it('refuses claims, lookup, registrations, receipt upload and my matches for a valid session', async () => {
    await setOpen(false);
    const { cookie } = visitor;
    expectClosed(await kit.get(`${R.lookup}?q=abc`, cookie));
    expectClosed(await kit.get(R.claims, cookie));
    expectClosed(await kit.post(R.claims, { playerId: FAKE_ID }, cookie));
    expectClosed(await kit.post(R.newProfile, {}, cookie));
    expectClosed(await kit.get(R.registrationContext('any-event'), cookie));
    expectClosed(await kit.get(R.registrations, cookie));
    expectClosed(await kit.post(R.registrations, {}, cookie));
    expectClosed(await kit.post(R.cancel(FAKE_ID), {}, cookie));
    expectClosed(await kit.admin.http.put(`${PUBLIC_ACCOUNT_BASE}/${R.receipt(FAKE_ID)}`).set(SSR_SECRET_HEADER, process.env.SSR_INTERNAL_SECRET!).set('Cookie', cookie));
    expectClosed(await kit.get(R.matches, cookie));
  });

  it('keeps the SSR-secret check ahead of the switch', async () => {
    await setOpen(false);
    const res = await kit.auth.get('me', { secret: null });
    expect(res.status).toBe(403);
    expect(res.body.error?.code).toBe('SSR_ONLY');
  });

  it('lets sign-out through, then keeps the session dormant (not revoked) until the switch reopens', async () => {
    await setOpen(true);
    const other = await kit.visitor('sw2');
    await setOpen(false);
    await kit.auth.post('sign-out', {}, { cookie: other.cookie, ip: null }).expect(200);
    expect(await kit.prisma.publicSession.count({ where: { userId: other.id } })).toBe(0);
    expect(await kit.prisma.publicSession.count({ where: { userId: visitor.id } })).toBeGreaterThan(0);
    await setOpen(true);
    const me = await kit.auth.get('me', { cookie: visitor.cookie }).expect(200);
    expect(me.body.data.id).toBe(visitor.id);
    await kit.get(R.claims, visitor.cookie).expect(200);
    await kit.get(R.matches, visitor.cookie).expect(200);
  });
});
