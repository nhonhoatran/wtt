# Group A regression gate (P01 docs split, P02 rule lock fce65bb, P03 DB pool/errors d53e579)

Date: 2026-11-30. Branch main, HEAD a14d4e4. No source edits, no commits.
DB: localhost:5433/kamito_tt_phase12_test (verified via scripts/print-db-target.mjs).
Env: test.env loaded, NODE_ENV=test. Build: `pnpm exec turbo run build --filter=./packages/*` 5/5 ok.

## Verdict: GREEN (no regressions found)

## Lint / typecheck
| Cmd | Result | Notes |
|---|---|---|
| `pnpm lint` | exit 0, 9/9 | first run replayed 5 from cache |
| `pnpm typecheck` | exit 0, 14/14 | first run replayed 6 from cache |
| `turbo run lint typecheck --force` | exit 0, 18/18, 0 cached, 66s | uncached confirmation, the one that counts |

## Test suites
| Suite | Files | Pass | Fail | Skip | Duration (in-suite) |
|---|---|---|---|---|---|
| @kamito/shared (vitest) | 30 | 161 | 0 | 0 | 5.1s |
| @kamito/competition-engine (vitest) | 20 | 230 | 0 | 0 | 3.4s |
| @kamito/ranking-engine (vitest) | 3 | 36 | 0 | 0 | 1.8s |
| @kamito/worker (vitest) | 15 | 95 | 0 | 0 | 9.8s |
| @kamito/admin (node --test) | n/a | 127 | 0 | 0 | 9.8s |
| @kamito/client unit (vitest) | 50 | 286 | 0 | 0 | 16.0s |
| @kamito/api FULL (vitest, incl. e2e-spec) | 153 | 947 | 0 | 0 | 1326s (~22 min) |
| **Total** | | **1882** | **0** | **0** | |

Unit total excludes api e2e breakdown (api figure already includes the e2e specs).

## P02/P03 coverage inside the run
Included by the api vitest globs (`src/**/*.test.ts`, `test/**/*.e2e-spec.ts`), all green as part of the 153/947 run:
- P02: `test/match-rule-lock.e2e-spec.ts`, `test/match-rule-lock-race.e2e-spec.ts`
- P03: `test/db-pool-and-error-mapping.e2e-spec.ts`, `test/app-settings-get-many.e2e-spec.ts`, `src/common/filters/db-error-map.test.ts`, `src/common/filters/http-exception.filter.test.ts`
- P03 worker/shared: `apps/worker/src/worker-env.test.ts`, `packages/shared/src/db-pool-env.test.ts` (in worker/shared suites, green)

Per-file pass status was not extracted from the log (vitest non-TTY output gives totals only). Green is inferred from the 153/153 file result.

## Failures
None. No test failed, so no single-file reruns were needed. Nothing retried to force green. No tests skipped.

## Log observations (classified, not failures)
- 5x `ECONNREFUSED` in api log (`account notice not queued`, `ranking queue error`). Source: `apps/api/test/match-retired-format-and-redis-down.e2e-spec.ts`, a deliberate Redis-down test. Expected negative-path logging. Redis 6380 is up.
- `AuthLibrary` / `PublicAuthLibrary` warn logs (`UnknownError`): expected from auth-failure tests.
- `DeprecationWarning: Calling client.query() when the client is already executing a query` (pg). Pre-existing library warning, not a failure. Worth a follow-up ticket only.
- No Windows 0xC0000409 crash observed (api uses `pool: 'threads'`).

## Process issues (harness, not product)
- First API run was killed at 580s by my own `timeout 580` wrapper (log ended with ELIFECYCLE, no summary). Not a test result. Rerun uncapped, one run only, green. The api suite takes ~22 min serially (`fileParallelism: false`).
- Lint/typecheck first pass used turbo cache. Confirmed with `--force`.

## Build
- `turbo run build --filter=./packages/*`: 5/5 successful (ui-tokens cached). Prisma client generated OK (7.10.1). No build errors. Build warnings not checked beyond the Prisma/tsc output.

## Not run (out of scope of this gate)
- `apps/admin` browser tests, client Playwright e2e, Lighthouse audit, coverage reports (`test:coverage`). Not requested. Coverage % not measured.
- Root `pnpm test` also runs `scripts/**/*.test.mjs` (not run here).

## Concerns
- Concurrent docs edits in F:\wtt\docs and plan.md (working tree dirty, source untouched). Tests ran against source at HEAD a14d4e4 plus those docs edits. Source results unaffected by docs-only edits.
- Untracked file `plans/.../reports/docs-input-261130-p03-release-checklist-db.md` pre-existed, not created by this run.

## Unresolved questions
- Should the gate also record per-test-name results for P02/P03 files (rerun those files alone with `--reporter=verbose` for an explicit per-file pass record)? Not done, no failures to justify it.
- Is a 22-minute serial api suite acceptable for the match-day hardening gate, or should the suite be sharded?
