# Code review: phase 06a club / unit ranking table (2026-12-08)

Range `db43521..3134362` on `v6/06a` (5 commits, 56 files, +1994/-28). Spec `phase-06a-club-unit-ranking-table.md`, UI checklist `ui-consistency-checklist-p06a.md`.

**Score: 8.5/10.** No High findings. Design matches plan: unit rows are snapshot rows, written in the same tx/draft, frozen by the reused trigger, off = no unit queries.

## Verified
- Off path: `buildSnapshot` passes `null` into `Promise.all` and `replaceDraftSnapshot` loops over `[]`, so no unit query and no unit rows. Job result only gains `unitRows:0, unitUnattributed:0`. Public adds only `hasUnitTable` (+1 column in the list select). Admin snapshot get/list now always add a `_count.unitRows` subquery (indexed, negligible).
- Attribution (`unit-table.ts:32`): entry unit, then the stint covering `earnedAt` (inclusive on both ends; stints cannot overlap per `unit-stint-rules.ts`), then null. Stints load only for players with null entry units. MANUAL rows have no entry, so they fall back to the stint. Doubles use one ledger row per player, so a mixed-unit pair splits (e2e). Transfers do not move past points (engine + e2e).
- TOP_N: contributors sort by points desc, then playerId. The first N are `counted`. Total = sum of counted. Rank comes from `competitionRank` (1,2,2,4).
- Same tx: unit rows are written in `replaceDraftSnapshot` inside the advisory-locked tx, after the player rows. Publish is the only status flip. `ranking_snapshot_row_guard()` reads only `snapshotId` → reuse is correct, and FOR SHARE still blocks a concurrent publish.
- Migration is add-only (enum, 4 columns with defaults, table, 2 FKs, 2 indexes, CHECK 1..50, trigger). Rollback block order is correct: trigger, table, constraint, columns, type, migration row.
- IN_USE: `units.service.ts` usage adds `snapshotUnitRows`, and FK `Restrict` backs it up (409 in e2e).
- Admin `GET :id/unit-rows` uses `rankings.read`, same as `:id/rows`. Sort fields are whitelisted by `parsePaginationQuery`.
- Cache: `getUnitRankingList` uses the same tags as `getRankingList`. Publish tags `ranking(code)`, and the list PATCH (`rankingList.write`) also tags `ranking(code)`, so turning the switch off hides the view right away. Player privacy changes are covered by `tags.players()`.
- Test kit: `DISABLE/ENABLE TRIGGER USER` runs inside one tx (rolls back on failure; FK triggers untouched). It is used only in `deleteSnapshotsOfLists`. Safe.
- Queries: no N+1. Worker does ledger(+entry relation), stints `IN`, units `IN`, previous ranks. Public does rows+count, then one `player IN`. `PlayerUnitHistory(playerId)` and `RankingSnapshotUnitRow(snapshotId, rank)` / `(unitId)` are indexed.
- 200 `data:null` instead of 404: **accepted**. It matches the sibling `GET /public/rankings/:code`, and the client page turns null into `notFound()`. Update the plan/docs wording (docs-manager).
- Files: every new/changed source file is under 200 lines (largest new is the 187-line e2e spec; `public-rankings.e2e-spec.ts` was already 232).

## Medium
**M1. The public rule text comes from the live list config, not from the snapshot.** `public-unit-rankings.query.ts:39` reads `list.unitAggregation/unitTopN` now. If an admin switches ALL→TOP_N 3 (or changes N) after publishing, the public page says "tổng điểm 3 VĐV cao nhất" over rows that were built with ALL. This lasts until the next publish, but the plan says changes apply "from the next draft only". Fix (before merge, while the migration is unmerged): freeze `unitAggregation`/`unitTopN` (and `unitTableKind`) on `RankingSnapshot`, or on each unit row, in `replaceDraftSnapshot`, and serve those. Cheaper fallback: hide the rule note when `list.updatedAt > snapshot.publishedAt`.

