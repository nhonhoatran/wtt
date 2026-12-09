import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { appSettingRegistry, contentSettings, publicAuthSettings, publicPwaSettings, publicSiteDisplaySettings, publicSiteSettings, rankingSettings, SSR_SECRET_HEADER, tournamentSettings } from '@kamito/shared';
import { Prisma, type AppSetting } from '@kamito/db';
import { AppSettingsService } from '../src/modules/settings/app-settings.service.js';
import { AuthTestKit } from './support/auth-test-kit.js';
import { cleanupFixtures, createEventFixtures, type Fixtures } from './support/entries-fixtures.js';
import { PUBLIC, publicGet, sortedPaths } from './support/public-api-kit.js';

const SETTINGS = '/api/v1/admin/settings';
const MAX_REQUESTS_KEY = publicSiteSettings.rateLimitMaxRequests.key;
const SITE_SETTINGS = [appSettingRegistry.siteName, ...Object.values(publicSiteSettings), ...Object.values(publicSiteDisplaySettings), rankingSettings.expiringSoonDays, rankingSettings.pointsGuidePageSlug, tournamentSettings.defaultTimezone, tournamentSettings.featuredEventId, contentSettings.homeSections, publicAuthSettings.publicAccountsEnabled, ...Object.values(publicPwaSettings)];
const SITE_SETTING_KEYS = SITE_SETTINGS.map((setting) => setting.key);

