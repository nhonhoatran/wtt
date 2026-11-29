import { PUBLIC_SESSION_COOKIE, SSR_SECRET_HEADER } from '@kamito/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PASSWORD, PUBLIC_AUTH_BASE, PublicAuthKit } from './support/public-auth-kit.js';

const valueOf = (cookie: string) => cookie.slice(cookie.indexOf('=') + 1);

describe('public auth: isolation from admin auth and default-deny surface (real Postgres + Redis)', () => {
  let pa: PublicAuthKit;
  beforeAll(async () => { pa = await PublicAuthKit.start(); }, 90_000);
  afterAll(async () => { if (pa) await pa.close(); }, 60_000);

  it('never accepts an admin session on public routes, as-is or renamed to the public cookie', async () => {
    const admin = await pa.kit.createUser({ role: 'ADMIN' });
    const adminCookie = await pa.kit.signIn(admin);
    await pa.get('me', { cookie: adminCookie }).expect(401);
    await pa.get('me', { cookie: `${PUBLIC_SESSION_COOKIE}=${valueOf(adminCookie)}` }).expect(401);
    await pa.patch('me', { name: 'Hijack' }, { cookie: adminCookie }).expect(401);
    await pa.get('me', { cookie: adminCookie }).expect(401);
    await pa.kit.get('/api/v1/auth/me', adminCookie).expect(200);
  });

  it('never accepts a public session on admin routes, as-is or renamed to the admin cookie', async () => {
    const account = await pa.createVerifiedUser('cross');
    const admin = await pa.kit.createUser({ role: 'ADMIN' });
    const adminName = (await pa.kit.signIn(admin)).split('=')[0]!;
    await pa.kit.get('/api/v1/auth/me', account.cookie).expect(401);
    await pa.kit.get('/api/v1/auth/me', `${adminName}=${valueOf(account.cookie)}`).expect(401);
    await pa.kit.get('/api/v1/admin/users', `${adminName}=${valueOf(account.cookie)}`).expect(401);
    await pa.get('me', { cookie: account.cookie }).expect(200);
  });

  it('keeps the same email independent in the admin and public user tables', async () => {
    const admin = await pa.kit.createUser({ role: 'RESULTS_OPERATOR' });
    pa.emails.add(admin.email);
    await pa.post('sign-up', pa.signUpBody(admin.email)).expect(202);
    const mail = await pa.latestMail(admin.email, 'VERIFY_EMAIL');
    const verified = await pa.post('verify-email', { token: mail.token }).expect(200);
    expect(verified.body.data.email).toBe(admin.email);

    const publicLogin = await pa.post('sign-in', { email: admin.email, password: PASSWORD, locale: 'vi' }).expect(200);
    expect(publicLogin.body.data.email).toBe(admin.email);
    await pa.kit.signInRequest(admin.email, PASSWORD).expect(401);
    await pa.kit.signInRequest(admin.email, admin.password).expect(200);
    await pa.post('sign-in', { email: admin.email, password: admin.password, locale: 'vi' }).expect(401);
    expect(await pa.prisma.user.count({ where: { email: admin.email } })).toBe(1);
    expect(await pa.prisma.publicUser.count({ where: { email: admin.email } })).toBe(1);
  });

  it('answers 404 for every path outside the nine routes, even with the SSR secret', async () => {
    const paths = ['sign-up/email', 'sign-in/email', 'get-session', 'update-user', 'change-email', 'delete-user', 'list-sessions', 'sign-in/social', 'request-password-reset', 'reset-password/x', 'send-verification-email', 'change-password', 'ok', 'claims', 'claims/new-profile', 'registrations'];
    for (const path of paths) {
      for (const method of ['get', 'post'] as const) {
        const res = await pa.kit.http[method](`${PUBLIC_AUTH_BASE}/${path}`).set(SSR_SECRET_HEADER, process.env.SSR_INTERNAL_SECRET!).send(method === 'post' ? { email: 'a@test.kamito.local' } : undefined);
        expect({ method, path, status: res.status }).toEqual({ method, path, status: 404 });
      }
    }
    const getVerify = await pa.get('verify-email?token=x');
    expect(getVerify.status).toBe(404);
    for (const route of ['sign-up', 'sign-in', 'verify-email', 'forgot-password', 'resend-verification', 'reset-password']) {
      expect({ route, status: (await pa.get(route)).status }).toEqual({ route, status: 404 });
    }
    expect((await pa.kit.http.delete(`${PUBLIC_AUTH_BASE}/me`).set(SSR_SECRET_HEADER, process.env.SSR_INTERNAL_SECRET!)).status).toBe(404);
  });
});
