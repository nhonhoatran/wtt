# Phase 27c — API: draw preview and generation for the new formats, third-place switch (Group R)

**Status: completed** (64c106c) · **Schema migration: no** (columns from P27a)

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-27c-format-draw-generation-and-preview-api.md`
Blocked by: P27b, P28a, P29a (Q). Parallel with: P29c (scheduling + public serializer; unit tests only). Sole owner of the API e2e slot in R.

## Related Code Files
- **Create:** `apps/api/src/modules/draws/draw-format-rules.ts` (+ `.test.ts`), `apps/api/src/modules/draws/draw-main-from-groups-params.ts`, `apps/api/test/draw-formats.e2e-spec.ts`
- **Modify:** `apps/api/src/modules/draws/{draw-dtos.ts, draw-params.service.ts (153 → < 200 after moving fromGroups/resolveQualifierCount out), draw-planner.ts, draw-generation.service.ts, draw-view.ts}`; `apps/api/src/modules/sub-events/{sub-event-dtos.ts, sub-event-rules-lock.ts, sub-events.service.ts (199: extract the create data builder), sub-event-items.ts}`
- **Delete:** none
- **Must not touch:** `scheduling/**`, `public-competition/**` (P29c), `draws/{group-qualifier.service,groups-placed-guard,knockout-walkover,draw-read.service}.ts`, `groups/**`, `match-results/**` (S), packages, apps other than API, `docs/**`.

## Context Links
- UI checklist W5 §(A): refusals must be Vietnamese `invalid(code, message)` in draw-params.service (engine messages are English and reach the wizard alert verbatim, `draw-errors.ts:24-27`; zod field errors reach it only as "Dữ liệu không hợp lệ"); preview `defaults` carries the best-placed starting value; Blocking 4/5; §(B) switch.
- Code: `draw-dtos.ts:14` (max 2), `draw-params.service.ts:58-64,106-127` (group-fed MAIN), `draw-planner.ts:24-27`, `draw-generation.service.ts:46-54` (fields), `draw-view.ts:4-35`, `sub-event-rules-lock.ts:8,32-49`, `sub-events.service.ts:57` (create lists fields), P02 lock codes `SUB_EVENT_RULES_LOCKED` / `SUB_EVENT_HAS_DRAFT_DRAW`.
- Contracts (copied): P27b `placeGroupsInKnockout({ groupCodes, advancePerGroup 1..4, bestPlacedCount?, rng }) → GroupKnockoutDraw { …KnockoutDraw, relaxed }`, `resolveGroupCount(entryCount, groupCount?, groupSize?)`; P29a `addThirdPlaceMatch(draw) → KnockoutDraw` (throws CANNOT_PLACE when a semifinal is a BYE match or size < 4); P27a `SubEvent.hasThirdPlaceMatch`, `Draw.bestPlacedCount`, `Match.loserNextMatchId/Side` (persistence already writes it from `MatchData.loserNext`).

## Overview
Priority P1. Effort M (~1.5 d). The draw wizard API accepts 1–4 per group and a best-placed count, refuses impossible combinations in Vietnamese, generates group-fed knockouts with places 3–4 and best-placed slots, and adds the 3P match to any main knockout whose sub-event has "Có trận tranh hạng Ba" on. The switch is editable until a main draw exists (Q1 A).

## Key Insights
- Format lives where it is used today: `advancePerGroup` + `bestPlacedCount` on the GROUP draw (set in its wizard, fixed by the existing draft/publish rules); the 3P switch on the sub-event, read when the MAIN draw is generated.
- Changing a format later = the existing lifecycle: draft → regenerate; published → "Bỏ công bố" while no real match started (`isStructureLocked`), then regenerate; a GROUP draw cannot be unpublished while a MAIN exists (`DEPENDENT_DRAW_EXISTS`). Results never get re-shaped.
- Existing draws are untouched (no backfill): `bestPlacedCount` null = none, switch default off.

## Requirements
- DTO: `advancePerGroup` int 1..4 ("Tối đa 4 VĐV đi tiếp mỗi bảng"); `bestPlacedCount` int 0..63 optional.
- `draw-format-rules.ts` (Vietnamese, `invalid(code, message)` from draw-errors):
  - `ADVANCE_TOO_LARGE` "Số người đi tiếp mỗi bảng phải ít hơn số VĐV của bảng nhỏ nhất." (advance ≥ floor(entries / groups));
  - `BEST_PLACED_TOO_MANY` "Số suất {Nhì bảng | hạng n} tốt nhất phải ít hơn số bảng." (best ≥ groups; checklist said "nhiều hơn": max is groups − 1, because all of them = one more per group);
  - **If Q3 = B**: `BEST_PLACED_NEEDS_TWO` "Chỉ lấy thêm hạng 3 tốt nhất khi mỗi bảng có 2 người đi tiếp.";
  - `THIRD_PLACE_TOO_SMALL` "Nhánh cần đủ 4 VĐV ở bán kết mới có trận tranh hạng Ba. Tắt “Có trận tranh hạng Ba” trong cài đặt nội dung." (size < 4 or size 4 with a BYE).
  Checks run before the engine (preview and generate), so the wizard shows these strings.
- Params (exact, echoed by preview and generate):
```ts
interface EffectiveParams { /* … */ advancePerGroup: number | null; bestPlacedCount: number | null; thirdPlaceMatch: boolean; groupCodes?: string[] }
defaults: { seedPercent; groupSize; advancePerGroup; qualifierCount; bestPlacedCount: 0 }
// DrawSummary (toDrawSummary) += bestPlacedCount; drawAuditFields.params += bestPlacedCount
```
- GROUP: `bestPlacedCount` stored on the draw (0 stored as 0). MAIN of GROUP_KNOCKOUT: `entryCount = G·N + M` from the published GROUP draw; positions from `placeGroupsInKnockout`; audit `after.separationRelaxed` when `relaxed`. Any MAIN with the switch on: `addThirdPlaceMatch` after placement/generation.
- Sub-event: create/update body `hasThirdPlaceMatch?: boolean` (not in bulk defaults, checklist §B); lock (Q1 A): a change while a MAIN draw exists → 409 `SUB_EVENT_RULES_LOCKED` (MAIN published) / `SUB_EVENT_HAS_DRAFT_DRAW` (MAIN draft) with `fields.hasThirdPlaceMatch = 'Đã khóa vì nội dung đã có nhánh chính'`; allowed while only a GROUP draw exists. Audit `before` includes the field.
  - **If Q1 = B**: add `hasThirdPlaceMatch` to `SUB_EVENT_RULE_FIELDS` (locked once any draw exists), field message unchanged.
  - **If Q1 = C**: no sub-event field; `generateDrawBody.thirdPlaceMatch?: boolean` for MAIN, stored on `Draw.hasThirdPlaceMatch` (P27a variant), echoed in params.
Non-functional: files < 200 lines; no new route; no migration.

## Architecture
Wizard → `POST /admin/sub-events/:id/draws/preview|draws` → `DrawParamsService.resolve` (+ `draw-format-rules`, + `draw-main-from-groups-params`) → `planDraw` (`placeGroupsInKnockout` / `generateKnockout` → `addThirdPlaceMatch`) → `DrawPersistenceService.insertStructure` (writes BEST_PLACED positions, 3P round, `loserNextMatchId`) → audit.

## Implementation Steps
1. Move `fromGroups` + `resolveQualifierCount` to `draw-main-from-groups-params.ts`; add the rules module + unit tests.
2. DTO, params (GROUP best, MAIN from groups N/M, switch, 3P fit check), planner, generation fields, view/audit.
3. Sub-event DTO, lock rule, create builder extraction.
4. E2E; regression suites; typecheck/lint.

## Tests (F = must fail on HEAD)
- Unit (`draw-format-rules.test.ts`): **F** each refusal and its exact Vietnamese message; boundaries (advance = smallest − 1 passes; best = groups − 1 passes).
- E2E `draw-formats.e2e-spec.ts`: **F** preview GROUP 20 entries × 5 groups, advance 3 → size 16, `params.bestPlacedCount` 0, `defaults.bestPlacedCount` 0; **F** advance 3 with groups of 3 → 400 ADVANCE_TOO_LARGE; **F** best 5 of 5 groups → BEST_PLACED_TOO_MANY; **F** generate GROUP advance 2 + best 2 → summary `bestPlacedCount` 2; **F** publish it, generate MAIN → 2 `BEST_PLACED` positions (place 3) + places 1–2, size 16 for 4 groups; **F** advance 4 → MAIN positions pass `groupLayoutIssues` seeding/halves/firstRound = 0; **F** KNOCKOUT 8 entries + switch on → round `3P` number 4, its match number = final − 1, both SFs `loserNextMatchId` → 3P with sides 1/2; **F** 3 entries + switch → THIRD_PLACE_TOO_SMALL; **F** switch editable with only a GROUP draw, 409 with a MAIN draft / published MAIN; existing advance 1/2 flows unchanged.
- Regression: `draws`, `draw-locks`, `draw-review-guards`, `draw-withdrawn-entries`, `draw-post-publish`, `draw-group-member-swap`, `match-rule-lock`, `permission-coverage`, `audit-service`.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm db:print-target
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run src/modules/draws/draw-format-rules.test.ts
pnpm --filter @kamito/api exec vitest run test/draw-formats.e2e-spec.ts test/draws.e2e-spec.ts test/draw-locks.e2e-spec.ts test/draw-review-guards.e2e-spec.ts test/draw-withdrawn-entries.e2e-spec.ts test/draw-post-publish.e2e-spec.ts test/draw-group-member-swap.e2e-spec.ts test/match-rule-lock.e2e-spec.ts test/permission-coverage.e2e-spec.ts test/audit-service.e2e-spec.ts
```
The only DB-backed suite run in R.

