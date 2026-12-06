# V2 group B (02b + 02e) + phase 40c regression gate on v2/b-int — 2026-12-06

Branch v2/b-int at 90aa025 (main 23d631c + w8/p40c + v2/02b + v2/02e). Logs: `test-results/gate-v2b-261206/`.

**First run: NOT GREEN** (2 causes, both in tests, none in product code). **After the fixes: GREEN** (last section).

## Migrations
`prisma migrate deploy` on `kamito_tt_w1p07g_test` (gate), `kamito_tt_w1p33a_test` (clean), `kamito_tt_phase12_test` (full-flow): 34 → 36 (`20261206100000_add_draw_group_seeding`, `20261206100100_add_team_side_lot_and_roster_max`, add-only). Diff vs 23d631c: only the two new folders.

## First run vs main baseline (23d631c)

| L | Item | v2/b-int | main |
|---|---|---|---|
| 1 | lint / typecheck / build `--force` | 9/9, 14/14, 9/9 | green |
| 2 | shared / ui-tokens / ranking / competition | 365 / 15 / 43 / 428 | 356 / 15 / 43 / 406 |
| 2 | worker / client unit / admin unit | 142 / 433 / 284 | 142 / 433 / 279 |
| 2 | API | 1606 / 3 fail / 2 skip | 1564 / 2 / 2 |
| 2 | login-limit pair on clean p33a | 14/14 | 14/14 |
| 2 | scripts `node --test` | 63 / 0 / 1 skip | 63 / 0 / 1 |
| 2 | new specs targeted | engine 3 files 21/21; API 6 files 31/31 | — |
| 3 | admin browser | 325/329 (4 fail, all `tie-side-lot`) | 317/317 |
| 3 | `draw-group-seeding.browser.mjs` | 5/5 | — |
| 3 | full-flow desktop / mobile | green first attempt (8/8 each) | green / rerun green |
| 4 | client Playwright prod (CSP enforce, `STORAGE_DRIVER=local`, workers=1, retries=0) | 264 / 0 / 30 | 264 / 0 / 30 |
| 5 | migrate status | 36, up to date (3 DBs) | 34 |

## Reds and causes
1. `tie-side-lot.browser.mjs` tests 1–3: `harness.browser` undefined in `openTie`; the spec never called `useHarness()` of `phone-score-entry-support.mjs`. No assertion ran.
2. `tie-side-lot.browser.mjs` roster test: expected "Cần 2–5 VĐV theo thể thức."; product shows "… theo nội dung." when the sub-event sets a maximum (review wording change after the spec was written).
3. API `registration-payment-view.test.ts` "shows the transfer block…": fixture due 2026-12-05T10:00Z, test used the real clock. Date-dependent; same red on main.
4. Known: login-limit pair on gate DB (row `auth.login.ipMaxAttempts=500`); green on clean p33a.

## Fixes (tests only)
- 48a24b3 (v2/02e, merged ab8694f): spec calls `useHarness()`; wording "theo nội dung".
- 25e0725 (v2/b-int): pinned clock `BEFORE_DUE` for every case in the file that relied on the real clock (other cases passed vacuously after the due time).

## After the fixes
- `tie-side-lot.browser.mjs`: 5/5 (`browser/08-rerun-tie-side-lot-fixed.log`); lot picker in the tie drawer now checked in a browser.
- `registration-payment-view.test.ts`: 8/8 (`09-payment-view-fixed.log`).
- Full admin browser rerun: `browser/10-admin-browser-after-fix.log` — 329/329, exit 0.

**Final verdict: GREEN** (only the known login-limit pair on the gate DB, green on clean p33a).

Console warning `Received false for a non-boolean attribute replace` predates this branch (24× in the first admin run).

## Post-merge on main 9be245e (tree identical to v2/b-int 27e9178)
Logs `test-results/gate-main-postmerge-261206/`. Install, lint 9/9, typecheck 14/14, build 9/9 green. Unit: shared 365, ui-tokens 15, ranking 43, competition 428, client 433, worker 142, admin 284. API 1607 / 2 fail / 2 skip: only the login-limit pair on the gate DB, green on clean p33a 14/14; `registration-payment-view` now green. Scripts 63/0/1 skip. Migrate status 36, up to date. **GREEN**; pushed per owner approval.
