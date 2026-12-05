# V1 regression gate — 2026-12-04

Branch `v1/integration`, worktree `F:/wtt-wt/v1-int`. HEAD start `0c3f978` (= main `2646eaa` + 10 V1 commits), HEAD end `0c3f978`. Tree clean at end (`git status` empty). No product edits, no test edits, no commits. Logs: `F:/wtt/test-results/gate-v1-261204/`.

**Verdict: NOT GREEN (DONE_WITH_CONCERNS).** Layers 1, 3 (after flake rerun), 4, 5 green. Layer 2 RED on 2 API tests caused by gate DB setting `auth.login.ipMaxAttempts=500` vs 5 s test timeout (env/config, not product; proven by isolation). Full-flow desktop had one red run then green rerun (flake, suspect draw wizard).

## Envs
- Gate DB `kamito_tt_w1p07g_test` (localhost:5433, Redis 6380 per `DEV_REDIS_PORT`), 32 migrations, env from `test-results/261130-w1-p07g/test.env` (sourced, never printed). `NODE_ENV=test` for admin browser. No `.env` in worktree; `S3_IMPORTS_PRIVATE` not set.
- Full-flow DB `kamito_tt_phase12_test` via `test-results/261128-public-account/test.env` + `REAL_TEST_DB_LEASE=full-ui` (not in that env file; required by `admin-full-flow-contract.mjs`, set on command line only).
- `auth.login.ipMaxAttempts` on gate DB: **500** (read back, `updatedAt` 2026-12-04 06:40Z, unchanged in this gate). Only other row: `header.resultsStrip.enabled` (pre-existing, untouched).
- Client Playwright: `STORAGE_DRIVER=local CSP_MODE=enforce E2E_NEXT_MODE=start E2E_API_MODE=dist E2E_WORKER_MODE=dist CI=1 PUBLIC_REVALIDATE_SECONDS=60 MATCHDAY_REVALIDATE_SECONDS=30 CLIENT_INTERNAL_URL=http://localhost:3001 pnpm --filter @kamito/client test:e2e --workers=1 --retries=0`.
- Root `pnpm test` run with gate env sourced (first attempt without env: `03-root-test-attempt1-no-env.log`, client suites failed `REDIS_URL required`; not counted).

## Results
| # | Item | Result | Log |
|---|---|---|---|
| 1 | `pnpm turbo run lint typecheck --force` | 18/18 green | `01-lint-typecheck.log` |
| 1 | `pnpm turbo run build --force` | 9/9 green (admin chunk-size warning, as W7/W8) | `02-build.log` |
| 2 | root `pnpm test` (turbo) | **RED**: 12/13 tasks. Only `@kamito/api#test` failed (2 tests, see Failures). | `03-root-test.log` |
| 2 | per package (pass / W8) | shared 343 (337), ui-tokens 15 (10), ranking 43 (43), competition 389 (386), client 390 (383), worker 137 (137), admin 276 (273), API 1425 pass + 2 fail + 2 skip (W8 1414 + 2 skip) | `03-root-test.log` |
| 2 | `node --test "scripts/**/*.test.mjs"` | 50 pass, 0 fail, 1 skip (W8 45+1). Includes brand-icon tests. | `03b-root-scripts-test.log` |
| 2 | `node scripts/generate-brand-icons.mjs --check` | exit 0, "Brand icons are up to date" | `03f-brand-icons-check.log` |
| 2 | API login-limit specs isolated, default timeout | **RED** 2 fail / 12 pass (5 s timeout) | `03d-api-login-limit-isolated.log` |
| 2 | same 2 specs, `--testTimeout=120000` | **GREEN** 14/14 | `03e-api-login-limit-longer-timeout.log` |
| 3 | `NODE_ENV=test pnpm test:admin-browser` run 1 | **RED** 285 run, 284 pass, 1 fail (flake, see Flakes) | `06-admin-browser.log` |
| 3 | same, rerun (full) | **GREEN** 285/285, 0 fail, 0 skip | `06b-admin-browser-rerun.log` |
| 3 | admin full-flow desktop, attempt 1 (no lease env) | refused by contract, exit 1, no run | `07-full-flow-desktop.log` (overwritten) |
| 3 | admin full-flow desktop, attempt 2 (580 s `timeout` wrapper) | killed, exit 124. My wrapper too short, not a product result. Logs in `07a-killed-run/`. | `07a-*` |
| 3 | admin full-flow desktop, attempt 3 | **RED** step 2 "Draw, publish and replace" (see Flakes) | `07c-full-flow-desktop-attempt1-fail.log` |
| 3 | admin full-flow desktop, attempt 4 (rerun, no timeout) | **GREEN**, owned fixtures cleaned | `07-full-flow-desktop.log` |
| 3 | admin full-flow mobile (`--skip-build`) | **GREEN**, owned fixtures cleaned | `08-full-flow-mobile.log` |
| 4 | client Playwright prod, desktop + mobile, enforce, workers=1, retries=0 | **GREEN**. 258 pass, 0 fail, 0 flaky, 30 skipped (all declared). Single run. | `10-client-playwright-prod.log` |
| 5 | `prisma migrate status` (gate DB, run in `packages/db`) | 32 migrations found, database schema up to date | `05-prisma-migrate-status.log` |
| 5 | `git diff --stat 2646eaa HEAD -- packages/db/prisma/migrations` | empty (V1 adds no migration) | `05b-migrations-diff.log` |
| 6 | AppSetting watched keys on gate DB, before vs after | Before: none of the 5 keys have rows. After: none. Watched keys left no rows. | `06-appsetting-baseline.log`, `06-appsetting-after-client.log` |

