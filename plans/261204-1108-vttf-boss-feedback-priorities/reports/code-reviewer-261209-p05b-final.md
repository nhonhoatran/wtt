# Review Phase 05b — Theme A “Quốc gia”

**Static review after M1 fix: READY, 9.5/10; runtime QA remains a separate gate.** The initial review scored 8.5/10 for the CLASSIC TierBadge requirement below. The re-review is recorded at the end.

## Verified

- `site.theme` is an audited allowlisted setting (`CLASSIC` default, `NATIONAL` only); unknown/missing cached values resolve to CLASSIC.
- `SITE_THEMES.CLASSIC` is the original token object. A direct probe confirms all pre-theme token values are unchanged; only `shadow.card: 'none'` is added.
- NATIONAL CSS is scoped to `:root[data-site-theme="national"]`; admin tokens and `antd-theme` are untouched.
- `next/font` output in the built CSS is self-hosted. NATIONAL adds the Be Vietnam Pro variable class only when the HTML theme attribute is `national`, with `preload:false`; CLASSIC keeps Archivo class only. Generated CSS uses the literal `Be Vietnam Pro` family name, so the test discovery is compatible.
- Viewport, manifest, offline HTML and service-worker offline cache all receive the selected palette. Worker version hashes generated offline HTML, so a theme change produces a new offline cache name. API settings use the existing `settings` cache tag, and `settings.update` invalidates it.
- Unit checks run in the theme worktree: ui-tokens 21/21; client site-theme 4/4; token probe confirms original values and scoped NATIONAL output; `git diff --check` passes.

## Finding — must fix

### M1 — CLASSIC TierBadge markup/style is no longer unchanged

`apps/client/src/components/events/tier-badge.tsx` now always changes the filled badge's inline style from:

```text
background: color, color: readableTextColor(color)
```

to a CSS custom-property fallback plus a new `--tier-national-text` property. The NATIONAL selector consumes that property, but CLASSIC also receives the new inline custom property and `var(--tier-text, …)` color expression. This violates the phase guardrail/F2 requirement that CLASSIC HTML/CSS remain byte-identical, even though the computed color is equivalent. It also makes the existing CLASSIC parity test incomplete because it checks only the primary token and font.

Fix by preserving the old inline style exactly on CLASSIC and applying the NATIONAL text-color override through a theme-scoped selector/attribute or an explicitly theme-aware component path. Add a regression assertion that CLASSIC filled tier markup has the old style shape/value and NATIONAL still meets the tier contrast cases.

## Accepted low-risk notes

- Manifest HTTP caching is `max-age=300`; a browser can retain the old theme manifest for up to five minutes after an admin switch. The page/API cache tag is correctly invalidated; this is an expected client cache window unless instant manifest changes are required.
- The browser QA must still run the planned NATIONAL route/axe/390px/1440px and optional Lighthouse/print checks. The unit/API evidence is not a substitute for those checks.

No other Critical or High issue was found in the reviewed diff.

## Re-review after M1 fix — 2026-12-09

Lead changed TierBadge to a server component that reads the current cached site theme only for filled badges with a valid colour. It renders the original inline style shape and CLASSIC ink exactly, or chooses readable text from NATIONAL tokens. The custom properties and their CSS selector were removed. Three regression cases cover CLASSIC markup, NATIONAL light/dark backgrounds, and no theme read for dots or invalid colours.

Independent re-review by `ci_git` (review role): **READY 9.5/10**, no blocker in the fix. All five callers are server components; `getSiteConfig` uses React request cache plus the existing settings-tagged fetch cache, so badge rendering adds no per-card network fan-out. Fresh targeted tests: **13/13**, 0 skip, TierBadge/site-theme/readable-text; raw `test-results/priority-ci-desktop-261209/theme-tier-review-tests.log`. Tester also ran theme/PWA units **40/40**, typecheck/lint and production build after the fix.

The original full static review and the scoped independent re-review together close M1. Browser screenshots, axe, live-score polling, actual worker cache updates, Lighthouse and print still require their own completed tester evidence before merge.
