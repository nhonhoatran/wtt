# UI verify — P11 score drawer + results row (worktree F:\wtt-wt\p11, uncommitted)

Checker: separate agent (not the author). Against checklist §(a2) + (a1) row lines + P1–P3, ui-consistency-checklist.md. Bound = `apps/admin` (checklist line 4). Read from code only: no render, `test-results/score-drawer-hardening/` is empty. Calibration (planted difference) is the dispatcher's step; not run here.

## (a2) lines

| # | Line | Result | Where |
|---|---|---|---|
| 1 | SCHEDULED: "Bắt đầu" sole primary, end of right group, after "Xác nhận kết quả" (default, keeps `aria-describedby`); left-group copy removed | PASS | match-action-bar.tsx:29,61,65-69; removed from :41-45 |
| 2 | Restore prompt via `useConfirmAction`, title/content/okText, not danger, Hủy drops draft, older version dropped | PASS | use-stored-score-draft.ts:36-55; `onCancel` added to the shared piece confirm-action-button.tsx:26,83 |
| 3 | "Bỏ và đóng/chuyển trận" also drop the stored draft | PASS | match-score-drawer.tsx:66-69 |
| 4 | Remote-change banner: `Alert warning showIcon`, top of body, small "Tải lại", hidden under conflict, clean draft takes copy silently | PASS | match-drawer-body.tsx:66-70,135; match-remote-change-alert.tsx:10-20 |
| 5 | "Đã lưu" toast after a landed reconcile, through the hook's success path | PASS | use-api-mutation.ts:11,94 (shared); reconcile at use-match-actions.ts:76-79, match-start-button.tsx:18-21 |
| 6 | Abandon: `MatchProblemAlert` first child; stays open on failure; drawer hides its copy under the dialog | PASS | match-abandon-modal.tsx:46; match-drawer-body.tsx:134 (now `dialog === null`, covers amend/reopen too, which show their own) |
| 7 | Abandon summary "Sẽ gửi: 11–5, 7–3 (dang dở)", en dash, none for WALKOVER, today's sentence when no games (Q3) | PASS | score-draft.ts:92,101-106; match-abandon-modal.tsx:66-68 |
| 8 | No reopen permission: `Alert info showIcon` "Báo quản trị viên mở lại trận #N" replaces the "Mở lại" action and the "— dùng Mở lại" tail | PASS | amend-scores-modal.tsx:43,57-67,79 |
| 9 | Copy link: `Typography.Text copyable`, tooltips 'Sao chép'/'Đã sao chép', built from `resultsLink` | PASS | amend-scores-modal.tsx:44,65 (no router basename, app.tsx:148, so origin + path is right) |
| 10 | New gaps/sizes through the theme | FAIL (minor) | results-match-columns.tsx:38 `Space size={4}` is new. Copied from the page's own :62, but line 35 asks for theme values. Fix: make `rowActions` a small component and use `size={token.marginXXS}` (same 4px), or `size="small"` if 8px is acceptable. |
| 11 | Not copied / P1: `fontSize: 12` ×6, `padding: 24` / `'12px 24px'` ×3 removed | PASS | grep over pages/results finds none. Beyond P1 the same pass also tokenised match-versus-panel.tsx:35 (`16`→`token.padding`, same value) and match-winner-box.tsx:12 (`'10px 16px'`→`paddingXS/padding`). The second is a **2px vertical change** (10→8): on the base, but visible. Accept or revert, your call. |
| 12 | 200 lines | PASS | match-drawer-body.tsx 197 (close to the limit); all others under 200 |

## Row lines ((a1) "Bắt đầu" + P3)

| Line | Result | Where |
|---|---|---|
| `Button size="small"`, default, no icon, "Bắt đầu", gate `matches.update` + SCHEDULED + ready, `loading` | PASS | match-start-button.tsx:24-36 |
| "Thao tác" last column on sm+, last item of the xs summary cell | PASS | results-match-columns.tsx:69,82 |
| Click/Enter stays on the button | PASS (code) | match-start-button.tsx:29-33; wrapper :38. The first use of `stopPropagation` in the bound, as the checklist expected. |
| Success toast 'Đã bắt đầu trận' + list refetch; failure `message.error` with API text | PASS | match-start-button.tsx:16-17 (default `toastErrors`) |
| P2 `MatchProblemAlert` action small | PASS | match-problem-alert.tsx:19 |
| **P3 open button: wired** | **FAIL (blocker for P3)** | results-workspace.tsx:91 still calls `resultsColumns(event.timezone, nextId)` with no `onOpen`, so "Nhập"/"Xem" **never renders** in this worktree. The file belongs to P10, and P10's worktree (results-workspace.tsx:102) doesn't pass it either. Fix at merge: `columns={resultsColumns(event.timezone, nextId, setOpenId)}`. Neither implementer report mentions it. |
| P3 open button element: like dashboard pending-matches-table.tsx:87 (`size="small"`, `EditOutlined`, "Nhập") | PASS for "Nhập" | results-match-columns.tsx:41-43 |

## Verdict on the implementer's new copy

