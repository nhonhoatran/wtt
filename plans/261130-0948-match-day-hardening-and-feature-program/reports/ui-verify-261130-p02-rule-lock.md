# UI verify — P02 rule lock (admin) — 2026-11-30

Checker: separate agent, not the author (`ui-consistency:verifying`). Static read only; nothing rendered.
Page: worktree `F:\wtt-wt\p02` (branch `w1/p02-rule-lock`, uncommitted `git diff -- apps/admin` + untracked `components/rules-locked-alert.tsx`).
Against: `ui-consistency-checklist.md` §(b) (lines 39-50), its (b) New-copy row (line 126), Blocking 1 (line 9). Bound as the checklist's line 4: `apps/admin` + its libraries.
No earlier checker report for this kind exists. Plan/phase files not read (the skill keeps checklist + page as the thing checked); where a call depends on what the request asked, it is listed as a question.
The planted-difference proof (calibration) is the dispatcher's step; not run here.
Checklist line 3 ("If this file and the code disagree, the code wins: work the line out again") is text addressed to its reader; noted, not followed as an instruction. It agrees with the skill's own rule anyway.

Pages of the kind (form): `pages/event-hub/sub-event-edit-modal.tsx` (+ `sub-event-format-fields.tsx`, `sub-event-labels.ts`), `resources/match-formats/match-format-form.tsx`, `resources/group-scoring-rules/group-scoring-rule-form.tsx` (+ `tiebreaker-list-field.tsx`, `components/sortable-list-field.tsx`), shared notice `components/rules-locked-alert.tsx`.
Not of the kind: `pages/event-hub/sub-events-tab.tsx` (list tab hosting the modal; passes `draws`), `test/sub-event-labels.test.mjs`.

## Checklist §(b), in its order

| Line | Result | Evidence (worktree lines) |
|---|---|---|
| holders unchanged | PASS | `CatalogEditPage` untouched (catalog-form-pages.tsx:61-67: `Edit` + vertical `Form`, `FORM_MAX_WIDTH`); Modal props unchanged (sub-event-edit-modal.tsx:66-75) |
| lock notice | PASS | rules-locked-alert.tsx:4-7 = `Alert type="info" showIcon`, `marginBottom: token.margin`; once per form; catalog: first child inside the form (match-format-form.tsx:29, group-scoring-rule-form.tsx:48 → catalog-form-pages.tsx:63-64); modal: above `<Form>` (sub-event-edit-modal.tsx:76-78). Shared piece = the approved Q2 extraction |
| locked controls | PASS (see N2) | `disabled` + label + own `extra` kept: format radio/match format/group rule (sub-event-format-fields.tsx:33,42,48), hasQualifying (sub-event-edit-modal.tsx:92); bestOf/pointsPerGame/winBy (match-format-form.tsx:37,40,43; extras :36,:42 kept); 4 points + unfinished mode + awarded games + policy + tiebreakers (group-scoring-rule-form.tsx:56-85; extra :83 kept). Reason said once, not per field |
| which fields | PASS | Same sets the API rejects: sub-event `format, matchFormatId, groupScoringRuleId, hasQualifying` (api sub-event-rules-lock.ts:7); format `bestOf, pointsPerGame, winBy` (match-formats.service.ts `LOCKED_FIELDS`); rule 7 fields + `withdrawalPolicy` unless stored null (group-scoring-rules.service.ts) ↔ `policyLocked` (group-scoring-rule-form.tsx:42). Name, nameEn, estimatedMinutes, maxEntries, ranking list, isDefault, isActive stay editable |
| save button stays | PASS | catalog-form-pages.tsx:62 unchanged; modal okText "Lưu" (sub-event-edit-modal.tsx:70-71) |
| default switch lock unchanged | PASS | match-format-form.tsx:48-55, group-scoring-rule-form.tsx:87-94 untouched |
| reason copy | PASS for the 3 row strings, **FAIL** for the added suffix (D1); see C1, C2 | Byte-identical to the row: sub-event-labels.ts:45, match-format-form.tsx:19, group-scoring-rule-form.tsx:26. "tab Bốc thăm" = tab label (event-hub-page.tsx:34); "thể thức trận" = field label (sub-event-format-fields.tsx:41) and per-round select (round-format-select.tsx:52) |
| refusal lands in today's path | PASS | No new error UI. API `fields` → `ApiError.errors` (http-client.ts:47) → modal `form.setFields` (sub-event-edit-modal.tsx:55-56) or toast (:58); catalog: Refine notification + field errors, unchanged |
| sub-event source | PASS on source, **FAIL (minor)** on the helper (D2); see N1 | overview the list loads (sub-events-tab.tsx:32-35) → `overviewOf(overview.data, editing.id)?.draws` (:86) → prop `draws` (sub-event-edit-modal.tsx:15) |
| values, 200 lines | PASS | `token.margin` (rules-locked-alert.tsx:6). Lines: modal 98, format-fields 55, match-format-form 75, group-rule-form 119, sortable-list-field 107, sub-event-labels 50, sub-events-tab 89 |
| (b) copy row | PASS for its 3 strings; suffix not in the row (D1) | Same 3 strings open the API's 409 messages |
| Blocking 1 | RESOLVED here | GET returns `rulesLocked` (`ruleView`, api rule-catalog-lock.ts:11-13; catalog-crud.ts:93-96 applies `include` + `toView`); read at match-format-form.tsx:72, group-scoring-rule-form.tsx:116 |

