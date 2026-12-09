# Phase 30e — Admin: umpire score entry, match umpire field, amended line, desk filter (Group W)

**Status: completed** (21814a5) · **Schema migration: no**

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-30e-admin-umpire-score-entry-and-match-umpire-field.md`
Blocked by: 30b, 30c (V). Parallel with: 30d, 30f (file-disjoint). Run ui-consistency (implementing → verifying) against `ui-consistency-checklist-w6.md`.

## Related Code Files
- **Create:** `apps/admin/src/pages/results/match-umpire-field.tsx`; `apps/admin/test/browser/umpire-score-entry.browser.mjs`
- **Modify:** `apps/admin/src/pages/results/{match-drawer-header.tsx, match-when-text.ts, match-drawer-body.tsx, match-official-result.tsx, match-conflict-text.ts, match-abandon-modal.tsx, reopen-preview-modal.tsx, match-start-button.tsx, results-workspace.tsx, results-filters.tsx, results-filters-phone.tsx, use-results-list.ts}`; `apps/admin/test/match-conflict-text.test.mjs`
- **Delete:** none
- **Must not touch:** `match-types.ts`, `use-official-options.ts` (30a, read-only), `pages/event-hub/**`, `layout/**`, `resources/**` (30d), `phone-score-entry-support.mjs` (read-only helper), API, packages, client, `docs/**`.

## Context Links
- Checklist W6: Blocking 1 (`canEnter` per row), 5 (umpire landing — `homeKind` in 30a; `nextOnTable` scoped by the API in 30b), (C) drawer field, (E) results list, (F) what the umpire can and cannot do.
- Drawer: `match-drawer-body.tsx` 182 lines, `canEnter = !official && detail.ready` (:50), inputs/confirm gated by `useCan` (:40-43), official block (:110-117); header `match-drawer-header.tsx` (18 lines) with `matchInfoLine` (`match-when-text.ts:19-25`); abandon types `match-abandon-modal.tsx:10,26`; force button shown on `canReopen` (`reopen-preview-modal.tsx:71,99`) → a chief referee (reopen, no force) would see a button the API refuses (30c `FORCE_REOPEN_ADMIN_ONLY`).
- Who/when: `officialByLine` (`match-conflict-text.ts:24-26`), `MatchOfficialResult` (22 lines).
- List: empty text `results-workspace.tsx:89`, `nextOnTable` after confirm (:66-76), filters `results-filters.tsx:23-48`, phone chip count `results-filters-phone.tsx`, params `use-results-list.ts:53-60`. `MatchStartButton` (`match-start-button.tsx:14`) is also used on the board card.
- Contracts copied: `MatchListItem.umpire: {id,name,source:'MATCH'|'TABLE'}|null`, `.canEnter: boolean`, `MatchDetail.amendedAt`, `.amendedBy: {name}|null` (30a types, 30b data); `PUT /admin/matches/:id/umpire` `{userId|null}` → `{data: detail}`, 409 `MATCH_STATE_INVALID` on OFFICIAL; list `filter[umpireId]`; `resultTypesFor(role)`, `canForceReopen(role)`, `matchScopeOf(role)` (30a); 403 `MATCH_NOT_ASSIGNED` / `RESULT_TYPE_NOT_ALLOWED` (30c); `useOfficialOptions()`.

## Overview
Priority P1. Effort ~1.5 d. The umpire works from the existing /results page (phone-ready since P22) with only their matches; the drawer shows and (for assigners) changes the match's umpire, says who amended, and never offers what the API refuses.

## Key Insights
- Role-only `useCan` cannot say "own match"; the API's `canEnter` does (Blocking 1). Drawer: `canEnter = !official && detail.ready && detail.canEnter`.
- The field shows the effective umpire; the Select value is the per-match choice only (source MATCH), and its placeholder names the table's umpire, so clearing reads as "back to the table".

## Requirements (copy exact)
- (C) header info line: `matchInfoLine` appends "· Trọng tài {name}" when `umpire`; nothing when null.
- (C) `match-umpire-field.tsx` rendered by the header under the title row, only for `useCan(officials, update)` and while not OFFICIAL: `Select aria-label="Trọng tài" allowClear showSearch optionFilterProp="label"`, value = `umpire.source === 'MATCH' ? umpire.id : undefined`, placeholder = table umpire present ? `Theo bàn: {name}` : "Chưa phân trọng tài". Change → PUT; `message.success('Đã phân trọng tài')` / `message.error(error.message)`; refresh the detail query. OFFICIAL → field hidden (the info line keeps the name).
- (F) not own match (`detail.canEnter === false` while playable): inputs disabled, start hidden, confirm hidden, plus `Alert type="info" showIcon` at the top: "Trận này do {name} làm trọng tài; bạn chỉ xem được." (no umpire → "Trận này chưa được phân cho bạn; bạn chỉ xem được."). Only for `matchScopeOf(role) === 'assigned'`; desk roles never see it.
- (F) abandon modal options = `resultTypesFor(role)` minus NORMAL; default the first (RETIRED for the umpire).
- Reopen modal: force button and its sentence use `canForceReopen(role)` instead of `canReopen` (:71, :99); non-ADMIN sees "Cần quản trị viên cưỡng chế mở lại để xóa các kết quả này."
- Official block: `amendedByLine(detail)` → "Sửa lúc {HH:mm} bởi {name}" under "Chốt lúc … bởi …" when `amendedAt` (Q6 A).
- `MatchStartButton` hidden when `row.canEnter === false`.
- (E) umpire: empty text "Chưa có trận nào được phân cho bạn"; title unchanged. Desk: `Select aria-label="Trọng tài" allowClear placeholder="Tất cả trọng tài"` in `ResultsFilters` (width constant, `full` on phones, counted in the phone chip), sends `filter[umpireId]`, hidden when `useCan(officials, list)` is false (UMPIRE). No umpire column on wide screens.
- A 403 `MATCH_NOT_ASSIGNED` on a write shows through the existing problem alert; the stored draft stays.

## Implementation Steps
1. Text helpers (`matchInfoLine`, `amendedByLine`) + unit tests.
2. Header + field; body `canEnter` + alert (body stays < 200).
3. Abandon/reopen/start gating; list filter + empty text.
4. Browser spec (support helpers from `phone-score-entry-support.mjs`); ui verifying.

## Tests (F = must fail on HEAD)
- **F** `match-conflict-text.test.mjs`: `amendedByLine` text; null when not amended.
- **F** `umpire-score-entry.browser.mjs` (routes mocked, phone + desktop viewports):
  - UMPIRE lands on "Nhập tỷ số" (homeKind, 30a); list request has no umpire filter param and the empty text reads "Chưa có trận nào được phân cho bạn";
  - own match: start/save/confirm visible; abandon offers only "Bỏ cuộc giữa trận"-type RETIRED (label from `RESULT_TYPE_LABELS`); no "Sửa tỷ số"/"Mở lại";
  - other's match (`canEnter:false`): info alert text exact, inputs disabled, no start/confirm;
  - after confirm the next match opened is from the (mocked, scoped) list only;
  - 403 `MATCH_NOT_ASSIGNED` on confirm → problem alert, typed games kept after reload;
  - CHIEF_REFEREE: field visible, pick sends PUT body `{userId}`, clear sends `{userId:null}`, placeholder "Theo bàn: …"; reopen with blocking shows no force button and the admin sentence; amended line visible;
  - RESULTS_OPERATOR: umpire filter visible and sends `filter[umpireId]`; no field.
- Regression browser: `score-drawer-hardening`, `phone-score-entry*`, `results-refresh`, `table-board`; `pnpm --filter @kamito/admin test`.

## Checks
```bash
cd /f/wtt
pnpm --filter @kamito/admin typecheck && pnpm --filter @kamito/admin lint && pnpm --filter @kamito/admin test
node --test --test-concurrency=1 apps/admin/test/browser/umpire-score-entry.browser.mjs apps/admin/test/browser/score-drawer-hardening.browser.mjs apps/admin/test/browser/phone-score-entry.browser.mjs apps/admin/test/browser/phone-score-entry-quick.browser.mjs apps/admin/test/browser/phone-score-entry-conflict.browser.mjs apps/admin/test/browser/phone-score-entry-navigation.browser.mjs apps/admin/test/browser/results-refresh.browser.mjs apps/admin/test/browser/table-board.browser.mjs
```
Browser specs mock routes (no DB); never alongside 30d's browser run if they share the harness port.

## Todo List
- [ ] F tests red on HEAD · [x] info line + amended line · [x] umpire field · [x] canEnter + alert · [x] abandon/reopen/start gating · [x] desk filter + umpire empty text · [ ] ui verifying

## Success Criteria
- An umpire on a phone sees only their matches, enters and confirms them, and is never offered amend, reopen, walkover or another umpire's match; the desk sees who umpires and who amended and can filter by umpire.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| `match-drawer-body.tsx` over 200 lines | M×L | Field lives in the header file; body adds ~4 lines |
| Old detail cached without `canEnter` (undefined) | L×M | Treat `undefined` as true only for desk scope; umpire scope requires `=== true` |
| Two browser specs racing the harness | L×L | Run in turns with 30d |

## Security Considerations
- UI only hides; 30c enforces. No emails shown.

## Next Steps
- Gate (W6): admin full-flow should add one umpire confirm (W6 gate owner). Docs: `match-results.md` (umpire view, amended line), `matchday-runbook.md` (umpire on phone).

## Unresolved questions
- Q2 = B: abandon modal keeps all types for the umpire (follows `resultTypesFor`).
- Q4 = C (no per-match change): drop `match-umpire-field.tsx` and its tests.

## PM sync — 2026-12-09

PM backfill: implementation is on main; mapped to completed phase commit in plan.md and W6 GREEN result in `plan.md` (2026-12-03). Only checklist items with code/gate evidence are checked. Historical F-red claims without explicit retained proof, full UI-checklist sign-off and coverage-specific requirements remain open. Tests in these historical gates are not represented as a new run on today's changes.