describe('public site config and sitemap API (real Postgres)', () => {
  let kit: AuthTestKit;
  let cookie: string;
  let secret: string;
  let savedSettings: AppSetting[] | undefined;
  const fixtures: Record<'published' | 'draft' | 'cancelled', Fixtures | undefined> = { published: undefined, draft: undefined, cancelled: undefined };
  const slugs: Record<string, string> = {};

  const site = () => publicGet(kit, secret, 'site');
  const sitemap = () => publicGet(kit, secret, 'sitemap');
  const sitemapSlugs = async () => (await sitemap().expect(200)).body.data.events.map((e: { slug: string }) => e.slug) as string[];

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    secret = process.env.SSR_INTERNAL_SECRET!;
    cookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    // Isolate only this endpoint's settings; restore the original rows even when setup or an assertion fails.
    savedSettings = await kit.prisma.appSetting.findMany({ where: { key: { in: SITE_SETTING_KEYS } } });
    // site.name has no admin editor; the service reset also invalidates the in-process setting cache.
    for (const setting of SITE_SETTINGS) await kit.app.get(AppSettingsService).reset(setting);
    for (const key of ['published', 'draft', 'cancelled'] as const) {
      const fx = await createEventFixtures(kit, cookie, ['MS']);
      fixtures[key] = fx;
      slugs[key] = (await kit.prisma.event.findUniqueOrThrow({ where: { id: fx.eventId } })).slug;
    }
    await kit.prisma.event.update({ where: { id: fixtures.published!.eventId }, data: { publishStatus: 'PUBLISHED' } });
    await kit.prisma.event.update({ where: { id: fixtures.cancelled!.eventId }, data: { publishStatus: 'PUBLISHED', isCancelled: true } });
  }, 120_000);

  afterAll(async () => {
    if (!kit) return;
    try {
      if (savedSettings) {
        const originals = savedSettings;
        await kit.prisma.$transaction(async (tx) => {
          await tx.appSetting.deleteMany({ where: { key: { in: SITE_SETTING_KEYS } } });
          for (const row of originals) await tx.appSetting.create({ data: { ...row, value: row.value === null ? Prisma.JsonNull : row.value } });
        });
      }
      for (const fx of Object.values(fixtures)) await cleanupFixtures(kit, fx);
    } finally { await kit.close(); }
  }, 60_000);

  it('serves the site name and rate limits with the whitelisted fields', async () => {
    const { data } = (await site().expect(200)).body;
    expect(sortedPaths(data)).toEqual([
      'contactRateLimit', 'contactRateLimit.maxRequests', 'contactRateLimit.windowSeconds',
      'display', 'display.logo', 'display.logoStyle', 'display.matchRelatedLimit', 'display.navItems', 'display.navItems[].key', 'display.rankingExpiringSoonDays', 'display.rankingPointsGuideSlug', 'display.registrationUrl', 'display.showMatchPath', 'display.showMatchSummary', 'display.socialLinks', 'display.tagline', 'display.theme', 'display.timezone',
      'publicAccountsEnabled',
      'pwa', 'pwa.enabled', 'pwa.shortName',
      'rateLimit', 'rateLimit.maxRequests', 'rateLimit.maxTrackedIps', 'rateLimit.searchMaxRequests', 'rateLimit.windowSeconds', 'siteName', 'siteName.en', 'siteName.vi',
    ]);
  });

  it('returns the setting defaults when nothing is overridden', async () => {
    const { data } = (await site().expect(200)).body;
    expect(data.siteName).toEqual(appSettingRegistry.siteName.defaultValue);
    expect(data.rateLimit).toEqual({
      windowSeconds: publicSiteSettings.rateLimitWindowSeconds.defaultValue,
      maxRequests: publicSiteSettings.rateLimitMaxRequests.defaultValue,
      searchMaxRequests: publicSiteSettings.rateLimitSearchMaxRequests.defaultValue,
      maxTrackedIps: publicSiteSettings.rateLimitMaxTrackedIps.defaultValue,
    });
    expect(data.display).toEqual({
      theme: 'CLASSIC',
      logo: null,
      logoStyle: 'WORDMARK',
      navItems: publicSiteDisplaySettings.navItems.defaultValue,
      socialLinks: [],
      tagline: null,
      registrationUrl: '',
      rankingExpiringSoonDays: rankingSettings.expiringSoonDays.defaultValue,
      rankingPointsGuideSlug: null,
      matchRelatedLimit: publicSiteDisplaySettings.matchRelatedLimit.defaultValue,
      showMatchSummary: false,
      showMatchPath: true,
      timezone: tournamentSettings.defaultTimezone.defaultValue,
    });
  });

  it('switches only the public theme through audited settings and rejects unknown CSS values', async () => {
    const key = publicSiteDisplaySettings.theme.key;
    await kit.write('put', `${SETTINGS}/${key}`, cookie, { value: 'NATIONAL' }).expect(200);
    try {
      expect((await site().expect(200)).body.data.display.theme).toBe('NATIONAL');
      await kit.write('put', `${SETTINGS}/${key}`, cookie, { value: 'red;display:none' }).expect(422);
      expect((await site().expect(200)).body.data.display.theme).toBe('NATIONAL');
      expect(await kit.prisma.auditLog.count({ where: { entityId: key } })).toBeGreaterThan(0);
    } finally {
      await kit.write('delete', `${SETTINGS}/${key}`, cookie).expect(200);
    }
    expect((await site().expect(200)).body.data.display.theme).toBe('CLASSIC');
  });

  it('reports the public accounts master switch: open by default, follows /settings', async () => {
    expect((await site().expect(200)).body.data.publicAccountsEnabled).toBe(true);
    const key = publicAuthSettings.publicAccountsEnabled.key;
    await kit.write('put', `${SETTINGS}/${key}`, cookie, { value: false }).expect(200);
    try {
      expect((await site().expect(200)).body.data.publicAccountsEnabled).toBe(false);
    } finally {
      await kit.write('delete', `${SETTINGS}/${key}`, cookie).expect(200);
    }
    expect((await site().expect(200)).body.data.publicAccountsEnabled).toBe(true);
  });

  it('reports the installable-site switch: off and empty by default, follows /settings, rejects a 13-char short name', async () => {
    expect((await site().expect(200)).body.data.pwa).toEqual({ enabled: false, shortName: '' });
    const enabledKey = publicPwaSettings.pwaEnabled.key;
    const shortNameKey = publicPwaSettings.pwaShortName.key;
    await kit.write('put', `${SETTINGS}/${shortNameKey}`, cookie, { value: '1234567890123' }).expect(422);
    await kit.write('put', `${SETTINGS}/${enabledKey}`, cookie, { value: true }).expect(200);
    await kit.write('put', `${SETTINGS}/${shortNameKey}`, cookie, { value: 'VTTF' }).expect(200);
    try {
      expect((await site().expect(200)).body.data.pwa).toEqual({ enabled: true, shortName: 'VTTF' });
    } finally {
      await kit.write('delete', `${SETTINGS}/${enabledKey}`, cookie).expect(200);
      await kit.write('delete', `${SETTINGS}/${shortNameKey}`, cookie).expect(200);
    }
    expect((await site().expect(200)).body.data.pwa).toEqual({ enabled: false, shortName: '' });
  });

  it('serves display settings changed on /settings and rejects unsafe links', async () => {
    const put = (key: string, value: unknown) => kit.write('put', `${SETTINGS}/${key}`, cookie, { value });
    const links = [{ platform: 'facebook', url: 'https://facebook.com/kamito' }];
    await put(publicSiteDisplaySettings.socialLinks.key, links).expect(200);
    await put(publicSiteDisplaySettings.navItems.key, [{ key: 'events', labelVi: 'Giải' }, { key: 'news' }]).expect(200);
    await put(publicSiteDisplaySettings.registrationUrl.key, 'https://dangky.example.vn').expect(200);
    await put(rankingSettings.expiringSoonDays.key, 14).expect(200);
    await put(rankingSettings.pointsGuidePageSlug.key, 'cach-tinh-diem').expect(200);
    await put(publicSiteDisplaySettings.matchRelatedLimit.key, 6).expect(200);
    await put(publicSiteDisplaySettings.matchShowSummary.key, true).expect(200);
    await put(publicSiteDisplaySettings.matchShowPath.key, false).expect(200);
    await put(tournamentSettings.defaultTimezone.key, 'Asia/Bangkok').expect(200);
    const tagline = { vi: 'Giải đấu bóng bàn', en: 'Table tennis tournaments' };
    await put(publicSiteDisplaySettings.tagline.key, tagline).expect(200);
    try {
      expect((await site().expect(200)).body.data.display.tagline).toEqual(tagline);
      expect((await put(publicSiteDisplaySettings.tagline.key, { vi: 'Chỉ tiếng Việt', en: '' })).status).toBe(422);
      expect((await put(publicSiteDisplaySettings.tagline.key, { vi: '  ', en: 'English only' })).status).toBe(422);
      expect((await site().expect(200)).body.data.display.tagline).toEqual(tagline);
      const { display } = (await site().expect(200)).body.data;
      expect(display.socialLinks).toEqual(links);
      expect(display.navItems).toEqual([{ key: 'events', labelVi: 'Giải' }, { key: 'news' }]);
      expect(display.registrationUrl).toBe('https://dangky.example.vn');
      expect(display.rankingExpiringSoonDays).toBe(14);
      expect(display).toMatchObject({ rankingPointsGuideSlug: 'cach-tinh-diem', matchRelatedLimit: 6, showMatchSummary: true, showMatchPath: false, timezone: 'Asia/Bangkok' });
      expect((await put(publicSiteDisplaySettings.matchShowPath.key, 'yes')).status).toBe(422);
      expect((await put(rankingSettings.pointsGuidePageSlug.key, 'a/b')).status).toBe(422);
      expect((await put(publicSiteDisplaySettings.matchRelatedLimit.key, 13)).status).toBe(422);
      expect((await put(tournamentSettings.defaultTimezone.key, 'Mars/Base')).status).toBe(422);
      await put(rankingSettings.pointsGuidePageSlug.key, '').expect(200);
      expect((await site().expect(200)).body.data.display.rankingPointsGuideSlug).toBeNull();
      expect((await put(publicSiteDisplaySettings.socialLinks.key, [{ platform: 'facebook', url: 'javascript:alert(1)' }])).status).toBe(422);
      expect((await put(publicSiteDisplaySettings.navItems.key, [{ key: 'news' }, { key: 'news' }])).status).toBe(422);
      expect((await put(publicSiteDisplaySettings.registrationUrl.key, 'http://insecure.example')).status).toBe(422);
    } finally {
      for (const setting of [publicSiteDisplaySettings.socialLinks, publicSiteDisplaySettings.navItems, publicSiteDisplaySettings.registrationUrl, publicSiteDisplaySettings.tagline, publicSiteDisplaySettings.matchRelatedLimit, publicSiteDisplaySettings.matchShowSummary, publicSiteDisplaySettings.matchShowPath, rankingSettings.expiringSoonDays, rankingSettings.pointsGuidePageSlug, tournamentSettings.defaultTimezone]) {
        await kit.write('delete', `${SETTINGS}/${setting.key}`, cookie).expect(200);
      }
    }
  });

  it('reflects a /settings change and falls back to the default after reset', async () => {
    const original = publicSiteSettings.rateLimitMaxRequests.defaultValue;
    await kit.write('put', `${SETTINGS}/${MAX_REQUESTS_KEY}`, cookie, { value: original + 1 }).expect(200);
    try {
      expect((await site().expect(200)).body.data.rateLimit.maxRequests).toBe(original + 1);
    } finally {
      await kit.write('delete', `${SETTINGS}/${MAX_REQUESTS_KEY}`, cookie).expect(200);
    }
    expect((await site().expect(200)).body.data.rateLimit.maxRequests).toBe(original);
  });

  it('picks the home hero event: pinned public event, else a fallback, null when the hero section is off', async () => {
    const put = (def: { key: string }, value: unknown) => kit.write('put', `${SETTINGS}/${def.key}`, cookie, { value }).expect(200);
    const hero = async () => (await publicGet(kit, secret, 'home').expect(200)).body.data.heroEventSlug as string | null;
    try {
      await put(tournamentSettings.featuredEventId, fixtures.published!.eventId);
      expect(await hero()).toBe(slugs.published);
      await put(tournamentSettings.featuredEventId, fixtures.draft!.eventId);
      expect(await hero()).not.toBe(slugs.draft);
      await put(tournamentSettings.featuredEventId, fixtures.published!.eventId);
      await put(contentSettings.homeSections, { ...contentSettings.homeSections.defaultValue, hero: false });
      expect(await hero()).toBeNull();
    } finally {
      for (const def of [tournamentSettings.featuredEventId, contentSettings.homeSections]) await kit.write('delete', `${SETTINGS}/${def.key}`, cookie).expect(200);
    }
  });

  it('lists only published, non-cancelled events in the sitemap, with ISO updatedAt', async () => {
    const { data } = (await sitemap().expect(200)).body;
    expect(Object.keys(data).sort()).toEqual(['articles', 'events', 'matches', 'pages', 'videos']);
    const listed = await sitemapSlugs();
    expect(listed).toContain(slugs.published);
    expect(listed).not.toContain(slugs.draft);
    expect(listed).not.toContain(slugs.cancelled);
    const entry = data.events.find((e: { slug: string }) => e.slug === slugs.published);
    expect(sortedPaths(entry)).toEqual([
      'slug', 'subEvents', 'subEvents[].code', 'subEvents[].drawKinds', 'subEvents[].entryCount', 'subEvents[].hasGroups',
      'tabs', 'tabs.info', 'tabs.matches', 'updatedAt',
    ]);
    expect(new Date(entry.updatedAt).toISOString()).toBe(entry.updatedAt);
  });

  it('follows publish status changes in the sitemap', async () => {
    const id = fixtures.draft!.eventId;
    await kit.prisma.event.update({ where: { id }, data: { publishStatus: 'PUBLISHED' } });
    expect(await sitemapSlugs()).toContain(slugs.draft);
    await kit.prisma.event.update({ where: { id }, data: { publishStatus: 'DRAFT' } });
    expect(await sitemapSlugs()).not.toContain(slugs.draft);
  });

  it.each(['site', 'sitemap'])('rejects /%s without or with a wrong SSR secret', async (path) => {
    for (const header of [null, 'wrong-secret', `${secret}x`]) {
      const req = kit.http.get(`${PUBLIC}/${path}`);
      const res = await (header === null ? req : req.set(SSR_SECRET_HEADER, header));
      expect({ header, status: res.status }).toEqual({ header, status: 403 });
      expect(res.body.error?.code ?? res.body.code).toBe('SSR_ONLY');
    }
  });
});
