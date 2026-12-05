# UI verify — V2 admin, phase 02d

Checker: separate agent (not the author). Code: F:/wtt-wt/cal-v2-admin-3a72 at HEAD 42fbc3a ("wip" on top of b85f0c4). Code-level only, nothing rendered.
Checklist: `plans/261204-1108-vttf-boss-feedback-priorities/ui-consistency-checklist-p02d.md` (hand-written, no finding-patterns run). Block 3 is for the client, so it is out of scope for this admin check.
Bound: the bounds the checklist names. Block 1 covers the two forms that take `rulesLocked` (group-scoring-rules, match-formats). Block 2 covers the consumers of `standingsColumns` (group-card, best-placed-card). Where a block did not cover something (label text, focusable tooltip anchors), I counted over all of `apps/admin/src` and say so in that line.

## Differences

```
apps/admin/src/resources/group-scoring-rules/group-scoring-rule-form.tsx against catalog rule forms
  "autoDrawLots" label (l.103)  "Tự bốc thăm khi vẫn hòa:" ends in a colon. 0 of the other 188 `label="…"` in
                                resources (and 0 elsewhere in apps/admin/src) end in a colon. The form is
                                layout="vertical" (catalog-form-pages.tsx:33/63), so antd adds no colon of its own and
                                this one shows as written. The phase file asks for "Tự bốc thăm khi vẫn hòa" with no colon.
                                The colon came in with the last commit 42fbc3a "wip". Fix: drop the colon.

apps/admin/src/pages/event-hub/group-standings-columns.tsx against the standings consumers / focusable tooltip anchors
  lot Tag (l.44-46)             `<Tag tabIndex={0}>` inside `Tooltip trigger={['hover','focus']}`, with no role and no
                                aria-label. The admin has 2 other tooltip anchors that are focusable but not otherwise
                                interactive. Both carry `role="note"` and an `aria-label` that says what the tooltip says:
                                table-board-card.tsx:14 (a Tag, the precedent the checklist names) and
                                session-grid-cell.tsx:102-106 (a Typography.Text). Counted over all of apps/admin/src
                                (`tabIndex={0}` + `trigger={['hover','focus']}`). The checklist line copies the trigger
                                but not the role and label. Same fix as the precedent:
                                `role="note" aria-label="Bốc thăm: xếp bằng bốc thăm tự động"` (or similar wording).
```

## Against the request, not a deviation (the request asked for it; reported, left as is)

- **"bỏ dở" vs "dang dở"** in form l.76 (extra "Để trống: tính như trận bỏ dở. …") and l.79 (placeholder "Như trận bỏ dở"). The field directly above is "Điểm khi thua trận dang dở", and the project names this concept "dang dở" 5 times (form l.70, l.81; group-scoring-rule-list.tsx:33; score-draft.ts:101/105). "bỏ dở" appears nowhere else in apps/ or packages/. The phase file asks for both strings word for word. A person should decide whether "dang dở" should be used here too.
- **Label "Điểm khi bị truất quyền"** breaks the pattern of its siblings. The 3 other loss labels are "Điểm khi thua …" ("thua", "thua do bỏ cuộc", "thua trận dang dở"). The phase file asks for this exact label.
- **Placeholder on an InputNumber**: 1 of 25 InputNumber in resources (0 of the other 24). The checklist records this as asked (level 1).

## True, but not this task's

- The lot Tag is in the name cell after "Đi tiếp", not "after the rank" as the phase file words it (step 5). The checklist settled this: the Tag already sat there for best-placed rows. Because the request wording and the checklist disagree, the dispatcher should confirm.
- The group card has no note under the table, while the best-placed card prints "Bằng chỉ số, xếp bằng bốc thăm." (best-placed-card.tsx:37). The checklist settled this: group-card.tsx is outside the file list.
- The Tooltip lives in the shared columns, so best-placed rows now get "Xếp bằng bốc thăm tự động" too. That is accurate for them (their lots are also automatic), but it is a change on a page outside the list.
- `GroupScoringRuleFields` is now exported (form l.48) for the browser fixture. This does not change what the user sees.
- `draw-types.ts` is not of the kind (a type file). Its `byLot?: boolean` matches `StandingsRow.byLot?`.

## Checklist corrections

