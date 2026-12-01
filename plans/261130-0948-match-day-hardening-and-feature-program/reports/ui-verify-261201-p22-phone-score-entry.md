# UI verify: P22 phone score entry + conflict panel (worktree F:\wtt-wt\p22, uncommitted, HEAD 0853c0d)

The checker is a separate agent, not the author. Checked against W3 checklist §(F), W1 §a2 (still binding), and phase-22 with its Validation Session 2 marker: quick mode on xs only, phone layout below sm only. The bound is `apps/admin` (checklist line 3). Code was read in full, and the 11 screenshots in `apps/admin/test-results/phone-score-entry/` were viewed. No server was started. Calibration (a planted difference) is the dispatcher's step and was not run here.

## §(F) lines

| Line | Result | Where |
|---|---|---|
| Phone switch `Grid.useBreakpoint()`, phone = `!screens.sm` | PASS | game-score-inputs.tsx:34; results-filters.tsx:17 |
| One row per game, `Input size="large"`, `inputMode="numeric"`, `enterKeyHint="next"`, aria-labels as before | PASS (full mode); see D2/D5 for quick mode | game-score-phone-rows.tsx:97-121; cell props game-score-inputs.tsx:77-104. The 360/390 Bo7 screenshots show no overflow |
| Auto-advance after 2 digits; no auto-focus while SCHEDULED, LIVE keeps 80 ms | PASS (code) | game-score-inputs.tsx:44-48,55-59,91; match-drawer-body.tsx:159 |
| Quick mode is a `Segmented` per game, on xs only | PASS (element); see D2 and D4 | game-score-phone-rows.tsx:59-95 |
| Back guard uses `useBlocker`, confirms through `useConfirmAction` with "Bỏ tỷ số đang nhập?" | PASS; see D6 | use-drawer-back-guard.ts:10-29; match-score-drawer.tsx:45-50 |
| Conflict panel replaces the conflict `MatchProblemAlert` **using its `action` prop**; two lines; `size="small"` actions; amend prefilled; W1 info line without amend rights | DIFFERS (D3); copy and behaviour PASS | match-conflict-panel.tsx:23-83; amend-scores-modal.tsx:26-37 |
| Who/when (blocking item 1) | PASS; API adds `officialAt` / `officialBy` | match-types.ts:45-53; conflict line game-quick-entry.ts:48-56 |
| `MatchRemoteChangeAlert` stays for a dirty refetch; one notice per situation | PASS | match-conflict-panel.tsx:74-83 |
| Values through the theme; no `fontSize: 12` / `padding: 24` | PASS: new code uses `token.marginXS` and antd sizes only | game-score-phone-rows.tsx:68,97 |
| match-drawer-body.tsx < 200 lines | PASS (181); the other changed files are all ≤ 146 | |

## Differences (each against what the project does)

**D1 (medium): the filter chip double-prefixes the table name** (results-filters.tsx:52, `` `Bàn ${table.label}` ``). `table.label` is `displayName ?? code` (use-results-schedule-filter.ts:56). A named table such as "Bàn VIP" or "Sân 1" therefore reads "Bàn Bàn VIP" or "Bàn Sân 1". The project has a helper for exactly this: `tableDisplayName` keeps a display name as-is and adds "Bàn" only to a bare code (event-hub/table-display-name.ts:2-7). It is used through `matchTableLabel` in results-match-columns, match-when-text and pending-matches-table (3 of 3 places that print a table name with a prefix). The browser test has no tables, so the screenshots only show "Bộ lọc".

**D2 (medium): in quick mode the keyboard's "next" key does nothing** (game-score-phone-rows.tsx:78-92). The loser input sets `enterKeyHint="next"` but has no `onPressEnter` and no auto-advance. Full mode on the same page moves on with Enter (`onEnter`, game-score-inputs.tsx:50-55, through `cell().onPressEnter`), and submits on the last cell when the result is valid. Expected: Enter moves focus to the next game's `Segmented`, or submits when `analysis.outcome.valid`.

**D3 (low–medium): the conflict panel rewrites the shared alert instead of reusing it** (match-conflict-panel.tsx:28-50). The checklist line is level 4: use `MatchProblemAlert`'s `action` prop (match-problem-alert.tsx:9-10,19; the results' error piece, 3 files). The panel writes its own `Alert type="error" showIcon message={title}`, which looks the same today but is a second copy. It also puts its buttons in `description` instead of `action`. Across admin, `action=` is used 18 times and buttons in a description once (snapshot-jobs-tracker.tsx:73-79). With two buttons at 360 px the description placement is defensible; the screenshot shows them wrapping cleanly. Fix: give `MatchProblemAlert` an optional `description` and pass the lines and buttons through it, or keep the current code and record the reason in the checklist.

**D4 (low, a11y): the per-game `Segmented` has no accessible name** (game-score-phone-rows.tsx:70-77). 4 of the 6 existing `Segmented` carry an `aria-label` (session-toolbar.tsx:30,33; ranking-rules-toolbar.tsx:29-30). A screen reader hears only two names, with no "winner of game n". Suggest `aria-label={`Ván ${index + 1}: người thắng`}`. The names are also cut off by a hand-written ellipsis with no `title`. The one other `Segmented` with long labels gives each option a `title` (sub-event-pills.tsx:26).

