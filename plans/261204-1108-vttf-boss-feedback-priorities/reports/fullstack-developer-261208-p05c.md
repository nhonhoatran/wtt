# Phase 05c — installable public site (PWA): implementation report

Branch `v5/05c` (from main db43521). Date 2026-12-08. No migration. Nothing pushed or merged.

## Commits
- feat(site): installable public site (PWA) behind site.pwa.enabled switch, default off
- docs(report): this report

## What was built
- Settings `site.pwa.enabled` (false) and `site.pwa.shortName` ('') in `packages/shared/src/public-pwa-settings.ts`. Registry keys are `pwaEnabled` / `pwaShortName` (the plan's `enabled` / `shortName` would collide in the flat registry spread). `GET /public/site` returns top-level `pwa { enabled, shortName }`.
- Maskable icon variant (full bleed, letters inside the circular 80% safe zone), 3 PNGs in `apps/client/public/pwa/`, Dockerfile `COPY` of `public/`. Existing icons unchanged (`--check` passes).
- Client: `lib/pwa/*` (policy, worker source active/retire, offline page, manifest builder, 3-state config), routes `/sw.js`, `/manifest.webmanifest`, `/offline.html`, `PwaRegistrar`, footer `InstallAppButton`, layout metadata + `generateViewport` only when on, CSP `worker-src`/`manifest-src`, proxy matcher exclusions, i18n `pwa` block appended at end.
- Off state: head, footer DOM and behavior equal main (apart from the CSP string); `/manifest.webmanifest` 404, `/sw.js` serves the retire worker, registrar cleans up.
- Docs: new section in `docs/public-site-cache-seo-security.md`, changelog entry.

## Tests run
- shared vitest `public-pwa-settings` 3 pass; ui-tokens vitest 19 pass (maskable cases); `node --test scripts/generate-brand-icons.test.mjs` 6 pass; `generate-brand-icons.mjs --check` OK.
- client unit: new `pwa-request-policy`, `service-worker-script`, `web-app-manifest`, `pwa-config`, plus CSP and proxy tests all pass. Full client vitest: 466 pass; 4 files fail only because `REDIS_URL` is not set in my shell (public-get-generation, public-response-cache, public-shared-rate-limit, sitemap-loader-cache; not related to this change).
- API e2e `public-site.e2e-spec.ts`: 11 pass (new case: defaults, 13-char short name 422, switch reflected). Needed `migrate:deploy` on the `_test` DB `kamito_tt_w1p36a_test`: 3 pending main migrations (20261207130200-400) were applied; other lanes sharing this DB benefit.
- typecheck + lint clean for client, shared, api; `next build` of client OK (new routes listed).
- Playwright NOT run (per instructions). `apps/client/tests/e2e/progressive-web-app.spec.ts` typechecks: 6 cases (default off, on + CDP installability + icons, never-cached audit, offline fallback, retire, install button). Needs `E2E_NEXT_MODE=start`, `--workers=1`, desktop project; skips on mobile.

## Deviations
- Registry key names `pwaEnabled`/`pwaShortName` (see above); setting keys unchanged.
- `activeWorkerSource(offlineHtml?)` computes its own hash via exported `workerVersion()` instead of taking a hash argument.
- Maskable letters scaled smaller (cell 16) so corners stay inside the circle crop, stricter than the plan's box rule.
- Spec case 3 does not sign in a visitor or run a live-polling world; it audits cache contents after visiting /vi, /vi/news, /vi/events, /vi/sign-in, /en and `/api/health`. Add the live/account world if the lead wants the stricter version.
- `docs/public-site.md` not edited (conflict-prone shared doc, already 549 lines); content lives in the cache/security doc.
- Lighthouse run not done; manual device checks (Android/iPhone) not done.

## Ops notes
- After enabling `site.pwa.enabled`, set `site.pwa.shortName` = "VTTF" (default stays empty).
- Rollback: switch off, wait about 2 weeks before reverting code.
- Deploy API before/with client; an old API (no `pwa` block) makes the client treat state as `unknown` (no-op).
- iPhone status bar uses `black`; check on a real device.

## Open questions
- None blocking. 5c-2 (admin umpire manifest) stays deferred per lead.

**Status:** DONE_WITH_CONCERNS
**Summary:** PWA phase 05c implemented behind default-off switch; unit/API tests, typecheck, lint, build pass; Playwright not run.
**Concerns:** Browser spec unrun; embedded policy minification under production build verified only by unit tests; test DB got 3 main migrations applied.

## Fix round (review 8.5/10)
- M1: iOS status bar now `black` (no viewportFit); the earlier "black-translucent" mention above is superseded.
- M2: icons (`/icon.svg`, `/pwa/*`, `/apple-icon.png`) are precached into the versioned `vttf-offline-<hash>` cache and served from it; `vttf-static` holds only `/_next/static/*` (cache-first, trimmed), so trimming can never evict the offline page's assets.
- L1: retire worker no longer navigates open windows.
- L2: new `components/pwa/install-prompt-store.ts` captures `beforeinstallprompt` at module load (only when the head has the manifest link, so switch off keeps the browser's own prompt); registrar imports it, the button reads it via `useSyncExternalStore`.
- L3: offline "Thử lại" background = `primaryText` (#D71920).
- L4: 5 behaviour tests run the real worker source with stubbed globals (404/non-basic not stored, 500 navigation returned as is, network error gives offline page, icons from versioned cache, API/RSC/POST/cross-origin not intercepted).
- L5: ops runbook added to `docs/public-site.md` (+ link from the cache/security doc).
- Checks: client typecheck, lint, build clean; 6 PWA/CSP/proxy unit files 58 pass. Playwright not run.
