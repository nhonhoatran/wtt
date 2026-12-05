# Phase 38 (38a–38d) regression gate — 2026-12-05

Branch `w8/p38-int` (worktree F:/wtt-wt/p38-int), gate HEAD `a38e5ae`, then `03b8c49` (spec fix). Logs: `test-results/gate-p38-261205/`. Gate env `261130-w1-p07g` (DB `kamito_tt_w1p07g_test`); login-limit specs on clean `kamito_tt_w1p33a_test`. No product edits by the tester, no migrations, no `.env` edits.

## Verdict

**Green after one test-side fix.** The reds left are the known login-limit gate-DB row (owner accepted a clean-DB run at V1) and three environmental flakes that passed on rerun.

## Per layer

| L | Item | Result | V1 gate |
|---|---|---|---|
| 1 | lint + typecheck `--force` | 18/18 green | 18/18 |
| 1 | build `--force` | 9/9 green (new non-fatal Windows long-path warning in client standalone copy) | 9/9 |
| 2 | root tests | shared 344, ui-tokens 15, ranking 43, competition 389, client 404, worker 137 green; API 1459 pass / 4 fail / 2 skip | — |
| 2 | API fail: `public-player-names` sort ×2 | **Fixed** (see below). After fix: `public-player-names` + `public-event-timezones` 7/7 green on gate DB | — |
| 2 | API fail: `auth` 429 + `login-hardening` attempts | Known gate-DB row `auth.login.ipMaxAttempts=500`; green on clean p33a | same |
| 2 | scripts `node --test` | 50 / 0 / 1 skip | 50/0/1 |
| 2 | brand icons `--check` | up to date | same |
| 3 | admin unit | 276/276 | 276 |
| 3 | admin browser | 293/294; `score drawer` 1440px failed on `ERR_NO_BUFFER_SPACE` (socket), file green 24/24 isolated | — |
| 3 | full-flow desktop | green, first attempt | — |
| 3 | full-flow mobile | red at step 4 (admin preview shim exited code 1, no output), green on rerun | — |
| 4 | client Playwright prod, CSP enforce, workers=1, retries=0 | 264 pass / 0 fail / 30 skipped (294) | 258/0/30 |
| 5 | migrate status | 32, up to date; no migration diff since ce62637 | 32 |
| 6 | AppSetting leftovers | DB probe not run (blocked). Code check: every spec writing the three new keys removes them (`officials-dashboard-and-export-scope` deletes `exports.umpireColumn`; `team-name-accent-order-and-search` deletes accent/roster/page-size rows; `team-events` uses `withAppSetting`) | 0 rows |

## The fix

`a38e5ae` moved the public entries list to one `settings.getMany([...])` read. `public-player-names.e2e-spec.ts` forced a page size of 2 by mocking `settings.get` only, so the entries list returned full pages (8 / 4 instead of 2). Product reads the real setting correctly; the mock was stale. Commit `c3f48dd` (w8/p38d) → `03b8c49` (w8/p38-int) applies the same page size to `getMany`. `public-event-timezones` mocks `get` the same way but reads through paths that still use `get`; it passed.

## Revalidation test and CI client-e2e

`a confirmed rubber revalidates the open tie and team pages` passed desktop and mobile on the first run. The chain: admin write → API revalidation queue → worker POST to `CLIENT_INTERNAL_URL/api/revalidate` → client `revalidateTag`. Redis shows 100 completed revalidate jobs, 0 failed, during the run. Negative control: pointing the worker at a wrong client URL turns the test red at the "Đang đấu" assertion, so the test depends on the worker reaching the client.

The earlier local red on main is therefore an environment break in one of: worker not running, `CLIENT_INTERNAL_URL` not matching the client port, a different Redis DB between API and worker, or a different `REVALIDATE_SECRET`. CI starts the same three servers with matching values, so the CI `client-e2e` cause is still unconfirmed without the CI log.

## Watch items

- Full-flow mobile step 4: admin preview shim exit with no output (1 of 2 runs).
- Admin browser socket-buffer error (1 test, environmental).
- AppSetting DB check for the three new keys still owed (read-only SELECT on the gate DB).
