import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { test, expect } from './support/content-fixture';
import { withSiteTheme } from './support/content-settings';
import { revalidateEvent } from './support/matchday-board-world';

// Release-only: avoid launching Lighthouse in every ordinary CI browser run.
test('CLASSIC and NATIONAL mobile Lighthouse release audit', async ({ cms, world, isMobile, baseURL }, testInfo) => {
  test.skip(isMobile || process.env.P05B_LIGHTHOUSE !== '1', 'Opt-in release audit runs once on the desktop project');
  test.setTimeout(900_000);
  const routes = ['/vi', `/vi/events/${world.world.slug}`, `/vi/events/${world.world.slug}/draws/MS`, `/vi/rankings/${world.ranking.code}`];
  const summaries: { theme: string; url: string; performance: number; accessibility: number; seo: number; cls: number }[] = [];
  const audit = async (theme: string, targets: string[]) => {
    const output = testInfo.outputPath(`lighthouse-${theme}`);
    const result = spawnSync(process.execPath, ['tests/performance/lighthouse-audit.mjs', ...targets.map((route) => new URL(route, baseURL).href)], {
      cwd: process.cwd(), env: { ...process.env, LIGHTHOUSE_OUTPUT_DIR: output },
      encoding: 'utf8', windowsHide: true, timeout: 570_000,
    });
    await testInfo.attach(`lighthouse-${theme}.log`, { body: `${result.stdout}\n${result.stderr}`, contentType: 'text/plain' });
    expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0);
    for (const name of readdirSync(output).filter((value) => value.endsWith('.report.json'))) {
      const report = JSON.parse(readFileSync(path.join(output, name), 'utf8'));
      const measured = { theme, url: report.finalDisplayedUrl ?? report.finalUrl,
        performance: report.categories.performance.score * 100, accessibility: report.categories.accessibility.score * 100,
        seo: report.categories.seo.score * 100, cls: report.audits['cumulative-layout-shift'].numericValue,
      };
      summaries.push(measured);
      expect(measured.cls, `${theme}: ${measured.url} CLS`).toBeLessThanOrEqual(0.1);
    }
  };
  try {
    for (const theme of ['CLASSIC', 'NATIONAL'] as const) await withSiteTheme(cms, theme, () => audit(theme, routes));
    const event = await cms.db.event.findUniqueOrThrow({ where: { slug: world.world.slug }, select: { id: true, name: true } });
    try {
      await cms.db.event.update({ where: { id: event.id }, data: { name: 'Giải vô địch bóng bàn Quốc gia năm 2027 tranh Cúp VTTF' } });
      await revalidateEvent(world.world.slug, [world.groupMatchNo, world.playedMatchNo]);
      await withSiteTheme(cms, 'NATIONAL', () => audit('NATIONAL-long-title', [routes[1]!]));
    } finally {
      await cms.db.event.update({ where: { id: event.id }, data: { name: event.name } });
      await revalidateEvent(world.world.slug, [world.groupMatchNo, world.playedMatchNo]);
    }
    for (const route of routes) {
      const classic = summaries.find((summary) => summary.theme === 'CLASSIC' && new URL(summary.url).pathname === route)!;
      const national = summaries.find((summary) => summary.theme === 'NATIONAL' && new URL(summary.url).pathname === route)!;
      expect(national.cls, `${route} must not add a material font/layout shift`).toBeLessThanOrEqual(classic.cls + 0.01);
    }
  } finally {
    console.log(`THEME_LIGHTHOUSE_SUMMARY ${JSON.stringify(summaries)}`);
    await testInfo.attach('theme-lighthouse-summary.json', { body: JSON.stringify(summaries, null, 2), contentType: 'application/json' });
  }
});
