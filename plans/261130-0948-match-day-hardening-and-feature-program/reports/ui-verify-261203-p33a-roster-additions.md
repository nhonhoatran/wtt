# UI verify — P33a roster additions (read-only roster, rename form, add-toggle label)

Worktree `F:/wtt-wt/p33a` (w7/p33a, uncommitted). Checklist: `ui-consistency-checklist-w7.md` (C), (D). Bound: `apps/admin/src` as the checklist names. Checker is a separate agent from the author. No calibration run by this checker (dispatcher's job). Code read only; nothing rendered.

## 1. Read-only roster dialog — team-roster-modal.tsx, team-roster-rows.tsx, use-team-roster.ts

Matches: `Modal title="Thành viên · {team}" destroyOnHidden`, one "Đóng" footer (D); width 640 (same as 9 other admin modals); controls hidden, not disabled, for `!canUpdate` (the hub's majority: draw-panel, schedule-tab, schedule-actions, sponsors-tab, group-card, session-grid, venue-tables-section, catalog-row-actions…; disable-instead is event-info-tab / player-edit only); edit hints and the "Đã đủ" line hidden in read-only, as admin-bracket-view:86, schedule-status-bar:38, sponsors-tab:97, unscheduled-panel:141 hide theirs; rows written like registration-questions-field (numbered, token border/padding, `Tag` "Đội trưởng").

Differences:

| Where | Difference | Reference | Fix |
|---|---|---|---|
| team-roster-modal.tsx:78 / team-roster-rows.tsx:20-63 | A team with no members shows an empty body in read-only (only the format hint, or nothing). No empty text. | Small in-panel lists write a secondary line when empty: social-links-setting-editor.tsx:44, live-events-card.tsx:35, table-board-card.tsx:64 (3). Tab-level lists use `Empty` (12), not a fit inside a dialog. | In `TeamRosterRows` (or RosterBody) render `<Typography.Text type="secondary">Chưa có thành viên</Typography.Text>` when `members.length === 0`. Applies to both modes. |
| team-roster-rows.tsx:42 | Member name is plain text. | Player names in admin lists link to `/players/{id}/edit` in 5 files (entry-columns:29 — the same entries tab, for singles/doubles —, online-registration-columns:65, pair-list:26, player-claim-list:37, player-list:52). The row reference (registration-questions-field) has no player, so it settles nothing here. | Low: wrap the name in `<Link to={`/players/${member.playerId}/edit`}>` like entry-columns.tsx:29, or keep plain text on purpose (a link would leave the dialog) and say so. Level 6 vs. a dialog-specific reason; a person may decide. |

Not a deviation: the "Cần {min}–{max} VĐV theo thể thức." line (team-roster-modal.tsx:72-76) stays in read-only. It states a rule, not an editing hint, so the hide-hints pattern above does not require hiding it.

## 2. "Đổi tên đội" rename form — team-rename-form.tsx, entry-labels.ts (+ rename in use-team-roster.ts:83-90)

Compared with the admin's inline edit forms: add-entry-feedback.tsx:31-51 (link → inline `Input` + primary + "Hủy"; the closest shape), entry-seed-cell.tsx (inline save on Enter, error under the field), and the sibling add-team-entry-form.tsx (same two inputs). Matches: link opener `size="small" style={{ padding: 0, alignSelf: 'flex-start' }}`, `autoFocus`, Enter submits, primary save disabled until a name, default "Hủy", `maxLength`, `aria-label`s, shared width/limit constants from entry-labels.ts:72-75, success "Đã đổi tên đội" in the same "Đã …" form as the other roster writes.

Differences:

| Where | Difference | Reference | Fix |
|---|---|---|---|
| team-rename-form.tsx:20 | The opener link carries `icon={<EditOutlined />}`. | 0 of the other 12 `type="link"` buttons in admin have an icon (add-entry-feedback:32, slug-input:71, settings-field:109, sub-event-ranking-field:49, draw-panel:116, entry-bulk-bar:64, schedule-status-bar:46, …). `EditOutlined` elsewhere means "Nhập" score entry (4 sites) or the hub "Sửa" button. | Drop the icon: `<Button type="link" size="small" style={{ padding: 0, alignSelf: 'flex-start' }} …>Đổi tên đội</Button>`. |
| use-team-roster.ts:87 (shown by team-rename-form.tsx) | A refused rename (e.g. a field error on `name`, duplicate name) is a `message.error` toast; the name input never turns red and the form shows nothing. | The same inputs in add-team-entry-form.tsx:55,76 show a refusal under the field with `status="error"` (`refusalFeedback` + `AddEntryFeedbackText`); entry-seed-cell.tsx:35-37,58,70-74 shows a field refusal under the field and keeps the toast for other failures; rich-text link modal :85-89 same. | Return the refusal to the form: keep `message.error` only for non-`ApiError`, and for `ApiError` set a local error, show it as `<Typography.Text type="danger" role="alert">` under the inputs, and set `status="error"` on "Tên đội" (or reuse `refusalFeedback` + `AddEntryFeedbackText` with `canOverride={false}` as add-team-entry-form does). Clear it on change. |
| team-rename-form.tsx:27-29, :52 | "Lưu" is enabled and sends a PATCH when name and club are unchanged, then shows "Đã đổi tên đội" though nothing changed. | entry-seed-cell.tsx:28 skips the write when the value equals the saved one. | `const unchanged = name === team.name && (draft.club.trim() \|\| null) === (team.club ?? null);` → `disabled={!name \|\| unchanged}` and in `save` close the draft without a write when unchanged. |
| team-rename-form.tsx:34-42 | The name input has no placeholder; once cleared it has no visible label (only `aria-label`). The JSDoc (:14) says "the same two inputs as the add panel". | add-team-entry-form.tsx:51 `placeholder="Tên đội"`; the CLB input here does carry its placeholder (:45). | Add `placeholder="Tên đội"`. |
| team-rename-form.tsx:33-56 with entry-labels.ts:74-75 and team-roster-modal.tsx:11 | Widths 340 + 220 + "Lưu" + "Hủy" + 3 × 8px gaps ≈ 700px in a body of 640 − 2 × 24px padding = 592px, so the buttons wrap to a second line. The modal's own comment (:10) says its width keeps the lookup row on one line. Exact wrap is unevaluated (not rendered). | add-team-entry-form uses the same widths in the page-width Card, where they fit; registration-questions-field lets its text input flex (`flex: '1 1 200px', width: 'auto'`, :71). | In the dialog let the name flex instead of the fixed width: `style={{ flex: '1 1 200px', width: 'auto' }}` on "Tên đội" (keep `TEAM_CLUB_INPUT_WIDTH` or flex it too), as registration-questions-field.tsx:71 does. |

Observation, no convention to measure against: Esc while typing in the rename inputs closes the whole dialog (antd `Modal` keyboard) and drops the draft. The nearest pattern is the add panel's own Esc handler (entries-tab.tsx:99). Optional fix: `onKeyDown` on the rename `Flex` that, on Escape, calls `event.stopPropagation()` and `setDraft(null)`.

## 3. Entries toolbar label — entries-toolbar.tsx, entries-tab.tsx

Matches: same button, icon, `aria-expanded`, type toggle; label passed as a prop.

- entries-tab.tsx:152 `addLabel={isTeam(selected) ? 'Thêm đội' : 'Thêm VĐV'}` is a binary kind switch next to `ENTRY_UNIT_LABELS` (:90), which checklist (B) prefers (label `Record`s, W6 O6 10:1). A map lookup (`Thêm ${unit}`) would print "Thêm cặp" for doubles, which the request rules out ("Thêm VĐV" otherwise). **As asked — not a deviation.** If a map is wanted anyway: an `ADD_ENTRY_LABELS: Record<CompetitorKind, string> = { SINGLES: 'Thêm VĐV', DOUBLES: 'Thêm VĐV', TEAM: 'Thêm đội' }` in sub-event-labels.ts.

## True, but not this task's

- Doubles: toolbar says "Thêm VĐV" while the panel it opens is titled "Thêm cặp vào {code}" (entries-tab.tsx:97). Existed before P33a; the request keeps it.
- team-roster-modal.tsx:81 "Đã đủ {max} VĐV" replaces the add row and has no full stop; the reference registration-questions-field.tsx:101 writes "Đã đủ … câu hỏi." beside a disabled add button. Edit mode only, outside the three parts checked.

## Not evaluated

- Nothing rendered: actual wrap of the rename row, modal height/scroll with long rosters, focus placement on open in read-only mode (antd default), Esc behaviour.
- Contrast: only antd defaults and `type="secondary"`/default `Tag` used — the family's pairs; not measured.
- No calibration of this checker (dispatcher's step).
- API answers (which errors the PATCH /team route sends) taken from use-team-roster.ts comments, not from the API code.

## Cost

3 parts compared; about 14 project files opened (5 new files, 3 diffs, entry-columns, add-team-entry-form, add-entry-feedback, entry-seed-cell, ranking-rules-cell, rich-text-field part, registration-questions-field), 10 searches. Counts are exact for searches, file count is an estimate.

**Status:** DONE
**Summary:** Read-only roster matches the hub's hide-controls pattern; one gap (no empty text). The rename form differs in 5 places: an icon on its link, a toast instead of an inline error, a save when nothing changed, no "Tên đội" placeholder, and inputs too wide for the dialog. The toolbar label is as asked.
**Concerns/Blockers:** Whether roster names should link to the player profile is left to a person.
