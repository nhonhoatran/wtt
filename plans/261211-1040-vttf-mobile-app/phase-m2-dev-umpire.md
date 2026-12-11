# M2 — mobile umpire on development

Status: development implementation, local verification and source commit complete (`06f19e1`); plan/docs/Git review recorded with the documentation commit. Workspace `F:/wtt/.worktrees/mobile-dev`, branch `feat/mobile-dev-continuation`; retains the M1 baseline. User authorized completing M2 dev on 2026-12-11. Installed-native, HTTPS/staging, remote CI and signed-store acceptance stay open.

Plan reviewed by `m2_plan_review` (approved with transport, scope and queue conditions) and UI reviewed by `mobile_ui_review`; continuation design review is [recorded](reports/ui-plan-review-m2-continuation.md). Final independent source review is [approved 9.5/10](reports/code-reviewer-m2-dev.md), 0 remaining Critical/Important. No production/store work is required for this iteration.

## Implementation

- [x] Dedicated `/api/v1/mobile/auth` endpoints: sign-in, me, mandatory password change/rotation and sign-out. Transport the existing signed session cookie value in an explicit Bearer header, reject ambient Cookie, resolve through the existing session/role/idle/revocation guards. Reuse login limits/policy. Leave existing web origin checks and Better Auth routes unchanged.
- [x] Dedicated `/api/v1/mobile/umpire/matches` endpoints: paginated assigned matches, scoped detail/live, start, points, save-progress, finish/unfinish and confirm. Reuse published-draw/assignment queries, services and validation. No duplicated competition rules and no schema migration.
- [x] Explicit Next mobile-umpire gateway to those routes only; no user-selected upstream, cookies or SSR secret. No-store, bounded requests, bearer transport, CORS preflight for preview/native clients and safe upstream failure handling.
- [x] Native session provider: SecureStore implementation on native; memory-only web preview, no password persistence. Separate public browsing from the umpire tab; gate temporary passwords, expired/disabled/revoked sessions and permissions. Actual installed SecureStore acceptance remains external below.
- [x] Assigned match list and GAME/POINT screens in Vietnamese/English; touch targets at least 48 px, loading/retry, finish distinct from confirmation and shared server-side result validation. Preserve dirty GAME rows on changed polls/live mode, require explicit discard or reload.
- [x] Durable POINT queue scoped by origin/user/match. Persist before send, sequential idempotent batch, reconcile recentKeys before resend, retry/backoff, retain uncertain/conflicting/finished/unassigned operations for explicit handling. Blur/background/signout stop requests; never send a previous user's queue. Persisted POINT state hydrates on offline re-entry.
- [x] Development build/dependency/source checks, export Web/iOS/Android; no invented production app identity or signing credentials. Remote CI is a separate open gate below.

## Verification

- [x] API integration: signed/malformed/unsigned/ambient-cookie transport, limits, pending-password/rotation, disable/revoke/idle, direct/table assignment and unauthorized detail/write, version/sequence/idempotency and finish/confirm. **98 unique API/privacy/web-regression checks**, 0 failures/skips in final runs.
- [x] Unit: private API errors/token storage, gateway allowlist, queue durability/account isolation/lost ACK/conflict/held operations; shared engine for score rules. **86 mobile tests** and **130 gateway tests**; gateway count is a subset of the **629 client tests/91 files**.
- [x] Mobile/client/API lint, typecheck/build and affected test suites; Web/iOS/Android export. Expo dependencies up to date; audit 0 high/critical (4 moderate, 1 low); invisible-character check passes.
- [x] Browser preview integration: **16/16 simulated scenarios**, 83 intercepted requests/14 simulated writes/0 errors; **1/1 full-stack browser test with 16 UI steps** against real Nest/Next/PostgreSQL/Redis, phone/tablet, DB outcomes and cleanup checked. Real public regression covers signed-out events/detail/schedule; historical M1 proof retained for its wider scope.
- [x] Independent code review: **9.5/10 approved**, 0 remaining Critical/Important after dirty-GAME mode-change fix; follow-up browser scenario passes. Record local evidence separately from native acceptance.
- [x] Final plan/docs/Git packaging and local source commit `06f19e1`; project-manager/docs-manager/git-manager reports recorded. No merge/push recorded.
- [ ] Remote CI on the mobile source branch after push; not run. CI on the main baseline is not mobile validation.

Evidence: [API and real browser](reports/tester-api-m2-dev.md), [queue/gateway/simulated browser](reports/tester-debugger-m2-dev.md), [GAME/result implementation](reports/ui-implementation-game-result-m2.md), [independent review](reports/code-reviewer-m2-dev.md), [PM sync](reports/project-manager-m2-dev.md).

## Remaining external acceptance

- [ ] Installed Android/iPhone/iPad, secure token storage, native keyboard, safe areas, screen readers/font scaling, deep links and physical-network testing.
- [ ] HTTPS dev/staging, store identity/certificates, signed APK/IPA, TestFlight/internal track.

Checklist: **7/7 implementation**, **6/7 verification/packaging**, **0/2 external acceptance** = **13/16**. These counts are checklist progress, not overall app completion or a release-readiness percentage. M3 athlete accounts/membership/QR and push remain a subsequent feature slice; M2 provides staff authentication only. Store publication and physical-device acceptance require the owner's environment and are not closed by dev tests.
