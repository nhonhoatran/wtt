# Tester report: public-account MVP full verification run

Date: 2026-11-28. Env: test-results/261128-public-account/test.env. Migrations: up to date (22 migrations, kamito_tt_phase12_test). Infra on 127.0.0.1 (5433/6380/9010/1025/8025) up.
Pre-run: no listeners on 3000/3001/3010. Only node.exe PID 16700 running, a Claude plugin helper (`.claude\plugins\synced\...\server\index.js`), not this project's; left alone.
No product code or spec files edited.

## Results

| # | Command | Result | Duration |
|---|---|---|---|
| 1 | `pnpm typecheck` | exit 0, 14/14 (turbo cache hit) | 1s |
| 2 | `pnpm lint` | exit 0, 9/9 (cache hit) | 1s |
| 1+2b | `pnpm exec turbo run typecheck lint --force` | exit 0, 18/18, no cache | 35s |
| 3 | `pnpm --filter @kamito/shared test` | 27 files, 134 passed | 2s |
| 4 | `pnpm --filter @kamito/worker test` | 12 files, 68 passed | 4s |
| 5 | `pnpm --filter @kamito/client test` | 41 files, 227 passed | 6s |
| 6 | `cd apps/api && pnpm exec vitest run` | 135 files, 800 passed, 0 skipped | 533.5s |
| 7 | `node --test "scripts/**/*.test.mjs"` | 19 tests, 18 pass, 1 skip (by design: `skip: process.platform === 'win32'`, scripts/admin-full-flow.test.mjs:191) | 1s |
| 8 | `pnpm --filter @kamito/client build` | exit 0, real build (no cache), no warnings in output | 7s |
| 9a | Playwright full, default webServer (`next dev`) | 125 passed, 5 failed, 22 skipped | 287s |
| 9b | 5 failing tests rerun, desktop, `next dev` | 5 failed (deterministic) | 1.2m |
| 9c | Same 5 tests, `E2E_NEXT_MODE=start` | 5 passed | 1.2m |
| 9d | Playwright full, `E2E_NEXT_MODE=start` | 130 passed, 0 failed, 22 skipped, 0 flaky | 147s |
| 9e | CSP spec, `CSP_MODE=enforce`, `E2E_NEXT_MODE=start` | 6 passed (3 tests x 2 projects) | 31s |
| 10 | `git diff --stat -- apps/api/src/modules/auth apps/admin packages/db/prisma/schema/auth.prisma` | empty; no untracked files under those paths | - |

## Public-account specs

- `public-account.spec.ts`: 10/10 pass in both 9a and 9d (5 desktop + 5 mobile). Password `getByLabel(..., {exact: true})` selectors at ~L30 and ~L110 work.
- `accessibility.spec.ts`: desktop fails in 9a/9b (see failure 1). Mobile passes in 9a (both locales, incl. the 7 new auth routes). Desktop and mobile both pass in 9d (4/4).

## Failures (dev-server run 9a, all 5 reproduced in 9b)

Root cause of all 5: default webServer runs `next dev` (Turbopack). Passes against `next start` (9c, 9d). Not an app assertion failure.

1. `accessibility.spec.ts:44` `/vi` and `/en` (desktop): `Execution context was destroyed, most likely because of a navigation`. The page navigated during the axe scan. Mobile passes.
2. `content-contact.spec.ts:18` (desktop): `waitForResponse` for POST `/vi/contact` timed out at 90s. Form POST never observed.
3. `content-home.spec.ts:16` (desktop): `page.goto('/vi?ranking=bad')` returned null in 9a, then `net::ERR_ABORTED` in 9b. Trace shows the Turbopack `hmr-client` loaded.
4. `content-pages.spec.ts:4` test body, h1 assertion after click (desktop): after clicking the article link the URL stayed on `/vi/news?page=1`, with repeated same-URL navigations. Not a redirect in code; no `redirect(` or `router.push/replace` in `src/app/[locale]/news` or `src/components/content`.

Evidence against the feature: `content-*.spec.ts` are committed and unmodified (`git status`). `accessibility.spec.ts` diff only adds 7 auth routes, and those pass on mobile and in prod mode. `proxy.ts` changes (auth POST limiter, noindex header) are not implicated by the passing prod-mode runs.

Not proven: exact mechanism of the dev-mode failures, and whether they also fail on HEAD. I did not stash or make a HEAD worktree (product tree must not change).

## Skips (22 total, all by design)

- 13 `site-chrome-and-seo.spec.ts`: viewport-gated (`mobile layout` desktop-only, `print`/`SEO` desktop-only or 390px-only). Sampled L70, L145, L171.
- 6 `content-security-policy.spec.ts`: `test.skip(CSP_MODE !== 'enforce')`. test.env sets `CSP_MODE=report-only`. Enforced run 9e passes all 6, so no coverage gap in enforced mode, but the default run does not exercise it.
- 1 `content-home.spec.ts:9` mobile: "Global home configuration is exercised once per run".
- 1 `rate-limit.spec.ts:10` mobile: "HTTP behavior does not depend on viewport".
- 1 `schedule.spec.ts:40` mobile: "Chromium PDF is verified on the desktop project".

## Performance

Slowest: API 533.5s (`api/` vitest, 56% import). Playwright dev run 287s; prod run 147s. Dev mode is slower and is the source of the flake-like failures above.

## Concerns / Blockers

1. Default e2e (`next dev`) gives 5 deterministic desktop failures; `next start` gives 0. Recommend the release gate run `E2E_NEXT_MODE=start`, and separately investigate the dev-mode behavior (Turbopack reload on cold first hit) before treating dev-mode e2e as green. Ci.yml (uncommitted) does not run the client Playwright suite in the step inspected, so CI status unknown.
2. Verify on HEAD whether the dev-mode failures pre-date this change.
3. Nit: `apps/client/src/proxy.ts` `const isRevalidatePath =(path` is missing a space. Lint did not flag it.
4. Expected log noise: `public-rate-limit: no valid client IP` appears for direct (non-proxied) Playwright requests.
5. `/tmp` was used for logs (per the Git Bash environment, not user-requested). Logs are in /tmp/*.out.

## Unresolved questions

- Do the dev-mode desktop failures (1-4) also occur on HEAD? Not tested.
- Is `E2E_NEXT_MODE=start` the intended default for the release gate? Config default is `dev`.
- Should the enforced CSP spec run in the default gate, given it is skipped there?

**Status:** DONE_WITH_CONCERNS
**Summary:** All unit, API (800), scripts, build and typecheck/lint gates green. Production-mode Playwright 130/130 pass (22 by-design skips), including all 10 public-account tests. Default dev-mode Playwright has 5 deterministic desktop failures, all absent under `next start`; they are not in feature-changed specs.
**Concerns/Blockers:** See above. Dev-mode e2e failures unresolved at root cause and HEAD baseline not checked.
