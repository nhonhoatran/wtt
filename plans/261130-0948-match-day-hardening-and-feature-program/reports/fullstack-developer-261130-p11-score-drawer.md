# P11 Score drawer hardening - implementation report

Worktree F:\wtt-wt\p11 (branch w1/p11-score-drawer, base 1e49206), not committed. DB target printed: localhost:5433/kamito_tt_w1p11_test, Redis db 11.

## Diff
17 modified (+299/-111), 10 new files (6 admin src, 3 admin tests + 1 browser suite, 1 api e2e). match-drawer-body.tsx 197 lines; all other files < 200.

## Before / after
- API e2e match-progress-auto-start: on HEAD src 2 failed / 2 passed (auto-start, not-ready); after 4/4. With amend-and-progress, concurrency, match-results, cache-tags-coverage: 5 files, 32 tests pass.
- Admin unit: 155/155 (new: match-write-reconcile, match-draft-storage, score-draft additions). score-draft test fails on HEAD (missing exports).
- Browser score-drawer-hardening: HEAD 0/16 pass (all fail); after 16/16 (7 drawer tests x 390/1440, row start x 390/1440).
- Lint + typecheck: admin and api clean.

## Notes
- API: assertReady moved to match-snapshot.ts; save-progress on SCHEDULED with >=1 game -> assertReady, LIVE + startedAt, audits match.start (via saveProgress) then match.saveProgress, one version bump. [] still 409.
- Unfinished-game notice shows as soon as true (not on blur): a line appearing on blur shifted the "Trận không đấu đủ…" button under the click (found by the browser test).
- Auto-save fires only when focus moves from a finished game to another game's cell (not to buttons), so it cannot swallow a click on Xác nhận.
- Stored draft prompt waits until useCan resolves (permissions load after first render).
- Restore draft key in localStorage; ApiProblem -> MatchProblem mapping keeps preview/issues.
- P1/P2/P3 applied: token.fontSizeSM/padding* in the results files, small "Tải lại" in MatchProblemAlert, `resultsColumns(tz, nextId, onOpen?)` renders a "Nhập"/"Xem" button (EditOutlined) in the Thao tác column and xs summary cell when onOpen is passed.
- Added `onCancel?` to useConfirmAction (components/confirm-action-button.tsx).
- New copy to verify: 'Ván n chưa xong nên chưa xác nhận được' (block reason), 'Ván n chưa xong. Nếu trận dừng giữa chừng, chọn "Trận không đấu đủ…".', row button labels 'Nhập'/'Xem'.

## Open
- ui-consistency:verifying (390/1440 visual) left to lead.
- Row "Nhập"/"Xem" label is my choice (checklist names only dashboard "Nhập").
- Detail refetch from "Tải lại" after a conflict is marked background (header) once data is cached; harmless but not user-activity.
- Browser test file is ~145 lines; test dir created apps/admin/test-results/ (ignored by git, not shown in status).
