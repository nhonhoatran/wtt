# Code review: P33a admin team kind, team format, team entries and roster (worktree F:/wtt-wt/p33a, branch w7/p33a, uncommitted on 308ad97)

## Verdict
Approve after the fix round. Nothing is critical. The UI matches the real 31b routes, DTOs and error shapes. Singles and doubles paths are unchanged in behaviour.
- The Important items are:
  - the toolbar label (a lead decision, located below);
  - three test-realism and test-coverage gaps: the bulk TEAM path, the ADMIN override, and mock shapes that differ from the API;
  - a partial stale-roster resync.
- Checks run in the worktree:
  - `tsc --noEmit`: exit 0.
  - `eslint src`: clean.
  - `pnpm test` (with Git `usr\bin` on PATH): 233/233.
  - `team-entries.browser.mjs` with NODE_ENV=test: 6/6.
  - Regression browser specs `knockout-formats`, `online-registrations`, `discipline-colors`, `ranking-date-context` and `registration-questions`: 29/29.
  - No database was touched.
  - Console noise: React warns "Received `false` for a non-boolean attribute `replace`". This comes from library code; no `replace=` exists in `apps/admin/src`.
- Every changed file is under 200 lines. The largest are bulk-sub-event-modal.tsx (165), entries-tab.tsx (163) and the browser spec (160).
- No invisible or odd whitespace characters were found. I scanned for U+00A0, U+2000–U+200F, U+2028–U+202F, U+2060–U+2064, U+FEFF and U+00AD.
- p32b and p34b have no admin changes, so a merge will not conflict.

## Critical
None.

## Important

**I1: The toolbar still says "Thêm VĐV" on a TEAM sub-event (lead decision: "Thêm đội").**
- Where: `apps/admin/src/pages/event-hub/entries-toolbar.tsx:32` hard-codes the label. The props are built at `entries-tab.tsx:148-156`.
- Fix: add an `addLabel: string` prop to `EntriesToolbar`. Pass `isTeam(selected) ? 'Thêm đội' : 'Thêm VĐV'` from entries-tab. Singles and doubles keep "Thêm VĐV".
- Update `team-entries.browser.mjs:104` to click `'Thêm đội'`. Note that the panel's submit button is also named "Thêm đội". Scope that click to the toolbar, or use `exact: true` and `.first()`, so the locator does not match two elements.

**I2: The bulk modal's TEAM path has no test, and the required tie format is not checked on the client.**
- Logic (correct):
  - `bulk-sub-event-modal.tsx:62-63,88-89,147,151-157`: a TEAM-only selection sends `defaults.teamFormat` and omits `rankingListId`.
  - A mixed selection disables OK and shows the explanation.
  - This matches `assertTeamRules(..., 'defaults.')` in `apps/api/src/modules/sub-events/sub-event-team-rules.ts:19-29`.
- Gap 1: no spec covers any of this.
- Gap 2: `submit` reads `form.getFieldsValue()` (`:76`) without validating, so the `required` rule on "Thể thức đồng đội" never fires.
  - Repro: pick only a TEAM discipline, leave the tie format empty, click "Tạo 1 nội dung".
  - The request goes out with `teamFormat: undefined`. The API returns 422 `TEAM_FORMAT_REQUIRED`, which shows only in the problems list, and the field is not marked red.
- Fix:
  - Start `submit` with `const defaults = await form.validateFields().catch(() => null); if (!defaults) return;`.
  - Add a `?case=bulk` fixture to `team-entries.fixture.tsx` that mocks `/admin/catalog/disciplines` with one TEAM row and one SINGLES row. Assert that:
    - TEAM-only shows "Thể thức đồng đội", hides "Bảng xếp hạng", and the POST body has `defaults.teamFormat` and no `defaults.rankingListId`;
    - TEAM + SINGLES shows the "Nội dung đồng đội cần tạo riêng…" text and a disabled OK button.

