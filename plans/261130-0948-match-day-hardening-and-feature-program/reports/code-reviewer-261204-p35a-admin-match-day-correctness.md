# Code review: P35a admin match-day correctness (commit 2689b29, branch w8/p35a)

Scope: 42 files, +555/-93. auto-schedule-errors.ts/modal, schedule-pick.ts, session-grid.tsx, use-schedule-board.ts, list-filter-bar.tsx + 25 call sites (23 files), PAYMENT_NOT_CONFIRMED copy, tests and fixtures.

Checks run in F:/wtt-wt/p35a:
- admin `tsc --noEmit`: clean
- `eslint src`: clean
- unit tests: 253/253 pass
- browser: session-grid-refresh 4/4, auto-schedule 8/8, registration-payment-inbox 7/7

No overlap with the files changed on w8/p36a, p36b, p36c, p37a or p37b.

## Critical
None.

## Important (follow-up, not blocking)

**I1. A picked match that someone else moved out of this session stays picked with its stale copy.** See `schedule-pick.ts:22-23` and `session-grid.tsx:34-39`.
- When the match is missing from the refreshed grid, `reconcilePick` returns the old copy (old table, old `scheduleVersion`). The match disappears from the grid, but the hint still says "Đang chọn trận #N: bấm vào ô trống để dời…".
- The next click sends the old version. The server refuses it (version conflict), and the client shows a toast, reloads and drops the pick. No data is damaged, but the operator gets a confusing failed move. You asked about this case directly, and no test covers it.
- Fix: pass the grid's `session.id` and `truncated`. If `picked.sessionId === sessionId && !truncated && !fresh`, drop the pick with a message such as "Trận #N đã được dời khỏi buổi này, đã bỏ chọn".
- Compare against this grid's session id, not just "not found". Picking in AM, switching to PM and placing there is a valid flow and must keep the pick. Add one unit case and one browser case.

**I2. Two paged tables outside ListFilterBar still keep the old page when the filter changes,** so requirement 3 is not fully central.
- `pages/ranking/ranking-board-table.tsx:43-50,71`: debounced search, the "Chỉ hiện VĐV có thay đổi" switch and "Đặt lại". The table syncs with the URL.
- `components/import-preview-table.tsx:49-52`: changing the status tab.
- On page ≥2, both show an empty or wrong page. Fix: take `setCurrentPage` from `useTable` and call `setCurrentPage(1)` before each `setFilters`, as `event-list.tsx:64-66` now does.

## Minor
- **M1. The conflict warning now comes late.** See `use-schedule-board.ts:57-60`. `onSuccess` runs after `useApiMutation` has awaited the invalidation refetches (`use-api-mutation.ts:98-99`). So "Trận #N đang trùng lịch" now appears after the grid reload, not with the success toast; the implementer's report only mentions the order change. If it matters, show it from `successText`'s side, for example a `warnings`-style hook before invalidation, or accept and note it.
- **M2. `send` and `moveTo` are rebuilt on every render.** See `use-schedule-board.ts:65-95`. `run` from `useApiMutation` is not memoised, so `useCallback([run, reload])` does nothing. This is harmless, with no loop. Drop the `useCallback`s or memoise `run` in the hook (35b).
- **M3. Stale doc comment** at `use-session-grid-matches.ts:11`: "`live` (today's session, nothing picked)". The "nothing picked" part is no longer true.
- **M4. The fixtures' outer `QueryClientProvider` is shadowed.** See `test/browser/auto-schedule.fixture.tsx:12-24` and `session-grid-refresh.fixture.tsx:15,31-39`. `<Refine>` mounts its own `QueryClientProvider` (`@refinedev/core/src/components/containers/refine/index.tsx:98`), so components inside use Refine's client and `retry: false` never applies. This matches production (`app.tsx` has no outer client), but the dead wrapper is misleading. Remove it, or pass `options.reactQuery.clientConfig`. The fixtures leave out `authProvider`/`ReloginProvider`, so the new re-login path on apply/move is not exercised. That is acceptable, but do not claim it is tested.
- **M5. The race test does not cover an in-flight move.** `session-grid-refresh` covers refresh → move but not a 15 s refetch landing while the PATCH is pending. By reading the code this case is safe:
  - `moveTo` is guarded by `busy`.
  - The click captured the fresh copy.
  - `setPicked(null)` runs after `run` resolves.
  - `reconcilePick` only ever swaps in the same id.

  The spec asked to "test the actual race". A delayed `route.fulfill` plus `clock.runFor(15_500)` would pin it down.
- **M6. The implementation notes (phase file, item 1) say "Apply now uses useApiMutation (step-up, re-login)".** `stepUp` is not set, and the scheduling controller has no step-up guard, so only re-login is new. Fix the wording.
- **M7. The non-ApiError fallback toast for a slot move changed** from "Không xếp lịch được" to the hook's generic "Không thực hiện được". It only shows for non-HTTP failures. Pass `messages`, or accept.