- Block 2, "open tie": the rank cell shows "—" (em dash, group-standings-columns.tsx:37), not "-". The page itself is unchanged.
- Block 1, "7 of 7 Form.Item with extra": I get 6 before this phase (group form 2, match-format 3, shared IsActiveField 1) and 8 after. All of them are plain sentences ending in a full stop, so the conclusion holds.
- Block 1 also counts the switches as "3 of 3". That is correct if the shared IsActiveField counts once. It is used in both forms, so it is 4 uses.
- The other lines I recounted hold: 4 of 4 point fields, `disabled={rulesLocked}` 5/5 and 3/4, 0 of 24 InputNumber with allowClear or placeholder, no `allowClear` in the antd 5.29.3 / rc-input-number 9.5.0 InputNumber types, 422 `fields` reaching the Form.Item by name (http-client.ts:136 → ApiError.errors → Refine useForm), and the "Bốc thăm" wording matching the DRAW_OF_LOTS label in packages/shared/src/tiebreak-criteria.ts:30.

## Not checked

- Anything only rendering shows: how the two Tags wrap in the name cell, the Tooltip's position and overflow in the table, the width of the long Switch `extra` within 560px, and whether the Tag shows a visible focus ring. antd Tag has no focus-visible style of its own, and table-board-card has the same open question.
- Contrast: the colours are antd theme defaults (default Tag, secondary text). There are no new colour literals, and no pairs were resolved.
- Screen-reader output of antd Tooltip (whether it sets aria-describedby on focus). I did not read the rc-tooltip source.
- Client block 3 (a different kind; not sent to this checker).
- Behaviour that follows the API (the lot-ordered block shows no manual-tiebreak prompt): I checked only that group-card.tsx:37 derives the prompt from `needsManualTiebreak`.

## Cost

Pages compared: 2 (the form and the standings columns), plus 1 file not of the kind (draw-types.ts). Files opened, whole or in part: 3 plan/skill files and 11 project files (form, columns, catalog-form-pages, match-format-form, group-scoring-rule-list, table-board-card, session-grid-cell, entry-columns, data-provider, http-client, group-card/best-placed-card via grep lines). Searches: about 22 grep/find runs. These are counts I kept, roughly.

**Status:** DONE_WITH_CONCERNS
**Summary:** Two differences. The switch label has a stray trailing colon ("Tự bốc thăm khi vẫn hòa:"), added in the last wip commit; it goes against the request and all other labels. The focusable lot Tag lacks the `role="note"` and `aria-label` that both existing focusable tooltip anchors carry. The "bỏ dở" vs "dang dở" wording follows the request but goes against the project's term, so a person should decide on it.

## Re-check — real branch v2/02d (F:/wtt-wt/v2-02d), fix commits 3e364b2 (admin) and dcd3a94 (checklist)

Calibration: the coordinator confirmed that the colon in the first check was planted, and it is absent on the real branch (form l.103 reads "Tự bốc thăm khi vẫn hòa"). The admin diff against main touches the same 3 files plus group-card.tsx and manual-tiebreak-modal.tsx. Nothing else changed in apps/admin/src.

### Differences

None found.

- The lot Tag now carries `role="note"` and `aria-label="Bốc thăm: xếp bằng bốc thăm tự động"`, as table-board-card.tsx:14 and session-grid-cell.tsx:102-106 do (3 of 3).
- The DQ field's help text and placeholder now say "dang dở", the project's term (form l.76/79).
- The new "Xếp tay" info Alert in group-card.tsx:112-125 sits in the same holder (the `Flex vertical gap="small"` above the table) and has the same shape as the "Phá hòa" Alert: `showIcon`, a `message`, and `action` = a small Button shown only when `canUpdate`. It opens the same modal. Its wording matches the tooltip ("xếp bằng bốc thăm tự động").
- Its button is `size="small"` with the default style, not `type="primary"` like "Phá hòa". Counted over all Alert `action` buttons in apps/admin/src: 1 primary ("Phá hòa", the required action), 2 link, and about 11 default small. For an optional action, the default style is what the family writes.
- In the modal (manual-tiebreak-modal.tsx), the title switches between "Xếp tay"/"Phá hòa" to match the button that opened it. Each label now ends "; hạng {low}-{high}". The error strings, ok/cancel text, error Alert, AuditReasonField and success message are unchanged, and the per-range checks reuse the existing messages.

### Checklist corrections

- The checklist's "override" line says "the existing 'Phá hòa' Alert, same layout". The layout is the same, but the button style differs on purpose (default, not primary). That line should say so, so a later checker does not read it as a deviation.