**D5 (low): copy and labels in quick mode.**
- The input's aria-label is "Ván n: **Đ**iểm bên thua" (game-score-phone-rows.tsx:81). Its siblings use lower case: "Ván n: **đ**iểm {tên}" (game-score-inputs.tsx:80).
- `enterKeyHint="next"` also sits on the last cell, where Enter submits (game-score-phone-rows.tsx:112). This is minor; `"done"` on the last cell would match what happens.

**D6 (low, DRY copy): the discard prompt is written twice.** The title and content strings in use-drawer-back-guard.ts:17-18 duplicate match-score-drawer.tsx:77-78 word for word. If one is edited, the two drift. Pass them as a shared constant. The new okText 'Bỏ và rời đi' follows the drawer's "Bỏ và đóng" / "Bỏ và chuyển trận" pattern, which is fine. Unlike the reference guard (ranking-rules-unsaved-guard.ts:28-36), there is no `beforeunload`. This is acceptable on purpose: P11's stored draft survives a reload. It is noted, not flagged.

**D7 (low, DRY): a second HH:mm-in-zone helper.** `hourMinute` (game-quick-entry.ts:29-30) duplicates `timeInZone` (event-hub/schedule-types.ts:74-76), which 6 files use and which gives the same output. The comment explains it as keeping the node tests free of app imports. `schedule-types.ts` imports only `dayjs` plus a type, so check whether the test could import it.

**D8 (low): hand-written CSS ellipsis on `Typography.Text`** (game-score-phone-rows.tsx:26,99,101). The project writes truncation as Typography's `ellipsis` prop: 6 uses in 5 files, including the desktop grid's own name cells, `ellipsis={{ tooltip: name }}` at game-score-inputs.tsx:117. There are 0 hand-written `textOverflow` uses. The span inside the Segmented label (:75) cannot take the prop, so it is fine.

**D9 (low): the chip's trailing caret** is written as `icon={<DownOutlined/>} iconPosition="end"` (results-filters-phone.tsx:17). `iconPosition` has 0 other uses. The project writes a trailing caret as a child after the label, 2 of 2: entry-bulk-bar.tsx:61 "Đổi suất <DownOutlined />" and admin-header.tsx:54. A bottom `Drawer` is new (0 others), but the phase asked for it (level 1), so it is not a deviation.

## Copy for a person to verify (the request asked for it, so these are not deviations)
- "Chốt bởi {tên} lúc {HH:mm}" (game-quick-entry.ts:44, under the winner, secondary). The project's nearest by/at phrasing puts the time first: "Đã công bố lúc {…} bởi {tên}" (snapshot-preview-page.tsx:145) and the column title "Công bố lúc / bởi" (ranking-snapshots-page.tsx:80). The match tag on the same screen says "Đã chốt". The conflict line writes the same fact a second way, "· {tên} {HH:mm}" (checklist copy row F).
- New strings: "Nhập nhanh", "Chạm người thắng ván, rồi gõ điểm bên thua", "Điểm bên thua", "Bộ lọc", "Bỏ và rời đi", "Đã lưu tạm: …", "chưa có ván nào", "Giữ bản đã lưu", "Sửa theo bản của tôi".
- 360-conflict-panel.png: "Trọng tài B" and "14:05" break onto two lines. A non-breaking space between name and time would keep them together (cosmetic).

## True, but not this task's
- Pre-existing literals kept in the desktop grid: game-score-inputs.tsx `gap: 6`, `'4px 2px'`, `opacity 0.45`, which already carried over from P11's report.
- Not UI, for the code-reviewer:
  - match-drawer-body.tsx:144 is indented 16 spaces instead of 8.
  - The conflict and official-by text helpers (`conflictLines`, `officialByLine`, `hourMinute`) live in `game-quick-entry.ts`, whose name says quick entry. This goes against the kebab-case "name says purpose" rule.

## Not evaluated
- Both `*-official-by.png` were captured mid-slide (the drawer is offset and the list shows behind it). The "Chốt bởi" line is legible, but the final layout at 360/390 is not shown.
- The quick-entry screenshots are scrolled past the "Nhập nhanh" switch row. How the hint text "Chạm người thắng…" fits next to the switch at 360 (a non-wrapping `Flex`, game-score-phone-rows.tsx:58) is unseen.
- The filter chip with a table selected (D1 only shows with data), and the bottom sheet's height with open Select dropdowns.
- The `Switch size="small"` target size on a phone. The one other standalone switch (venue-tables-section.tsx:63) is small too, and the checklist names no target-size standard.
- The back-guard prompt layered over the drawer, and real Android Back. Only code and the browser test's history-back cover it.
- Stacked "Đã lưu tạm" toasts (3 at once in quick-entry.png) are P11's auto-save toast, shown once per finished game. They were observed, not judged.
- The antd theme numbers (`marginXS`, `controlHeightLG`) live in node_modules and are checked by name only.

## Cost
1 page kind (the score drawer and the results filters), 11 changed or new admin files compared, plus 11 screenshots. About 30 project files opened, partly or fully. About 18 search commands. The skill file, the 2 checklists, the phase file and the P11 checker report were read. No subagents. Totals are estimates.
