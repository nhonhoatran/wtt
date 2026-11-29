import { describe, expect, it } from 'vitest';
import { appSettingRegistry } from './app-setting-registry.js';
import {
  PUBLIC_SESSION_COOKIE,
  publicEmailBody,
  publicResetPasswordBody,
  publicSignInBody,
  publicSignUpBody,
  publicUpdateNameBody,
} from './public-auth-contract.js';

const validSignUp = { name: 'An', email: 'a@b.vn', password: '12345678', locale: 'vi', acceptPrivacy: true } as const;

describe('public auth contract', () => {
  it('normalises email (trim + lowercase)', () => {
    expect(publicSignInBody.parse({ email: '  User@Example.COM ', password: '12345678', locale: 'en' }).email).toBe('user@example.com');
    expect(publicEmailBody.safeParse({ email: 'not-an-email', locale: 'vi' }).success).toBe(false);
    expect(publicEmailBody.safeParse({ email: `${'a'.repeat(250)}@b.vn`, locale: 'vi' }).success).toBe(false);
  });

  it('enforces password bounds 8..128 without trimming', () => {
    const pw = (n: number) => publicSignUpBody.safeParse({ ...validSignUp, password: 'x'.repeat(n) }).success;
    expect([pw(7), pw(8), pw(128), pw(129)]).toEqual([false, true, true, false]);
    expect(publicSignUpBody.parse({ ...validSignUp, password: '  abcdef  ' }).password).toBe('  abcdef  ');
    expect(publicResetPasswordBody.safeParse({ token: 't', newPassword: 'short' }).success).toBe(false);
  });

  it('enforces name bounds 1..120 after trim', () => {
    const name = (v: string) => publicUpdateNameBody.safeParse({ name: v }).success;
    expect([name(''), name('   '), name('a'), name('a'.repeat(120)), name('a'.repeat(121))]).toEqual([false, false, true, true, false]);
  });

  it('accepts only vi or en locale', () => {
    expect(publicSignInBody.safeParse({ email: 'a@b.vn', password: '12345678', locale: 'fr' }).success).toBe(false);
    expect(publicSignInBody.safeParse({ email: 'a@b.vn', password: '12345678', locale: 'en' }).success).toBe(true);
  });

  it('requires privacy acceptance to be literally true', () => {
    expect(publicSignUpBody.safeParse({ ...validSignUp, acceptPrivacy: false }).success).toBe(false);
    expect(publicSignUpBody.safeParse({ ...validSignUp, acceptPrivacy: 'true' }).success).toBe(false);
    const { acceptPrivacy: _omitted, ...missing } = validSignUp;
    expect(publicSignUpBody.safeParse(missing).success).toBe(false);
  });

  it('uses a session cookie name distinct from the admin one', () => {
    expect(PUBLIC_SESSION_COOKIE.startsWith('__Secure-kamito-public.')).toBe(true);
    expect(PUBLIC_SESSION_COOKIE).not.toContain('better-auth');
  });

  it('registers the public account settings under their own group with unique keys', () => {
    const keys = Object.values(appSettingRegistry).map((d) => d.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(appSettingRegistry.publicAuthMailEmailMax.group).toBe('publicAccounts');
    expect(appSettingRegistry.publicAuthWindowSeconds.defaultValue).toBe(900);
  });
});