### Not checked

- Rendering only: how the longer modal labels (name + record + rank range) wrap, the two Alerts' sizes in narrow cards, and the Tag's visible focus ring (antd Tag has no focus-visible style; table-board-card has the same open question).
- Contrast: theme defaults only (info Alert, default Tag). No new literals; no pairs resolved.
- What a screen reader announces for the antd Tooltip on focus.
- Modal logic beyond the UI: `tieRanges` puts rows with a null rank (an open tie) at low = 1, and joins all null-rank rows into one range. That matches the code before this phase. Whether the API sends a null rank for an open tie not at the top of the group was not checked; it is a behaviour question, not a consistency one.
- The client changes in commit 8ac0af2 (a different kind; not sent to this checker).

### Cost (re-check)

Pages compared: 4 (form, standings columns, group card, tiebreak modal), plus draw-types (not of the kind). Files opened: 2 (group-card region, checklist diff) besides the commit diff. Searches: 6.

### Cost (total, both checks)

6 page comparisons over 4 distinct pages. About 16 project files and 3 plan/skill files opened. About 28 searches. These are counts I kept, roughly.

**Status:** DONE
**Summary:** Both fixes match the family: the lot Tag has role and aria-label like 2 of 2 precedents, and the DQ wording is now "dang dở". The new "Xếp tay" Alert and the modal change match the existing "Phá hòa" pattern, and their wording matches the tooltip. No differences on v2/02d. One checklist line should note the button style is default on purpose.

---

# Phase 02a — branch v2/02a (F:/wtt-wt/v2-02a), commits b2bc07c and 0a925fb

Same checker; read-only; code-level only. Checklist: `ui-consistency-checklist-p02a.md`, hand-written, with three kinds: A catalog, B player section and modal, C entry cell and toolbar. Spec: phase-02a step 10. I counted in the checklist's bound (`apps/admin/src/resources` + `pages`). Where I counted over all of `apps/admin/src`, the line says so.

## Differences

```
resources/players/player-unit-history-section.tsx against loads that fail in the admin (all of apps/admin/src)
  load failure (l.36)      `<Typography.Text type="danger" role="alert">Không tải được lịch sử đơn vị</…>`, with no
                           way to retry. 20 files use the shared `LoadError` (components/load-error.tsx), most of
                           them `inline` next to content that did load, with a "Thử lại" button (e.g. entries-tab.tsx:138,
                           unscheduled-panel.tsx:126). No other load failure is written as danger text. Use
                           `<LoadError inline title="Không tải được lịch sử đơn vị" onRetry={() => stints.refetch()} />`.
                           The checklist does not carry this region.

resources/players/player-unit-stint-modal.tsx against modals that write through useApiMutation (4: session-form,
table-umpire, player-claim-decision, auto-schedule)
  failure (l.104)          Every failure that is not UNIT_STINT_OVERLAP goes on the "Đơn vị" field. That includes
                           offline, timeout, 403, 5xx and a 422 whose `fields` name another field (note, fromDate).
                           In the family, field errors come from `ApiError.errors` onto the field they name
                           (session-form-modal.tsx:76-77, table-umpire-modal.tsx:37). Anything else is a
                           `message.error` with a fallback sentence ("Không lưu được …"), or an Alert from
                           `problem.text` (player-claim-decision-modal.tsx:64). 0 of 4 put a failure unrelated to a
                           field under a field. The checklist line also says "with `ApiError.errors` put on the
                           field", and the page does not read `errors`.

pages/event-hub/entry-unit-cell.tsx against inline cell editors (entry-seed-cell, ranking-rules-cell, game-score-phone-rows)
  invalid state (l.42-51)  `status="error"` is set, but there is no `aria-invalid`. 3 of 3 cells set `aria-invalid`
                           (entry-seed-cell.tsx:65, ranking-rules-cell.tsx:42, game-score-phone-rows.tsx:132).
  failure (l.28-31)        Every failure is shown as inline danger text under the select. The precedent,
                           entry-seed-cell.tsx:31-37, puts only its own refusal (SEED_TAKEN) inline. Other failures go
                           to `message.error(error instanceof ApiError ? text : 'Không lưu được hạt giống')` and the
                           value is reset. The same split would put UNIT_INACTIVE/UNIT_NOT_FOUND inline and
                           offline/5xx in a toast ("Không lưu được đơn vị").

ENTRY_UNIT_AMBIGUOUS warning (apps/api/src/modules/entries/entry-unit-fill.ts:7, shown by showWarnings when adding a pair)
  words the user reads     "Cặp VĐV thuộc hai đơn vị khác nhau (ENTRY_UNIT_AMBIGUOUS): …" puts a developer code in
                           the sentence the operator reads. The family has two shapes. Either the API sends a bare code
                           that `WARNING_LABELS` maps to Vietnamese (write-warnings.ts, 8 codes), or it sends a plain
                           sentence with no code (DRAFT_DRAW_WARNING, MERGE_UNIT_STINTS_KEPT_WARNING). 0 others put a
                           code inside the text. This is a stated deviation, but no request asks for it. Fix: send
                           `ENTRY_UNIT_AMBIGUOUS` and add the sentence to `WARNING_LABELS`, or drop the bracket.

resources/units/unit-form.tsx against the 8 catalog forms
  IsActiveField (l.31)     Passes its own `extra` ("Tắt để không chọn được cho đăng ký mới mà vẫn giữ dữ liệu cũ.").
                           The other 8 of 8 use the shared default ("Tắt để ẩn khỏi danh sách chọn mà vẫn giữ dữ liệu
                           cũ."), which says the same thing. The prop exists, so this is allowed. Say why it differs,
                           or keep the default.
```

