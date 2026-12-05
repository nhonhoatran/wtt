# VTTF Priorities V0 + V1: CSP Blocked Receipts, Gate DB Skew, Clean Merge

**Date**: 2026-12-05 08:36
**Severity**: High
**Component**: VTTF boss-feedback plan (261204-1108): W8 public receipt upload, V1 admin/public switches, VTTF brand, group cap
**Status**: Resolved for W8 and V1 merge; watch item open (draw wizard timeout)

## What Happened

W8 was cherry-picked onto main. The integration break in the placement timing spec was fixed in `362c9dd`. The W8 gate then failed on receipt uploads under `CSP_MODE=enforce`. Fixed in `2646eaa`. V1 phases 01a (match summary/path switches), 01c (public accounts master switch), 01b (VTTF brand, logo, icons) and 01d (group cap 20) were built on separate branches, reviewed, UI-checked (code only), integrated and merged as `f0f9f39`, then pushed (`origin/main` af3e7ed to f0f9f39).

## The Brutal Truth

The CSP bug was a config gap that should not have survived to a gate. W7 only ran client e2e in report-only mode, so the blocked `blob:` decode never showed up. Only the W8 gate, which runs enforce like CI, caught it. We were green on W7 for the wrong reason. The V1 gate is also not clean: the owner accepted a clean-DB run as evidence, which is a judgment call and not a green gate.

## Technical Details

- W8 gate on `3ef3f2b`: 6 deterministic failures in `registration-payment.spec.ts` (lines 93, 106, 121, desktop and mobile). Trace console: `Loading the image 'blob:http://localhost:3001/…' violates the following Content Security Policy directive: "img-src 'self' data: https:"`.
- Cause: `apps/client/src/lib/public-account/receipt-downscale.ts` `decodeImage()` loads the file via `blob:`, and `content-security-policy.ts` `img-src` had no `blob:`. Under enforce, `downscaleReceipt` returned null and the UI showed `RECEIPT_INVALID`.
- Rerun on `2646eaa`: client e2e 247 pass, 0 fail, 27 skipped. Admin browser 285/285.
- V1 gate: API login-limit specs (`auth.e2e-spec.ts`, `login-hardening.e2e-spec.ts`) fail with `Test timed out in 5000ms`. Cause: gate DB has `auth.login.ipMaxAttempts = 500`, so each spec runs 500 bcrypt sign-ins. On a clean `_test` DB (default 5), 14/14 pass.
- Full-flow desktop: step 2 WD MAIN draw `POST /admin/sub-events/:id/draws` not answered within 15 s. 1 red in 5 runs on V1 code (the gate report's own run count says 4, which does not add up). No API log captured at `LOG_LEVEL=warn`.

## What We Tried

- Reran the W8 gate after the fix: layers 3 and 4 green.
- Isolated the login-limit specs with a longer timeout (green at 120 s) and on a clean DB (green at 5 s).
- Ran full-flow desktop three more times back-to-back: green, but the red was never reproduced or explained.

## Root Cause Analysis

1. CSP: enforce-mode config was never tested before W8. Report-only hid a real defect.
2. Gate DB: a test-tuning row (`auth.login.ipMaxAttempts = 500`) was left in a shared gate DB, and it changed the cost of two specs. Nothing resets it.
3. Draw wizard timeout: unknown. Suspected load or a V1 change in `use-draw-preview.ts` / `draw-preview-fallback.ts`, not confirmed.

## Lessons Learned

- Gates must run the production CSP mode. Report-only is not a test of the policy.
- Gate DBs must not carry AppSetting state. Either reset them per run or assert defaults in the test.
- A red run followed by a green run is a flake, not a pass. Record both.
- Do not merge on "green on a clean DB" without writing that down as the basis.

## Next Steps

- Owner: decide whether to delete the `auth.login.ipMaxAttempts = 500` row on the gate DB or approve a spec timeout change. Until then the gate is red for those two specs.
- Owner: capture API logs at `LOG_LEVEL=debug` on the next full-flow desktop run. Watch on `v1/integration`.
- Next: phase 38 (match-day plan) before V2. Phase 40 alongside V2.
- Decide when CSP enforce becomes the production default (see `docs/deployment-guide.md`).

**Open questions**: Is the WD MAIN draw POST timeout a V1 regression or load? Is the gate DB row intended to stay?
