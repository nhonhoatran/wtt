# Phase 33a — Admin: "Đồng đội" kind, team format field, team entries and roster (Group Z)

**Status: completed** (e144604) · **Schema migration: no**

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-33a-admin-team-kind-format-entries-and-roster.md`
Blocked by: 31b (routes). Parallel with: 32b, 34b (file-disjoint). Run ui-consistency (implementing → verifying) against `ui-consistency-checklist-w7.md` (A), (B), (C), (D), (I).

## Related Code Files
- **Create:** `apps/admin/src/pages/event-hub/{add-team-entry-form.tsx, team-roster-modal.tsx, team-roster-rows.tsx, use-team-roster.ts}`; `apps/admin/test/team-entry-labels.test.mjs`; `apps/admin/test/browser/team-entries.browser.mjs` (+ `.fixture.tsx`, `.html` if the harness needs them)
- **Modify:**
  - kinds: `apps/admin/src/resources/disciplines/{discipline-form.tsx (:11,:17,:43-45), discipline-list.tsx (:34,:48)}`; `apps/admin/src/pages/ranking/ranking-labels.ts` (own `RANKING_KIND_OPTIONS/LABELS`, SINGLES/DOUBLES) + `pages/ranking/{ranking-rules-toolbar.tsx, ranking-validity-card.tsx}`, `resources/ranking-lists/{ranking-list-form.tsx, ranking-list-list.tsx}` (switch to the ranking maps)
  - sub-events: `apps/admin/src/pages/event-hub/{sub-event-labels.ts (:19, :38 notes, :52 `entryUnit` → `ENTRY_UNIT_LABELS`, + `ENTRY_NAME_TITLES`), sub-event-format-fields.tsx (team format Select), sub-event-edit-modal.tsx (:49 reset list, :108-112 hide ranking for TEAM, :116 fee text, :119 hide qualifying for TEAM), bulk-sub-event-modal.tsx (155: hide ranking for TEAM; no other logic), sub-event-columns.tsx (:90)}`
  - entries: `apps/admin/src/pages/event-hub/{entries-tab.tsx (:87-100 TEAM → AddTeamEntryForm), entry-labels.ts (:11,:35 `'TEAM'` + `team`), entry-columns.tsx (:37-66 team cell + club, "Thành viên" action), entry-table.tsx (:83 unit; points column hidden for TEAM)}`
  - `apps/admin/src/resources/audit-logs/audit-log-labels.ts` (W7 actions)
  - `apps/admin/test/sub-event-labels.test.mjs`
- **Delete:** none
- **Must not touch:** `pages/results/**`, `group-standings-columns.tsx`, `group-card.tsx`, `best-placed-card.tsx`, `match-sheets-print-page.tsx` (33b); API, packages, client; `docs/**`.

## Context Links
- Decisions Q2 A (BTC-only teams, roster from profiles, captain optional), Q6 A (no ranking), Q8 A (checklist defaults + deviations): `reports/planner-261203-w7-detailing.md`.
- Checklist W7: (A) kind copy + separate ranking kind options; (B) unit/title maps; (C) "Thể thức đồng đội" after "Thể thức trận"; (D) add panel, table cell, "Thành viên" modal, rows like `registration-questions-field`, `PlayerLookupSelect` with `gender`/`excludeIds`/`onCreateNew`, disabled remove + Tooltip; (I) audit labels.
- Contracts copied (31a/31b): routes `POST /admin/sub-events/:subEventId/team-entries` `{name,nameEn?,club?}`, `PATCH /admin/entries/:entryId/team`, `POST /admin/entries/:entryId/team-members` `{playerId, overrideReason?}` → `{data: TeamView, warnings?}`, `DELETE /admin/entries/:entryId/team-members/:playerId`, `PUT /admin/entries/:entryId/team-captain` `{playerId|null}`; `TeamView {id,slug,name,nameEn,club,captainPlayerId,members: TeamMemberView[]}`, `TeamMemberView {playerId,fullName,code,birthYear,gender,club,isCaptain,hasPlayed}`; `EntryRecord.competitor.type 'TEAM'`, `EntryRecord.team: TeamView | null`; `TEAM_TIE_FORMATS` (labels, `short`, `minPlayers`, `maxPlayers`); errors `TEAM_FULL`, `TEAM_MEMBER_TAKEN`, `TEAM_MEMBER_NOT_ELIGIBLE` (issues + `canOverride`), `TEAM_MEMBER_HAS_PLAYED`, `TEAM_FORMAT_REQUIRED`; audit `team.update|team.member.add|team.member.remove|team.captain.set|match.lineup.save|match.rubber.save|match.rubber.confirm`.

## Overview
Priority P1. Effort ~1.5 d. BTC creates "Đồng đội" disciplines, picks a tie format per sub-event, adds teams and fills rosters from the entries tab.

## Requirements (copy exact; vi only)
- (A) `COMPETITOR_KIND_LABELS` `TEAM: 'Đồng đội'`; label "Đơn, đôi hay đồng đội"; required "Chọn đơn, đôi hoặc đồng đội"; list column/filter "Đơn / đôi / đồng đội". Ranking screens use `RANKING_KIND_OPTIONS` (no "Đồng đội").
- (B) `ENTRY_UNIT_LABELS = { SINGLES: 'VĐV', DOUBLES: 'cặp', TEAM: 'đội' }`, `ENTRY_NAME_TITLES = { SINGLES: 'VĐV', DOUBLES: 'Cặp', TEAM: 'Đội' }` exported from `sub-event-labels.ts` (33b reads them).
- (C) `Form.Item name="teamFormat" label="Thể thức đồng đội"` shown only for TEAM, `Select` options `TEAM_TIE_FORMATS` (label = preset label), `rules required "Chọn thể thức đồng đội"`, `disabled={readOnly}`, in the reset list; "Thể thức trận" `extra="Áp dụng cho từng trận trong trận đồng đội."` for TEAM; TEAM hides the ranking field and "Có vòng loại"; fee extra appends "mỗi đội với nội dung đồng đội"; `subEventFormatNotes` adds the preset `short`.
- (D) add panel title "Thêm đội vào {code}"; form: `Input aria-label="Tên đội" autoFocus maxLength={120}`, optional `Input` "CLB", primary "Thêm đội" `PlusOutlined` disabled until a name; success opens the roster modal of the new entry.
- table: name title from `ENTRY_NAME_TITLES`; cell = team name + secondary `{n} VĐV · Đội trưởng {name}` (omit captain part when none); CLB = team club; "Điểm xếp hạng" hidden for TEAM; row action `Button size="small"` "Thành viên" for `canUpdate`.
- roster modal: `Modal title="Thành viên · {team}" destroyOnHidden footer={<Button>Đóng</Button>}`; header line "Cần {min}–{max} VĐV theo thể thức." (secondary); rows `{n}.` + name + code · birth year + `Tag` "Đội trưởng" or link "Đặt làm đội trưởng" + danger `CloseOutlined` text button `aria-label="Bỏ khỏi đội: {name}"` (disabled + `Tooltip` "Đã thi đấu trong trận đồng đội, không bỏ được" when `hasPlayed`); add row `PlayerLookupSelect` with `gender={genderForRule(...)}`, `excludeIds` = members, `onCreateNew` + gender radio as add-entry-form:52-62/99-112; at max: secondary "Đã đủ {max} VĐV"; refusals via `AddEntryFeedbackText` (override reason when `canOverride`); each write `message.success` ("Đã thêm vào đội" / "Đã bỏ khỏi đội" / "Đã đặt đội trưởng") or `message.error(error.message)`; invalidate the entries query.
- (I) `AUDIT_ACTION_LABELS`: "Sửa thông tin đội", "Thêm VĐV vào đội", "Bỏ VĐV khỏi đội", "Đổi đội trưởng", "Lưu thứ tự thi đấu", "Lưu tỷ số trận con", "Chốt trận con".
- Online registration/import panels: nothing to add (API refuses TEAM; import panel shows the API message).

## Implementation Steps
1. Ranking kind maps first (no TEAM leak), then discipline TEAM label.
2. Unit/title maps; sub-event field + hides.
3. Add-team form, roster modal + rows + hook; table cell/action.
4. Audit labels; unit + browser tests; ui-consistency verifying.

## Tests (F = must fail on HEAD)
- **F** `team-entry-labels.test.mjs`: `ENTRY_UNIT_LABELS`/`ENTRY_NAME_TITLES` complete for 3 kinds; ranking options have exactly SINGLES/DOUBLES.
- **F** `sub-event-labels.test.mjs`: notes include the preset short name.
- **F** `team-entries.browser.mjs` (routes mocked): discipline form offers "Đồng đội"; ranking list form does not; TEAM sub-event shows "Thể thức đồng đội", hides ranking + qualifying; add team → modal "Thành viên · {team}" opens; add member sends the POST body; 409 `TEAM_FULL` message shown; captain link sends PUT; played member's remove disabled with tooltip; table shows "{n} VĐV · Đội trưởng …"; RESULTS_OPERATOR sees no "Thành viên" button.
- Regression: `pnpm --filter @kamito/admin test`; browser `knockout-formats`, `online-registrations`, `discipline-colors`.

## Checks
```bash
cd /f/wtt
pnpm --filter @kamito/admin typecheck && pnpm --filter @kamito/admin lint && pnpm --filter @kamito/admin test
node --test --test-concurrency=1 apps/admin/test/browser/team-entries.browser.mjs apps/admin/test/browser/knockout-formats.browser.mjs apps/admin/test/browser/online-registrations.browser.mjs apps/admin/test/browser/discipline-colors.browser.mjs
```
Browser specs mock routes (no DB). If one needs the real API, source `PHASE_TEST_ENV`, print the DB target, refuse non-`_test`.

## Todo List
- [ ] F tests red on HEAD · [x] ranking kind maps · [x] TEAM kind copy · [x] unit/title maps · [x] team format field · [x] add team · [x] roster modal · [x] table · [x] audit labels · [ ] ui verifying

## Success Criteria
- From the hub alone BTC sets up a 4-team event (format, teams, rosters, captains) in a few minutes; no "Đồng đội" option appears in ranking screens; no team row prints "VĐV".

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| entry-columns/entry-table pass 200 lines | M×L | team cell + rows in their own files |
| TEAM label leaks into ranking via the shared options | M×M | step 1 + F test |

## Security Considerations
- UI hides by `useCan`; the API is the authority. Player lookup shows no phone/email.

## Next Steps
- AA: 33b (tie drawer) reads `ENTRY_NAME_TITLES`.

## Unresolved questions
- Q2 C: two `InputNumber` fields "Số VĐV tối thiểu/tối đa mỗi đội" (checklist (C) [scope]).
- Q8 B: checklist alternatives (drawer at shared width / expandable row for the roster).

## PM sync — 2026-12-09

PM backfill: implementation is on main; mapped to completed phase commit in plan.md and W7: `reports/tester-261204-w7-regression-gate.md`. Only checklist items with code/gate evidence are checked. Historical F-red claims without explicit retained proof, full UI-checklist sign-off and coverage-specific requirements remain open. Tests in these historical gates are not represented as a new run on today's changes.
