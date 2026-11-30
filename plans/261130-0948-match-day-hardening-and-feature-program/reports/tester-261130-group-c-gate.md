# Group C regression gate: P07, P08, P09 + 4d876a6

HEAD 9fca1c0 on main. Source unchanged by gate (git status: only docs/plan/report files dirty, all from other agents). No commits, no source edits.
DB target: localhost:5433/kamito_tt_phase12_test (verified via print-db-target).

## Commits under test
- 1c2ee2d P07 committed write runner (CommittedWriteRunner, catalog CRUD row lock)
- 239bfa7 P08 batched auto-schedule apply (READ COMMITTED, UPDATE FROM VALUES, single audit insert)
- 1e49206 P09 live game totals (public match cards/bracket)
- 4d876a6 test fix: ranking burst drain check scoped to own sub-event

## Setup
- `turbo run build --filter=./packages/*`: 5/5 successful, 17s, no warnings.

## 1) Lint + typecheck
- `turbo run lint typecheck --force`: 18/18 successful, 94s, exit 0. Log: f:\wtt\test-results\gate-c-lint-typecheck.log

## 2) Test suites (NODE_ENV=test)

| Suite | Files | Tests | Pass | Fail | Skip | Duration |
|---|---|---|---|---|---|---|
| packages/shared (vitest) | 30 | 162 | 162 | 0 | 0 | 8s |
| packages/competition-engine (vitest) | 20 | 243 | 243 | 0 | 0 | 4s |
| packages/ranking-engine (vitest) | 3 | 36 | 36 | 0 | 0 | 3s |
| apps/worker (vitest) | 15 | 95 | 95 | 0 | 0 | 10s |
| apps/admin (node --test) | - | 141 | 141 | 0 | 0 | 6s |
| apps/client unit (vitest) | 51 | 299 | 299 | 0 | 0 | 12s |
| apps/api FULL (vitest) | 163 | 995 | 995 | 0 | 0 | 1216.6s (~20.3 min) |

Total: 1971 tests, 1971 pass, 0 fail, 0 skip. No reruns needed; no failures to classify.

Group C specs confirmed in API run scope (vitest list):
- test/committed-write-runner.e2e-spec.ts (7 cases: post-commit tail failure answers PUBLIC_REFRESH_DELAYED not 500, rollback on throw, dead ranking queue warning, catalog delete IN_USE after concurrent insert wait)
- test/auto-schedule-apply-race.e2e-spec.ts (STALE on move/start/candidate-schedule during lock wait)
- test/auto-schedule-apply-batch.e2e-spec.ts (statement count independent of assignments, 1 audit insert, OFFICIAL row not locked, STALE on candidate change, save-progress on live match keeps preview valid)
- test/public-live-game-totals.e2e-spec.ts
- test/audit-service.e2e-spec.ts, test/auto-scheduling.e2e-spec.ts
- src/modules/public-competition/public-live-games.test.ts (unit, 8+ cases)
- ranking-recompute-race.e2e-spec.ts (4d876a6 target) ran green inside API suite

Log: f:\wtt\test-results\gate-c-api-full.log (exit 0)
Environment: no 0xC0000409, no socket exhaustion, no Redis leftovers observed. pool=threads, fileParallelism=false.

## 3) Client production build
- `next build` (Next 16.4.5, Turbopack): compiled, TypeScript finished, all routes generated, exit 0. No warnings in log. Log: f:\wtt\test-results\gate-c-client-build.log

## Coverage gaps (non-blocking, from diff review)
- No coverage run requested; line/branch % not measured.
- CommittedWriteRunner.guarded(): both catch paths are covered by tests (revalidation throw, dead ranking queue). Covered.
- P09 client: match-display.test.ts covers "–" for unknown totals and real 0. No client component test for match-table/match-scoreboard/results-strip-item rendering of live totals. Only the e2e API test covers the server side.
- P08 fingerprint ignores result versions: covered by "save-progress on live match keeps preview valid" case. No explicit test that a finished-game save on an OFFICIAL/other match leaves fingerprint unchanged.
- catalog-crud.ts FOR UPDATE on delete: covered by delete-waits-for-insert case. Update pre-image lock path has no dedicated race test.

## Warnings (non-failing)
- API run logged repeated pg DeprecationWarning: "Calling client.query() when the client is already executing a query" (pg@9 deprecation). Not attributed to a Group C file in this run. Pre-existing pattern unknown; check whether it appeared on 2280f59 before treating as regression.

## Critical issues
None.

## Verdict
PASS. Group C gate green: lint, typecheck, build, all unit/integration suites, client build.

## Unresolved questions
1. Is the pg client.query() concurrency DeprecationWarning new in Group C, or pre-existing? Needs a baseline run on 2280f59 or a grep for concurrent query use in the runner/apply path.
2. Coverage percentages were not measured. Is a coverage threshold required for this gate?
3. Client build duration was not captured (only exit status).

**Status:** DONE
**Summary:** Group C gate PASS on 9fca1c0. Lint/typecheck 18/18, build OK, 1971/1971 tests pass across shared, engines, worker, admin, client unit, and full API (163 files, 995 tests, ~20.3 min), client production build OK. No regressions, no environment failures.
**Concerns/Blockers:** Non-blocking: unattributed pg client.query() deprecation warning in API log; no client-side render test for live totals beyond match-display unit; coverage % not measured.
