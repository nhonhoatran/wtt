import { PUBLIC_SESSION_COOKIE, PUBLIC_SESSION_SECONDS } from '@kamito/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cookieFrom, PASSWORD, PublicAuthKit } from './support/public-auth-kit.js';

describe('public auth: sign-up, verify, session, reset (real Postgres + Redis)', () => {
  let pa: PublicAuthKit;
  beforeAll(async () => { pa = await PublicAuthKit.start(); }, 90_000);
  afterAll(async () => { if (pa) await pa.close(); }, 60_000);

  it('rejects sign-up without a true acceptPrivacy and creates no user', async () => {
    const email = pa.email('consent');
    const missing: Record<string, unknown> = { ...pa.signUpBody(email) };
    delete missing.acceptPrivacy;
    const noField = await pa.post('sign-up', missing).expect(422);
    expect(noField.body.error.fields).toHaveProperty('acceptPrivacy');
    await pa.post('sign-up', pa.signUpBody(email, 'vi', { acceptPrivacy: false })).expect(422);
    await pa.post('sign-up', pa.signUpBody(email, 'vi', { acceptPrivacy: 'true' })).expect(422);
    expect(await pa.prisma.publicUser.count({ where: { email } })).toBe(0);
  });

  it('runs sign-up -> blocked sign-in -> verify -> session -> profile -> sign-out', async () => {
    const email = pa.email('flow');
    const before = Date.now();
    // privacyAcceptedAt in the body must be ignored: the server stamps it.
    const created = await pa.post('sign-up', pa.signUpBody(email, 'en', { privacyAcceptedAt: '2000-01-01T00:00:00.000Z' })).expect(202);
    expect(created.body).toEqual({ data: { accepted: true } });
    expect(created.headers['set-cookie']).toBeUndefined();

    const user = await pa.prisma.publicUser.findUniqueOrThrow({ where: { email } });
    expect(user.emailVerified).toBe(false);
    expect(user.privacyAcceptedAt.getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(user.privacyAcceptedAt.getTime()).toBeLessThanOrEqual(Date.now() + 1000);
    const verifyMail = await pa.latestMail(email, 'VERIFY_EMAIL');
    expect(verifyMail.locale).toBe('en');
    expect(verifyMail.expiresAt.getTime() - Date.now()).toBeGreaterThan(86_000_000);

    const blocked = await pa.post('sign-in', { email, password: PASSWORD, locale: 'vi' }).expect(403);
    expect(blocked.body.error.code).toBe('EMAIL_NOT_VERIFIED');
    expect(blocked.headers['set-cookie']).toBeUndefined();
    expect((await pa.latestMail(email, 'VERIFY_EMAIL', 1)).locale).toBe('vi');

    const verified = await pa.post('verify-email', { token: verifyMail.token }).expect(200);
    expect(verified.body.data).toMatchObject({ email, name: 'Spectator One', emailVerified: true });
    expect(JSON.stringify(verified.body)).not.toMatch(/password|token/i);
    const setCookie = (verified.headers['set-cookie'] as unknown as string[]).find((value) => value.startsWith(`${PUBLIC_SESSION_COOKIE}=`))!;
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/Secure/i);
    expect(setCookie).toMatch(/SameSite=Lax/i);
    expect(setCookie).not.toMatch(/Domain=/i);
    expect(setCookie).toContain(`Max-Age=${PUBLIC_SESSION_SECONDS}`);
    const cookie = cookieFrom(verified.headers['set-cookie']);

    const session = await pa.prisma.publicSession.findFirstOrThrow({ where: { userId: user.id } });
    const lifetime = session.expiresAt.getTime() - Date.now();
    expect(Math.abs(lifetime - PUBLIC_SESSION_SECONDS * 1000)).toBeLessThan(60_000);

    const me = await pa.get('me', { cookie }).expect(200);
    expect(me.body.data).toMatchObject({ id: user.id, email, emailVerified: true });
    expect(Object.keys(me.body.data).sort()).toEqual(['createdAt', 'email', 'emailVerified', 'id', 'name']);

    const renamed = await pa.patch('me', { name: '  Nguyen Van A  ' }, { cookie }).expect(200);
    expect(renamed.body.data.name).toBe('Nguyen Van A');
    await pa.patch('me', { name: 'x'.repeat(121) }, { cookie }).expect(422);
    await pa.patch('me', { name: 'ok', email: 'other@test.kamito.local' }, { cookie }).expect(422);
    expect((await pa.prisma.publicUser.findUniqueOrThrow({ where: { email } })).email).toBe(email);

    const signedOut = await pa.post('sign-out', {}, { cookie, ip: null }).expect(200);
    expect(signedOut.body).toEqual({ data: { ok: true } });
    expect(signedOut.headers['set-cookie']?.[0]).toMatch(/Max-Age=0/);
    await pa.get('me', { cookie }).expect(401);
    await pa.post('sign-out', {}, { ip: null }).expect(200);

    const again = await pa.post('sign-in', { email, password: PASSWORD, locale: 'vi' }).expect(200);
    expect(again.body.data.id).toBe(user.id);
    await pa.get('me', { cookie: cookieFrom(again.headers['set-cookie']) }).expect(200);
  });

  it('protects /me: no cookie and a tampered cookie are 401', async () => {
    const res = await pa.get('me').expect(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
    await pa.get('me', { cookie: `${PUBLIC_SESSION_COOKIE}=forged.value` }).expect(401);
    await pa.patch('me', { name: 'x' }).expect(401);
  });

  it('resets a password: revokes other sessions, single-use token, new password works', async () => {
    const account = await pa.createVerifiedUser('reset');
    const other = await pa.post('sign-in', { email: account.email, password: PASSWORD, locale: 'vi' }).expect(200);
    const otherCookie = cookieFrom(other.headers['set-cookie']);
    await pa.get('me', { cookie: otherCookie }).expect(200);

    const forgot = await pa.post('forgot-password', { email: account.email, locale: 'vi' }).expect(202);
    expect(forgot.body).toEqual({ data: { accepted: true } });
    const mail = await pa.latestMail(account.email, 'RESET_PASSWORD');
    expect(mail.expiresAt.getTime() - Date.now()).toBeLessThan(3_700_000);

    await pa.post('reset-password', { token: mail.token, newPassword: 'short' }).expect(422);
    const next = 'Brand-New-Pass-42';
    const reset = await pa.post('reset-password', { token: mail.token, newPassword: next }).expect(200);
    expect(reset.body).toEqual({ data: { ok: true } });
    await pa.get('me', { cookie: account.cookie }).expect(401);
    await pa.get('me', { cookie: otherCookie }).expect(401);

    await pa.post('sign-in', { email: account.email, password: PASSWORD, locale: 'vi' }).expect(401);
    const fresh = await pa.post('sign-in', { email: account.email, password: next, locale: 'vi' }).expect(200);
    await pa.get('me', { cookie: cookieFrom(fresh.headers['set-cookie']) }).expect(200);

    const replay = await pa.post('reset-password', { token: mail.token, newPassword: 'Another-Pass-43' }).expect(400);
    expect(replay.body.error.code).toBe('INVALID_TOKEN');
  });

  it('answers a bad or replayed verify token with INVALID_TOKEN and no cookie', async () => {
    const garbage = await pa.post('verify-email', { token: 'not-a-jwt' }).expect(400);
    expect(garbage.body.error.code).toBe('INVALID_TOKEN');
    expect(garbage.headers['set-cookie']).toBeUndefined();
    const account = await pa.createVerifiedUser('replay');
    const mail = await pa.latestMail(account.email, 'VERIFY_EMAIL');
    const replay = await pa.post('verify-email', { token: mail.token }).expect(400);
    expect(replay.body.error.code).toBe('INVALID_TOKEN');
    expect(replay.headers['set-cookie']).toBeUndefined();
  });
});
