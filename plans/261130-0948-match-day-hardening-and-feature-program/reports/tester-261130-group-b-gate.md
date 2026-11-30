# Group B regression gate (P04 f306186, P05 47f8aa9, P06 25aac7f)

Tree: main @ 2693371, clean. No source edits, no commits. DB: localhost:5433/kamito_tt_phase12_test (verified via print-db-target). Full suites, not diff-aware.

## Setup
- `pnpm install --frozen-lockfile`: OK (lockfile up to date).
- `turbo run build --filter=./packages/*`: 5/5 OK (ui-tokens cached).

## Results

| # | Suite | Tests | Pass | Fail | Duration | Result |
|---|---|---|---|---|---|---|
| 1 | `turbo run lint typecheck --force` | 18 tasks | 18 | 0 | ~full | PASS, 0 warnings |
| 2a | shared (vitest, 30 files) | 162 | 162 | 0 | 7.6s run / 12s wall | PASS |
| 2b | competition-engine (vitest, 20 files) | 243 | 243 | 0 | 4.1s / 9s | PASS |
| 2c | ranking-engine (vitest, 3 files) | 36 | 36 | 0 | 3.5s / 8s | PASS |
| 2d | worker (vitest, 15 files) | 95 | 95 | 0 | 7.3s / 10s | PASS |
| 2e | admin node test (`node --test`) | 141 | 141 | 0 | 7.8s | PASS |
| 2f | client unit (vitest, 51 files) | 296 | 296 | 0 | 11.5s / 14s | PASS |
| 2g | **api FULL (vitest, 158 files)** | 962 | 961 | **1** | 1023.6s (~17 min) | **FAIL** |
| 3 | admin browser `pnpm test:admin-browser` | 69 | 69 | 0 | 325s | PASS |
| 4 | `pnpm --filter @kamito/client build` | - | - | - | 17s | PASS, no warnings |

Group B-specific API specs, verbose rerun (26 tests, 6 files): 25 pass, 1 fail.
- `queue-producers-fail-fast.e2e-spec.ts`: 5/5 pass.
- `queue-producers-redis-down-revert.e2e-spec.ts`: 2/2 pass (503 QUEUE_UNAVAILABLE within 3s, status reverted).
- `ranking-recompute-dedupe.e2e-spec.ts`: 3/3 pass (burst without worker leaves one waiting job; enqueue during active run gives exactly one follow-up run).
- `ranking-recompute-race.e2e-spec.ts`: 2/3 pass. FAIL is the burst test below.
- `match-results.e2e-spec.ts`: all pass.
- `session-idle-refresh.e2e-spec.ts`: 3/3 pass.

P04 browser tests (`request-foundation*`, re-login/offline/timeout cases at 390px and 1440px): all 8 named cases pass.

## Failure

**`apps/api/test/ranking-recompute-race.e2e-spec.ts` > "a burst of recomputes for one sub-event serialises and leaves exactly one set of rows"**

- Full run: `Error: Test timed out in 5000ms` (vitest default; no `testTimeout` set in shared config). Log: `test-results/tester-groupb-api-full.log`.
- Rerun alone (step 2 protocol): same failure, 5006ms. Deterministic. Log: `test-results/tester-groupb-api-race-rerun.log`.
- Diagnostic only (not a pass), `--testTimeout=60000` on that test: fails after 20.5s with `timed out waiting for burst drained`. So the test does not just run long. The queue never reaches waiting+active+delayed == 0. Log: `test-results/tester-groupb-api-race-diag.log`.
- The first wait (`burst first run`, `doneFor >= 1`) passes. Runs happen. The drain check never goes to 0.

**Classification: regression, introduced in 25aac7f.** The test was added/changed in that commit (`git show 25aac7f -- apps/api/test/ranking-recompute-race.e2e-spec.ts`). Product code under test: `apps/api/src/modules/ranking-jobs/ranking-enqueue.service.ts` and `packages/shared/src/ranking-job-options.ts` (`deduplication: { id, keepLastIfActive: true }`). The dedupe spec in the same commit passes, which points at the test's drain condition or a leftover job state, not at dedup itself. Root cause not confirmed. Candidates:
1. Probe queue counts (`waiting`, `active`, `delayed`) never reach 0 because a dedup follow-up or dedup-held job sits in a state the test does not expect.
2. Product bug: follow-up/dedup job never drains after the burst.

Not a 0xC0000409, socket, or env issue: the other ~960 tests pass in the same run, and the failure is the same on rerun.

## Verdict

**Gate: NOT PASSED.** One deterministic regression in P06 (25aac7f). Everything else green: lint/typecheck, all unit suites, 961/962 API, 69/69 admin browser, client build.

## Recommendations
1. Owner of 25aac7f: check queue state after the burst (`getJobs` for all states, not just the three counted). Decide if the drain condition or dedup logic is wrong. Do not raise the timeout to pass; the diagnostic run shows the wait never completes.
2. After the fix, rerun `ranking-recompute-race.e2e-spec.ts` alone, then the full API suite.
3. Consider setting an explicit timeout for real-Redis/Postgres e2e specs. The 5s default is too tight for this file (setup plus 20s-bounded waits).

## Unresolved questions
- Is the drain check wrong (test bug) or is the follow-up job stuck (product bug)? Needs the 25aac7f author.
- Does the stuck state depend on `keepLastIfActive` semantics in the installed BullMQ version? Not verified.

## Artifacts (F:\wtt\test-results\)
- tester-groupb-lint-typecheck.log
- tester-groupb-admin-node.log
- tester-groupb-api-full.log
- tester-groupb-api-race-rerun.log
- tester-groupb-api-race-diag.log
- tester-groupb-api-verbose.log
- tester-groupb-admin-browser.log
- tester-groupb-client-build.log

**Status:** DONE_WITH_CONCERNS (gate NOT passed)
**Summary:** Group B gate fails on one deterministic API e2e test (ranking-recompute-race burst drain, added in 25aac7f). All other suites pass: lint/typecheck, all unit suites, 961/962 API, 69/69 admin browser, client build.
**Concerns/Blockers:** The 25aac7f burst test never sees the queue drain (confirmed with a 60s timeout diagnostic). Needs the owner to decide test vs product bug before Group B can pass.