**I3: The ADMIN override on a roster add is untested, and this is the one place where the API shape differs from entries.**
- The real refusal comes from `team-roster.service.ts:64-66`: `422 {code:'TEAM_MEMBER_NOT_ELIGIBLE', issues: issueSummary(issues)}`. `issueSummary` (`entry-creation.service.ts:25`) strips `overridable`, so every issue has `overridable` undefined.
- `refusalFeedback` (`use-team-roster.ts:10-18`) handles this correctly with `!== false`. The override then re-POSTs `{playerId, overrideReason}` (`:72`).
- A refactor back to `issue.overridable` (as in `use-add-entry.ts:37`) would silently hide "Vẫn thêm (cần lý do)", and no test would catch it.
- Fix: add a browser case for an ADMIN on a MEN sub-event. Mock the first POST with exactly `{error:{code:'TEAM_MEMBER_NOT_ELIGIBLE', message:'…', issues:[{code:'GENDER', message:'…', playerId:'p9'}]}}`, with no `overridable` key. Then:
  - assert the danger text and "Vẫn thêm (cần lý do)";
  - type a reason and click "Thêm với lý do";
  - assert the second write body is `{playerId:'p9', overrideReason:'…'}`.
- Optionally, add a RESULTS_OPERATOR-free case: a role without `tournaments.manage` sees no override link.

**I4: The mocked payloads in `team-entries.browser.mjs` differ from the real API.**
1. **`competitor.players` is `[]` (`:10`).** The real team entry fills `players` with the roster (`apps/api/src/modules/entries/entry-view.ts:25` → `teamPlayers`). Today only `entry.team` is read, so nothing breaks, but the spec would not notice a regression that renders `players` for team rows, such as the old `playersCell`.
   - Fix: build `players` from `members`, mapping `{id: playerId, code, fullName, gender, birthYear, club}`.
2. **The captain PUT mock (`:49`) flips `isCaptain` but leaves `team.captainPlayerId` stale.** The real `toTeamView` derives both from one column (`team-view.ts:41,44`).
   - Fix: also set `team.captainPlayerId = body.playerId`.
3. **The POST mocks answer 200 for `team-members` (`:50`).** Nest returns 201 for POST, and the team-entries mock already uses 201. This has no client impact.
   - Fix: return 201 for POST, for realism.
4. **The removal mock does not clear `captainPlayerId` when the captain is removed.** The real service does (`team-roster.service.ts:89-90`). The spec removes the captain "Nguyễn Văn An" at `:147`, and the response still says `captainPlayerId: '1'`.
   - Fix: clear the captain in the DELETE branch.

**I5: Stale roster state is resynced only for `TEAM_MEMBER_NOT_FOUND`.**
- Where: `use-team-roster.ts:56-64`. The dialog holds a local snapshot (`:26`) and never re-reads it.
- These refusals leave it stale:
  - `TEAM_MEMBER_HAS_PLAYED` (409). The member played after the dialog opened. The remove button stays enabled, and each click fails again.
  - Captain set on a member someone else removed: the API answers 422 `VALIDATION_FAILED`, field `playerId`, "Đội trưởng phải là thành viên của đội" (`team-roster.service.ts:98-99`), not NOT_FOUND. The stale row stays.
  - `TEAM_FULL` or `TEAM_MEMBER_TAKEN` from a concurrent add. The local count is low, so "Đã đủ" never appears.
- Fix (small):
  - In `run`, on `TEAM_MEMBER_HAS_PLAYED`, patch that member to `hasPlayed: true`.
  - On `VALIDATION_FAILED` with `error.errors?.playerId`, drop the row as for NOT_FOUND.
  - In `run` and in `addMember`'s catch, call `onChanged()` for any `ApiError` with status 409, 404 or 422, so the table behind the dialog is fresh when it closes.

