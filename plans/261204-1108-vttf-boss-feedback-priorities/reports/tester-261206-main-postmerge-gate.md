# Post-merge gate on main 23d631c (phase 40a/40b/40d + V2 02a/02d) — 2026-12-05/06

First run of the two separately gated sets together. Logs: `test-results/gate-main-postmerge-261205/` (code layers) and `.../browser/`.

**Verdict: GREEN.**

| L | Item | Result |
|---|---|---|
| 1 | install, packages, lint, typecheck, build `--force` | all green |
| 2 | shared / ui-tokens / ranking / competition | 356 / 15 / 43 / 406 |
| 2 | worker / client unit / admin unit | 142 / 433 / 279 |
| 2 | API | 1564 pass / 2 fail / 2 skip; fails = login-limit pair (gate-DB row `auth.login.ipMaxAttempts=500`), green on clean p33a 14/14 |
| 2 | scripts `node --test` | 63 / 0 / 1 skip |
| 3 | admin browser | 317/317 |
| 3 | full-flow desktop | green, first attempt |
| 3 | full-flow mobile | red at step 7 (`page.goto: net::ERR_INSUFFICIENT_RESOURCES` on the rankings page, while three developers ran builds/tests on the same machine); isolated rerun green |
| 4 | client Playwright prod, CSP enforce, workers=1, retries=0 (`STORAGE_DRIVER=local`) | 264 / 0 / 30 |
| 5 | migrate status | 34, up to date |

origin/main was pushed at 23d631c after the code layers passed (owner-approved condition); the browser layers confirm it.
