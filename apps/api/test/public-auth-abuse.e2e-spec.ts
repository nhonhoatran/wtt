import { publicAuthSettings } from '@kamito/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomIp } from './support/auth-test-kit.js';
import { hasSessionCookie, PASSWORD, PublicAuthKit } from './support/public-auth-kit.js';

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

describe('public auth: enumeration, abuse limits, guards (real Postgres + Redis)', () => {
  let pa: PublicAuthKit;
  beforeAll(async () => { pa = await PublicAuthKit.start(); }, 90_000);
  afterAll(async () => { if (pa) await pa.close(); }, 60_000);

  const shape = (res: { status: number; body: unknown; headers: Record<string, unknown> }) =>
    ({ status: res.status, body: res.body, cookie: hasSessionCookie(res.headers['set-cookie'] as string[] | undefined) });

  it('sign-up answers new, verified-duplicate and unverified-duplicate emails identically and sends no cookie', async () => {
    const verified = await pa.createVerifiedUser('dup-verified');
    const unverifiedEmail = pa.email('dup-unverified');
    const fresh = await pa.post('sign-up', pa.signUpBody(unverifiedEmail)).expect(202);
    await pa.latestMail(unverifiedEmail, 'VERIFY_EMAIL');
    const verifiedMails = await pa.mailCount(verified.email);

    const duplicateVerified = await pa.post('sign-up', pa.signUpBody(verified.email)).expect(202);
    const duplicateUnverified = await pa.post('sign-up', pa.signUpBody(unverifiedEmail)).expect(202);
    expect(shape(duplicateVerified)).toEqual(shape(fresh));
    expect(shape(duplicateUnverified)).toEqual(shape(fresh));
    expect(fresh.body).toEqual({ data: { accepted: true } });
    await pa.settle();
    expect(await pa.mailCount(verified.email)).toBe(verifiedMails);
    expect(await pa.mailCount(unverifiedEmail, 'VERIFY_EMAIL')).toBe(1);
    expect(await pa.prisma.publicUser.count({ where: { email: { in: [verified.email, unverifiedEmail] } } })).toBe(2);
  });

  it('forgot-password and resend-verification answer unknown, unverified and verified emails identically', async () => {
    const verified = await pa.createVerifiedUser('mail-verified');
    const unverified = pa.email('mail-unverified');
    await pa.post('sign-up', pa.signUpBody(unverified)).expect(202);
    await pa.latestMail(unverified, 'VERIFY_EMAIL');
    const unknown = pa.email('mail-unknown');
    const body = (email: string) => ({ email, locale: 'vi' });

    const forgot = [];
    for (const email of [unknown, verified.email]) forgot.push(shape(await pa.post('forgot-password', body(email)).expect(202)));
    expect(forgot[1]).toEqual(forgot[0]);
    await pa.latestMail(verified.email, 'RESET_PASSWORD');
    expect(await pa.mailCount(unknown)).toBe(0);

    const resend = [];
    for (const email of [unknown, unverified, verified.email]) resend.push(shape(await pa.post('resend-verification', body(email)).expect(202)));
    expect(resend[1]).toEqual(resend[0]);
    expect(resend[2]).toEqual(resend[0]);
    expect(resend[0]!.body).toEqual({ data: { accepted: true } });
    await pa.latestMail(unverified, 'VERIFY_EMAIL', 1);
    await pa.settle();
    expect(await pa.mailCount(unknown)).toBe(0);
    expect(await pa.mailCount(verified.email, 'VERIFY_EMAIL')).toBe(1);
  });

  it('sign-in does not distinguish an unknown email from a wrong password', async () => {
    const account = await pa.createVerifiedUser('signin');
    const unknown = await pa.post('sign-in', { email: pa.email('ghost'), password: PASSWORD, locale: 'vi' }).expect(401);
    const wrong = await pa.post('sign-in', { email: account.email, password: 'Wrong-Password-1', locale: 'vi' }).expect(401);
    expect(wrong.body).toEqual(unknown.body);
    expect(unknown.body.error.code).toBe('INVALID_EMAIL_OR_PASSWORD');
    expect(hasSessionCookie(wrong.headers['set-cookie'])).toBe(false);
  });

  it('a duplicate sign-up spends the password hash like a new one (timing parity by median ratio)', async () => {
    const account = await pa.createVerifiedUser('timing');
    const time = async (email: string) => {
      const start = performance.now();
      await pa.post('sign-up', pa.signUpBody(email)).expect(202);
      return performance.now() - start;
    };
    const fresh: number[] = [];
    const duplicate: number[] = [];
    for (let run = 0; run < 5; run++) {
      fresh.push(await time(pa.email('timing-new')));
      duplicate.push(await time(account.email));
    }
    expect(median(duplicate)).toBeGreaterThanOrEqual(median(fresh) * 0.5);
  });

  it('drops honeypot submissions without creating users or mail', async () => {
    const email = pa.email('honey');
    const signUp = await pa.post('sign-up', pa.signUpBody(email, 'vi', { website: 'spam.example.test' })).expect(202);
    expect(signUp.body).toEqual({ data: { accepted: true } });
    expect(await pa.prisma.publicUser.count({ where: { email } })).toBe(0);
    const account = await pa.createVerifiedUser('honey-mail');
    const mails = await pa.mailCount(account.email);
    await pa.post('forgot-password', { email: account.email, locale: 'vi', website: 'x' }).expect(202);
    await pa.post('resend-verification', { email: account.email, locale: 'vi', website: 'x' }).expect(202);
    await pa.settle();
    expect(await pa.mailCount(account.email)).toBe(mails);
  });

  it('rate limits sign-up, sign-in and mail requests per IP with Retry-After, and caps mail per address silently', async () => {
    await pa.setSetting(publicAuthSettings.publicAuthWindowSeconds.key, 86_400);
    await pa.setSetting(publicAuthSettings.publicAuthSignUpIpMax.key, 1);
    await pa.setSetting(publicAuthSettings.publicAuthSignInIpMax.key, 3);
    await pa.setSetting(publicAuthSettings.publicAuthMailIpMax.key, 1);
    await pa.setSetting(publicAuthSettings.publicAuthMailEmailMax.key, 2);

    const signUpIp = randomIp();
    await pa.post('sign-up', pa.signUpBody(pa.email('rate-a')), { ip: signUpIp }).expect(202);
    const rejectedEmail = pa.email('rate-b');
    const limitedUp = await pa.post('sign-up', pa.signUpBody(rejectedEmail), { ip: signUpIp }).expect(429);
    expect(limitedUp.body.error.code).toBe('RATE_LIMITED');
    expect(Number(limitedUp.headers['retry-after'])).toBeGreaterThan(0);
    expect(await pa.prisma.publicUser.count({ where: { email: rejectedEmail } })).toBe(0);

    const signInIp = randomIp();
    const credentials = { email: pa.email('rate-signin'), password: PASSWORD, locale: 'vi' };
    for (let attempt = 0; attempt < 3; attempt++) await pa.post('sign-in', credentials, { ip: signInIp }).expect(401);
    const limitedIn = await pa.post('sign-in', credentials, { ip: signInIp }).expect(429);
    expect(Number(limitedIn.headers['retry-after'])).toBeGreaterThan(0);
    await pa.post('verify-email', { token: 'x' }, { ip: signInIp }).expect(429);
    await pa.post('reset-password', { token: 'x', newPassword: PASSWORD }, { ip: signInIp }).expect(429);
    await pa.post('sign-in', credentials, { ip: randomIp() }).expect(401);

    const mailIp = randomIp();
    await pa.post('forgot-password', { email: pa.email('rate-mail'), locale: 'vi' }, { ip: mailIp }).expect(202);
    const limitedMail = await pa.post('resend-verification', { email: pa.email('rate-mail'), locale: 'vi' }, { ip: mailIp }).expect(429);
    expect(Number(limitedMail.headers['retry-after'])).toBeGreaterThan(0);

    // The cap counts every mail kind per address: the sign-up verification mail is 1 of 2, so one reset gets through.
    const target = await pa.createVerifiedUser('rate-cap');
    const baseline = await pa.mailCount(target.email, 'RESET_PASSWORD');
    for (let attempt = 0; attempt < 3; attempt++) {
      await pa.post('forgot-password', { email: target.email, locale: 'vi' }, { ip: randomIp() }).expect(202);
    }
    await pa.latestMail(target.email, 'RESET_PASSWORD', baseline);
    await pa.settle();
    expect(await pa.mailCount(target.email, 'RESET_PASSWORD')).toBe(baseline + 1);
  });

  it('refuses callers without the SSR secret and writes without a valid verified IP', async () => {
    const guardEmail = pa.email('guard');
    const writes: Array<[string, object]> = [
      ['sign-up', pa.signUpBody(guardEmail)],
      ['sign-in', { email: guardEmail, password: PASSWORD, locale: 'vi' }],
      ['verify-email', { token: 'x' }],
      ['resend-verification', { email: guardEmail, locale: 'vi' }],
      ['forgot-password', { email: guardEmail, locale: 'vi' }],
      ['reset-password', { token: 'x', newPassword: PASSWORD }],
    ];
    for (const [path, body] of writes) {
      const noSecret = await pa.post(path, body, { secret: null }).expect(403);
      expect(noSecret.body.error.code).toBe('SSR_ONLY');
      await pa.post(path, body, { secret: 'wrong-secret' }).expect(403);
      const noIp = await pa.post(path, body, { ip: null }).expect(422);
      expect(noIp.body.error.code).toBe('CLIENT_IP_REQUIRED');
      await pa.post(path, body, { ip: 'not-an-ip' }).expect(422);
    }
    await pa.get('me', { secret: null }).expect(403);
    await pa.post('sign-out', {}, { secret: null, ip: null }).expect(403);
    expect(await pa.prisma.publicUser.count({ where: { email: guardEmail } })).toBe(0);
  });
});
