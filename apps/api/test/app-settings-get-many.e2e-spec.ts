import { Prisma } from '@kamito/db';
import { type AppSettingDefinition, appSettingRegistry, contentSettings, publicSiteDisplaySettings, publicSiteSettings, rankingSettings, tournamentSettings } from '@kamito/shared';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { AuditService } from '../src/common/audit/audit.service.js';
import { AppSettingsService } from '../src/modules/settings/app-settings.service.js';
import { AuthTestKit } from './support/auth-test-kit.js';

// The 15 definitions /site reads, in the order PublicSiteQuery.config() passes them.
const siteDefs = [
  appSettingRegistry.siteName,
  publicSiteSettings.rateLimitWindowSeconds,
  publicSiteSettings.rateLimitMaxRequests,
  publicSiteSettings.rateLimitSearchMaxRequests,
  publicSiteSettings.rateLimitMaxTrackedIps,
  contentSettings.contactRateWindowSeconds,
  contentSettings.contactRateMaxRequests,
  publicSiteDisplaySettings.navItems,
  publicSiteDisplaySettings.socialLinks,
  publicSiteDisplaySettings.tagline,
  publicSiteDisplaySettings.registrationUrl,
  rankingSettings.expiringSoonDays,
  rankingSettings.pointsGuidePageSlug,
  publicSiteDisplaySettings.matchRelatedLimit,
  tournamentSettings.defaultTimezone,
] as const;

let kit: AuthTestKit;
let settings: AppSettingsService;
beforeAll(async () => {
  kit = await AuthTestKit.start();
  settings = new AppSettingsService(kit.prisma, kit.app.get(AuditService));
});
afterAll(async () => { await kit?.close(); });

it('getMany equals one get() per definition, in order', async () => {
  const many = await settings.getMany(siteDefs);
  const single = await Promise.all(siteDefs.map((def) => settings.get(def as AppSettingDefinition)));
  expect(many).toHaveLength(15);
  expect(many).toEqual(single);
});

it('getMany issues a single appSetting query', async () => {
  const calls: string[] = [];
  const counting = new AppSettingsService(
    new Proxy(kit.prisma, {
      get(target, prop, receiver) {
        if (prop !== 'appSetting') return Reflect.get(target, prop, receiver);
        return new Proxy(target.appSetting, { get(model, method, r) { calls.push(String(method)); return Reflect.get(model, method, r); } });
      },
    }),
    kit.app.get(AuditService),
  );
  await counting.getMany(siteDefs);
  expect(calls).toEqual(['findMany']);
});

it('resolves a stored override, an invalid stored value and a missing key like get()', async () => {
  const [overridden, invalid] = [publicSiteSettings.rateLimitMaxRequests, publicSiteSettings.rateLimitWindowSeconds];
  const missing = publicSiteSettings.rateLimitSearchMaxRequests;
  const original = await kit.prisma.appSetting.findMany({ where: { key: { in: [overridden.key, invalid.key, missing.key] } } });
  try {
    await kit.prisma.appSetting.deleteMany({ where: { key: { in: [overridden.key, invalid.key, missing.key] } } });
    await kit.prisma.appSetting.create({ data: { key: overridden.key, value: overridden.defaultValue + 7 } });
    await kit.prisma.appSetting.create({ data: { key: invalid.key, value: 'not-a-number' } });
    const [a, b, c] = await settings.getMany([overridden, invalid, missing] as const);
    expect(a).toBe(overridden.defaultValue + 7);
    expect(b).toBe(invalid.defaultValue);
    expect(c).toBe(missing.defaultValue);
    expect([a, b, c]).toEqual(await Promise.all([settings.get(overridden), settings.get(invalid), settings.get(missing)]));
  } finally {
    await kit.prisma.appSetting.deleteMany({ where: { key: { in: [overridden.key, invalid.key, missing.key] } } });
    for (const row of original) await kit.prisma.appSetting.create({ data: { ...row, value: row.value === null ? Prisma.JsonNull : row.value } });
  }
});
