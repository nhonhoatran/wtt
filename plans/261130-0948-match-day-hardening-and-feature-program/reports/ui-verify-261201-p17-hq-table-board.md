# UI verify — P17 HQ table board ("Bàn" hub tab)

Checker: separate agent (not the author). Code: uncommitted worktree `F:/wtt-wt/p17` (git diff + untracked `pages/event-hub/{table-board-tab,table-board-card,table-board-model,schedule-match-body}.*`, `api/write-warnings.ts`). Checklist: `ui-consistency-checklist-w3.md` §(A) (+ W1 `ui-consistency-checklist.md` a1/S9). Phase binding: Validation Session 2 — tab "Bàn" after "Lịch thi đấu", hub opens on it while ONGOING; Q1 extractions approved; P5/P6 answered yes.
Bound: admin `pages/event-hub` hub tabs (as the checklist), plus `pages/results` / `pages/dashboard` where a line points there. Reference: schedule-tab.tsx + session-grid.tsx. Calibration (planted difference) is the dispatcher's job; not run here.

## Differences

```
apps/admin/src/pages/event-hub/table-board-card.tsx:48 against hub tab (board card)
  line title "Trận tiếp"   the project's name for the same thing is "Trận kế tiếp" (results-match-columns.tsx:29 gold Tag,
                           W1 a1 line 17, approved). One name for one thing → "Trận kế tiếp". Medium (copy).
                           Also a checklist correction: copy row A lists "Trận tiếp" as new where an existing string says it.

apps/admin/src/pages/event-hub/table-board-tab.tsx:22-30 against checklist §A line 26
  no-matches state         a session with tables but 0 matches renders one card per table, each "Bàn trống" + "Chưa có trận";
                           the checklist (and 6 of 6 data tabs) shows `<Empty description=…/>` for "no matches". Low–Medium.
  table-board-card.tsx:50  "Chưa có trận" also shows on a table whose matches are all OFFICIAL (session finished) —
                           the text says "no match yet" where matches were played. New copy, not in the checklist's copy
                           table. Low (copy; e.g. "Hết trận" / "Không còn trận chờ" — for a person to pick).

apps/admin/src/pages/event-hub/table-board-tab.tsx:39-64 against reference schedule-tab.tsx:27-30,45-48,61-74
  day/session pick         checklist line 18: reuse `defaultDay(…, ONGOING)` (level 3). The board re-writes it inline (:52)
                           and copies the sessions query (:39-42 = schedule-tab:45-48) and the `select` URL setter
                           (:57-64 = schedule-tab:61-68) verbatim — ~20 lines, second copy. Same behaviour today; a later
                           change to one tab's pick will not reach the other. Low (DRY; export a shared
                           `useSessionPick`/`defaultDay` from schedule-types or a small hook).

apps/admin/src/pages/event-hub/table-board-card.tsx:27 against results RowActions (results-match-columns.tsx:37-45)
  "Nhập" on a not-ready    results shows "Xem" + EyeOutlined when `!row.ready` or OFFICIAL; the board always shows
  match                    "Nhập" + EditOutlined (e.g. "Sau đó" with placeholder sides). Dashboard pending table also always
                           "Nhập" (pending-matches-table.tsx:87) — 1 vs 1, no convention; the board's per-line view is
                           closer to results rows. Low; say which on purpose.

apps/admin/src/pages/event-hub/table-board-card.tsx:12 against hub/admin hover hints
  busy badge player name   only in a native `title` on a non-focusable Tag — unreachable by keyboard and on touch (390 px).
                           0 other `<Tag title=` in admin; hover hints elsewhere use antd `Tooltip` (draw-action-bar.tsx:72).
                           Checklist copy "VĐV đang đấu ở {bàn}" does not require the name, so: either drop the title or
                           put the name in the text/Tooltip. Low (a11y).
```

## True, but not this task's
- LIVE line reads "Đang đấu từ 09:42" above a `MatchBody` whose status Tag also says "Đang đấu" (screenshots, T1). Both are checklist-prescribed (copy row A + MatchBody's status Tag), so the double word comes from the checklist, not the page. Optional: hide the status Tag in the board's LIVE line.
- `table-board-model.ts:16` `labelOf` duplicates `tableLabel` (schedule-types.ts:49); commented as on purpose (node test loads the model without dayjs). Accepted.
- Action buttons `Flex gap="small"` (8) vs results RowActions `Space size={token.marginXXS}` (4): 1 vs 1 family member, no convention; on the base.

## Matches (summary only)
Tab key/label/position/gating (`matches.list`) and ONGOING default per the Session 2 answer (event-hub-page.tsx:37,89-91); root `Flex vertical gap="middle"`; `SessionToolbar readOnly` hides menu/auto-schedule/print actions; `useSessionGridMatches` reused (no second copy of the poll); "Cập nhật HH:mm:ss" after the pills via the moved `clockInZone`; `Card size="small"` + `title` + P6 `role="region"`/`aria-label`; breakpoint grid with `token.margin` gap; `MatchBody` a pure move (identical JSX); `MatchStartButton` + `<Link><Button size="small" icon={<EditOutlined/>}>Nhập` as pending-matches-table; gold Tags for busy/late, default Tag "Bàn trống"; Skeleton / Result "Không tải được …" + "Thử lại" / keep-on-failed-refresh / TruncatedNotice; PLAYER_BUSY/TABLE_BUSY through `useApiMutation` → `showWarnings`; P5 group-tables-view literals → tokens; all values through `theme.useToken()`; files < 200 lines.

## Not evaluated
- Rendered only at 390 and 1440 (implementer's screenshots, one fixture: 2 tables). Not seen: md/lg widths (2-column at 768–1199 with sider), long player/club names, many badges wrapping, >3 tables, empty session, error state, truncated notice, busy toast.
- Whether two `useSessionGridMatches` observers (BoardHeader + BoardGrid, same key, both `live`) ever fire two requests per 15 s tick (timers per observer; dedupe only while in flight). Phase NFR "no extra request per poll" — needs the browser test's request count.
- Contrast of antd preset gold/processing Tags and secondary text: family pairs, not re-measured; no accessibility threshold named by the checklist.
- Keyboard order across cards (Start → Nhập per line) not walked; `<Link><Button>` gives two tab stops per "Nhập" — same as dashboard, not counted as a difference.
- 1440 screenshot shows the dark sider ending at ~900 px on the full-page capture — shell/screenshot artifact, not board code; not evaluated.

## Cost
1 page kind (hub tab), 1 page + 1 extracted piece compared; ~22 project files opened (several partially) + 2 screenshots; ~14 search/read commands. Estimates.