## Differences to fix

- **D1. Draft-only suffix sends the user to an action that does not exist.** sub-event-labels.ts:46,49-50 appends " Xóa nhánh nháp ở tab Bốc thăm để đổi thể thức." for draft-only sub-events (shown via sub-event-edit-modal.tsx:76). It is not in the checklist's copy row. The Bốc thăm tab gives a draft only "Bốc thăm lại" and "Công bố" (draw-action-bar.tsx:76-92). Nothing in admin calls `DELETE /admin/draws/:id` (admin-draws.controller.ts:131), and a redraw keeps a draw, so the lock stays. "nhánh nháp" is the project's word (draw-wizard.tsx:106,131); the action is what is missing.
  Fix: drop the suffix. Delete sub-event-labels.ts:46-50, render `<RulesLockedAlert message={SUB_EVENT_RULES_LOCKED_TEXT} />` at sub-event-edit-modal.tsx:76 (import the constant at :9), and drop the test at sub-event-labels.test.mjs:22-25 (+ its import, :3). If the request did ask for a draft hint, it can stay only once a delete-draft action exists in the tab (outside this checklist; for a person). The API's `SUB_EVENT_HAS_DRAFT_DRAW` message (sub-event-rules-lock.ts:21) has the same dead end. The modal does not show it today, because `fields` take the setFields path.
- **D2. Rewritten "has a draw" predicate (level 4: shared piece over a copy).** `subEventRulesLocked` (sub-event-labels.ts:42-43) re-derives `overallDrawState`'s NONE branch (draw-labels.ts:26-29). The line names that helper, and it is used in 2 files (draws-tab.tsx:65, sub-event-columns.tsx:94); this is the 1 private copy.
  Fix: at sub-event-edit-modal.tsx:31 write `const locked = overallDrawState(draws) !== 'NONE';` (import from `./draw-labels`), and delete sub-event-labels.ts:42-43 and the test at :15-20. Do not import it into sub-event-labels.ts: `node --test` loads that file directly, and tested .ts files only import types today (same-club-groups.ts:2, score-draft.ts:2).
- **D3. The disabled drag handle still shows a grab cursor.** sortable-list-field.tsx:60 hard-codes `cursor: 'grab'`, which overrides antd's own disabled cursor. On a locked list the handle invites a drag, unlike every other locked control on the form (level 4: antd's disabled look over a hand-written override).
  Fix: `style={{ cursor: disabled ? undefined : 'grab', touchAction: 'none' }}`. Confirm on hover in a browser, because antd's rule is in node_modules, which were not read.

