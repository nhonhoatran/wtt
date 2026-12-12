---
type: report
date: 2026-12-11
scope: mobile-m2-docs
---

# M2 dev — documentation and technical journal

Updated evergreen documentation to match the final dev slice and evidence. No source, plan status, database/config, commit or deployment changes in this docs role.

## Changes

- `docs/mobile-app.md`: M1/M2 scope, staff account flow, SecureStore versus memory-only preview, bearer-only staff gateway routes, versioned GAME drafts, POINT persistence/idempotency/conflict lifecycle, run/check commands and separate acceptance boundaries.
- `README.md`, `docs/development-roadmap.md`, `docs/project-changelog.md`: changed only relevant app lines/new M2 entry; retained pre-existing web history and M1 historical report. Dev branch is identified without a permanent “uncommitted” assertion; merge/push and external acceptance remain open.
- `docs/journals/261211-mobile-umpire-dev.md`: concise account of lifecycle, lost-response, mode-switch/draft and native portal constraints. Outputs follow ck-project-organization categories and the existing dated journal convention.

## Evidence recorded

Mobile **86/86**, gateway **130/130**, API regressions **98/98**, plus real browser/backend **1/1 integration with 16 UI steps** (99 backend-side checks including integration). Full client **629/629 in 91 files**. Fixture browser **16/16** is explicitly separate from real integration; M2 public coverage is events/detail/schedule, not a new full M1 run. Final lint/typecheck, client/API builds, Web/iOS/Android bundle export, dependency check, audit (0 high/critical, 4 moderate/1 low), invisible-character check and independent review 9.5/10 are recorded from their owners' final evidence.

Read final real browser receipts: GAME and POINT each 8 steps, pass, 0 page errors, `actualBackend: true`. Read fixture receipt: 16 checks, no page/fixture errors, clearly simulated. Device SecureStore, native lifecycle, screen-reader/font/deep-link, HTTPS/staging, signed APK/IPA/EAS/store and M3 remain open everywhere.

## Validation and next steps

Scoped relative-link existence check passes; `git diff --check` passes. Evergreen mobile guide stays under 150 lines. The optional `.claude/scripts/validate-docs.cjs` is absent in this worktree, so reference validation used existing paths directly. No missing link or unresolved documentation question remains. PM/Git roles can finalize their plan sync and local commit after this report.
