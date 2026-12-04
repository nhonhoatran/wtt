# W7 regression gate — 2026-12-04

Main HEAD 1fe8613 (base 4004e40; gate commit 1fe8613 `test: W7 gate — tie revalidation spec and team-events rollback rehearsal`). Verdict: **GREEN on all six items**, no product bug. Saved by the lead from the tester's hand-back.

## Envs
- Gate DB `kamito_tt_w1p07g_test` (localhost:5433, Redis 9), 32 migrations, seeded. Rehearsal DB `kamito_tt_w1p07r_test` (Redis 8). Full-flow on `kamito_tt_phase12_test` (runner hard-codes it), migrated to head first.
- Logs: `test-results/gate-w7-261204/`.

## Results
| # | Item | Result |
|---|---|---|
| 1 | lint + typecheck `--force` | 18/18 |
| 1 | build `--force` | 9/9 (admin chunk-size warning as before) |
| 2 | root turbo test | API 1361/1361 (1 load-timeout flake, rerun green); shared 320 · ranking 43 · competition 366 · client 380 · worker 128 · admin 243 · ui-tokens 10; root scripts 43 + 1 declared skip |
| 3 | admin browser | 271/271 |
| 3 | admin full-flow desktop + mobile | pass, fixtures cleaned |
| 4 | client Playwright prod (desktop + mobile) | 239 pass / 0 fail / 33 declared skip (8 first-run 429 failures, rerun 14/14) |
| 5 | rollback rehearsal 20261203100000_add_team_events | PASS (one transaction, rolled back, counts equal); script = docs = migration comment, 29 statements |
| 6 | new spec "a confirmed rubber revalidates the open tie and team pages" | 14/14 |

## Fixes
- Spec bug: rubber-detail GET used `/api/v1/admin/matches/matches/:id`; real route `/api/v1/admin/matches/:id`. Fixed in 1fe8613. Product unchanged.

## Flakes
1. API `best-placed-qualifiers` › F — 5 s test timeout under load; rerun 5/5.
2. Client mobile ×8 (accessibility, account-my-matches, online-registration) — `withContentAdmin` sign-in 429 from the login limiter (5/60 s per IP, all e2e from 127.0.0.1); rerun 14/14.

## Gaps (not counted as passed)
- Rollback is transaction-only; preflight refuses TEAM rows, so step 0 over real TEAM rows is not exercised (covered by the 31a review).
- Full-flow ran on `kamito_tt_phase12_test`, not the gate DB.

## Unresolved questions
1. Tie spec fast-forwards 40 s (> 30 s TTL): proves "fresh within one poll", not the revalidation path alone. Assert before the TTL?
2. Test DBs: raise `auth.login.ipMaxAttempts` or pace e2e sign-ins before the next dense gate.
3. Data-bearing rollback rehearsal (needs a new script) before any real W7 rollback?