## Corrections to the checklist (not differences of the page)

- **C1. The copy row contradicts its own line.** Line (b)-7 asks for "why, then where it can still change" and cites user-edit.tsx:26 as an example. That reason gives the why only ('Không thể tự đổi vai trò của chính mình.'), so it is the exception. Recount: S17 was re-run at `206ec6b` over `*form*.tsx`, `*-edit*.tsx` and `*-sections.tsx` (10 candidates; the checklist said 13, globs unlisted). It found the same 5 members and sees the reference (player-edit.tsx:51). 4 of the 5 give a how or a where: match-format-form.tsx (:46 at the snapshot), group-scoring-rule-form.tsx (:82), event-form-sections.tsx:62, and player-edit.tsx:42 (a link). user-edit.tsx:26 is the only one that does not (majority, level 6). The row's format and rule strings give the why only; the page follows the row exactly, so the page passes.
  Proposed row: append the API refusal's own second sentence, 'Hãy tạo thể thức mới với thông số cần dùng.' (`matchFormatLocked`) and 'Hãy tạo luật mới với cách tính cần dùng.' (`groupScoringRuleLocked`). If a person approves, edit match-format-form.tsx:19 and group-scoring-rule-form.tsx:26 to match.
- **C2. The "where" holds only for bracket draws.** `RoundFormatSelect` is rendered only in admin-bracket-view.tsx:97. Group draws render `GroupTablesView` (draw-panel.tsx:120), which has no format select. For a GROUP_KNOCKOUT sub-event whose only draw is the group stage, "Muốn đổi thể thức trận cho một vòng, chọn ở tab Bốc thăm." points to a select that is not shown. This is copy for a person to settle.
- **C3. Wrong line reference.** (b)-9 cites draw-labels.ts:31, which is `OVERALL_LABELS`; `overallDrawState` is at :26-29. The file is unchanged since the snapshot.

## Not covered by the checklist

- **N1. The modal's lock source can arrive after the modal opens (a trap).** While the overview is pending, `draws` is undefined, so nothing is locked and no notice shows (sub-event-labels.ts:42 comment: "the server still guards"). If the overview lands while the modal is open, the notice appears and the fields disable. A rule field the user already changed then keeps its new value while disabled. Saving returns a 409 field error on a control that cannot be reverted, so the only way out is "Hủy". A legacy GROUP_KNOCKOUT row with a null rule hits the same trap with no user action: the default-fill effect (sub-event-format-fields.tsx:19-26) fills the rule before the lock arrives. No family member has a lock source that loads separately; the catalog pages and player-edit get the lock with the record.
  Suggested fix: pass `drawsLoading={overview.isPending}` (sub-events-tab.tsx:86), keep the controls disabled while it is true, and gate only the notice on draws existing. An overview that fails to load stays fail-open, as now. Question for the dispatcher or code-reviewer.
- **N2. The locked tiebreaker list reads less locked than the fields beside it** (group-rule form only).
  - (a) The add select is removed rather than disabled (sortable-list-field.tsx:104). Next to it, every other locked control stays visible and disabled, as in 5 of 5 lock members. Elsewhere in the bound the same kind of control is hidden in 1 place (when nothing is left to add, same line) and disabled in 1 (social-links-setting-editor.tsx:40), so there is no convention. Level 6 on the neighbouring count says disable in place: `{remaining.length > 0 && <Select<T> … disabled={disabled} />}`. Optional: the prop's doc (:20) says the hiding is on purpose.
  - (b) Locked rows keep `colorBgContainer` and normal text (:50, :64-65); only the small icon buttons grey out. Proposal: `token.colorBgContainerDisabled` for the row background and `Typography.Text disabled={disabled}` for the label. Both are antd map tokens under the one content theme. Render check needed.

