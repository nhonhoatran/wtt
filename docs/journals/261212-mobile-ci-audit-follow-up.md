---
type: journal
date: 2026-12-12
plan: plans/261211-1040-vttf-mobile-app
tags: [mobile, ci, dependencies]
---

# Mobile CI — audit dependency follow-up

CI run `48919519835` on `aefe9523` passed `mobile-browser`, Docker, secret-scan, client E2E and admin mobile. `build-test` failed only at the high-severity dependency audit: GHSA-2756-j7rr-9464 affects `unzipper` versions through 0.12.4, pulled by ExcelJS. Admin desktop was still running at the last check.

The local pnpm override and lockfile now select `unzipper` 0.12.5. Local audit has no high/critical findings; the ExcelJS worker test passes 4/4 and independent review approved the change. The dependency diff is limited to `pnpm-workspace.yaml` and `pnpm-lock.yaml`, and is not committed or pushed yet, so the CI rerun is pending.

The earlier browser/permission-audit failures and their fixes remain recorded in the previous CI follow-up. Native-device testing, HTTPS/staging, signed distribution and M3/M4 remain separate acceptance work.