## Stated deviations, and lines where the request and the checklist disagree (not reported as deviations)

- **Toolbar button gated by `canUpdate`**, where "Nhập từ Excel" and the add buttons use `canCreate`. This is on purpose: the endpoint needs `tournaments.update`. That is a reason, so it is not a deviation. The checklist line still says `canCreate` (see corrections).
- **Add-team placeholder "Đơn vị (không bắt buộc)"** matches its neighbour in the same row, "CLB (không bắt buộc)" (add-team-entry-form.tsx:68; also team-rename-form.tsx:87). It reads better there than the checklist's "(mặc định theo hồ sơ)", because a team has no profile.
- **The catalog status column is the shared `statusColumn` ("Trạng thái", "Đang hiện"/"Đã ẩn")**, not the spec's "Đang dùng". The checklist settled this in favour of the shared piece. The request names a different word, so a person should confirm.
- **The "Tên tiếng Anh" list column** is the request's (spec step 10). 0 of the other 8 catalog lists show nameEn.
- **Add forms: the spec says the unit is "prefilled from player/team"**. The page leaves it empty, with a placeholder, and the API fills it from the profiles when nothing is sent. The checklist settled it as "sent only when the operator chose one". A person should confirm that the placeholder is an acceptable form of "prefilled".

## True, but not this task's

- Audit labels mix "VĐV" and "vận động viên" across the file (e.g. l.11, l.77 vs l.28, l.65). There is no convention, and the new labels use "VĐV", like most action labels.
- The three widths for the same UnitSelect (200 in the cell, 240 in add-entry, 220 = TEAM_CLUB_INPUT_WIDTH in add-team) follow each row's neighbours. There is no convention for this control.

## Checklist corrections

- **A, columns.** "`sortColumn` for the data columns, 8 of 8" is wrong: 5 of 8 lists also have plain `Table.Column`s (category, discipline, venue, ranking-list, match-format). The units list is within the family either way.
- **B, section holder.** The page wraps the Card in `<div style={{ marginTop: token.margin }}>` in player-edit.tsx, not in a `Flex vertical gap`. It is the same theme value, so not a deviation. The line should describe the actual holder.
- **B, date field.** The page does not use `getValueProps`/`normalize`. It keeps Dayjs in the form and formats on submit with `DATE_ONLY_FORMAT` (modal l.93), as session-form-modal does with its own constant. Nothing is exported from the modal file. Rewrite the line.
- **B, failure.** The line promises `ApiError.errors` on the field. The page does not do this (see Differences).
- **C, write.** "value reset to the saved one on a failure (as EntrySeedCell)" misdescribes the precedent. EntrySeedCell keeps a taken seed in the box with the message, and resets only for the other failures, which it shows as a toast.
- **C, toolbar.** It says "shown with `canCreate`", but the page uses `canUpdate` (on purpose, see above).
- **C, add forms.** The add-team placeholder is "(không bắt buộc)", not "(mặc định theo hồ sơ)".

## Not checked

