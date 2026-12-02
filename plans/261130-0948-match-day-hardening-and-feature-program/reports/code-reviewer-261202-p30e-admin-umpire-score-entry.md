# P30e code review: admin umpire score entry and the match umpire field

Saved by the lead from the reviewer's hand-back. Worktree F:\wtt-wt\p30e, base f38a524.

**Verdict: request changes (1 Critical, 2 Important).**
- All checks pass: typecheck, lint, unit 228, browser 100/100.
- But the real API exposes a stale drawer that the mocks hid.

## Critical
**C1: the drawer goes stale after every umpire change.**
- Cause: the drawer renders the base `detail`, which only advances on a version bump. The real `setMatchUmpire` and table assignment never bump `Match.version`.
- Effect: the header, info line, Select, foreign-match alert and `canEnter` all stay stale.
- Why tests passed: the spec mock bumped the version on PUT umpire, which the API does not do.
- Fix: read the non-score fields from `latest`, and correct the mock.

## Important
- **I1:** an umpire's open drawer stays editable after the match is reassigned away (same root cause; fixed by C1).
- **I2:** an umpire is offered RETIRED on an unstarted match (or with no points), which the API always refuses (`RETIRED_NEEDS_PLAY`).
  - Fix: show the abandon entry for the assigned scope only when the match is LIVE.
  - In the modal, OK waits until a point is entered.

## Minor (lead: apply)
- **M1:** the umpire empty text is misleading when a filter is active. Use it only for the default OPEN status with no filters; otherwise "Không có trận nào cần bạn nhập".
- **M2:** the info line puts the umpire after the rules. Move it after table and time (also a UI must-fix).
- **M3:** clearing the field toasts "Đã phân trọng tài". Use "Đã trả về trọng tài của bàn".
- **M4:** missing spaces.
- **M5:** add a unit test for `matchInfoLine` with and without an umpire.
- **M6:** `nextOnTable` with a desk umpire filter. Noted only.

## Judgment calls confirmed
- Hiding the whole action bar on a foreign match.
- Umpires need `canEnter === true`; desk roles are blocked only on `false`.
- The identity-loading window is harmless.
- Errors go through the toast or the problem alert.
- The umpire filter is in the query key.
- Force reopen is ADMIN-only.
- The start button is hidden when `canEnter` is false.
