---
date: 2026-12-01
status: w3-gate-green-not-pushed
plan: plans/261130-0948-match-day-hardening-and-feature-program/plan.md
---

# W3 match-day visibility: P16–P22 landed, gate red on first run, green only after test-side fixes

**Date**: 2026-12-01 15:04
**Severity**: High
**Component**: Public match-day pages, kiosk board, admin check-in console, phone score entry, load path
**Status**: Resolved on main locally, not pushed

## What Happened

P16–P22 landed on `main` as a9395a4, 2d93744, c6ca751, 946941a, 85012dc, 4b062e5, ac8c08c, with docs in 5c4510a and 81f3a04. The W3 regression gate was red on its first run: two deterministic admin browser failures, and the admin full-flow never ran. Four test-only commits (1bb37f4, c3fc659, 32421d5, 370bd38) turned it green. The plan record is 13164b5 and the docs commit is 34d6852.

## The Brutal Truth

The reviewers caught more real bugs than the test suite did. Every one of these would have shipped to a match day: a stale single-flight render, a kiosk board killed by a navigation, auto-focus overwriting game 1, a legal-name slug leaking into a public profile, and finished matches shown as "next". The gate itself was mostly noise from test IDs and races. That is still painful, because the gate should have been the thing that caught these, and it wasn't.

## Technical Details

- Gate first run: `player-in-event-console.browser.mjs:119` failed at 390 px and 1440 px. Cause: `NODE_ENV=test` makes rc-util `useId` return `"test-id"`, so antd dialogs share `aria-labelledby`.
- Admin full-flow was blocked because the runner hardcodes `kamito_tt_phase12_test`, one migration behind.
- Mobile full-flow failed on the P22 filter sheet, which the helper did not open.
- BullMQ marks a job completed only after the processor returns, so `getCompletedCount()` raced the HTML flip in the ranking seed.
- Lighthouse SEO fails by design on `noindex` board and fixture profile pages.
- k6 (200 VUs): upstream calls per render 1.733 → 0.135 after P16, 0.129 at the W3 gate. Site p95 ~10.5 s → ~3.3 s. `statement_timeout` is now 15 s, and SQLSTATE 57014 maps to 503 `DB_BUSY_RETRY`.

## What We Tried

- Fixed the dialog test by locating the dialog by text, not role name.
- Fixed the full-flow helper for the filter sheet and ran migrations on the target DB.
- Waited for job completion before asserting the ranking publish probe.
- Waited for the stored score draft before the restore test reloads.

## Root Cause Analysis

Three things. Reviewers were checking code paths, not running the full gate after each change. The admin full-flow runner was not wired to a per-wave test DB, so it silently became the one check that never ran. And the BullMQ completion semantics were assumed, not read.

## Lessons Learned

- Run the full gate after every phase that touches a shared test helper, not only at wave end.
- Hardcoded DB names in runners are a trap. Make them read the env file.
- `useId` is not unique under `NODE_ENV=test`. Locate antd dialogs by text.
- Do not assume a queue's "completed" flag flips with the processor's side effects. Wait for it.

## Next Steps

- Owner: push `main`, then watch the first CI run, including the new `client-e2e` job.
- Owner: deploy migration `20261201100000_add_event_check_ins` outside match hours.
- Owner: raise `public.rateLimit.maxRequests` to about 3000 on match days.
- Product: W4 needs a decision on pay-then-approve versus approve-then-pay.
- Product: W7 needs team match formats.
- Tooling: a scout-block hook blocked build and dist commands for one implementer. It was not bypassed, but it needs a rule. A reviewer also wrote agent memory to the wrong folder.

Unresolved: the k6 script has no board, auto-refresh, profile, or account traffic. That moves to W8.

## Status

Resolved on main locally. Not pushed. W3 gate green. W4 blocked on product answers.