## Minor
- **M1** `team-roster-modal.tsx:58-62` / `use-team-roster.ts:44`: `addMember` has no `saving` guard. A double Enter in the lookup sends two POSTs. The second returns 409 `TEAM_MEMBER_TAKEN` "… đã là thành viên của đội" and shows it as an error, although the add succeeded. Fix: `if (saving) return false;` at the top of `addMember`.
- **M2** `team-roster-modal.tsx:30-37`: on close, `entry` becomes null at once, so the title reads "Thành viên · " and the body is empty during the fade-out. Keep the last entry until `afterClose`, or render the body from a ref.
- **M3** Accessibility:
  - The row button "Thành viên" (`entry-columns.tsx:140`) has the same accessible name on every row. Add `aria-label={`Thành viên: ${entry.competitor.displayName}`}`, keeping the visible text first.
  - When the last allowed member is added, the lookup unmounts (`team-roster-modal.tsx:82-83`) and focus falls to the dialog root. Move focus to the "Đóng" button.
- **M4** DRY: `RankingKind` (`ranking-labels.ts:6`) duplicates `CompetitorKind` in `ranking-rules-state.ts:3` and the inline `'SINGLES' | 'DOUBLES'` in `ranking-list-form.tsx:12`. Alias one to the other.
- **M5** In bulk, `rankingTargets` for a TEAM-only pick still drive `SubEventRankingField`'s autofill, which can leave a stale `rankingListId` in the form store. The `!team` gate keeps it out of the request, so this is harmless. Note it if the gate is ever removed.
- **M6** The spec's test list asks for "409 `TEAM_FULL` message shown". It is shown through `AddEntryFeedbackText` (role=alert), not `message.error`. This follows checklist (D) ("refusals via AddEntryFeedbackText"), so it is fine. I note it only because the phase text says `message.error(error.message)` for "each write".

## Verified
- **API contract:**
  - The routes and bodies match `admin-teams.controller.ts`:
    - POST `/admin/sub-events/:id/team-entries` `{name, club|null}`;
    - POST `/admin/entries/:id/team-members` `{playerId, overrideReason?}`;
    - DELETE `/admin/entries/:id/team-members/:playerId`;
    - PUT `/admin/entries/:id/team-captain` `{playerId}`.
  - The responses `{data: EntryView|TeamView, warnings?}` go through `showWarnings`.
  - `EntryRecord.team: TeamView | null` and `competitor.type 'TEAM'` match `entry-view.ts`. `teamFormat` reaches the list because `SUB_EVENT_INCLUDE` is an `include`, so all scalars are returned.
- **Error codes:**
  - `TEAM_FULL`, `TEAM_MEMBER_TAKEN`, `TEAM_FORMAT_REQUIRED` and `VALIDATION_FAILED` (playerId, re-keyed in 31b M1) are shown under the lookup.
  - `ENTRY_INELIGIBLE`/`CAPACITY` on team create is shown as not overridable. This is correct: `createTeamEntryBody` takes no override.
  - `TEAM_MEMBER_HAS_PLAYED` and `TEAM_MEMBER_NOT_FOUND` go to `message.error`; NOT_FOUND also drops the row.
  - An override from a non-ADMIN would get 403 `OVERRIDE_FORBIDDEN`. The UI offers the override only with `tournaments.manage`, which only ADMIN has.
- **After each write:**
  - Each roster write replaces the local team with the response and calls `refreshEntries`, which invalidates the Refine list and refetches the counts.
  - Adding a team refreshes the list and opens the roster dialog with the POST's entry, which carries `team`.
  - `RosterBody` is keyed by entry id, so it starts fresh for each team.
- **Permissions:**
  - "Thành viên" is in the `canUpdate` actions column, and the add panel is behind `canCreate`.
  - RESULTS_OPERATOR has `tournaments: READ_ONLY` in `packages/shared/src/permissions.ts:41-42`. It sees the roster line and no button (tested). The API guard is `tournaments.update` on all five routes.
- **Singles and doubles do not regress:**
  - The entries tab still renders `AddEntryForm` for non-TEAM sub-events.
  - The `createLookupPlayer` extraction behaves exactly as before.
  - The players and CLB cells are the old markup, moved into `playersCell`.
  - The points column is still added for non-TEAM.
  - The edit modal still shows the ranking field and qualifying for non-TEAM.
  - The fee text for non-TEAM is unchanged (unit-tested).
  - Ranking screens use `RANKING_KIND_OPTIONS`/`LABELS`, with exactly SINGLES and DOUBLES (unit-tested, and the ranking-list form shows 2 radios in the browser test).
  - The entries search API also matches the team club and members, so the placeholder holds.
