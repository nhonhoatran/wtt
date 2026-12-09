import { randomInt, randomUUID } from 'node:crypto';
import { authSettings, resolveAppSetting } from '@kamito/shared';
import { test, expect } from './support/content-fixture';
import { withContentAdmin } from './support/content-admin';

test('temporary admin logins are independent while one IP still reaches the default sign-in limit', async ({ cms, request }) => {
  const maxRow = await cms.db.appSetting.findUnique({ where: { key: authSettings.loginIpMaxAttempts.key } });
  const windowRow = await cms.db.appSetting.findUnique({ where: { key: authSettings.loginIpWindowSeconds.key } });
  const max = resolveAppSetting(authSettings.loginIpMaxAttempts, maxRow?.value);
  expect(max).toBe(authSettings.loginIpMaxAttempts.defaultValue);
  expect(resolveAppSetting(authSettings.loginIpWindowSeconds, windowRow?.value)).toBe(authSettings.loginIpWindowSeconds.defaultValue);

  const api = process.env.API_INTERNAL_URL!.replace(/\/+$/, '');
  const adminEmail = `${cms.tag}-admin@test.kamito.local`;
  const addresses = new Set<string>();
  for (let index = 0; index <= max; index += 1) {
    await withContentAdmin(cms, request, async (cookie) => {
      const me = await request.get(`${api}/api/v1/auth/me`, { headers: { Cookie: cookie } });
      expect(me.status()).toBe(200);
      const session = await cms.db.session.findFirstOrThrow({
        where: { user: { email: adminEmail } }, select: { ipAddress: true },
      });
      expect(session.ipAddress).toMatch(/^10\.\d+\.\d+\.\d+$/);
      addresses.add(session.ipAddress!);
    });
    expect(await cms.db.user.count({ where: { email: adminEmail } })).toBe(0);
  }
  expect(addresses.size).toBe(max + 1);

  const ip = `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;
  for (let index = 0; index <= max; index += 1) {
    const signIn = await request.post(`${api}/api/v1/auth/sign-in/email`, {
      headers: { Origin: new URL(process.env.ADMIN_PUBLIC_URL!).origin, 'X-Forwarded-For': ip },
      data: { email: `missing-${randomUUID()}@test.kamito.local`, password: `Wrong-${randomUUID()}` },
    });
    expect(signIn.status()).toBe(index < max ? 401 : 429);
    if (index === max) expect(Number(signIn.headers()['retry-after'])).toBeGreaterThan(0);
  }
});
