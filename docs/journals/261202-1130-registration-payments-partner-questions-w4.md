---
date: 2026-12-02
status: w4-gate-green-not-pushed
plan: plans/261130-0948-match-day-hardening-and-feature-program/plan.md
---

# W4 registration: payments, doubles partner without a profile, registration questions landed; gate green on 2bcfaf0

**Date**: 2026-12-02 11:30
**Severity**: High
**Component**: Registration (visitor and account forms, admin online inbox, expiry worker, Excel export)
**Status**: Resolved on main locally, not pushed

## What Happened

Phases 23a–26b landed on `main` from f035df1 to 6e328dc, with docs up to 0af10bd. That is 10 phases and 3 additive migrations. The W4 regression gate ran on 2bcfaf0 and was green: API 1181/1181, admin browser 193/193, client Playwright prod, admin full-flow desktop and mobile, and a rollback rehearsal of the 3 migrations. The rehearsal rolled back P26a, P25a and P23a in order, the schema diff to pre-W4 came out empty, and a redeploy returned the DB to head.

## The Brutal Truth

The reviewers found more real money and privacy bugs than the tests did. P23b let a pair pay twice. P24b could save 10x the fee on clear-and-retype. Those would have reached real transfers, and the tests were green while they existed. The test suite proves the happy path and does not prove that a pair cannot pay twice.

The other frustrating part is the environment. WSL shut down whenever no WSL process was running, and the test containers went with it, with no restart policy. That happened twice during W4.

## Technical Details

- P24b I1: `Number('')` is 0. Clearing 150000 and typing 200000 sent a PATCH of 2000000 (10x).
- P25b: after an overridable 422 on a link, "Duyệt với lý do ghi đè" created a private duplicate of the person BTC had just matched.
- P26a: a lone surrogate in a question text gave jsonb P2007 → 500. U+FFFE/U+FFFF written raw into the xlsx made Excel offer repair.
- P23d: receipt retention re-armed the expiry sweep, so a paid-in-time registration could be auto-cancelled with "fee not received".
- P26b: a refused YES_NO answer rendered nothing. CRLF counted twice against the 1000-char limit (fixed by normalising to LF in the server action). An NFD option could never be picked (fixed with `normalize('NFC')` in the shared schema).
- Gate F1: receipt specs failed because `STORAGE_DRIVER=s3` with no `S3_INCOMING_BUCKET` fails closed. Rerun with local storage: 26/26.

## What We Tried

- Test-side fixes only for the gate (waiting for antd's loading icon to leave, matching by text).
- Keeping the review's per-pair rule in the API (sweep and submit), not only in the UI.
- A case-insensitive path compare for the full-flow runner on Windows (`f:\` vs `F:\`).

## Root Cause Analysis

Three root causes. Duplicate checks were per-row when the rule is per-pair. Empty numeric input was coerced to 0 by `Number()`. Nothing in lint or tests flagged literal bidi and invisible code points in source ("Trojan Source" class), so they were only caught by reading.

## Lessons Learned

- Money rules are per-pair or per-event. Write the probe for "pair pays once" before the UI.
- Never coerce empty input with `Number()`. Map empty to NaN or null, then reject.
- Write U+202E, U+FEFF and combining marks as `\uXXXX` escapes in source and tests. CI guard is queued for W8.
- Lead saves reviewer and tester hand-backs as reports, because the agent harness forbids report files.

## Next Steps

- Known limit #13 (accepted): a typed partner who later registers the same pair from their own account can pay twice. BTC refunds one. Owner decides whether to block it in W8.
- Owner, before the first paid event: scan a real VietQR with 3 bank apps, check the BIN list against the current NAPAS list, set a private `S3_INCOMING_BUCKET` (receipts are refused without it).
- Owner, deploy: apply the 3 migrations together outside match hours. Front proxy body limit at least 1 MiB.
- Owner: give test containers `restart: unless-stopped` or keep WSL alive during gate runs.

## Status

Gate green on 2bcfaf0. Not pushed. W5 starts at phase 27.
