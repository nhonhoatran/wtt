# Phase 40 (40a, 40b, 40d) regression gate — 2026-12-05

Branch `w8/p40-int` (worktree F:/wtt-wt/p40-int), HEAD `0e39f45` (main `b15f395` + merges of w8/p40a, w8/p40b, w8/p40d). Start = end, tree clean, no edits by the tester, no migrations. Logs: `test-results/gate-p40abd-261205/`. Gate env `261130-w1-p07g` (DB `kamito_tt_w1p07g_test`); login-limit specs on clean `kamito_tt_w1p33a_test`; full-flow env `261128-public-account` + `REAL_TEST_DB_LEASE=full-ui`.

## Verdict

**Green.** The only red is the known login-limit gate-DB row (`auth.login.ipMaxAttempts=500`, two API specs time out at 5 s); both pass on clean p33a (14/14). No flakes.

## Per layer

| L | Item | p40 | p38 gate |
|---|---|---|---|
| 1 | lint + typecheck `--force` | 18/18 | 18/18 |
| 1 | build `--force` | 9/9 (non-fatal Windows long-path warning, client standalone) | 9/9 |
| 2 | shared / ui-tokens / ranking / competition | 344 / 15 / 43 / 389 | same |
| 2 | client unit / worker / admin unit | 426 / 137 / 276 | 404 / 137 / 276 |
| 2 | API | 1521 pass / 2 fail / 2 skip; fails = login-limit pair | 1459/4/2 before fix |
| 2 | targeted API (new specs + regression list) | 24 files, 148/148 | — |
| 2 | db-error-map unit | 24/24 | — |
| 2 | login-limit pair on clean p33a | 14/14 | 14/14 |
| 2 | scripts `node --test` (run separately: turbo red skips it) | 50 / 0 / 1 skip | 50/0/1 |
| 2 | brand icons `--check` | up to date | same |
| 3 | admin browser | 294/294 | 293/294 |
| 3 | full-flow desktop | green, first attempt, 8/8 steps | green |
| 3 | full-flow mobile | green, first attempt, 8/8 steps | red step 4, green rerun |
| 4 | client Playwright prod, CSP enforce, workers=1, retries=0 | 264 / 0 / 30 skipped | 264/0/30 |
| 4 | error-tracking spec, default workers, both projects | 3 pass / 3 skip, no port clash | — |
| 4 | matchday 429 test (40d) | 3/3 green | — |
| 5 | migrate status | 32, up to date; migration diff vs `b15f395` empty | 32 |
| 6 | AppSetting leftovers | DB probe not run (no psql). Code check: phase-40 specs add no new keys; existing writers restore | blocked |

## Full-flow step 8 (40d date read + rankings.ts)

Desktop and mobile `run.json` step 8: `effectiveFrom: "2026-12-05"`, `snapshotAsOf: "2026-12-05"`; old event winner points 100 unchanged, new 200.

## Client bundle (rough)

Static chunks 1,099,154 B vs 1,202,108 B in the p38 build (−8.6%). The p38 build is not a clean pre-40 baseline; the per-page ~55 KB dictionary claim was not verified.

## Watch items

- `bull-board-redis-dropped` / `-down` teardown logs `Stream isn't writeable and enableOfflineQueue options is false` on QueueModule close. Tests pass; log noise for 40e.
- Browser-DSN error-tracking path not exercised (gate env has no `ERROR_TRACKING_BROWSER_DSN`).
- AppSetting DB check still owed (read-only SELECT on the gate DB).
