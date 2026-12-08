# Phase 08 lane G: reveal stage dark theme + logo (branch v8/08g)

## Done
- Settings `draw.revealScreen.theme` (light|dark, default light), `draw.revealScreen.showLogo` (default true) in `packages/shared/src/tournament-settings.ts` (file now ~211 lines, registry).
- API: `GET /admin/draws/:id/groups|bracket` adds `revealOptions {theme, showLogo, logo{url,width,height}|null, logoStyle}` (new `draw-reveal-options.ts`; logo from `site.logoMediaId` via the same `toPublicImage` as the public site, only READY media). `revealScreen` unchanged.
- Page: dark palette (`draw-reveal-theme.ts`, CSS vars on page root + antd darkAlgorithm for inner widgets), Sáng/Tối segmented toggle + key `T` (works with a radio focused, not in text fields), mirrored to `?theme=`; URL > setting > light; junk ignored. Header extracted to `draw-reveal-header.tsx`, logo in `draw-reveal-logo.tsx` (image -> wordmark svg -> site-name text; onError falls back; dark theme puts image on white plate; height-clamped).
- Bug found and fixed: react-router `setParams` updater receives stale params, so toggling theme dropped `?step=` (and a later step press would drop theme). All URL writes now go through `draw-reveal-url-params.ts` reading `window.location.search`; step state logic untouched otherwise.
- Landing flash start colour is now `--r-flash` (dark: #2a63b0) so new names stay AA during the 600 ms animation.
- Docs: `docs/huong-dan-boc-tham-truc-quan.md` section 5 + key row; `docs/project-changelog.md` entry.

## Tests
- admin unit `draw-reveal-theme.test.mjs` (contrast math, AA of palette on page/card/tint/flash, theme resolution): 5 pass; all draw-reveal unit 22 pass.
- browser `draw-reveal-theme.browser.mjs` G1-G6 (older API light, setting dark, button/key/URL, no writes, ?theme wins, computed-style AA of name chip/new chip/heading/title/BYE, BYE vs empty distinct, logo image/wordmark/text/broken/hidden, 1366x768 and 1920x1080 wide logo): pass. Existing `draw-reveal.browser.mjs` + hub: pass (17/17 total).
- API e2e `draw-reveal-switch` +1 case (defaults, saved values, invalid -> 422): 4/4 pass. shared 424 pass. api/admin tsc + eslint + admin build clean.

## Notes
- No admin CSP exists in the repo (CSP only in apps/client), so nothing to change; logo URL is the same media base URL the admin media field already loads.
- Not done: settings page UI needs nothing (registry-driven). Not pushed/merged.

**Status:** DONE
**Summary:** Dark stage theme, Sáng/Tối toggle + T + ?theme=, site logo with fallback, settings, API field, docs, tests all green on v8/08g.
**Concerns:** tournament-settings.ts slightly over 200 lines (registry); fixed a pre-existing stale-params hazard in URL writes (small change in step write path, covered by existing B5/B7 specs).