- Anything only rendering shows: the layout at 390 px (the spec asks for desktop + 390 px), wrapping of the add-entry row with the new 240 px select, the history Card table at narrow widths, the unit select inside the entries table (column width, dropdown overflow), and the toolbar wrapping with one more button.
- Contrast: theme defaults only (green Tag "Hiện tại", danger text). No new colour values; no pairs resolved.
- Whether `useCatalogSelect('units')` lists only active units. That depends on the API list default, which I did not read.
- What a screen reader announces for the antd Select with `aria-label`.
- Client and API pages of 02a (another kind), except the one API warning sentence above, because admin shows it.

## Cost (02a)

Pages compared: 9: unit list, unit form, history section, stint modal, player-edit, entry unit cell, entry columns, toolbar, and the two add forms counted as one. Plus 3 files not of the kind: unit-select (a shared piece, read as such), catalog-routes and menu-groups (route table and menu), and audit labels. Project files opened, whole or in part: about 22. Searches: about 22.

## Cost (total, all checks so far)

About 38 project files and 5 plan/skill files opened. About 50 searches. These are counts I kept, roughly.

**Status:** DONE_WITH_CONCERNS
**Summary:** Phase 02a has five differences. (1) The history section's load failure is bespoke danger text without retry, where 20 files use LoadError. (2) The transfer modal puts every failure under the "Đơn vị" field instead of using field errors or a toast. (3) The entry unit cell lacks `aria-invalid` (3 of 3 cells set it) and shows network failures inline where the seed cell uses a toast. (4) The ambiguous-pair warning shows a raw code to the operator. (5) The unit form overrides the shared IsActiveField hint. The stated deviations hold, except the raw code. Two request-vs-checklist points need a person: the "Đang dùng" column and whether "prefilled" is satisfied by a placeholder.

## Phase 02a re-check — v2/02a, commits 3abf77c (admin), 9a2c5f6 (warning code), 7d4ae5e (checklist)

