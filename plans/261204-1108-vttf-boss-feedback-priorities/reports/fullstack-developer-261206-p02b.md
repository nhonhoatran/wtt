# Phase 02b — developer report (2026-12-06)

Worktree F:/wtt-wt/v2-02b, branch v2/02b, 6 commits on main 23d631c. Env p36a (`kamito_tt_w1p36a_test`, 34 after this migration... note: 02e's DB is separate).

## Commits
251418f golden captured on HEAD before edits (`group-allocation-replay.test.ts` + `group-allocation-golden.json` 7 shapes × 40 seeds; `draw-planner.test.ts` 3 GROUP hashes of groups/rounds/matches) · 836cc42 migration `20261206100000_add_draw_group_seeding` (hand-written, add-only: enum `GroupSeedingMode`, `Draw.groupSeedingMode` NOT NULL DEFAULT 'POT_ORDER', `Draw.separateByUnit` NOT NULL DEFAULT false; rollback block in file, rehearsed on `_test`; migrate diff empty) · a5e50b0 engine (`unit-spread.ts`: countUnitCollisions, unitCollisionFloor, UnitLedger, spreadByUnit; `group-snake-allocation.ts`; `group-pot-unit-allocation.ts`; `allocateGroups` dispatches to new code after validation and before any rng call, old loop untouched; draw-preview optional `unitIds` → `unitCollisionFloor`, GROUP only) · fc3788e API (DTO, params, planner, generation, `draw-unit-outlook.ts`, draw-view, match-view, e2e) · 21a9c08 ui-consistency-checklist-p02b.md · 1325187 admin (`draw-group-rules-fields.tsx` Radio + Switch, `draw-unit-outlook-alert.tsx` shown while switch on, plumbing in use-draw-preview/draw-types/draw-wizard/draw-panel/draw-params-step, `same-club-groups.ts` compares by unit when present else club, `write-warnings.ts` `UNIT_SEPARATION_RELAXED`, tests, browser spec).

## Behaviour
Flags off/omitted → byte-identical draws (goldens green). Property sweep 300 seeds × G 2..8 × n 3G..5G: unseeded SNAKE + separation hits the floor exactly; each unit ≤ ceil(n_u/G) per group; no improving swap left; seeds stay on tier targets; 520 entries / 26 groups < 200 ms. API: body `groupSeedingMode`, `separateByUnit`; preview `unitOutlook {total, withUnit, floor, crowded[]}` GROUP only; generate persists both, audits `unitCollisions`, returns `warnings: ['UNIT_SEPARATION_RELAXED']` when separation on and collisions > 0; draw summary and audit params carry both; `EntryBrief.unit {id, code, name} | null`.

## Tests
Engine 43 files 423 (new snake 7, unit-spread 8, replay 1, preview floor). API phase list 7 files 54 (`draw-group-seeding.e2e-spec.ts` 5). API suites touched via EntryBrief 11 files 73. Admin unit 282. Typecheck 14, lint 9, build 9.
Pending (lead): `draw-group-seeding.browser.mjs` (4 tests) + fixture/html; `knockout-formats.browser.mjs` regression; client Playwright; full-flow.

## Deviations
- `draw-main-from-groups-params.ts` +2 lines (`groupSeedingMode: null`, `separateByUnit: false`) for EffectiveParams.
- New `group-pot-unit-allocation.ts` (POT_ORDER + separation path; keeps group-allocation small, avoids a cycle).
- `group-member-list.tsx` tag "Trùng đơn vị" when the entry has a unit, else "Trùng CLB".
- Extended existing `same-club-groups.test.mjs`. Audit labels untouched (only an extra field on `draw.generate`).
- POT_ORDER + separation keeps pot 1 fixed on A..G, so unseeded-only POT_ORDER input can exceed the floor (spec requires the floor only for SNAKE/spread-only). Partial last pot lands on random groups as today.

## Open
Should POT_ORDER + separation let pot 1 move (spec: fixed)? Unseeded entries drawn at random per lead decision.