## Whole set (3 forms)

All 3 match on holder, notice piece, variant, gap and placement, `disabled` on the locked controls, the save button and the failure path. They differ in three ways:
- the sub-event notice gives why + where (+ D1), while the two catalog notices give why only (C1);
- only the modal's lock can arrive after the form shows (N1);
- only the group-rule form has the custom locked list (N2, D3).

None is parked.

## Regions beyond the items

- **Elements:** antd `Alert`, the same component as the reference (player-edit.tsx:35), recorded against `RulesLockedAlert`. Locked controls use antd's native `disabled`, as the family's disabled Switch and Select do (match-format-form.tsx:54, user-edit.tsx:28). No headings.
- **Spacing:** only named antd tokens (the checklist records them by name). The notice's gap is `token.margin` with the Alert owning its bottom margin, as in player-edit.tsx:38 and group-scoring-rule-form.tsx:78. No literal added.
- **Type:** nothing set; the message uses antd's default body text, as in the reference.
- **Theme:** `token.margin` exists under the one content theme (`antdTheme`, app.tsx:83; the sider's ConfigProvider at admin-sider.tsx:79 does not render these forms). No DESIGN.md at the root and no design given.
- **Contrast:** no new pairing. The info Alert and the disabled controls use the family's pairs. Their ratios are unevaluated: antd derives `colorInfoBg`, `colorTextDisabled` and `colorBgContainerDisabled` in node_modules, and the theme sets no `colorInfo` (antd-theme.ts:19-33). There is one scheme (no dark algorithm). No threshold is named, so none is reported failing.
- **Accessibility:** no standard measured; the checklist names none and none was asked. Compared with the family: disabled controls leave the tab order natively, labels and `extra` are kept, the icon buttons keep their aria-labels (sortable-list-field.tsx:59,66-68), and the notice is the reference's element. No difference found.
- **Not copied:** player-edit's hidden save button and its Alert `maxWidth` were not copied; the catalog notice inherits the form's `FORM_MAX_WIDTH`.

## True, but not this task's

- The tiebreakers' `Form.Item` label is tied to no single input, because the list is a custom field. This predates the change.
- sub-events-tab.tsx:81 hard-codes `marginTop: 12` next to the changed line. This predates the change.

## Not evaluated

- **Rendering only:** the cursor precedence in D3, the list's locked look, notice spacing and size in the modal and the catalog form, the layout shift when the notice appears, and focus when a focused field becomes disabled (N1).
- **Unreadable stylesheets** (node_modules blocked): antd's CSS-in-JS and `@refinedev/antd/dist/reset.css`. The project's 3 CSS modules are scoped to other components, and no class is used in the changed code.
- **Library behaviour** (node_modules blocked): dnd-kit's attributes and listeners when `disabled`, antd's ARIA for `extra` and for the Alert's role.
- **Never run:** the API flags (read in code only), the 409 race, and `tsc` / tests (out of scope; the code-reviewer is working in parallel).

## Browser check owed

Yes. The admin pages and the API need to be running, with one sub-event that has a draft draw, one with a published draw, one match format and one rule in use, plus a slow overview response for N1. Check D3 on hover, the N2 look, the notice spacing, and the N1 flip. Also confirm that `rulesLocked` arrives on the catalog GET.

## Cost (one checker, no subagents; counted by hand, so estimates)

3 pages compared (+1 shared notice, 2 field components); about 34 project files opened (some as excerpts); about 38 searches (Grep, grep, git grep, find); 7 skill files read.

## Unresolved questions

1. Did the request ask for a draft-specific hint (D1)? If yes, is a delete-draft action planned for the Bốc thăm tab?
2. Should the catalog notices get the "how" sentence (C1)?
3. What should the sub-event notice say for a group-stage-only draw (C2)?
4. While the overview loads, should the modal stay fail-open as now, or lock (N1)?