## Todo List
- [ ] F tests red on HEAD · [x] rules module · [x] params/planner/generation/view · [x] sub-event switch + lock · [x] e2e + regression green

## Success Criteria
- BTC can preview and generate group draws with 1–4 per group and N best-placed, see Vietnamese refusals for impossible shapes, and get a main knockout with places 3–4, best-placed slots and an optional 3P match; nothing changes for existing draws.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Vietnamese check and engine disagree on group count | M×M | Both use `resolveGroupCount` (P27b) |
| Switch flips after a MAIN draft exists | L×M | Lock under `lockSubEvent` (same order as generation) |
| draw-params.service passes 200 lines | H×L | Extraction step 1 |

## Security Considerations
- Same permissions as today (`tournaments.create` for preview/generate, `update` for sub-event edits); audit keeps the seed, params and `separationRelaxed`.

## Next Steps
- S: P28b (best-placed runtime), P29b (3P runtime); T: P27d wizard/switch UI. Docs after R: `draws-and-groups.md` (formats, refusals, lifecycle).

## Unresolved questions
- Q1 and Q3 branches above.

## PM sync — 2026-12-09

PM backfill: implementation is on main; mapped to completed phase commit in plan.md and W5: `reports/tester-261202-w5-regression-gate.md`. Only checklist items with code/gate evidence are checked. Historical F-red claims without explicit retained proof, full UI-checklist sign-off and coverage-specific requirements remain open. Tests in these historical gates are not represented as a new run on today's changes.