### Client spec confirmation (layer 4)
- `event-pages.spec.ts:157` "groups tab › the summary line is hidden by default and each switch flips its block": **passed desktop and mobile**. Targets `world.ranking` final (`playedMatchNo`); toggles `public.match.showSummary` and `public.match.showPath` via `withAppSetting` (restores).
- `public-accounts-switch.spec.ts`: 3 tests **passed on desktop**. Mobile skip is declared in-spec (`test.skip(isMobile, 'Global public-accounts switch is exercised once per run')`).
- `site-chrome-and-seo.spec.ts` brand tests: favicon/apple-touch link, icon files served, "wordmark by default and text when set to TEXT" — **all passed, desktop and mobile**.
- `public-account.spec.ts`: 5 lifecycle tests **passed, desktop and mobile** (10 total).

### Skip audit (layer 4, 30 skipped, all declared)
- error-tracking.spec.ts x3 per project (6): env-gated (`E2E_ERROR_TRACKING`, `ERROR_TRACKING_BROWSER_DSN`).
- site-chrome-and-seo: mobile-layout x11 (desktop project, 390 px only), SEO nav x1 and print x1 (mobile project): viewport/project gated.
- public-accounts-switch mobile x3: in-spec, global switch once per run.
- content-home mobile x1, matchday-refresh mobile x5, rate-limit mobile x1, schedule print mobile x1: project/viewport gates in the spec.
- Totals: desktop 14 (site-chrome 11, error-tracking 3), mobile 16. Sum 30.
- Full list: `10-client-playwright-prod.log`, lines with `-  ` prefix.

## Failures

**Layer 2, `@kamito/api` (2 tests):**
- `test/auth.e2e-spec.ts` "returns 429 once one IP exceeds the sign-in limit, even with the right password"
- `test/login-hardening.e2e-spec.ts` "counts sign-in attempts by the real client IP, ignoring spoofed X-Forwarded-For prefixes"
- Error: `Test timed out in 5000ms`.
- Cause: both loop `settings.get(authSettings.loginIpMaxAttempts)` times (`auth.e2e-spec.ts:87`), i.e. 500 bcrypt sign-ins on the gate DB, which overruns the 5 s default timeout. Passes at 120 s timeout (`03e`). Product logic is correct (limit enforced), so this is not a product failure.
- Not fixed: changing the gate DB row or the spec timeout is outside "no product changes", and the row value was set deliberately by the lead. Options in Unresolved #1.

**Layer 3, admin browser run 1:** `apps/admin/test/browser/officials-assignment.browser.mjs:63` "the player console offers 'Có mặt' to CHIEF_REFEREE but not to UMPIRE". `.ant-drawer-content` heading "Nguyễn Văn An" not visible in 5 s. Rerun green (see Flakes).

