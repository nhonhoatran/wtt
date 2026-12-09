# Phase 01d — Cap group size at 20 (Wave V1, group V1-A)

Cook: `/ck:cook --auto F:/wtt/plans/261204-1108-vttf-boss-feedback-priorities/phase-01d-group-size-cap-20.md`
Blocked by: phase 00 picks landed (W8 p37b edits `packages/competition-engine/src/types.ts` and `apps/api/src/modules/draws/draw-format-rules.ts`). Worktree `F:/wtt-wt/v1-p01d`, branch `v1/p01d`. Parallel with 01a, 01c, 01b (no shared files).

> **Status (2026-12-04):** Done on `v1/integration` (HEAD `ed4b76a`; branch `v1/p01d` f601894, 55c5f72). Reviewed, review fixes applied. Merged into `main` `f0f9f39`; current remote history includes this change. Review: [code-reviewer-261204-p01d-group-cap](reports/code-reviewer-261204-p01d-group-cap.md). Admin wizard check: [ui-verify-261204-v1-admin](reports/ui-verify-261204-v1-admin.md).

## Context Links
- plan.md row 1d; gap analysis row A1 (PDF: groups 3..20; DTO has no max; setting max 16)
- `docs/draws-and-groups.md` § Chia bảng (line ~153)
- Engine: `packages/competition-engine/src/group-allocation.ts` (`MIN_GROUP_SIZE = 3`, `MAX_GROUPS = 26`, `groupSizes`), `draw-preview.ts` (`resolveGroupCount`, GROUP branch)

## Overview
Priority P0 · status merged into `main` `f0f9f39` · effort S (~2 h).
Refuse any group draw whose largest group would exceed 20 entries, at every layer (admin input, API DTO + Vietnamese message, engine guard), and let the default-size setting go up to 20. `MAX_GROUPS` stays 26.

## Key Insights
- Group count comes from `groupCount`, else `ceil(entries / max(3, groupSize))`. Via `groupSize ≤ 20` the largest group is ≤ 20 automatically; via explicit `groupCount` it is `ceil(entries / groupCount)` and can exceed 20 (e.g. 45 entries, 2 groups → 23). So the DTO max alone is not enough; the size check must run on the resolved count.
- API runs `assertGroupFormat` (`draw-format-rules.ts`) before the engine so the wizard gets Vietnamese text; the engine throws `DrawParamsError` (English) as the last guard. Mirror both, like `MIN_GROUP_SIZE`.
- Group members are written only at generation (`draw-persistence.service.ts` `groupMember.createMany`); swaps keep sizes. Existing draws are not re-validated (no data change).
- Round robin of 20 = 19 rounds (`GR1…GR19`), 190 matches; `groupRoundCode` has no upper bound.
- Admin mirrors engine constants in `apps/admin/src/pages/event-hub/draw-labels.ts` (`MIN_GROUP_SIZE` with a "mirrors" comment) and limits inputs in `draw-params-step.tsx` (`NUMBER_FIELDS.groupSize.min`).

## Switch
None (validation; decided in plan.md). Setting `draw.defaultGroupSize`: max raised 16 → 20, default stays 4 — stored values 3..16 remain valid, so nothing changes on deploy. Draw requests that today create groups of 21+ are refused after deploy (`422 GROUP_TOO_LARGE`).

## Requirements
- F1 `MAX_GROUP_SIZE = 20` exported by `@kamito/competition-engine`.
- F2 engine: `groupSizes()` and `previewDraw` GROUP branch throw `DrawParamsError('INVALID_PARAMS', 'Groups hold at most 20 entries, got N')` when the largest group > 20.
- F3 API: DTO `groupSize.max(MAX_GROUP_SIZE, 'Tối đa 20 VĐV mỗi bảng')`; `assertGroupFormat` throws `invalid('GROUP_TOO_LARGE', 'Mỗi bảng tối đa 20 VĐV. Tăng số bảng hoặc giảm số VĐV mỗi bảng.')` from the resolved count (covers explicit `groupCount`).
- F4 admin: `groupSize` input `max={20}`; mirror constant + comment.
- F5 setting `draw.defaultGroupSize` `max: 20`.
- NF: files stay < 200 lines; no migration.

## Architecture
Admin wizard (InputNumber max 20) → `POST …/draws/preview|generate` → zod DTO (groupSize ≤ 20, `422 VALIDATION_FAILED`) → `assertGroupFormat` (largest = `ceil(entryCount / groups)` ≤ 20, Vietnamese `422 GROUP_TOO_LARGE`) → engine `previewDraw` / `groupSizes` (same check, English `DrawParamsError`, mapped by the existing draw error handler).

## Related Code Files
- Modify: `packages/competition-engine/src/group-allocation.ts`, `packages/competition-engine/src/draw-preview.ts`, `packages/competition-engine/src/group-allocation.test.ts`, `packages/competition-engine/src/draw-preview.test.ts`, `packages/competition-engine/src/round-robin-generator.test.ts`, `packages/shared/src/tournament-settings.ts`, `apps/api/src/modules/draws/draw-dtos.ts`, `apps/api/src/modules/draws/draw-format-rules.ts`, `apps/api/src/modules/draws/draw-format-rules.test.ts`, `apps/api/test/draws.e2e-spec.ts`, `apps/admin/src/pages/event-hub/draw-labels.ts`, `apps/admin/src/pages/event-hub/draw-params-step.tsx`, `apps/admin/test/draw-labels.test.mjs`, `docs/draws-and-groups.md`
- Create: `packages/shared/src/tournament-settings.test.ts`, `plans/261204-1108-vttf-boss-feedback-priorities/ui-consistency-checklist-p01d.md` (short)
- Delete: none. Must not touch: `MAX_GROUPS`, `types.ts` (no new engine error code), draw persistence/allocation order.