## Low
- **L1. Search re-submit jumps to page 1.** `list-filter-bar.tsx:115`: pressing Enter in an unchanged search box now resets to page 1. Guard with `if (value.trim() !== (current(def.field) ?? ''))`.
- **L2. Retry copy differs between neighbouring match-day screens.** The results screen shows the server's CONCURRENT_UPDATE_RETRY message with error styling (`use-match-actions.ts:47`). Auto-schedule shows its own text with warning styling (`auto-schedule-errors.ts:19,28`). The choice is deliberate: the server text "Lịch vừa được thay đổi đồng thời" would read as "stale". Record it, or line up in 35b.
- **L3. Audit-log labels still say "lệ phí".** `audit-log-labels.ts:96-97` has "Xác nhận đã nhận lệ phí" / "Hủy xác nhận lệ phí", while the button, the API refusal and the tooltip now say "tiền". Requirement 4 is met for the API refusal and the tooltip; align the labels for consistency.

## Focus answers
1. **Grid refresh race.**
   - A refetch never replaces the pick with a different match. The id is kept, and only the fresh copy is swapped in, keyed on the version, status, slot and conflicts.
   - The function returns the same reference when nothing changed, so there is no effect loop.
   - The next move sends the version on screen; the test asserts `expectedScheduleVersion` 4.
   - An in-flight move is safe (see M5). Only the moved-out-of-session case sends a stale version (I1), and the server guards it.
   - Only one `SessionGrid` is mounted, so there is no reconcile ping-pong between grids.
   - Only SCHEDULED matches are pickable (`session-grid-cell.tsx:47`, panel `filter[status]=SCHEDULED`). The "dropped" message fires once.
2. **Retry state.**
   - CONCURRENT_UPDATE_RETRY keeps the proposal and does not refresh. The notice uses warning styling, and Apply is enabled again.
   - The retry re-sends the same `expectedFingerprint`; the browser test asserts both bodies and that only one preview was requested.
   - AUTO_SCHEDULE_STALE and other 409s keep the discard-and-refresh path with the server's message. Non-409 failures and non-ApiError failures read exactly as before.
   - The `failure` effect fires once per failed call, because each failure is a new error object from `useMemo` and `messages` is undefined, so stable.
   - This works whichever lands first: main already sends AUTO_SCHEDULE_STALE for write conflicts, and p36c only adds the retry code.
3. **ListFilterBar.**
   - All 25 usages in 23 files pass `setCurrentPage`, and the required prop is enforced by tsc.
   - The page is reset in event handlers only (set, chips, clear), never in an effect, so there is no render loop.
   - Refine's `currentPage` and `filters` are local `useState` values, so the reset and the filter change land in one render and one query; with URL sync, a single `go(replace)` follows.
   - Sorter and pagination handling (`tableProps.onChange`) is untouched.
   - The inbox workaround was removed correctly; its page-2 test now goes through ListFilterBar, and a clear-from-page-2 test was added.
   - Gaps: I2 (two tables outside ListFilterBar) and L1.
4. **Migrated mutations.**
   - Success texts, API warnings, the conflict warning and invalidation keys (schedule, sessions, matches) are kept. Timeouts are unchanged: the default write timeout, as before.
   - On failure, the slot move still reloads and drops the pick, and `busy` covers the reload.
   - Apply: the modal stays busy through invalidation, then closes, as before.
   - The warning order changes (API warnings before the conflict warning; M1 timing) and re-login are acceptable. There is no step-up (M6).
5. **UI consistency.** The retry notice is an inline `Alert type="warning" showIcon` in the dialog. That matches the checklists: notices in dialogs are inline (13 of 20), and degraded states are written as warnings. Stale and other errors keep `type="error"`. The drop toast follows the grid's "#N … bỏ chọn" wording, and the wording of the payment tooltip and the API refusal now matches the "Đã nhận tiền" button. L2 and L3 are noted.
6. **Tests.**
   - The unit tests pin the mapping, including "not stale" wording for the retry.
   - The browser specs use real components with mocked HTTP and a fake clock, and were verified to fail on the old code.
   - The fixture providers follow the app's order (App > Refine > StepUpProvider), minus auth and re-login (M4).
   - Missing: the moved-out pick (I1) and the in-flight race (M5).
7. **BOM strip.** Harmless: `.editorconfig` says `charset = utf-8`, and the file now starts with `import`. `content-labels.ts` still has a BOM (out of scope).

## Recommended actions
1. I1: add the moved-out-of-session drop to `reconcilePick`, plus tests (small).
2. I2: reset the page in `ranking-board-table` and `import-preview-table`.
3. M3, M6: fix the comments and notes. M1, M4, M5, L1–L3 can wait for 35b.

## Unresolved questions
- Should the unscheduled panel poll as well? Today a panel pick can only go stale silently, and the server guards it.

**Status:** DONE_WITH_CONCERNS
**Verdict:** land as is. No critical or data-risk issues, and all checks pass. I1 and I2 are small, server-guarded UX gaps; take them as a fast follow-up, preferably before match day.