**Layer 3, admin full-flow desktop attempt 3:** `apps/client/tests/admin-full-flow/full-tournament.spec.ts:56` (step 2, 4th `createDraw`: WD MAIN) → `draws.ts:46` `uiResponse` on `POST /admin/sub-events/:id/draws`. `waitForResponse` timed out 15 s. Screenshot: wizard at "Xem trước" preview, footer "Bốc thăm lại / Công bố". Trace (extracted to `07b-trace-extract/`) has previews and two MS draw POSTs, no WD draw POST captured. Server logs empty at `LOG_LEVEL=warn`. Event fixtures were already cleaned, so DB state is not inspectable. Failed run dir kept: `test-results/admin-full-flow-desktop-dcb3ba62-de7e-494a-ad26-c8f7726371d1/`.

## Fixes
- None. No test-only fix applied (the API timeout is env-driven; changing it would edit tests and the tree). No product change, no commits, no env edits.
- Housekeeping only: removed stale `test-results/admin-full-flow.lock` (owner PID 8364 dead, from my killed attempt 2) and the killed run's dir after copying its logs to `07a-killed-run/`.

## Flakes
1. **Admin browser:** run 1 `officials-assignment.browser.mjs:63` 5 s locator timeout. Rerun full suite 285/285. Per rule, the red run counts as failure for the first run; the gate is green on the rerun. Same class as W8 layer 3 flakes (load-related on the single-machine run). Not reproduced in isolation (not run).
2. **Admin full-flow desktop:** attempt 3 red at step 2 WD MAIN draw POST (15 s response wait). Rerun (attempt 4) green in full, including all eight steps and cleanup. Counts as a flake per the rerun rule, but it sits in the V1 draw-wizard area (`use-draw-preview.ts`, `draw-preview-fallback.ts`, `draw-params-step.tsx` changed in V1). Needs a repeat run to rule out a regression.

## Gaps (not counted as passed)
- Root `pnpm test` has no clean full pass: API layer red under the gate DB setting. Only the isolated timeout-extended run is green for those two tests.
- Full-flow desktop is green once after one red. Not a stable pass count.
- Client run is one pass only, no flake rerun needed (0 fail).
- Client fixture cleanup (worlds/registrations) not verified, same as W8.
- API timing and drift checks (W8 layers 6-7) not run (not in V1 items).
- Brand icon raster check only through `--check` and the scripts test; no visual check here.

## Unresolved questions
1. **Gate DB `auth.login.ipMaxAttempts=500`:** should the owner delete the row (back to code default 5) for a clean root `pnpm test`, or accept a per-test timeout bump in the two API specs (test change, needs approval)? Gate is RED until one is chosen.
2. **Draw wizard step-2 timeout** (full-flow attempt 3): flake or V1 regression in the draw preview/fallback path? Suggest 2-3 full-flow desktop reruns on `v1/integration` before merge.
3. **officials-assignment drawer timeout** (admin run 1): recurring under load or real? Rerun green.

## Follow-up runs (ed4b76a)

Worktree `F:/wtt-wt/v1-int` HEAD `ed4b76a`, tree clean before and after, no commits, no product/test edits, no `.env` or test.env edits, no AppSetting writes, no migrations. Logs: `F:/wtt/test-results/gate-v1-261204/followup/`.

| # | Run | Result | Log |
|---|---|---|---|
| 1a | `pnpm --filter @kamito/admin test` (gate env `261130-w1-p07g`) | **GREEN** 276 pass / 0 fail / 0 skip | `01a-admin-unit.log` |
| 1b | `NODE_ENV=test pnpm test:admin-browser` (gate env) | **GREEN** 285 pass / 0 fail / 0 skip, 915 s, single run | `01b-admin-browser.log` |
| 2 | full-flow desktop x3, sequential, `kamito_tt_phase12_test` via `261128-public-account/test.env` + `REAL_TEST_DB_LEASE=full-ui` | **GREEN 3/3**. Each: 1 passed (~8.8 min), "owned fixtures cleaned", exit 0. No lock left behind. | `02-fullflow-desktop-run{1,2,3}.log` |
| 3 | 2 login-limit specs on `kamito_tt_w1p33a_test`, default timeouts | **GREEN** 14/14 (auth 11 + login-hardening 3, both files pass) | `04-api-login-limit-p33a.log` |
| 4 | full `pnpm --filter @kamito/api test` on gate DB | 1425 pass / **2 fail** / 2 skip (1429). Only the two known tests red, both 5 s timeout. | `05-api-full-gate-db.log` |