- **Sub-event form:**
  - "Thể thức đồng đội" sits after "Thể thức trận", is required, is disabled when read-only, and is in the lock reset list.
  - For TEAM, the match-format `extra` is shown, the ranking field and qualifying are hidden, and `hasQualifying` is absent from the PATCH body (tested). `rankingListId: null` is accepted by `assertTeamRules`.
  - The notes show the preset's `short` (unit-tested).
- **Exports for 33b:** `ENTRY_UNIT_LABELS` and `ENTRY_NAME_TITLES` are exported from `sub-event-labels.ts` and are complete for the 3 kinds (unit-tested). The module stays JSX-free; its `.ts` import of `discipline-labels.ts` follows the existing `draw-summary-text.ts` precedent, so node tests can load it.
- **Audit labels:** the 7 W7 actions are in `AUDIT_ACTION_LABELS` with the spec copy, plus the entity `Team: 'Đội'`.
- **Accessibility:**
  - Inputs and the lookup have `aria-label`s.
  - The remove button reads "Bỏ khỏi đội: {name}", and the captain link reads "Đặt làm đội trưởng: {name}", which keeps the visible text in the name.
  - Refusals use role=alert.
  - The disabled remove button's reason is in a hover-only Tooltip, which was accepted (6 existing sites).

## Unresolved
- **Read-only roles** (RESULTS_OPERATOR, CHIEF_REFEREE) see only "{n} VĐV · Đội trưởng …" and cannot list member names anywhere in the admin hub. Should the members be readable, for example as a read-only dialog or an expandable row? This affects match-day operators.
- **Missing UI for existing routes:**
  - There is no rename UI for `PATCH /admin/entries/:id/team`. A typo in a team name can only be fixed by withdrawing and re-adding the team, and the withdrawn row stays in the list.
  - There is no "bỏ đội trưởng" (`PUT {playerId:null}`).
  - Neither is in the 33a spec; both are small. Lead: should they go in W7 or W8?
- **"Số VĐV/cặp" column title:** deferred to W8 per the lead.

**Status:** DONE_WITH_CONCERNS
**Summary:** 33a is correct against the 31b API (routes, DTOs, error codes, override and permissions) and does not regress singles or doubles. Typecheck, lint, 233 unit tests, the 6 team-entries browser tests and 29 regression browser tests pass. Five Important items are left: the "Thêm đội" toolbar label, the untested bulk TEAM path with no client-side check that the tie format is set, the untested ADMIN override with the real issue shape, mocks that differ from the API, and a partial resync of the stale roster.
**Concerns/Blockers:** No blockers. The two scope questions in Unresolved need a lead decision: read-only roster visibility, and rename / clear captain.

## Lead follow-up (fix rounds)
- **Fixed:**
  - I1–I5;
  - the minors: double-POST guard, title kept on close, accessible names, RankingKind alias.
- **Lead scope (--auto):**
  - a read-only roster dialog for users without update rights;
  - a "Đổi tên đội" rename in the dialog;
  - the TEAM toolbar label reads "Thêm đội";
  - member names stay plain text.
- **UI check of the new parts:** reports/ui-verify-261203-p33a-roster-additions.md. All 6 differences are fixed:
  - an empty-roster line;
  - no icon on the rename link;
  - an inline rename error;
  - "Lưu" disabled when nothing changed;
  - a placeholder on the name field;
  - a flex name field.
- **Results:** admin unit 233/233, browser 39/39.
- **W8:**
  - the "Số VĐV/cặp" title;
  - the doubles "Thêm VĐV" vs "Thêm cặp" mismatch (pre-existing);
  - Esc while renaming;
  - the "Đã đủ" line;
  - clearing the captain;
  - focus when the team becomes full;
  - the entries-tab roster line (34b).