**M2. The tie display order the spec asks for is lost on read.** The engine orders equal totals by fewer players counted, then name (tested). But the DB stores only `rank`, and both readers order `rank, unitId` (uuid order): `public-unit-rankings.query.ts:46` and `ranking-snapshot-unit-rows.query.ts:43`. Fix: `orderBy: [{ rank: 'asc' }, { playersCounted: 'asc' }, { unitName: 'asc' }, { unitId: 'asc' }]` (DB collation is close enough to vi), or persist a `position` column.

**M3. Public payload size is unbounded per unit.** In ALL mode each row carries every contributor (with player name/slug/photo). A province with 150+ ranked players × the default page size can exceed the 80 KiB gzip budget. The test only covers 60×20. The "+<10% draft build time with flag on" target was also not measured (`ranking-performance` runs with the flag off). Fix: add a gzip test at a realistic upper bound (e.g. 50 units × 150 contributors). If it fails, cap the public contributors (counted + first K, with a "+n" count), or lower the page size for the units view.

## Low
- **L1.** The ledger is read twice (`loadSnapshotLedger` + `loadUnitContributions`) outside a tx. A manual point or recompute landing between the reads makes the player and unit tables disagree. This was accepted in the plan. Optional fix: run both reads in one `REPEATABLE READ` read-only tx.
- **L2.** The kind filter drops a row whose *entry* unit has another kind (`unit-snapshot-builder.ts:33`) instead of trying the player's stint of the filtered kind. A PROVINCE table is near-empty if events register by CLUB. This follows the spec; ask BTC.
- **L3.** The "Số giải"/"Events" column counts ledger rows, not distinct events. The mobile meta line `unit-contributors-panel.tsx:32` renders "2 số giải" (lower-cased label). Use a dedicated `units.resultsCount` "{n} kết quả" key.
- **L4.** DRY: the contributor JSON shape check is duplicated (`ranking-snapshot-unit-rows.query.ts:16` vs `public-unit-ranking.serializer.ts:28`), and so is `SNAPSHOT_ORDER`. Export them once.
- **L5.** The dev report does not mention the rollback rehearsal the plan requires (`BEGIN…ROLLBACK`, then `COMMIT` + redeploy on `_test`).
- **L6.** Hidden units (`Unit.isActive=false`) are still ranked in new drafts. Confirm this is intended.
- **L7.** The units page does not pass `guideHref` to `RankingPageHeader` (the players page does, at `page.tsx:60`), so the points-guide link disappears on the units view.

## UI consistency (read-only verify against checklist)
- Admin form: the fields are mounted after "Phân biệt hạng trong vòng bảng" and before "Thứ tự hiển thị". Switch/Radio/InputNumber(min 1, max 50, precision 0, suffix VĐV, required)/Select(allowClear, "Mọi loại") are present. The edit hint text and create initial values are correct.
- Snapshot preview: "Số đơn vị" and Tabs appear only when `_count.unitRows > 0`, otherwise the DOM is unchanged. Columns/titles/sorters match. Contributors table uses size small, no pagination, "Có/Không" text. `syncWithLocation:false`.
- Client: T1–T5 searches return exactly the listed files (`UNIT_KIND_LABELS` reached via `UNIT_KIND_OPTIONS` from `unit-form`, same source). `PillNav` default variant sits under `RankingListSwitcher` and above `FilterForm`. Native `<details>` has no link in `<summary>`. The panel has a real table with caption and tfoot. `.unitCode` copies `.tier` tokens with margin 4px; `.notCounted` uses a token colour; no hex (T6). vi/en keys sit only under `rankings`.
- Not verified here (browser): 390 px overflow, axe, focus ring. Lead runs the admin browser + client Playwright specs.

## Tests run
- `pnpm --filter @kamito/ranking-engine test`: 57/57 pass.
- API e2e on `kamito_tt_w1p36c_test` (`db:print-target` checked): `ranking-unit-table`, `public-unit-rankings`, `units`: 28/28 pass.

## Recommended actions
1. M1: freeze the rule on the snapshot (same migration, before merge).
2. M2: tie order in both readers.
3. M3: realistic gzip test; cap contributors if it fails.
4. L7, L3 copy; L4 DRY; rehearse rollback (L5).

## Unresolved questions
- Should the kind filter fall back to the player's stint of that kind when the entry unit has another kind (L2)?
- Should hidden units be excluded from new drafts (L6)?
