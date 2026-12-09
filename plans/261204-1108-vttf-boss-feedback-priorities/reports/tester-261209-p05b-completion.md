---
date: 2026-12-09
role: tester
scope: phase-05b-theme-final-qa
status: passed
---

# QA report — Phase 05b theme A

## Test results overview

The final runner `run20-final` completed with exit 0 against a newly created dedicated test database and isolated Redis queue prefix. All ten runner stages passed with no retry or masked failure.

| Stage | Result |
|---|---:|
| Migration and seed | 0 exit |
| Theme/PWA unit suites | 40/40 |
| Client typecheck | passed |
| Client lint | passed |
| API public-site suite | 12/12 |
| Production build (API, worker, client) | 8/8 Turbo tasks |
| Theme Playwright | 37 passed, 1 intentional mobile Lighthouse skip |
| NATIONAL axe | 72 route/viewport audits, 0 violations |
| Print | 9/9 |

The Playwright JSON report has 0 unexpected, 0 flaky, 0 error and no retry. The only skip is the mobile Lighthouse project; the opt-in Lighthouse audit intentionally runs once on desktop and covers both themes.

## Lighthouse and CLS

Nine fresh reports were inspected: four CLASSIC routes, four NATIONAL routes and one NATIONAL long-title event route. Performance scores were CLASSIC 97–99 and NATIONAL 98–100; accessibility and SEO were 100 for every report. The largest measured CLS was `0.0012659687`, and the long-title route measured `0.000175907`. All reports meet performance 85, accessibility 90 and SEO 95, with NATIONAL CLS within CLASSIC plus 0.01.

The 16 font-stability cases (vi/en × 390/412 × overview/compact × desktop/mobile projects) all passed with zero measured position delta, no horizontal overflow and the expected fallback-to-loaded font transition. The fixed regression fixture no longer reproduces the pre-fix 31 px overview or 29.796875 px compact movement.

## Runtime, accessibility and print

Six runtime cases passed: live POINT updates in Vietnamese and English, service-worker cache replacement, same-context activation after reopening the controlled document, offline fallback palette, and online recovery. The NATIONAL accessibility suite passed on desktop and mobile for both locales; its 72 attached axe audits contain zero violations. Fourteen theme route/print cases passed, including CLASSIC font isolation, NATIONAL four-route overflow checks, and real NATIONAL bracket output on A4 and A3 for both locales and viewport projects.

I inspected representative fresh screenshots for the mobile event, long-label event, rankings and live score. Labels wrap naturally, the mobile badge/status grouping stays readable, event type text remains intact, and no clipped content or horizontal overflow is visible.

## Cleanup and scope

The runner dropped `kamito_tt_national_theme_261209_test` in its `finally` block and removed 345 isolated Redis keys. An independent check found the database absent and zero keys remaining under `kamito-tt:test:p05b-national:*`. Ports 3000, 3001 and 3010 have no listening process. `git diff --check` passes and no diagnostic-only Playwright spec is present in the theme worktree status.

Non-blocking log notes are the expected standalone Next warning, missing worktree `.env` notice (the runner supplied its retained test environment), a browser CSP `eval` report, and an existing pg deprecation warning. None changed an assertion or test result.

## Recommendation

QA gate for Phase 05b is passed. Proceed with the reviewed source integration and final CI run. Keep staging/domain access, physical device PWA/QR/score checks, SMTP production configuration, and off-site encrypted backup/RPO as separate operational gates.
