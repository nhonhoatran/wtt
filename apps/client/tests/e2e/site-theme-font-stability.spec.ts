import { test, expect } from './support/content-fixture';
import { withSiteTheme } from './support/content-settings';
import { revalidateEvent } from './support/matchday-board-world';

test.describe.configure({ mode: 'serial' }); // The setting is global: run with --workers=1.

for (const width of [390, 412]) for (const locale of ['vi', 'en'] as const) {
  for (const suffix of ['', '/draws/MS']) {
    test(`${locale} NATIONAL ${width}px ${suffix ? 'compact' : 'overview'} stays in place when its font loads`, async ({ page, context, cms, world }, testInfo) => {
      let releaseFonts: () => void = () => undefined;
      const permitFonts = new Promise<void>((resolve) => { releaseFonts = resolve; });
      await context.route('**/*.woff2', async (route) => { await permitFonts; await route.continue(); });
      const geometry = () => page.evaluate(() => ({
        top: document.querySelector('main#content > .container')!.getBoundingClientRect().top,
        fits: document.documentElement.scrollWidth <= innerWidth,
        nationalFontLoaded: [...document.fonts].some((face) => face.family === 'Be Vietnam Pro' && face.status === 'loaded'),
      }));
      const before = await cms.db.event.findUniqueOrThrow({ where: { slug: world.world.slug }, select: { id: true, name: true, nameEn: true } });
      try {
        // Fixed label keeps the original near-wrap case independent of the fixture's random slug.
        await cms.db.event.update({ where: { id: before.id }, data: { name: 'Entries c286be', nameEn: 'Entries c286be' } });
        await revalidateEvent(world.world.slug, [world.groupMatchNo, world.playedMatchNo]);
        await page.setViewportSize({ width, height: 844 });
        await withSiteTheme(cms, 'NATIONAL', async () => {
          await page.goto(`/${locale}/events/${world.world.slug}${suffix}`, { waitUntil: 'domcontentloaded' });
          await expect(page.locator('html')).toHaveAttribute('data-site-theme', 'national');
          await expect(page.locator('[data-event-hero] h1')).toBeVisible();
          await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
          const fallback = await geometry();
          expect(fallback.nationalFontLoaded).toBe(false);
          releaseFonts();
          await page.evaluate(() => document.fonts.ready);
          await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
          const loaded = await geometry();
          await testInfo.attach('font-load-position.json', { body: JSON.stringify({ width, locale, suffix, fallback, loaded }, null, 2), contentType: 'application/json' });
          expect(loaded.nationalFontLoaded).toBe(true);
          expect(fallback.fits && loaded.fits).toBe(true);
          expect(Math.abs(loaded.top - fallback.top), 'Loading the national font must not move the event content').toBeLessThanOrEqual(0.5);
          await page.screenshot({ path: testInfo.outputPath('national-font-loaded.png'), fullPage: true });

          // Long user-provided labels may wrap naturally; keep them readable without clipping or overflow.
          await page.evaluate(({ locale }) => {
            document.querySelector('[data-event-hero] h1')!.textContent = locale === 'vi'
              ? 'Giải vô địch bóng bàn Quốc gia năm 2027 tranh Cúp VTTF'
              : '2027 National Table Tennis Championships for the VTTF Cup';
            document.querySelector('[data-event-hero] span[class*="_badge"]')!.textContent = locale === 'vi'
              ? 'Hệ thống giải Vô địch Quốc gia Liên đoàn Bóng bàn Việt Nam'
              : 'Vietnam Table Tennis Federation National Championships Series';
          }, { locale });
          const longLabels = await page.evaluate(() => ({
            fits: document.documentElement.scrollWidth <= innerWidth,
            clipped: [...document.querySelectorAll<HTMLElement>('[data-event-hero] h1, [data-event-hero] span[class*="_badge"]')]
              .filter((element) => element.scrollWidth > element.clientWidth + 1).map((element) => element.textContent),
          }));
          expect(longLabels.fits).toBe(true);
          expect(longLabels.clipped).toEqual([]);
          await page.screenshot({ path: testInfo.outputPath('national-long-labels.png'), fullPage: true });
        });
      } finally {
        releaseFonts();
        await cms.db.event.update({ where: { id: before.id }, data: { name: before.name, nameEn: before.nameEn } });
        await revalidateEvent(world.world.slug, [world.groupMatchNo, world.playedMatchNo]);
      }
    });
  }
}
