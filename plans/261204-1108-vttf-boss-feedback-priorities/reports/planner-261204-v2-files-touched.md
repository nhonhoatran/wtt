# V2 (bốc thăm đúng luật ITTF/VN) — files touched, migrations, groups

Date 2026-12-04 · Base: `main` after V0 (W8 37a/37b etc. landed) + V1 gate. Phase files: `phase-02a…02e-*.md` in the plan dir.

## Groups (run order) and dependencies
```
V2-A:  02a units (foundation)  ‖  02d tie-break DQ + auto lot
V2-B:  02b group draw snake/units  ‖  02e team side lot + roster max      (02b ← 02a; 02e ← 02a for labels + Draw move)
V2-C:  02c pins, presets, KO units, bye balance                          (02c ← 02a, 02b)
```
- Within a group the phases are file-disjoint; **migration steps are serialized** (shared working tree: `prisma migrate dev --create-only` would otherwise pick up the other phase's schema edits). Order: 02a → 02d → 02b → 02e → 02c. Each phase inspects its generated SQL for foreign objects before committing.
- 02d's client step waits for 02a's i18n keys (`groups.lotMark`, `groups.lotNote`).
- V3a (CCCD/profile import, adds a migration) runs after V2-C or coordinates its migration step after 02c.

## Migrations (all additive; rollback SQL as a comment block at the end of each migration, rehearsed `BEGIN … ROLLBACK` + once `COMMIT` and re-deploy on a `_test` DB)
| Phase | Name | Objects |
|---|---|---|
| 02a | `<ts>_add_units` | enum `UnitKind`; tables `Unit`, `PlayerUnitHistory` (partial unique `PlayerUnitHistory_open_key`, CHECK `PlayerUnitHistory_dates_check`); `Entry.unitId` (FK, index); `Team.unitId` (FK). Also moves `Draw` model to `draws.prisma` (no SQL) |
| 02d | `<ts>_add_group_rule_dq_points_and_lots` | `GroupScoringRule.pointsDisqualifiedLoss` (+ CHECK 0..100), `GroupScoringRule.autoDrawLots`, `GroupStanding.byLot`; verify no `DROP INDEX` of `GroupScoringRule_single_default` |
| 02b | `<ts>_add_draw_group_seeding` | enum `GroupSeedingMode`; `Draw.groupSeedingMode` (default `POT_ORDER`), `Draw.separateByUnit` (default false) |
| 02e | `<ts>_add_team_side_lot_and_roster_max` | `SubEvent.teamSideByLot`, `SubEvent.teamRosterMax` (+ CHECK 2..5), `Match.teamAbcSide` (+ CHECK 1/2) |
| 02c | `<ts>_add_draw_pins_and_bye_balance` | `Draw.pins` JSONB (+ CHECK array), `Draw.balanceByesByHalf` (default false) |
V2 gate (not in these files): a combined `scripts/rehearse-v2-rollback.mjs` like `rehearse-w7-rollback.mjs`, and docs-manager writes "Migration V2" in `docs/architecture-data-and-media.md`.

## Shared-file ownership (why groups look like this)
| File | Owner | Others |
|---|---|---|
| `packages/db/prisma/schema/draws-and-matches.prisma` (199 lines) | 02a (moves `Draw` out) | 02e adds 2 lines to `Match` |
| `packages/db/prisma/schema/draws.prisma` (new) | 02a creates | 02b, then 02c |
| `apps/admin/src/resources/audit-logs/audit-log-labels.ts` | 02a (incl. `group.autoLot`, `match.tieSides.set`) | — |
| `apps/client/src/i18n/{vi,en}.json` | 02a (incl. 02d keys) | — |
| `apps/api/src/modules/revalidation/route-tag-coverage.ts` | 02a (A) | 02e (B) |
| `packages/shared/src/index.ts` | 02a | — (others edit already-exported files) |
| `packages/shared/src/team-contract.ts` | 02a (A: team unit) | 02e (B: tie sides) |
| `packages/competition-engine/src/index.ts` | 02d (A) | 02b (B), 02c (C) |
| `packages/competition-engine/src/types.ts` | 02b | 02c |
| `apps/api/src/modules/draws/*` (dtos, params, planner, generation, view) | 02b | 02c |
| `apps/admin/src/pages/event-hub/{draw-params-step,draw-wizard,use-draw-preview,draw-types,draw-panel}.tsx/.ts` | 02b | 02c; `draw-types.ts` also 02d (A) |

## Per phase
### 02a — units catalog, history, entry unit (~2.5 d)
- Create: `packages/db/prisma/schema/{units,draws}.prisma`; migration; `packages/shared/src/unit-contract.ts` (+test); `apps/api/src/modules/units/{units.module,units.service,admin-units.controller,player-units.controller,player-unit-history.service,entry-unit-default(+test)}.ts`; `apps/api/src/modules/entries/entry-unit-fill.ts`; `apps/api/test/{units,entry-units}.e2e-spec.ts`, `test/support/unit-fixtures.ts`; admin `resources/units/{unit-list,unit-form}.tsx`, `components/unit-select.tsx`, `resources/players/{player-unit-history-section,player-unit-stint-modal}.tsx`, `pages/event-hub/entry-unit-cell.tsx`, `test/browser/units-and-entry-unit{.browser,-support}.mjs`; client `components/players/player-unit-history.tsx`; `scripts/backfill-units-from-club(.test).mjs`.
- Modify: schema `players-and-entries`, `teams`, `draws-and-matches`; shared `index`, `import-columns`(+test), `public-ranking-contract`, `team-contract`; API `app.module`, entries `{entry-creation.service,entry-dtos,entry-view,entries.service,admin-entries.controller}`, teams `{team-entry.service,team-view}`, `players/player-views`, `imports/import-template.service`, `exports/entries-export.service`, public-players `{public-player-profile.query,public-player.serializer}`, revalidation `{route-tag-coverage,cache-tags}`; worker import `{xlsx-row-reader,entry-row-mapper,import-row-types,validation-context,commit-entry-write}`; admin `{catalog-routes, audit-log-labels, player-edit}`, event-hub `{entry-columns,entry-labels,add-entry-form,add-team-entry-form,entries-toolbar}`; client `player-hero`, `app/[locale]/players/[slug]/page.tsx`, `i18n/{vi,en}.json`.
### 02d — DQ points + auto lot (~1.5 d)
- Create: engine `{group-lot-draw(+test), group-standings-lots.test}.ts`; migration; `apps/api/test/group-tiebreak-lots.e2e-spec.ts`; admin `test/browser/group-rule-lots.{browser.mjs,fixture.tsx,html}`; `apps/client/tests/unit/group-standings-lot.test.ts`.
- Modify: schema `tournament-catalog`, `groups-and-standings`; `seed-config-defaults.ts`; engine `{group-match-scoring(+test), group-standings-calculator, index}`; shared `public-competition-contract`; API `groups/group-standings.service`, `group-scoring-rules/{dtos,service}`, `public-competition/public-groups.query`; admin `group-scoring-rule-form`, event-hub `{group-standings-columns, draw-types}`; client `components/groups/{group-standings,standings-row-cells}`.
### 02b — snake + tier lottery + unit separation (~2.5 d)
- Create: engine `{group-snake-allocation, unit-spread, group-snake-allocation.test, unit-spread.test, group-allocation-replay.test}.ts`, `group-allocation-golden.json`; migration; API `draws/{draw-unit-outlook, draw-planner.test}.ts`, `test/draw-group-seeding.e2e-spec.ts`; admin event-hub `{draw-unit-outlook-alert, draw-group-rules-fields}.tsx`, `test/same-club-groups.test.mjs`, `test/browser/draw-group-seeding.{browser.mjs,fixture.tsx,html}`.
- Modify: `draws.prisma`; engine `{types, group-allocation, draw-preview(+test), index}`; API draws `{draw-dtos, draw-params.service, draw-planner, draw-generation.service, draw-view}`, `matches/match-view`; admin event-hub `{draw-params-step, draw-wizard, use-draw-preview, draw-types, same-club-groups, draw-panel}`, `api/write-warnings`.
### 02e — team side lot + roster max (~2 d)
- Create: migration; `match-results/tie-sides.service.ts`; `apps/api/test/team-tie-side-lot-and-roster-max.e2e-spec.ts`; admin `results/tie-side-lot-picker.tsx`, `test/browser/tie-side-lot.browser.mjs`.
- Modify: schema `tournament-event`, `draws-and-matches` (Match); shared `{team-tie-formats, team-contract}` (+tests); API match-results `{tie-lineup.service, tie-rubber.service, tie-guards, admin-match-results.controller, match-results.module}`, matches `{tie-view(+test), match-result-view}`, `public-competition/public-tie-detail`, `scheduling/match-sheets.service`, `teams/team-roster.service`, `entries/entry-eligibility.service`, sub-events `{sub-event-dtos, sub-event-items, sub-event-team-rules, sub-event-rules-lock, sub-events.service}`, `revalidation/route-tag-coverage`; admin results `{tie-lineup-editor, tie-rubber-labels, use-tie-actions}`, event-hub `{sub-event-edit-modal, sub-event-labels, team-roster-modal, tie-sheet-rubbers, match-sheets-print-page}`.
### 02c — pins, presets, KO units, bye balance (~3 d)
- Create: engine `{knockout-seed-pins, knockout-unit-separation, group-place-unit-exchange}.ts` + tests `{knockout-seed-pins, knockout-unit-separation, knockout-bye-balance, knockout-replay, group-place-unit-exchange}.test.ts`, `knockout-golden.json`; migration; API draws `{draw-pins(+test), group-place-units}.ts`, `test/draw-pins-and-knockout-units.e2e-spec.ts`; admin event-hub `{draw-seed-count-presets, draw-seed-pin-cell, draw-knockout-rules-fields}.tsx`, `use-draw-pins.ts`, `test/browser/draw-pins-and-presets.{browser.mjs,fixture.tsx,html}`.
- Modify: `draws.prisma`; engine `{types, knockout-generator, group-allocation, group-snake-allocation(+test), index}`; API draws `{draw-dtos, draw-params.service, draw-main-from-groups-params, draw-planner, draw-generation.service, draw-view, group-qualifier.service}` (+ `common/filters/http-exception.filter.ts` only if `fields` is not passed for 422); admin event-hub `{draw-params-step, draw-seeds-step, draw-wizard, use-draw-preview, draw-types, draw-panel}`, `api/write-warnings`.

## Effort
02a 2.5 d · 02d 1.5 d · 02b 2.5 d · 02e 2 d · 02c 3 d → 11.5 dev-days; critical path A(2.5) → B(2.5) → C(3) ≈ 8 d plus gate.

## W8 interactions checked
- 37b: `DrawParamsError` has `details` (02c adds `pinEntryIds`), `invalid()` takes `extra`, `DETAIL_KEYS` whitelist (new 409/422 details must be added there), placement contention/timing specs must stay green after 02c's `group-qualifier.service.ts` change.
- 37a: `compareContestedRatio` in `tiebreak-resolvers.ts` (02d does not edit it), `team-tie-scoring-policy.e2e-spec.ts` and `scripts/check-group-standings-drift.mjs` used as 02d/02e regressions.

## Unresolved questions
1. Unseeded entries in SNAKE: random draw (chosen) vs strength order.
2. Bye balance reading: cap per half (chosen) vs constrained 5–8 lottery.
3. Player merge does not move unit history (chosen); alternative move non-overlapping stints.
4. QUALIFYING unit separation not covered.
5. ITTF seed rule keeps retired = 1 point; confirm with BTC whether retired should be 0.
6. Global AppSetting defaults for the draw switches not added (YAGNI).
