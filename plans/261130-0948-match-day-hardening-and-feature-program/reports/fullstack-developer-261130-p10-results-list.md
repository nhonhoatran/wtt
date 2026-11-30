# P10 Results list refresh and server order — report

Worktree F:\wtt-wt\p10 (branch w1/p10-results-refresh-order), uncommitted. Test target verified: localhost:5433/kamito_tt_w1p10_test, NODE_ENV=test.

## Diff stat (13 files, +383 -49)
API: match-query.service.ts (listSession honours whitelisted sort), test/admin-match-list-order.e2e-spec.ts (new).
Admin: results-list-order.ts (new), use-results-list.ts, results-workspace.tsx, results-filters.tsx, match-navigation.ts, match-slot-order.ts (sortBySlot removed), event-hub/use-session-grid-matches.ts, event-hub/session-grid.tsx.
Tests: match-navigation.test.mjs (+2), results-list-order.test.mjs (new, 4), browser/results-refresh.browser.mjs (new, 8 tests).

## Before/after
- API e2e new spec: HEAD service 4 pass / 2 fail (sort=scheduledAt:asc in session; unpaged session with sort) -> 6/6 pass.
- Admin unit: 141 -> 147 pass. matchNavigation whole-list case fails on HEAD (1 fail), passes now.
- Browser results-refresh: HEAD 1 pass / 7 fail (non-ongoing-not-polled guard passes on HEAD by design) -> 8/8 pass; auto-schedule.browser 4/4 still pass.
- API: scheduling + match-results + new spec = 31 tests pass. Lint/typecheck admin + api clean. All files < 200 lines.

## Deviations
1. `lostSessionCode` lives in use-results-list.ts, not results-list-order.ts: the order file must stay import-free so node --test can load it (no extensionless imports under type stripping). Grid hook imports it from there.
2. Row "Nhập" contract: results-match-columns.tsx still has 2 params in this branch, so workspace uses a typed alias `columnsOf = resultsColumns as (tz, nextId, onOpen?) => ColumnsType`, calling it with `setOpenId`. After P11 merges, drop the cast and call `resultsColumns(tz, nextId, setOpenId)`.
3. Whole list: queryKey/fetch page fixed to 1 and antd paginates client-side (no refetch per page, `total = rows.length`).
4. Grid: error Result now shows only when no data ever loaded (a failed 15 s refresh keeps the grid). Grid does not open the re-login modal itself; it only stops polling on a session 401.
5. Next-open query for paged lists uses pageSize=1 as specified, so the "Trận kế tiếp" tag vanishes if the first open match in that list is not `ready` (API has no ready filter). Rare.
6. Background header is sent for every list read (incl. user-driven filter changes), per phase text.

## Open issues
- ui-consistency:verifying not run (lead). §a1 followed by hand: loading rule, "Cập nhật HH:mm:ss" last filter item, Typography.Text secondary, no fontSize.
- Pre-existing: on initial load the list and next-open queries fire twice (remount); not polling-related.
- Docs not touched (scheduling.md `sort` honoured with filter[sessionId]; match-results.md refresh).

**Status:** DONE_WITH_CONCERNS
