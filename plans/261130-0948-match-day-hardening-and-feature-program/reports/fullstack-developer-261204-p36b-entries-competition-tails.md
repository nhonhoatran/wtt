# P36b entries and competition tails - report

Branch w8/p36b (worktree F:/wtt-wt/p36b) = w8/p36c + 8f617a7 (36a fix) + fa9b5dc (36c fix) + one 36b commit. Not pushed, not landed.

## Changes
- Runner: entries create/update/bulk; events create/update/publish/unpublish/cancel/uncancel/remove; group-admin manual ranks + recompute; draw publish, placeQualifiers, group-qualifier place, post-publish unpublish/replace/withdraw; players create/update/merge; sub-events create/bulk/update/remove; venue-table update.
- group-admin.respond() gone: view built in tx (`GroupViewService.forGroup(id, tx)`, `MatchQueryService.listForDraw(id, where, db)`). Player create/update views also built in tx (`PlayersService.get(id, role, tx)`). No post-commit read left that can 500.
- Post-publish ops: `operate()` = runner for real runs (30 s timeout), `executeOperation` kept for dry runs. `operationView` extracted in draw-impact.ts. Ranking sub-event id taken from the outcome (old post-commit draw read removed). `finish()` no longer marks (runner does).
- Entries keep the old response contract `warnings: []` always present (existing e2e asserts it); other services omit when empty (as before).
- Kept: lock order SubEvent -> MAIN draw -> GROUP rows, audit writes, tag sets (no route-tag-coverage change), tag builders after commit. Entries/events/draws mark dirty in tx already and still pass ids to the runner: second mark in same tx, locks already held, harmless.
- Not migrated (evidence): `EntryCreationService.afterCommit`, `PlayerCreationService.afterCommit` (used by registration approval / new-profile claim, which own their transactions; P37). Venue-table create/delete/bulk, draw swap/remove: no public tag, no tail. Settings/revalidation controllers untouched.
- docs/code-standards.md: "Tail con viet tay" paragraph rewritten (done list + remaining two).
- No edits to catalog-crud.ts, draw-errors/draw-params/format-rules/http-exception.filter, runner.

## Tests
New: entries-events-committed-tails (8), draws-groups-committed-tails (4). Faults: refresh enqueue reject, tag builder throws after build, ranking enqueue reject, failing root `player.findUnique`/`group.findUnique(OrThrow)` reads after commit. Each asserts committed row, warning, single audit, retry/no-op.
Red on 36c HEAD (src stashed equivalent: new specs on old src): 11/12 fail (500s); the 12th (group manual-ranks version conflict) is regression-only.

## Checks
- tsc clean; eslint src + new specs clean.
- Unit (entries, players, draws, groups, events, sub-events, venues): 29 pass.
- API e2e on kamito_tt_w1p36b_test: 39 files / 246 tests in the area run (entries, events*, group-*, draw*, players, player-merge*, sub-event*, venues, runner, cache-tags-coverage, public-refresh-wiring, best-placed*, admin-registrations*, new-profile/player claims, online-registration-cross-flow, ranking-triggers/merge, catalog-revalidation, publishing). First pass: 3 fail (entries `warnings: []` contract, fixed; best-placed F = 5 s timeout under load, passes alone). Re-run entries + best-placed + 2 new specs: 37/37 pass.
- Invisible-char scan: 19 files clean. Touched src files <= 190 lines.

## Notes / unresolved
1. Warning order now refresh first, ranking second (was ranking first in entries/merge/events); merge puts RANKING_SNAPSHOT_REBUILD_SUGGESTED first. Admin UI does not branch on order.
2. Full suite not re-run after the last entries `warnings` fix beyond the 4 files above (the other 37 files passed before it; change is local to entries services).
3. Draw qualifier placement (`placeQualifiers`, group-qualifier) has no new fault-injection spec; covered by existing best-placed/draw suites passing plus the shared runner path.