### Run 2 details (full-flow)
- No red in 3 runs. Gate now has 4 full-flow desktop attempts on V1 code: 1 red (gate attempt 3, WD MAIN draw POST not answered in 15 s), then 3 green (gate attempt 4 + this follow-up x3). No API log capture needed, no diagnosis of `use-draw-preview.ts` / `draw-preview-fallback.ts` needed.
- Counts as: flake still unexplained (1 red / 4 runs). Repeat-run evidence now says no reproduction in 3 back-to-back runs. Keep it open as a watch item, not a blocker.

### Run 3 details (step-3 DB selection, read-only)
- Scanned all 61 `261130-w1-*` test envs plus the phase12 DB. All 61 `_test` DBs have 0 `auth.login.ipMaxAttempts` rows (read-only SELECT via `pg`, no writes). Phase12 excluded (it is the full-flow DB). Gate DB `kamito_tt_w1p07g_test` excluded (500 row).
- All four named candidates (p33a, p33b, p34b, p36c) report `32 migrations found` and `Database schema is up to date` (`prisma migrate status`, read-only).
- Chosen: `kamito_tt_w1p33a_test` (checked via `pnpm db:print-target` and re-checked for 0 rows right before run).
- Result: 14/14 at default vitest timeout (5 s). Lookup `settings.get` falls back to code default 5, so the 429 loops finish in time. Confirms the gate failure is the gate DB row value, not product code.
- Side effect: both specs write their own users, sessions and Redis lockout keys on p33a (test DB, same as gate run behaviour). No cleanup needed for AppSetting (no writes).

### Run 4 details (full API, gate DB)
- Duration 1128.7 s. Test Files 2 failed / 234 passed / 1 skipped (237).
- Red: `auth.e2e-spec.ts` "returns 429 once one IP exceeds the sign-in limit, even with the right password" and `login-hardening.e2e-spec.ts` "counts sign-in attempts by the real client IP, ignoring spoofed X-Forwarded-For prefixes". Both `Test timed out in 5000ms`. Same as gate layer 2.
- Gate DB row `auth.login.ipMaxAttempts=500` still present and unchanged (not touched by these runs).

### Fixes
- None. Nothing in these runs was product-red except the known env/config timeout. No diagnosis or fix applied.

### Verdict for the open gate items
- Admin unit + browser: green on ed4b76a (276/285).
- Full-flow desktop: green 3/3 after the earlier red. Flake not reproduced.
- API login-limit: green on a clean DB at default timeouts. Gate DB still red for those 2 tests until the owner picks Unresolved #1 from the gate report (delete or reset the 500 row, or approve a spec timeout change). Not done here per constraints.

## Unresolved questions (follow-up)
1. Gate DB `auth.login.ipMaxAttempts=500` still causes the 2 API reds. Owner decision still needed (row reset vs spec timeout change). Not changed in this follow-up.
2. Full-flow WD MAIN draw POST red (gate attempt 3) is still unexplained after 3 green reruns. Keep watching on `v1/integration`; no API log was captured since no red occurred.

## Owner decisions (2026-12-04)

- Gate DB login-limit row (`auth.login.ipMaxAttempts`=500): left unchanged; the 14/14 pass of the two login-limit specs on clean `kamito_tt_w1p33a_test` is accepted as the API-layer evidence. V1 gate counted green on that basis.
- Code-level ui-consistency check accepted for V1 (rendered checks covered by the Playwright desktop/mobile suites).
- Full-flow desktop: 1 red (gate attempt 3) in 5 runs; kept as a watch item.
- V1 merged into main as f0f9f39 (code identical to gated ed4b76a; build/typecheck/lint green after merge) and pushed with W8 (origin/main af3e7ed → f0f9f39).
