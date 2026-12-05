# UI-consistency checklist — P38b: admin roster dialog and entries copy

Snapshot read 2026-12-05 at `ce62637` (branch `w8/p38b`). Admin only (`apps/admin`, theme from `buildAntdTheme()`, values through `theme.useToken()`). Built on [W7 checklist](ui-consistency-checklist-w7.md) section D. If this file and the code disagree, the code wins.
Note: the finding-patterns skill could not be invoked from the implementing agent (no skill tool available there). This list was worked out by hand from the W7 checklist and the nearest existing code; a checker should treat the "Reference" column as the claim to verify.

## Pages
- Event hub, tab "Nội dung": count column title.
- Event hub, tab "Danh sách đăng ký": toolbar add label.
- "Thành viên · {team}" roster dialog: rename, captain, full line.

## Rules for the build
| # | Rule | Reference (level 7) |
|---|---|---|
| 1 | Esc inside the rename inputs cancels the rename only: `onKeyDown` on the rename `Flex`, `stopPropagation()` then cancel. The dialog stays open. After cancel or save, focus returns to the "Đổi tên đội" link so the next Esc still reaches the dialog. | `entries-tab.tsx` add panel (`Escape` + `defaultPrevented`); antd Modal closes on Esc from its wrapper |
| 2 | "Bỏ đội trưởng" is a `Button type="link" size="small"` beside the captain `Tag`, with `aria-label="Bỏ đội trưởng: {name}"`. It is hidden in read-only. It is disabled while a write is in flight. | "Đặt làm đội trưởng" link in `team-roster-rows.tsx` |
| 3 | Success toast "Đã bỏ đội trưởng", same `message.success` path as "Đã đặt đội trưởng". | `use-team-roster.ts` `run()` |
| 4 | Full line reads "Đã đủ {max} VĐV." (full stop), `Typography.Text type="secondary"`. | three "Đã đủ {n} X." lines: `registration-questions-field.tsx:101`, `social-links-setting-editor.tsx:43`, `nav-items-setting-editor.tsx:62` |
| 5 | When an add fills the team the add row is replaced by the full line; focus moves to it (`tabIndex={-1}`, `role="status"`), so it is announced and focus is not lost on `body`. Not when the dialog opens already full. | `tie-rubber-score-panel.tsx:99`, `registration-code-search.tsx:101`, `team-member-add-row.tsx:27`, `add-entry-form.tsx:30` |
| 6 | Count column title is "Số VĐV/cặp/đội" only when the event has a TEAM sub-event; otherwise "Số VĐV/cặp" (unchanged). | `ENTRY_UNIT_LABELS` / `ENTRY_NAME_TITLES` in `sub-event-labels.ts` |
| 7 | Toolbar add label comes from `ADD_ENTRY_LABELS: Record<CompetitorKind, string>` = Thêm VĐV / Thêm cặp / Thêm đội, matching the panel title "Thêm {unit} vào {code}". | `ENTRY_UNIT_LABELS` next to it |
| 8 | No new colours, sizes or spacing: antd `Button`, `Tag`, `Flex`, `Typography` only. | team-roster-rows.tsx |

## New copy (vi)
| Where | vi | Nearest existing |
|---|---|---|
| Captain row | "Bỏ đội trưởng" · "Bỏ đội trưởng: {name}" | "Đặt làm đội trưởng" |
| Toast | "Đã bỏ đội trưởng" | "Đã đặt đội trưởng" |
| Full line | "Đã đủ {max} VĐV." | "Đã đủ {max} liên kết." |
| Count column | "Số VĐV/cặp/đội" | "Số VĐV/cặp" |
| Toolbar | "Thêm cặp" (doubles) | "Thêm VĐV" · "Thêm đội" |

## Not changed
- Print page and tie sheet CSS: only if the best-of-7 test fails.
- `entries-toolbar.tsx`, `entry-labels.ts`, `entry-columns.tsx`, `add-*-form.tsx` (VTTF 02a owns them).
- The hint "Bấm số VĐV/cặp để xem danh sách đăng ký…" under the content table stays as is.