1. **'Ván n chưa xong nên chưa xác nhận được'** (score-draft.ts:86). **Change it.** Its siblings in the same function all say what to do and end in "để xác nhận" ('Sửa ván N để xác nhận', 'Nhập đủ điểm hai bên ở ván N để xác nhận', 'Nhập tỷ số các ván để xác nhận', '…; nhập tiếp ván N', score-draft.ts:85-89). This one only states a fact. Fix: `` `Ván ${n} chưa xong; nhập tiếp để xác nhận` ``. It keeps "chưa xong" (same word as the notice) in the family's form.
2. **'Ván n chưa xong. Nếu trận dừng giữa chừng, chọn "Trận không đấu đủ…".'** (game-score-inputs.tsx:101). **Keep it, with one word changed.** The button label is quoted exactly, with the ellipsis, and `Typography.Text type="warning"` is the family's element for an inline notice (4 other files, e.g. settings-page.tsx:170, import-commit-bar.tsx:59). The verb: copy that names a button says "Bấm" (import-wizard.tsx:67, draw-panel.tsx:105, structured-setting-validation.ts:40, import-job-panel.tsx:66, and **this page's** match-score-drawer.tsx:63 'Bấm "Lưu nháp"'). Only import-job-panel.tsx:57 says "chọn". Fix: `…, bấm "Trận không đấu đủ…".`
   - "chưa xong" here vs "(dang dở)" in the abandon summary: not two names for one thing. One describes a game still in play while typing, the other a game cut off when the match is abandoned. Project usage agrees: "dang dở" is only used for stopped matches (group-scoring-rule-form.tsx:68,71).
3. **Row 'Nhập' / 'Xem'.** 'Nhập' passes (dashboard pending-matches-table.tsx:87). 'Xem' is the project's word for opening a record to read (event-list-columns.tsx:67), so keep it, but:
   - its icon is `EditOutlined`, which says "edit". Elsewhere a view action carries `EyeOutlined` (event-hub-actions.tsx:63). Fix: `icon={row.status === 'OFFICIAL' ? <EyeOutlined /> : <EditOutlined />}`;
   - a match that is not ready (only one side) still says 'Nhập', but its drawer says "Trận chưa đủ hai bên nên chưa nhập được tỷ số" (match-drawer-body.tsx:136). Suggest `row.status === 'OFFICIAL' || !row.ready ? 'Xem' : 'Nhập'`. A user without `matches.confirm` also sees 'Nhập' but cannot type. That is low priority; either note it or gate it the same way.

## Also found (not checklist lines)
- Remote-change description "Bấm Tải lại để xem bản đã lưu…" (match-remote-change-alert.tsx:14) does not quote the button name. The page's own copy does (match-score-drawer.tsx:63 'Bấm "Lưu nháp"'), and so does most of the family (4 quoted vs 2 unquoted: draw-panel.tsx:105 "Công bố", draw-wizard.tsx:94). The checklist approved the unquoted string, so this is optional: `Bấm "Tải lại" để xem bản đã lưu; tỷ số đang nhập sẽ bị thay.`
- With no reopen permission and a winner-changing amend, the info Alert sits at the top while the danger line sits below the inputs (amend-scores-modal.tsx:58 vs :77). That matches the "instead" wording for the action; it is placed, not a deviation.
- Same text twice when a game is unfinished: the block reason under the buttons and the notice under the grid both start "Ván n chưa xong". This is acceptable: one is the button's `aria-describedby`, the other sits next to the inputs.
- For the code-reviewer, not UI: the amend modal now also shows the unfinished-game warning (no `abandonHint`), including on RETIRED matches, whose last game is legitimately unfinished. The text is a warning, not an error, but check that this is intended.

## True, but not this task's
Pre-existing literals in the same files: game-score-inputs.tsx:26 `'4px 2px'`, :52 `gap: 6`; match-action-bar.tsx:53 `gap={4}`; match-drawer-header.tsx:8 `gap={4}`; match-versus-panel.tsx:18 `gap={2}`, :38 `fontSize: 28`; results-match-columns.tsx:56 `gap={2}`, :62 `size={4}`.

## Not evaluated (needs a browser, 390 and 1440)
- How wide things come out: whether "Thao tác" at 168px holds "Bắt đầu" + "Nhập" on one line, and how the two buttons wrap in the xs summary cell.
- The sticky action bar on 390 with "Xác nhận kết quả" + "Bắt đầu" plus the block reason (wrap and order).
- The long URL in the amend info Alert (overflow or wrap at 640px and on a phone).
- The banner stacked under the problem alert, and the restore confirm layered over the drawer (z-index).
- Toasts after a reconcile; that focus is not lost on restore.
- Whether the row button's hit area overlaps the row's own click handler.
- P3 cannot be seen at all until `onOpen` is wired.
- Contrast: `Typography.Text type="warning"` (the new notice) uses antd's default `colorWarning`. The theme does not override it (packages/ui-tokens/src/tokens.ts has only warningSurface/warningText), and its value is in node_modules (blocked). From antd's documented default (#faad14 on white) it is about 1.9:1. The family uses the same pairing in 4 files, and the checklist names no threshold, so it is reported as a pair, not a failure.

## Cost
1 page group (drawer + 2 modals + row) compared, about 26 project files opened, about 14 searches (Bash grep), 1 skill file. No other checkers in this pass. The numbers are estimates.