Decisions recorded by the coordinator, so not re-reported: the shared "Trạng thái" column is kept, and the add-team unit stays empty.
Fixed and now matching the family:
- History load failure: `LoadError inline` with a retry.
- Modal failures: a 422 goes to the field it names (filtered to the modal's fields), anything else to a toast. The API sends UNIT_STINT_OVERLAP/UNIT_INACTIVE with `fields`, so they still land on a field.
- Entry unit cell: `aria-invalid` is set; only UNIT_INACTIVE/UNIT_NOT_FOUND stay inline, other failures go to the toast "Không lưu được đơn vị".
- Unit form: back to the default IsActiveField hint (9 of 9).
- ENTRY_UNIT_AMBIGUOUS: now a bare code with a `WARNING_LABELS` entry, as the other 8 codes are.

New UI in this round: per-row "Sửa"/"Xóa" with a "Thao tác" column, the same modal reused for correction (adds "Đến ngày"), and the add-player unit prefill.
- The "Thao tác" title matches 11 other tables.
- The buttons are small, as in venue-tables-section.tsx:71-85, the closest precedent: a sub-table on an edit page with "Sửa" + ConfirmActionButton "Xóa".
- `okText="Lưu"` for the edit matches 3 other modals.

### Differences

```
resources/players/player-unit-history-section.tsx against ConfirmActionButton callers (venue-tables-section,
catalog-row-actions delete, entry-columns "Rút" — the 3 opened)
  delete failure (l.30-38)  `remove()` catches its own error and toasts
                            `error.message` / "Không xóa được dòng lịch sử đơn vị". So the shared failure path in
                            confirm-action-button.tsx:83-88 never runs: no 409 IN_USE "Không xóa được vì đang được
                            dùng" dialog, and none of its fallback wording. 3 of 3 opened callers let `onConfirm`
                            throw, and the shared hook shows the failure. It also shows the success toast before the
                            refetch, where venue-tables and catalog delete refetch first. Fix: drop the try/catch
                            and write `await apiFetch(…); await stints.refetch(); message.success(…)`.

  one name for one row      The same row is called "dòng lịch sử đơn vị" (delete confirm, delete toasts, audit label
                            "Xóa dòng lịch sử đơn vị của VĐV"), "lịch sử đơn vị" (edit success "Đã sửa lịch sử đơn
                            vị", audit "Sửa lịch sử đơn vị của VĐV") and "đơn vị đã ghi" (edit modal title "Sửa đơn
                            vị đã ghi", player-unit-stint-modal). The third name appears nowhere else. Use one name,
                            e.g. title "Sửa dòng lịch sử đơn vị".

pages/event-hub/add-entry-form.tsx (prefill) against its own placeholder
  cleared field (l.104)     Once the operator clears a prefilled unit, `chosenUnit = null` is sent as "no unit"
                            (use-add-entry.ts sends `unitId: null`). The empty select still shows the placeholder
                            "Đơn vị (mặc định theo hồ sơ)", which says the opposite. The checklist line records
                            both behaviours without noticing the clash. Either make clearing go back to `undefined`
                            (the profile default, which the placeholder then describes truthfully), or give the
                            cleared state its own wording.
```

### Checklist corrections

- B, write: the row-action line says the confirm goes "through `ConfirmActionButton`". It should also say that failures are left to the shared hook, as the 3 callers do. Today the page bypasses it.
- C, add forms: the line records "null when cleared" and "the placeholder … when they differ or have none". It does not note that the same placeholder shows after an explicit clear (see above).

### Not checked

- Rendering only:
  - The close animation of the stint modal. `onClose` sets `modal` to null, so `stint` becomes undefined while the modal is still closing (history-section l.92-96). Code-wise, the title flips to "Chuyển đơn vị", "Đến ngày" disappears and the transfer hint appears during the fade. ManualTiebreakModal has the same pattern (`group` null → "Phá hòa"), so whether it is visible was not judged.
  - The 390 px layout: the history table now has 6 columns plus actions inside a 720 px Card with `scroll x`.
  - Wrapping of the add-entry row.
- Contrast: theme defaults only (danger Button, green Tag). No pairs resolved.
- Whether `defaultEntryUnit` (packages/shared) returns null for players without a unit and for differing units. I read its call, not its body.
- The client section D of the checklist (another kind).

### Cost (re-check)

Pages compared: 6 (history section, stint modal, entry unit cell, add-entry form, unit form, write-warnings as a shared piece). Files opened, whole or in part: 7 (commit diffs, confirm-action-button, catalog-row-actions, venue-tables-section, entry-table, checklist diff, the API controller and units error lines). Searches: about 12.

### Cost (total, all checks so far)

About 45 project files and 5 plan/skill files opened. About 62 searches. These are counts I kept, roughly.

**Status:** DONE_WITH_CONCERNS
**Summary:** All five earlier 02a differences are fixed and match the family, and the recorded decisions stand. The new UI has three differences. The history "Xóa" catches its own error and bypasses ConfirmActionButton's shared failure handling (3 of 3 callers do not). The edit modal title adds a third name for the history row ("đơn vị đã ghi"). In add-entry, a cleared unit sends "no unit" while the placeholder still says "mặc định theo hồ sơ".

## Phase 02a re-check 2 — v2/02a, commit 02f5c7d

### Differences

None found. All three differences from re-check 1 now match:
- **History "Xóa"** (player-unit-history-section.tsx:30-34): `remove()` no longer catches. Errors reach the shared ConfirmActionButton handling (the IN_USE dialog and the fallback text), and the order is delete → refetch → success toast, as in venue-tables-section and the catalog delete.
- **One name for the row**: "dòng lịch sử đơn vị" is now used by the modal title, the edit success toast, the delete confirm and toast, and the two audit labels (l.34-35). "Không tải được lịch sử đơn vị" is about the whole history, so a different name is right there. No "đơn vị đã ghi" is left in apps/admin/src.
- **Add-entry clear**: clearing a prefilled unit sends no `unitId` (use-add-entry.ts sends it only when a unit was picked). The API then applies the profile default, which is what the placeholder "Đơn vị (mặc định theo hồ sơ)" says.

### Not checked

- Rendering only: what the operator sees after clearing. The field is empty with the placeholder while the profile unit will still be applied, and I did not judge whether that reads clearly on screen. The browser test covers the request, not the reading.
- Everything listed as not checked in re-check 1 still stands (the modal close-animation flip, 390 px, contrast).

### Cost (re-check 2)

1 commit diff read, 1 search, 3 pages compared. Running total across all checks: about 46 project files and 5 plan/skill files opened, about 63 searches (rough counts).

**Status:** DONE
**Summary:** Commit 02f5c7d fixes all three re-check-1 differences. The delete leaves failures to the shared handling, the row has one name, and a cleared unit sends nothing so the placeholder is truthful. No differences remain in the 02a admin pages at code level.
