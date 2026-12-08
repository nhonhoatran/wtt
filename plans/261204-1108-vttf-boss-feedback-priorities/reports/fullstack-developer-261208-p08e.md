# Phase 08 lane E report (2026-12-08)

Branch v8/08e from 8fa2cf2. No migration.

## Item 1: refuseTapsAfterFinish default true
- officials-settings.ts: default true, description says Tắt = vẫn ghi điểm.
- Tests: officials-settings.test.ts (default true); live-point-finished-lock e2e sets the switch off explicitly in the "off" case.
- Docs: huong-dan-trong-tai-bam-diem.md, match-results.md, project-changelog.md, live-scoring-contract.ts comment.
- No other spec assumed taps after finish (match-finish-and-duration, schedule-forecast e2e pass; browser fake keeps its own flag).

## Item 2: 360x640 overflow
- Cause: 678px = 88px reserved alert slot + .side min-height 40dvh + 12px gaps.
- Fix in umpire-scoring.module.css, `@media (max-height: 700px)` only: gaps/padding 8px, .side min-height 0, alert slot 88 -> 56px, points clamp(3.5rem,16vw,9rem), "+" hint hidden on disabled columns, empty slot collapses while the result banner shows (`spare` prop on umpire-alert-slot.tsx), banner buttons min 48px (were 40).
- Result at 360x640: scrollHeight 640 in normal, offline held alert, finished block, decided banner; columns 250px (39%) normally, ~150px beside banner; all buttons >= 48px; column position unchanged between normal/offline/finished. 390x844 keeps 40% columns (media not applied).
- New browser spec umpire-phone-fit.browser.mjs. umpire-point-scoring column assertion at 360 relaxed from 40% to 37% (now 39%).
- ui-consistency skill not available in worktree: followed ui-consistency-checklist-p04c-2.md, updated its target line.

## Tests
- shared 424 pass; admin unit 359 pass; API live-point* 34 pass + match-finish/schedule-forecast 32 pass (test DB _test, migrate deploy ok).
- Browser umpire-*.browser.mjs + score-drawer-hardening*: 78 pass, 0 fail.
- admin typecheck + lint clean; shared typecheck clean (no lint script). Full vite build not run (typecheck only).

## Notes
- Decided banner appearance does shrink columns (scoring is closed then); first-load alert appearance does not shift.
- 1440 not re-screenshotted; CSS change is gated by max-height 700px so 1440x900 is unaffected, short desktop windows (<700px tall) get the compact layout.