## Implementation Steps
1. `ui-consistency:finding-patterns` scoped to the draw wizard number inputs (how min/max and `extra` hints are shown, error placement). Write the short checklist p01d.
2. Engine `group-allocation.ts`: `export const MAX_GROUP_SIZE = 20;` In `groupSizes`, after `splitEvenly`: `if ((sizes[0] ?? 0) > MAX_GROUP_SIZE) throw new DrawParamsError('INVALID_PARAMS', \`Groups hold at most ${MAX_GROUP_SIZE} entries, got ${sizes[0]}\`)` (`splitEvenly` in `bracket-size.ts` puts the larger groups first, verified).
3. `draw-preview.ts` GROUP branch: after `smallestGroup`, `const largestGroup = Math.ceil(entryCount / groupCount); if (largestGroup > MAX_GROUP_SIZE) throw …` (same message). Import from `group-allocation.js`.
4. `draw-dtos.ts`: `groupSize` gains `.max(MAX_GROUP_SIZE, \`Tối đa ${MAX_GROUP_SIZE} VĐV mỗi bảng\`)`.
5. `draw-format-rules.ts` `assertGroupFormat`: after `groups` is known and before the advance check, `if (Math.ceil(entryCount / groups) > MAX_GROUP_SIZE) throw invalid('GROUP_TOO_LARGE', …)`.
6. `tournament-settings.ts` `defaultGroupSize`: `max: 20`.
7. Admin `draw-labels.ts`: `// Mirrors MAX_GROUP_SIZE in @kamito/competition-engine.` `export const MAX_GROUP_SIZE = 20;` `draw-params-step.tsx`: `NumberField` gets optional `max`; `groupSize: { …, min: MIN_GROUP_SIZE, max: MAX_GROUP_SIZE }`; pass `max` to `InputNumber`. Hint text per checklist (e.g. "Từ 3 đến 20 VĐV.").
8. Docs `docs/draws-and-groups.md` § Chia bảng: bounds 3..20 per group, ≤ 26 groups, error code `GROUP_TOO_LARGE`.
9. `ui-consistency:verifying` on the wizard step (desktop + mobile).

## Tests
- Engine `group-allocation.test.ts`: `groupSizes(20, 1)` ok; `groupSizes(21, 1)` throws `INVALID_PARAMS`; `groupSizes(41, 2)` throws (21+20). Fails on HEAD.
- Engine `draw-preview.test.ts`: GROUP with 45 entries + `groupCount: 2` throws; 40 + 2 ok; `groupSize: 20` with 60 entries → 3 groups.
- Engine `round-robin-generator.test.ts`: 20 members → 19 rounds, 190 matches, every pair once.
- API unit `draw-format-rules.test.ts`: `GROUP_TOO_LARGE` for 45/2; none for 40/2.
- API e2e `draws.e2e-spec.ts`: preview with `groupSize: 21` → 422 `VALIDATION_FAILED` field `groupSize`; preview with `groupCount` making 21 → 422 `GROUP_TOO_LARGE`. Fails on HEAD.
- Admin `draw-labels.test.mjs`: `MAX_GROUP_SIZE === 20` (mirror check).
- Shared new `tournament-settings.test.ts`: `findAppSetting('draw.defaultGroupSize')` schema accepts 20, rejects 21, default 4. Fails on HEAD.

## Checks
```bash
cd /f/wtt-wt/v1-p01d && : "${PHASE_TEST_ENV:?path to a test.env whose DB ends in _test}" && set -a && . "$PHASE_TEST_ENV" && set +a && pnpm db:print-target
pnpm turbo run build --filter="./packages/*" && pnpm typecheck && pnpm lint
pnpm --filter @kamito/competition-engine test && pnpm --filter @kamito/shared test && pnpm --filter @kamito/admin test
pnpm --filter @kamito/api exec vitest run src/modules/draws/draw-format-rules.test.ts test/draws.e2e-spec.ts test/draw-formats.e2e-spec.ts
```

## Todo List
- [x] Checklist p01d
- [x] Engine constant + two guards + tests
- [x] DTO, format rule, setting max
- [x] Admin input max + mirror test
- [x] Docs
- [ ] `ui-consistency:verifying` passed (code-level check in `ui-verify-261204-v1-admin`, all findings fixed by `ed4b76a`; rendered check open)

## Success Criteria
- [x] No path (wizard, API, engine) produces a group larger than 20 (unit and e2e suites green on `ed4b76a`)
- [ ] Refusal text is Vietnamese in the wizard (code-level only, not rendered)
- [x] Setting accepts 20 (shared suite green)
- [x] All existing draw suites green (full API run: only the 2 login-limit specs red)
- [ ] New tests fail on HEAD (not recorded)

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| A running event already has a group > 20 and BTC re-generates it | L×M | Refused with a clear message; BTC raises group count. Pre-deploy query below |
| Admin mirror drifts from engine | L×L | Mirror test |
| Engine message English in UI | L×L | API check runs first with Vietnamese text |
Pre-deploy check (read-only): `SELECT "groupId", count(*) FROM "GroupMember" GROUP BY 1 HAVING count(*) > 20;` — expect 0; non-zero only matters if those draws are regenerated.
Rollback: revert the commit (no data, no migration).

## Security Considerations
Validation only; bounded group size also bounds round-robin match creation (≤ 190 per group) — a mild DoS guard. Draw routes keep their existing permissions.

## Next Steps
V2b/2c (snake seeding, unit separation) build on these bounds.

## Unresolved questions
1. Allow BTC to set per-group sizes (A1 "tự đặt cỡ từng bảng")? Out of scope here; candidate for V2b.
