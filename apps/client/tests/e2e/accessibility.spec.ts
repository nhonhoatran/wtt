import AxeBuilder from '@axe-core/playwright';
import { test, expect } from './support/content-fixture';
import { test as registrationTest, signInThroughForm } from './support/online-registration-world';
import { withSiteTheme } from './support/content-settings';

test.describe('public accessibility baseline', () => {
  for (const locale of ['vi', 'en'] as const) {
    test(`${locale} core pages have no axe violations`, async ({ page, world, cms }, testInfo) => {
      test.setTimeout(180_000);
      const paths = [
        `/${locale}`,
        `/${locale}/events`,
        `/${locale}/search`,
        `/${locale}/search?q=${world.world.tag}`,
        `/${locale}/events?q=${world.world.tag}`,
        `/${locale}/events/calendar`,
        `/${locale}/events/${world.world.slug}`,
        `/${locale}/events/${world.world.slug}/matches`,
        `/${locale}/events/${world.world.slug}/draws/MS`,
        `/${locale}/events/${world.world.slug}/draws/MS?round=2`,
        `/${locale}/events/${world.world.slug}/groups/MD`,
        `/${locale}/events/${world.world.slug}/matches/${world.playedMatchNo}`,
        `/${locale}/events/${world.world.slug}/matches/${world.groupMatchNo}`,
        `/${locale}/rankings`,
        `/${locale}/rankings/${world.ranking.code}`,
        `/${locale}/players/${world.ranking.playerSlug}`,
        `/${locale}/news/${cms.articleSlug}`,
        `/${locale}/videos/${cms.videoSlug}`,
        `/${locale}/pages/${cms.pageSlug}`,
        `/${locale}/contact`,
        `/${locale}/sign-in`,
        `/${locale}/sign-in?reset=1`,
        `/${locale}/sign-up`,
        `/${locale}/forgot-password`,
        `/${locale}/verify-email`,
        `/${locale}/reset-password`,
        `/${locale}/account`, // signed out: redirects to sign-in
      ];
      const summaries: object[] = [];
      for (const [index, route] of paths.entries()) {
        await test.step(route, async () => {
          const response = await page.goto(route);
          expect(response?.status(), route).toBe(200);
          await expect(page.locator('main')).toBeVisible();
          await page.evaluate(() => document.fonts.ready);
          const results = await new AxeBuilder({ page })
            .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
            .analyze();
          await testInfo.attach(`axe-${locale}-${index}.json`, {
            body: JSON.stringify(results, null, 2), contentType: 'application/json',
          });
          const violations = results.violations.map(({ id, impact, description, nodes }) => ({
            id, impact, description, elements: nodes.map(({ target }) => target),
          }));
          summaries.push({ route, violations, incompleteRules: results.incomplete.map(({ id }) => id) });
          expect.soft(violations, `${route}: ${JSON.stringify(violations)}`).toEqual([]);
          await page.screenshot({ path: testInfo.outputPath(`accessibility-${locale}-${index}.png`), fullPage: true });
        });
      }
      await testInfo.attach(`axe-${locale}-summary.json`, {
        body: JSON.stringify(summaries, null, 2), contentType: 'application/json',
      });
    });
  }
});

test.describe('NATIONAL theme accessibility', () => {
  for (const locale of ['vi', 'en'] as const) {
    test(`${locale} national theme has no axe violations across the public core`, async ({ page, world, cms }, testInfo) => {
      test.setTimeout(240_000);
      await withSiteTheme(cms, 'NATIONAL', async () => {
        const paths = [
          `/${locale}`, `/${locale}/events`, `/${locale}/search`, `/${locale}/events/calendar`,
          `/${locale}/events/${world.world.slug}`, `/${locale}/events/${world.world.slug}/matches`,
          `/${locale}/events/${world.world.slug}/draws/MS`, `/${locale}/events/${world.world.slug}/groups/MD`,
          `/${locale}/events/${world.world.slug}/matches/${world.playedMatchNo}`, `/${locale}/events/${world.world.slug}/matches/${world.groupMatchNo}`,
          `/${locale}/rankings`, `/${locale}/rankings/${world.ranking.code}`, `/${locale}/players/${world.ranking.playerSlug}`,
          `/${locale}/news/${cms.articleSlug}`, `/${locale}/videos/${cms.videoSlug}`, `/${locale}/pages/${cms.pageSlug}`,
          `/${locale}/contact`, `/${locale}/sign-in`,
        ];
        for (const [index, route] of paths.entries()) {
          const response = await page.goto(route);
          expect(response?.status(), route).toBe(200);
          await expect(page.locator('html')).toHaveAttribute('data-site-theme', 'national');
          await page.evaluate(() => document.fonts.ready);
          const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
          await testInfo.attach(`national-axe-${locale}-${index}.json`, { body: JSON.stringify(result, null, 2), contentType: 'application/json' });
          expect.soft(result.violations, route).toEqual([]);
          await page.screenshot({ path: testInfo.outputPath(`national-axe-${locale}-${index}.png`), fullPage: true });
        }
      });
    });
  }
});

registrationTest.describe('signed-in registration accessibility', () => {
  for (const locale of ['vi', 'en'] as const) {
    registrationTest(`${locale} account sections and register page have no axe violations`, async ({ page, reg, visitor }, testInfo) => {
      registrationTest.setTimeout(120_000);
      await signInThroughForm(page, visitor.email); // the session cookie serves both locales
      await expect(page).toHaveURL(/\/vi\/account$/);
      await reg.grantPlayer(visitor.id, 'viewer'); // approved claim, so the register form renders its fields
      await page.goto(`/${locale}/account`);
      await expect(page.locator('main h2').first()).toBeVisible();
      await page.locator('main summary').click(); // new-profile form expanded
      await expect(page.locator('main details form')).toBeVisible();
      for (const route of [`/${locale}/account`, `/${locale}/account/register/${reg.slug}`]) {
        await test.step(route, async () => {
          if (page.url() !== new URL(route, page.url()).toString()) await page.goto(route);
          await expect(page.locator('main')).toBeVisible();
          await page.evaluate(() => document.fonts.ready);
          const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
          const violations = results.violations.map(({ id, impact, description, nodes }) => ({ id, impact, description, elements: nodes.map(({ target }) => target) }));
          await testInfo.attach(`axe-${locale}-${route.replaceAll('/', '_')}.json`, { body: JSON.stringify(results, null, 2), contentType: 'application/json' });
          expect.soft(violations, `${route}: ${JSON.stringify(violations)}`).toEqual([]);
        });
      }
      await reg.dropClaims(visitor.id);
    });
  }
});
