# V2 group A (02a + 02d) regression gate — 2026-12-05

Branch `v2/a-int` (worktree F:/wtt-wt/v2-a-int), HEAD `3979b87` (main `b15f395` + v2/02a + v2/02d). Start = end, tree clean, no edits by the tester. Logs: `test-results/gate-v2a-261205/`. Gate env `261130-w1-p07g`; login-limit specs on clean p33a; full-flow env `261128-public-account` + `REAL_TEST_DB_LEASE=full-ui`.

## Verdict

**Not green.** One real red: client `knockout-formats.spec.ts:15` [mobile] — the final best-placed table overflows at 390px (red on run and isolated rerun). Cause: the 02d lot badge in the rank cell widens the column. Fix in progress on v2/02d; L4 to be rerun after it. The login-limit pair is the known gate-DB row (green on clean p33a, 14/14).

## Migrations applied (`migrate deploy`, `_test` only)

`kamito_tt_w1p07g_test`, `kamito_tt_w1p33a_test`, `kamito_tt_phase12_test`: 32 → 34 (`20261205130000_add_units`, `20261205130100_add_group_rule_dq_points_and_lots`). Add-only.

## Per layer

| L | Item | V2-A | p40 gate |
|---|---|---|---|
| 1 | lint + typecheck `--force` | 18/18 | 18/18 |
| 1 | build `--force` | 9/9 (known long-path warning) | 9/9 |
| 2 | shared / ui-tokens / ranking / competition | 356 / 15 / 43 / 406 | 344 / 15 / 43 / 389 |
| 2 | worker / client unit / admin unit | 142 / 411 / 279 | 137 / 426 / 276 |
| 2 | API | 1504 pass / 2 fail / 2 skip; fails = login-limit pair | 1521/2/2 |
| 2 | login-limit pair on clean p33a | 14/14 | 14/14 |
| 2 | scripts `node --test` | 63 / 0 / 1 skip (backfill pure + apply test on `_test`) | 50/0/1 |
| 2 | targeted API | 15 files, 129/129 (units 10, entry-units 9, group-tiebreak-lots 9) | — |
| 2 | targeted unit | competition 29/29, shared 15/15, client 6/6, API entry-unit-default 5/5 | — |
| 3 | admin browser | 316/317; `phone-score-entry` 390px red once, isolated rerun 13/13 (flake) | 294/294 |
| 3 | new admin browser specs (units, group-rule-lots) | 23/23 | — |
| 3 | full-flow desktop / mobile | green first attempt, 8/8 each | green |
| 4 | client Playwright prod, CSP enforce, workers=1, retries=0 | **263 / 1 / 30** — `[mobile] knockout-formats.spec.ts:15` | 264/0/30 |
| 5 | migrate status | 34, up to date; diff vs `b15f395` = the two new folders only | 32 |
| 6 | AppSetting leftovers | DB probe not run (no psql). Code: no V2-A spec writes AppSetting; backfill apply test cleans up | blocked |

Full-flow step 2: 4 draws published, an unplayed direct entrant replaced. Step 8: `effectiveFrom 2026-12-05`, old winner 100, new 200.

## Notes on the tester's questions

- Lot behaviour: an unfinished group keeps the provisional shared rank (no 422); 422 is for an automatic lot without `DRAW_OF_LOTS` last, as in the 02d spec.
- Manual tiebreak keeping other blocks' stored ranks is covered by `apps/admin/test/manual-tiebreak-payload.test.mjs` ("keeps the stored manual order of a block the modal does not show").
- Test-count gaps vs p40 come from the different branches: both start at main; p40 added its own tests (client 404 → 426), V2-A added others (client 404 → 411).

## L4 rerun after the mobile badge fix — GREEN

HEAD `b96c378` (+ merge of v2/02d `c03c62d`: at ≤640px the lot badge shows under the name; rank cell keeps the number). Logs: `test-results/gate-v2a-261205/l4-rerun/`.

| Item | Result | Before |
|---|---|---|
| prod build client/api/worker | 8/8, client rebuilt from b96c378 | — |
| client unit (gate env) | 411/411 | 411 |
| client Playwright prod, CSP enforce, workers=1, retries=0, both projects | **264 / 0 / 30** (`knockout-formats.spec.ts:15` green desktop + mobile) | 263/1/30 |

Recipe note: receipt-upload specs need `STORAGE_DRIVER=local` + a scratch `UPLOAD_LOCAL_DIR` (process-only), as the receipt-storage guard and phase-39 plan state; the gate `test.env` has `STORAGE_DRIVER=s3` without a private bucket, which turns 26 `registration-payment` tests red before any browser work. Record this override in the gate recipe.

UI re-check of `c03c62d` (separate checker, code only): no differences; checklist §3 line added for the phone placement.

**Verdict after rerun: GREEN** (login-limit pair as before, green on clean p33a).
