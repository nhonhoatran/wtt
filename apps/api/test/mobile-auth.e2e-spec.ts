import { authSettings, ADMIN_BACKGROUND_HEADER } from '@kamito/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppSettingsService } from '../src/modules/settings/app-settings.service.js';
import { AccountLockoutService } from '../src/modules/auth/account-lockout.service.js';
import { AuthTestKit, randomIp, type TestUser } from './support/auth-test-kit.js';

const AUTH = '/api/v1/mobile/auth';
const MATCHES = '/api/v1/mobile/umpire/matches';

describe('mobile staff session uses signed explicit bearer only (real Postgres + Redis)', () => {
  let kit: AuthTestKit;

  const login = (user: Pick<TestUser, 'email' | 'password'>, ip = randomIp()) =>
    kit.http.post(`${AUTH}/sign-in`).set('X-Forwarded-For', ip).send({ email: user.email, password: user.password });
  const me = (token: string) => kit.http.get(`${AUTH}/me`).set('Authorization', `Bearer ${token}`);

  beforeAll(async () => { kit = await AuthTestKit.start(); });
  afterAll(async () => { await kit?.close(); });

  it('signs in without a cookie or Origin, returns only a signed token and current user, signs out', async () => {
    const user = await kit.createUser({ role: 'UMPIRE' });
    const signedIn = await login(user).expect(200);
    expect(signedIn.headers['set-cookie']).toBeUndefined();
    expect(signedIn.headers['cache-control']).toBe('no-store');
    expect(Object.keys(signedIn.body)).toEqual(['data']);
    expect(Object.keys(signedIn.body.data).sort()).toEqual(['token', 'user']);
    const { token } = signedIn.body.data;
    const session = await kit.prisma.session.findFirstOrThrow({ where: { userId: user.id } });
    expect(decodeURIComponent(token).split('.')[0]).toBe(session.token);
    expect(token).not.toBe(session.token);
    expect((await me(token).expect(200)).body.data).toMatchObject({ id: user.id, role: 'UMPIRE', mustChangePassword: false });
    await kit.http.post(`${AUTH}/sign-out`).set('Authorization', `Bearer ${token}`).send({}).expect(200);
    await me(token).expect(401);
  });

  it('refuses ambient cookies, unsigned tokens, tampered signatures and missing credentials', async () => {
    const user = await kit.createUser();
    const cookie = await kit.signIn(user);
    const token = cookie.slice(cookie.indexOf('=') + 1);
    await kit.http.get(`${AUTH}/me`).set('Cookie', cookie).expect(401);
    await kit.http.get(`${AUTH}/me`).set('Cookie', cookie).set('Authorization', `Bearer ${token}`).expect(401);
    await kit.http.post(`${AUTH}/sign-in`).set('Cookie', cookie).send({ email: user.email, password: user.password }).expect(401);
    await kit.http.get(`${AUTH}/me`).expect(401);
    const session = await kit.prisma.session.findFirstOrThrow({ where: { userId: user.id } });
    await me(session.token).expect(401);
    const [raw, signature] = decodeURIComponent(token).split('.') as [string, string];
    await me(encodeURIComponent(`${raw}.${signature[0] === 'a' ? 'b' : 'a'}${signature.slice(1)}`)).expect(401);
  });

  it('keeps unknown/wrong/disabled/expired temporary sign-in errors indistinguishable', async () => {
    const user = await kit.createUser();
    const disabled = await kit.createUser({ isActive: false });
    const expired = await kit.createUser({ mustChangePassword: true, tempPasswordExpiresAt: new Date(Date.now() - 1000) });
    const unknown = await login({ email: `unknown-${Date.now()}@test.kamito.local`, password: 'invalid-password' }).expect(401);
    for (const credentials of [{ email: user.email, password: 'wrong-password' }, disabled, expired]) {
      expect((await login(credentials).expect(401)).body).toEqual(unknown.body);
    }
  });

  it('enforces shared IP sign-in throttling and a bounded body', async () => {
    const settings = kit.app.get(AppSettingsService);
    const max = await settings.get(authSettings.loginIpMaxAttempts);
    const ip = randomIp();
    for (let i = 0; i < max; i++) await login({ email: `none-${i}@test.kamito.local`, password: 'invalid-password' }, ip).expect(401);
    const limited = await login(await kit.createUser(), ip).expect(429);
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
    await kit.http.post(`${AUTH}/sign-in`).send({ email: 'person@test.kamito.local', password: 'x', callbackURL: 'https://evil.example' }).expect(422);
  });

  it('requires temporary-password rotation, returns a fresh signed token and invalidates old sessions', async () => {
    const user = await kit.createUser({ role: 'UMPIRE', mustChangePassword: true, tempPasswordExpiresAt: new Date(Date.now() + 3_600_000) });
    const token = (await login(user).expect(200)).body.data.token;
    expect((await me(token).expect(200)).body.data.mustChangePassword).toBe(true);
    expect((await kit.http.get(MATCHES).set('Authorization', `Bearer ${token}`).expect(403)).body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');
    const newPassword = `Changed-${user.password}`;
    const changed = await kit.http.post(`${AUTH}/change-password`).set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: user.password, newPassword }).expect(200);
    expect(changed.headers['set-cookie']).toBeUndefined();
    const next = changed.body.data.token;
    expect(next).not.toBe(token);
    expect(changed.body.data.user.mustChangePassword).toBe(false);
    await me(token).expect(401);
    await me(next).expect(200);
    await login(user).expect(401);
    await login({ email: user.email, password: newPassword }).expect(200);
  });

  it('permits signing out while a temporary password is pending', async () => {
    const user = await kit.createUser({ mustChangePassword: true, tempPasswordExpiresAt: new Date(Date.now() + 3_600_000) });
    const token = (await login(user).expect(200)).body.data.token;
    await kit.http.post(`${AUTH}/sign-out`).set('Authorization', `Bearer ${token}`).send({}).expect(200);
    await me(token).expect(401);
  });

  it('shares login account lockout across mobile and web entry points', async () => {
    const user = await kit.createUser();
    const max = await kit.app.get(AppSettingsService).get(authSettings.lockoutMaxFailures);
    try {
      for (let i = 0; i < max; i++) await login({ ...user, password: `wrong-${i}-password` }).expect(401);
      await login(user).expect(401);
      await kit.signInRequest(user.email, user.password).expect(401);
    } finally { await kit.app.get(AccountLockoutService).clear(user.email); }
    await login(user).expect(200);
  });

  it('maps mobile password errors without persisting changes and shares the lockout', async () => {
    const user = await kit.createUser();
    const token = (await login(user).expect(200)).body.data.token;
    const change = (currentPassword: string, newPassword: string) =>
      kit.http.post(`${AUTH}/change-password`).set('Authorization', `Bearer ${token}`).send({ currentPassword, newPassword });
    const min = await kit.app.get(AppSettingsService).get(authSettings.passwordMinLength);
    const short = await change(user.password, 'x'.repeat(min - 1)).expect(422);
    expect(short.body.error.fields).toHaveProperty('newPassword');
    expect((await change(user.password, user.password).expect(422)).body.error.fields).toHaveProperty('newPassword');
    const max = await kit.app.get(AppSettingsService).get(authSettings.lockoutMaxFailures);
    try {
      for (let i = 0; i < max; i++) {
        const wrong = await change(`wrong-${i}-password`, `Next-${user.password}`).expect(422);
        expect(wrong.body.error.fields).toHaveProperty('currentPassword');
      }
      expect(await kit.app.get(AccountLockoutService).isLocked(user.email)).toBe(true);
      await change(user.password, `Next-${user.password}`).expect(422);
    } finally { await kit.app.get(AccountLockoutService).clear(user.email); }
    await me(token).expect(200);
    await login(user).expect(200);
  });

  it('enforces disabled/revoked/absolute/idle sessions and does not extend idle on background polling', async () => {
    const settings = kit.app.get(AppSettingsService);
    const maxAge = await settings.get(authSettings.sessionMaxAgeHours);
    const user = await kit.createUser();
    const disabled = (await login(user).expect(200)).body.data.token;
    await kit.prisma.user.update({ where: { id: user.id }, data: { isActive: false } });
    expect((await me(disabled).expect(401)).body.error.code).toBe('ACCOUNT_DISABLED');
    await kit.prisma.user.update({ where: { id: user.id }, data: { isActive: true } });
    const revoked = (await login(user).expect(200)).body.data.token;
    await kit.prisma.session.deleteMany({ where: { userId: user.id } });
    await me(revoked).expect(401);
    const absolute = (await login(user).expect(200)).body.data.token;
    await kit.prisma.session.updateMany({ where: { userId: user.id }, data: { createdAt: new Date(Date.now() - maxAge * 3_600_000 - 1000) } });
    expect((await me(absolute).expect(401)).body.error.code).toBe('SESSION_EXPIRED');
    const idle = (await login(user).expect(200)).body.data.token;
    const seenAt = new Date(Date.now() - 90_000);
    await kit.prisma.session.updateMany({ where: { userId: user.id }, data: { lastSeenAt: seenAt } });
    await kit.http.get(`${AUTH}/me`).set('Authorization', `Bearer ${idle}`).set(ADMIN_BACKGROUND_HEADER, '1').expect(200);
    expect((await kit.prisma.session.findFirstOrThrow({ where: { userId: user.id } })).lastSeenAt).toEqual(seenAt);
    const idleMinutes = await settings.get(authSettings.sessionIdleMinutes);
    await kit.prisma.session.updateMany({ where: { userId: user.id }, data: { lastSeenAt: new Date(Date.now() - idleMinutes * 60_000 - 1000) } });
    expect((await me(idle).expect(401)).body.error.code).toBe('SESSION_IDLE_TIMEOUT');
  });

  it('does not make web writes accept a foreign or missing Origin with bearer credentials', async () => {
    const user = await kit.createUser();
    const token = (await login(user).expect(200)).body.data.token;
    await kit.http.post('/api/v1/auth/step-up').set('Authorization', `Bearer ${token}`).send({ password: user.password }).expect(403);
    await kit.http.post('/api/v1/auth/step-up').set('Origin', 'https://evil.example').set('Authorization', `Bearer ${token}`).send({ password: user.password }).expect(403);
    await kit.http.get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`).expect(401);
    await kit.http.post('/api/v1/auth/step-up').set('Origin', kit.origin)
      .set('Authorization', `Bearer ${token}`).send({ password: user.password }).expect(401);
  });

  it('reloads the current role and assignment scope instead of trusting the role at sign-in', async () => {
    const user = await kit.createUser({ role: 'ADMIN' });
    const token = (await login(user).expect(200)).body.data.token;
    expect((await me(token).expect(200)).body.data.permissions).toContain('users.list');
    await kit.prisma.user.update({ where: { id: user.id }, data: { role: 'UMPIRE' } });
    const current = (await me(token).expect(200)).body.data;
    expect(current.role).toBe('UMPIRE');
    expect(current.permissions).not.toContain('users.list');
    expect((await kit.http.get(MATCHES).set('Authorization', `Bearer ${token}`).expect(200)).body.data).toEqual([]);
  });
});
