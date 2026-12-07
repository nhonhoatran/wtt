# V2 group C (02c) regression gate on v2/02c — 2026-12-06/07

Branch v2/02c (worktree `F:/wtt-wt/v2-02c`). Logs: `test-results/gate-v2c-261206/`. Main baseline: 3ea1134.

**Verdict: GREEN.** The only red is the known login-limit pair on the shared gate DB (row `auth.login.ipMaxAttempts=500`). The same pair is 14/14 on the clean p33a DB.

## Runs
- **Full gate** at 1a319e8 code (HEAD 020254e, docs only after it). L0 and L1 ran on 2026-12-06. The run was paused by the owner and resumed from L2 on 2026-12-07.
- **Delta gate** after fix round 3 merged (HEAD 97c48c8; admin wizard plus one engine test file changed): `after-fix3/`.

## Migrations
- Command: `prisma migrate deploy`. DBs: `kamito_tt_w1p07g_test` (gate), `kamito_tt_w1p33a_test` (clean), `kamito_tt_phase12_test` (full-flow). 36 → 37 (`20261206110000_add_draw_pins_and_bye_balance`, add-only).
- After the gate, `migrate status` shows 37, up to date, on all 3 DBs.
- Diff of `packages/db/prisma/migrations` vs main: only the new folder (1 file, +9 lines).

## Full gate (1a319e8)
| L | Item | v2/02c | main (3ea1134) |
|---|---|---|---|
| 1 | lint / typecheck / build `--force` | green | green |
| 2 | shared / ui-tokens / ranking / competition | 365 / 15 / 43 / 476 | 365 / 15 / 43 / 428 |
| 2 | client unit / worker | 433 / 142 | 433 / 142 |
| 2 | admin unit | 0 fail | 284 |
| 2 | API | 1622 pass / 2 fail / 2 skip | 1607 / 2 / 2 |
| 2 | login-limit pair on clean p33a | 14/14 | 14/14 |
| 2 | scripts `node --test` | exit 0 | green |
| 2 | targeted engine (6 files) | 57/57 | — |
| 2 | targeted API (13 files: draws module, pins/KO units e2e, draws, formats, large KO, post-publish, cache tags, group seeding) | 96/96 | — |
| 3 | admin browser | 340/340 | 329/329 (v2/b-int) |
| 3 | full-flow desktop / mobile | green / green (first attempt) | green |
| 4 | client Playwright prod (CSP enforce, `STORAGE_DRIVER=local`, workers=1, retries=0) | 264 / 0 / 30 skip | 264 / 0 / 30 |
| 5 | migrate status | 37, up to date (3 DBs) | 36 |

API fails: `auth.e2e-spec.ts` "returns 429 once one IP exceeds…" and `login-hardening.e2e-spec.ts` "counts sign-in attempts by the real client IP…". Both are the known gate DB setting, not this branch.

## Delta gate after fix round 3 (97c48c8)
| Item | Result |
|---|---|
| admin lint / typecheck / build `--force` | 6/6 tasks |
| admin unit | 295/295 |
| engine `group-place-unit-exchange.test.ts` | 5/5 |
| `draw-pins-and-presets.browser.mjs` (12 cases, incl. re-pin clears notice; edit during a refused preview survives the retry) | 12/12 |
| full admin browser | 341/341 |

API, client, worker and the engine source did not change in fix round 3, so those layers were not rerun.

## Notes
- The new F-M2 browser case only tells fixed from broken code when the refusal lands inside the 400 ms debounce (review note). It does not flake.
- Console warning `Received false for a non-boolean attribute replace` is older than this branch.

## Post-merge on main (6c35f6b, 2026-12-07)
Logs: `test-results/gate-v2c-261206/main-postmerge/`. install, lint, typecheck, build `--force`: green. Unit: shared 365, ui-tokens 15, ranking 43, competition 476, client 433, worker 142, admin 295/295. API 1622 pass / 2 fail / 2 skip (the known login-limit pair; 14/14 on clean p33a). `migrate status`: 37, up to date. **Green.**