# CI fix validation - 2026-12-10

## Summary

Local QA PASS for the two CI fixes on merged base `ed743f1f2401f47f4c3291021faec8cd921e2711` plus the uncommitted final patch. No product test was skipped to hide a failure and all browser runs used `--workers=1 --retries=0`. The single intentional skip is the duplicate mobile Lighthouse audit; the audit runs once in the desktop project with a mobile Lighthouse profile.

Evidence is split between `test-results/ci-fixes-261210/run04` and `run05-tail`. Run04 passed all product checks through the theme browser suite, then stopped on an external diagnostic config loading error. Its summary correctly remains `completed: false`. An ignored `package.json` with `type: module` corrected that harness error; run05-tail passed the diagnostic, accessibility and print stages without changing or rebuilding the product source. Do not present run04 as a wholly green runner.

## Source and isolation

- SHA-256 (forecast fixture): `188de795d60b9cea51af272f41028d4a1dbe34130627b28744bed24b1c557886`.
- Event hero CSS SHA-256: `5c0dd224ef45647d7299b455a6d46fe64ef283d6f4997329998b8769530692ab`.
- Both source hashes match at the start and end of run04 and run05-tail.
- Dedicated database: `localhost:5433/kamito_tt_ci_fixes_261210_test`; created only after asserting it did not exist, then migrated and seeded.
- Dedicated queue prefix: `kamito-tt:test:ci-fixes-261210`; storage used an owned local scratch directory.
- API, client and worker ran on 3000, 3001 and 3010 under Playwright; no application server remains listening on those ports after QA.
- Both databases created by the split runs were dropped. Only keys under the owned prefix were removed: 397 after run04 and 263 after run05-tail. A final independent cleanup check found the DB absent and zero owned Redis keys.

## Fresh checks

| Check | Result | Evidence |
| --- | --- | --- |
| Migrations and config seed | PASS in both final runs | `run04/01-migrate.log`, `02-seed.log`; same labels in `run05-tail` |
| Workspace package build | PASS | `run04/02a-workspace-dependencies.log` |
| API and client typecheck | PASS | `run04/03-api-typecheck.log`, `04-client-typecheck.log` |
| API and client lint | PASS | `run04/05-api-lint.log`, `06-client-lint.log` |
| Production API, worker, client build | 8/8 Turbo tasks, exit 0 | `run04/07-production-build.log` |
| Forecast API and related behavior | 3 files, 17/17 tests | `run04/08-forecast-api.log` |
| Theme/PWA unit tests | 6 files, 40/40 tests | `run04/08a-theme-unit.log` |
| Theme core, live POINT, PWA, font and Lighthouse | 37 passed, 1 intentional skip, 0 unexpected, 0 flaky | `run04/theme-browser.json` |
| Fallback diagnostics | 8/8, 0 retries | `run05-tail/fallback-browser.json` |
| NATIONAL accessibility | 4/4 browser tests; 72 route/viewport audits, 0 axe violations | `run05-tail/axe-browser.json` |
| Print | 2 files, 9/9 tests | `run05-tail/12-print.log` |

The 17 API cases cover `schedule-forecast.e2e-spec.ts` (7), `schedule-forecast-account.e2e-spec.ts` (1), and `match-finish-and-duration.e2e-spec.ts` (9). The forecast test uses the fixed daytime Date before fixture creation, retains real I/O timers, and restores the clock in a finally block. The other-day session check still exercises a different date.

The main browser run additionally retained four live POINT axe reports, all with zero violations. Coverage percentages were not collected for this targeted validation. Existing pg client-query deprecation and color-environment warnings remain in the logs; they did not produce test failures.

## Font and layout evidence

All 16 actual-app font tests pass: vi/en x 390/412px x overview/compact x desktop/mobile projects. Every attachment shows an unloaded national font before release and a loaded national font afterwards; every document fits its viewport. The overview content top remains `405.5px`; compact remains `248.09375px`; all measured deltas are exactly `0px`. Long title and tier labels pass the clipping checks and retained screenshots were visually inspected.

The extra actual-app diagnostic disables both generated local Arial fallback faces by rewriting their local source to a missing font. It also provides separate regular and bold DejaVu faces. Native, no-local-Arial and DejaVu alias scenarios all keep `405.5 -> 405.5px` in both browser projects. Reverting only the final CSS in the intercepted response produces `368 -> 372px` (+4px), proving a failing comparison without editing the source.

That Windows alias is not an exact emulation of Linux: it does not reproduce the CI baseline of `388 -> 372px` (-16px). The debugger independently reconstructed that exact baseline in Linux Chromium and proved the same final CSS reaches zero movement at 390 and 412px; see [debugger report](debugger-261210-ci-fixes.md). That reconstruction is offline evidence, not a replacement for the next full CI run.

The candidate with only a 40px badge row was discarded before final validation. The final source uses a unitless mobile NATIONAL hero line-height and separate metadata rows; it keeps natural height growth for long content and changes no font-face or test threshold.

## Lighthouse

Nine fresh mobile reports pass the configured Performance/Accessibility/SEO gates of 85/90/95. Route order in the four-score rows is home, event overview, draw, rankings.

| Theme | Performance | Accessibility | SEO | Maximum CLS |
| --- | --- | --- | --- | --- |
| CLASSIC | 98 / 97 / 98 / 99 | 100 | 100 | 0 |
| NATIONAL | 97 / 95 / 98 / 95 | 100 | 100 | 0.0005922764780297 |
| NATIONAL long title | 99 | 100 | 100 | 0.0005922764780297 |

Full reports, screenshots and embedded JSON attachments remain under `run04/theme-browser`; compact extracted results are in `run04/qa-evidence.json`. Tail results are in `run05-tail/qa-evidence.json`.

## Preparation failures and remaining gates

The first two preparation attempts found stale compiled workspace declarations: shared `theme` exports, then ui-tokens `siteTokens`, `SITE_THEMES`, and `contrastRatio`. Building all workspace packages resolved both; no source change was used to bypass them. Run03 built the earlier candidate, then was intentionally stopped before browser validation when Linux evidence rejected it. These logs are retained separately and do not substantiate final-source QA.

No unresolved local product failure remains in this scope. Integration CI on the next pushed commit is still required. Staging acceptance, real devices and production deployment remain separate open gates. This report does not claim a full root test suite or a new full CI run.
