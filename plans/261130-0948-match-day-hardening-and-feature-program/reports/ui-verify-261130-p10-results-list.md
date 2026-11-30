# UI verify — P10 results list (checklist section a1)

Checker: separate subagent (not the author). Worktree `F:\wtt-wt\p10`, uncommitted on top of `1e49206`. Checklist: `ui-consistency-checklist.md` (a1), lines 12-22, and its copy row "list" (line 120). Bound as the checklist names: `apps/admin`.
No calibration run (a planted-difference check is the dispatcher's job, not the checker's), so treat this as an uncalibrated check.
Screenshots read: `apps/admin/test-results/request-foundation/1440-results-list.png`, `390-results-list.png`. These are written by `test/browser/results-refresh.browser.mjs:68`, which puts them in the `request-foundation` artifacts folder.

## Line by line

| # | Line | Result | Where |
|---|---|---|---|
| 14 | holder, title, event select, filter row unchanged | PASS | results-workspace.tsx:87 `Flex vertical gap="middle"`; filter row results-filters.tsx:18 is still `Flex wrap gap="small"`, now with `align="center"` added. That centres the text against the 32px controls. It shows correctly in the 1440 screenshot. |
| 15 | "Cập nhật HH:mm:ss" | PASS | results-filters.tsx:40. It is the last item of the filter Flex, `Typography.Text type="secondary"`, at body size, uses dayjs `'HH:mm:ss'` (:13), and its copy is "Cập nhật 15:14:42" as asked (copy row line 120). The time comes from `dataUpdatedAt`, which changes only on a successful fetch (use-results-list.ts:121), so a failed refetch keeps the old time and the old rows (the error text shows only when `rows` is empty, results-workspace.tsx:99). The screenshots show it in the same row as the filters on desktop and on its own line on the phone. |
| 16 | table loading `isLoading \|\| isPlaceholderData` | PASS | results-workspace.tsx:94. It matches ranking-board-page.tsx:65. The browser test asserts there is no spinner on interval refetches (results-refresh.browser.mjs:87,90). |
| 17 | row order = the server's; the gold tag and the highlight follow it | PASS | The client sort was removed (`sortBySlot` deleted from match-slot-order.ts; `order` removed from the hook). The sort is sent to the server through `resultsSort` (results-list-order.ts:8-12). `nextId` is the first open row of the server order (use-results-list.ts:98-99), and the tag (results-match-columns.tsx:27) and the highlight (results-workspace.tsx:100) read it. |
| 18 | row "Bắt đầu" | N/A (P11) | — |
| 19 | its column 'Thao tác' | N/A (P11) | — |
| 20 | its click isolation | N/A (P11) | — |
| 21 | start result toast/failure | N/A (P11) | — |
| 22 | not copied "Bắt đầu trận" | N/A (P11) | — |
| P3 / "Nhập" | drawer opened from a row control | N/A (P11 / proposal P3) | See concern C1: P10 already passes an argument for it. |

## Regions the checklist does not carry (worked out again from the code)

- **Truncated notice on the list** (results-workspace.tsx:89). It reuses the shared `TruncatedNotice` with `action="hiện"`, as session-grid.tsx:43 does, and sits in the same place, above the table, after the filters. That matches. One point on the wording: the notice says "Buổi này có {total} trận, chỉ hiện {shown} trận đầu." (truncated-notice.tsx:13). On the list, `total` is the count after filtering (status, sub-event, table, search; match-query.service.ts:81,90-95). On the grid the count is never filtered. With the default "Chưa chốt" status filter, "Buổi này có N trận" counts only the filtered matches. It is not a deviation from the shared piece; it is a wording question for the lead (see Q-a).
- **Session grid failure** (session-grid.tsx:30-33). When a refetch fails and there is already data, the grid stays as it was. Only a grid that never loaded shows the `Result` error. This matches the list's own failure behaviour (line 15). PASS.
- **Session grid loading.** The `Skeleton` shows on the first load only (:28). Interval refetches never replace the grid. PASS.
- **Session grid has no "Cập nhật" time.** The grid is now the second table that refreshes itself, and it shows no time. The request asked for the time on the list only, so this is not a deviation. It is noted under "True, but not this task's".
- **Element / a11y:** no new controls. The "Cập nhật" text is not announced (no `aria-live`), which matches the family: no member announces a background refresh. Not a deviation.
- **Values:** no new literal spacing, size or colour. The time format constant `UPDATED_AT_FORMAT` is local; it is the bound's only seconds format, which is not a convention. PASS.

## True, but not this task's

- The time is shown in the browser's local zone (`dayjs(ts)`), while the "Giờ" column uses the event's zone (`timeInZone`, results-match-columns.tsx:20). If an operator's machine zone differs from the event's, the two clocks on one screen disagree. "Last fetched" is the user's wall clock, so this is defensible. It is recorded, not reported as a fault.
- Choosing a session without a table now orders by `scheduledAt:asc` (results-list-order.ts:10). Before, the client ordered by the grid's table-column order, then slot. The request asked for "the server's order", so this is as asked. Rows at the same time now go in `orderInSession`, then `matchNo` (match-query.service.ts:91-92), not in table-column order.

## Concerns

- **C1 (code, not visible in P10).** results-workspace.tsx:17-18 casts `resultsColumns` to a three-argument signature and passes `setOpenId` (:105). `resultsColumns` in this worktree still takes two arguments (results-match-columns.tsx:32), so the argument is dropped silently and the cast hides a contract that does not exist yet. Exact fix: remove the `columnsOf` cast and the `ColumnsType` import, and call `resultsColumns(event.timezone, nextId)` as before. P11 then adds the third parameter in results-match-columns.tsx and the call site in the same change. Otherwise, if P11 changes the signature in another way, this cast still compiles and nothing works.
- **C2 (size).** use-results-list.ts grew from 84 to 130 lines, which is still under 200. No action.

## Not checked (needs a browser)

- The truncated notice on the list was not rendered: the test fixture has 25 matches and no truncation.
- Session-grid polling was not rendered, and there is no screenshot of it. In particular, a refetch every 15 s during a pointer or keyboard drag in the grid (`live` turns off only on `board.picked`, session-grid.tsx:27) could re-render the cells under the drag. Check that a drag in progress survives a refetch.
- How much the layout moves when "Cập nhật" hides during a filter change (`updatedAt` = 0 while placeholder data shows, use-results-list.ts:121). It is the last item, so only it moves, but its wrapping at about 768-1200px was not seen.
- Phone (390) contrast of the secondary text against the page background: antd's derived tokens live in node_modules (blocked), so it was not worked out. It is the same pair the page already uses at results-match-columns.tsx:40.
- Focus order is unchanged, because no new control was added. Tab order was not walked in a browser.

## Questions
- Q-a: should the list's truncated notice use a filtered wording (for example "Danh sách này có N trận, chỉ hiện M trận đầu.") or stay with the shared wording? If the wording changes, `TruncatedNotice` needs a third `action`/scope option. That is a change to a shared piece, so it is for the lead.

## Cost
1 page group compared (results list + session grid). About 12 project files opened (checklist, 6 diffed sources, columns, truncated-notice, match-query.service, browser test, 2 screenshots) and 8 Bash searches. No subagents. The counts are approximate.
