# P01b VTTF brand — implementation report (2026-12-04)
Branch v1/p01b, commit d4d7b81 (on v1/p01c b2e2b48). Status: DONE_WITH_CONCERNS.

Done: ui-tokens brand-mark (wordmark + monogram/compact icon), generate-brand-icons.mjs (+ --check, pixel compare for PNG/ICO) and committed icons, settings `site.logoMediaId` (media editor, `site-logo` purpose, READY check in PUT) and `site.logoStyle` (default WORDMARK), `/site` display.logo + display.logoStyle, header SiteLogo (logo > WORDMARK svg > TEXT), proxy icon exclusion, admin favicon/title/media editor/sider icon, docs/public-site.md, checklist p01b.

Tests: build packages ok; typecheck 14/14; lint ok; shared 341, ui-tokens 15, client unit 387, admin 273, node icon tests 4, --check ok; API vitest site-logo-setting + public-site (14), auth + settings-replica (12). New logo e2e fails on HEAD api src (3/4). Playwright not run (gate): wrote brand tests in site-chrome-and-seo.spec.ts + withSiteLogoStyle helper.
Manual: next dev on spare port 3957 (API down): /icon.svg, /apple-icon.png, /favicon.ico 200 no redirect; /vi head has rel=icon (ico 48x48, svg) + apple-touch-icon at app root, no move to [locale] needed.

Deviations: (1) `/auth/me` + auth.service.ts + auth.e2e-spec + admin CurrentUser gain `logoStyle` (sider needs it; not in phase file list). (2) SiteFooter display prop narrowed to Omit<..,'logo'|'logoStyle'>. (3) Sider uses `/favicon.svg` img instead of data URL. (4) WORDMARK default means header has no visible text; link keeps aria-label = site name.
Leftovers: F:/wtt-wt/tmp-dev.log, F:/wtt-wt/tmp-vi.html (temp from dev check; rm was blocked, delete manually).
