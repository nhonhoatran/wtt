# Phase 06a — Club / unit ranking table (BXH CLB / đơn vị) (P3)

**Status: merged into main `1ae447c`; V5 gate GREEN; unit-table client/admin browser specs and rollback rehearsal recorded** · **Priority P3** (row "BXH CLB" of plan.md P3) · **Effort ~3 d** · **Schema migration: YES** (additive, reserved timestamp `20261208130100`)
Cook: `/ck:cook f:\wtt\plans\261204-1108-vttf-boss-feedback-priorities\phase-06a-club-unit-ranking-table.md`
Blocked by: 02a (units, `Entry.unitId`, `PlayerUnitHistory`; on `main` 78045be). Runs in parallel with V5a (visual draw reveal), V5c (PWA), tail-fix bundle: see "Shared files" below.

## Context Links
- Gap analysis row C8 (`reports/gap-analysis-261204-boss-notes-vs-code.md`): player ranking ✅, "BXH CLB chưa có". plan.md P3 row. [decisions.md](decisions.md) (D2: unit = unit registered for the tournament, snapshot on `Entry`).
- Units: [phase-02a](phase-02a-units-catalog-player-unit-history-and-entry-unit.md), `packages/db/prisma/schema/units.prisma`, `apps/api/src/modules/units/{units.service.ts,entry-unit-default.ts}`, `packages/shared/src/unit-contract.ts`.
- Ranking data model: `packages/db/prisma/schema/rankings.prisma` (`RankingList`, `RankingPointsEarned` with `entryId`, `RankingSnapshot` DRAFT/PUBLISHED, `RankingSnapshotRow`), immutability triggers in `packages/db/prisma/migrations/20261113091336_add_ranking_ledger_and_snapshots/migration.sql:122-164`.
- Engine: `packages/ranking-engine/src/{snapshot-builder.ts,competition-rank.ts,types.ts,index.ts}`.
- Worker snapshot path: `apps/worker/src/processors/ranking-snapshot-processor.ts` (`buildSnapshot`), `apps/worker/src/ranking/{load-snapshot-ledger.ts,write-snapshot-rows.ts}`, `apps/worker/src/ranking-worker.ts` (job `RANKING_SNAPSHOT_JOB`).
- API: `apps/api/src/modules/ranking-lists/*`, `apps/api/src/modules/ranking-snapshots/{ranking-snapshots-query.service.ts,admin-ranking-snapshots.controller.ts,ranking-snapshot-publish.service.ts}`, `apps/api/src/modules/public-rankings/*`, `packages/shared/src/public-ranking-contract.ts`.
- Docs: `docs/architecture-competition-and-public.md` (ranking section ~L137-166), `docs/public-site.md#xếp-hạng-và-hồ-sơ-vđv-phase-10`, `docs/cache-revalidation.md`.
- UI checklist: [ui-consistency-checklist-p06a.md](ui-consistency-checklist-p06a.md).

## Overview
A per-list, opt-in unit table built from the **same ledger, in the same worker job, frozen in the same snapshot** as the player table. Each ledger row is attributed to the unit the player represented **at that event** (entry unit; else the player's stint covering the earned date), so later transfers never move old points. Units are ranked by sum of all contributions or sum of the top N players. Public: a "Đơn vị" view next to the player view of a list, with per-unit drill-down to contributing players. Off by default: no flag → no extra queries, no unit rows, no public tab.

Note: `RankingList.method` mentioned in plan.md does **not** exist yet (ELO is a separate P3 item). This phase does not add it.

## Key Insights
- Public ranking = latest PUBLISHED snapshot, never live ledger (docs L137). So unit rows must be **snapshot rows** too, written by `buildSnapshot`, frozen by the same trigger, published by the same `publish` step. Computing the unit table live at read time would make it disagree with the published player table. Rejected.
- `RankingPointsEarned.entryId` → `Entry.unitId` gives "unit at time of event" for free. Pre-02a entries and MANUAL rows have no entry unit → fallback to `PlayerUnitHistory` stint with `fromDate ≤ earnedAt ≤ coalesce(toDate, ∞)`. Neither → unattributed (not counted).
- Doubles: ledger already has one row per player; a pair from two units (entry unit null after 02a "ambiguous") falls back to each player's own stint, so each half goes to its own unit. A same-unit pair counts both players (sum of players, not entries).
- Ledger is unchanged → no recompute/dirty marks for unit config edits; only a **new draft** reflects config changes. `rankingTargets` in `ranking-lists.service.ts` stays as is.
- Unit names are frozen into the row (code, name, nameEn, kind) like event names in the player breakdown, so renaming a unit later does not edit a published period, and `unit.write` needs no new cache tags.
- Snapshot row trigger function `ranking_snapshot_row_guard()` only reads `"snapshotId"` → reuse it for the new table (DRY). Its message names `RankingSnapshotRow`; acceptable, noted in a SQL comment.
- No AppSetting needed: switch lives on `RankingList` (per list), default off. No cache-tag builder change: publish already tags `ranking(code)`, list edits tag `rankingList.write` (same `ranking(code)`).

## Requirements
Functional
1. `RankingList` gains `unitTableEnabled` (false), `unitAggregation` (`ALL` | `TOP_N`, default `ALL`), `unitTopN` (null; 1..50, required when `TOP_N`), `unitTableKind` (`UnitKind?`, null = every kind).
2. Draft build for a list with `unitTableEnabled` writes `RankingSnapshotUnitRow`s; disabled list writes none and runs no extra query.
3. Attribution per ledger row valid on `asOf`: `entry.unitId ?? stintAt(player, earnedAt) ?? none`; then drop when `unitTableKind` set and the unit kind differs.
4. Unit points: `ALL` = sum of all player contributions; `TOP_N` = sum of the N highest player contributions (players beyond N listed, flagged not counted). Competition rank (1,2,2,4) on points; display tie order: fewer players counted, then unit name (vi collator).
5. `previousRank`/`movement` vs unit rows of the latest PUBLISHED snapshot of the list (same rule as players; null when that snapshot has no unit rows).
6. Admin: list form fields; snapshot preview tab "Đơn vị" with expandable contributors; count "Số đơn vị".
7. Public: `GET /public/rankings/:listCode/units?page&pageSize` (404 when list inactive or table disabled); client `/[locale]/rankings/[listCode]/units` with drill-down; view switch "Vận động viên / Đơn vị" on both pages only when enabled.
8. Deleting a unit used in any snapshot unit row → 409 `IN_USE` (existing catalog usage path).

Non-functional
- Off = today: no behaviour, payload or query change for disabled lists, except the additive `hasUnitTable: false` field on `PublicRankingListInfo`.
- Draft build time +<10% on `ranking-performance.e2e-spec.ts` world when enabled (one extra ledger query + one stint query).
- Public unit page gzip body within the existing 80 KiB budget at page size default.
- Files <200 lines; Vietnamese UI copy (client vi + en).

## Architecture
```
RankingPointsEarned (valid on asOf) ──┬─► buildSnapshotRows (unchanged) ─────────────► RankingSnapshotRow
   + entry.unitId (only if enabled)   │
PlayerUnitHistory (players in ledger) ┴─► attributeLedgerUnit (engine, pure)
Unit (id→code,name,nameEn,kind)          └─► buildUnitSnapshotRows(rule, kind filter, previousUnitRanks)
                                              └─► RankingSnapshotUnitRow (same tx, same DRAFT) ──publish──► immutable
Public: GET /public/rankings/:code/units → latest PUBLISHED snapshot unit rows → contributors joined to Player (PUBLIC_PLAYER_SELECT)
Admin:  GET /admin/ranking-snapshots/:id/unit-rows (rankings.read) → rows + contributor names
```
Data flow in `buildSnapshot` (worker): load list incl. unit config → (dirty recompute, unchanged) → `Promise.all([loadSnapshotLedger, loadPreviousRanks, enabled ? loadUnitContributionInput : null])` → engine → one transaction: advisory lock, `replaceDraftSnapshot(..., unitRows)` writes both row sets. Return value adds `unitRows` and `unitUnattributed` (job result, logged).

Engine contract (new `packages/ranking-engine/src/unit-table.ts` + `unit-snapshot-builder.ts`):
```ts
export type UnitAggregation = 'ALL' | 'TOP_N';
export interface UnitStint { unitId: string; fromDate: IsoDate; toDate: IsoDate | null }
export interface UnitInfo { id: string; code: string; name: string; nameEn: string | null; kind: string }
export interface UnitLedgerRow { id: string; playerId: string; points: number; earnedAt: IsoDate; expiresAt: IsoDate; entryUnitId: string | null }
export function attributeLedgerUnit(row: UnitLedgerRow, stints: readonly UnitStint[]): string | null;
export interface UnitContributor { playerId: string; points: number; results: number; counted: boolean }
export interface UnitSnapshotRowDraft { unitId: string; unitCode: string; unitName: string; unitNameEn: string | null; unitKind: string;
  rank: number; previousRank: number | null; movement: number | null; points: number; playersCounted: number; contributors: UnitContributor[] }
export function buildUnitSnapshotRows(input: { ledger: UnitLedgerRow[]; asOf: IsoDate; stints: ReadonlyMap<string, UnitStint[]>;
  units: ReadonlyMap<string, UnitInfo>; rule: { aggregation: UnitAggregation; topN: number | null; kind: string | null };
  previousRanks: ReadonlyMap<string, number> }): { rows: UnitSnapshotRowDraft[]; unattributed: number };
```
Ranking reuses `competitionRank` by mapping `{ playerId: unitId, total, counted: playersCounted, fullName: unitName }` (comment says why; no change to `competition-rank.ts`).

Schema (in `rankings.prisma`; enum `UnitAggregation` there too):
```prisma
// RankingList additions
unitTableEnabled Boolean         @default(false)  // unit table built with each draft (06a)
unitAggregation  UnitAggregation @default(ALL)
unitTopN         Int?                             // 1..50 (CHECK in SQL); required when TOP_N (service)
unitTableKind    UnitKind?                        // null = every unit kind
model RankingSnapshotUnitRow {
  snapshotId String  snapshot RankingSnapshot @relation(fields: [snapshotId], references: [id], onDelete: Cascade)
  unitId String      unit Unit @relation(fields: [unitId], references: [id], onDelete: Restrict)
  unitCode String  unitName String  unitNameEn String?  unitKind UnitKind   // frozen labels
  rank Int  previousRank Int?  movement Int?  points Int  playersCounted Int
  contributors Json  // [{playerId, points, results, counted}] points desc
  @@id([snapshotId, unitId])  @@index([snapshotId, rank])  @@index([unitId]) }
// RankingSnapshot.unitRows RankingSnapshotUnitRow[]; Unit.snapshotUnitRows RankingSnapshotUnitRow[]
```
Public contract (additive, `public-ranking-contract.ts`): `PublicRankingListInfo.hasUnitTable: boolean`; `PublicUnitRankingContributor { player: PublicRankingPlayer; points: number; results: number; counted: boolean }`; `PublicUnitRankingRow { rank; previousRank; movement; points; playersCounted; unit: PublicUnit; unitKind: 'PROVINCE'|'SECTOR'|'CLUB'; contributors: PublicUnitRankingContributor[] }`; `PublicUnitRankingList extends Omit<PublicRankingTop,'items'> { items: PublicUnitRankingRow[]; page; pageSize; total; aggregation: 'ALL'|'TOP_N'; topN: number|null }`.
Shared constants (new `packages/shared/src/ranking-unit-table.ts`): `UNIT_AGGREGATIONS = ['ALL','TOP_N'] as const`, `UNIT_AGGREGATION_LABELS` ("Cộng điểm mọi VĐV", "Cộng điểm N VĐV cao nhất"), `UNIT_TOP_N_MAX = 50`.

## Switch
| Key | Default | Where read | Effect |
|---|---|---|---|
| `RankingList.unitTableEnabled` | false | worker `buildSnapshot`, public list info, public units endpoint | off: no unit rows, no tab, endpoint 404; on: unit rows from the next draft |
| `RankingList.unitAggregation` / `unitTopN` | ALL / null | worker | sum rule (next draft only) |
| `RankingList.unitTableKind` | null | worker | restrict table to one unit kind |
Turning the flag off hides the public view immediately (tag `rankingList.write`); published unit rows stay in DB.

## Related Code Files
- **Create:**
  - DB: `packages/db/prisma/migrations/20261208130100_add_ranking_unit_table/migration.sql`
  - Engine: `packages/ranking-engine/src/{unit-table.ts,unit-snapshot-builder.ts,unit-snapshot-builder.test.ts,unit-attribution.test.ts}` (`unit-table.ts` = types + `attributeLedgerUnit`)
  - Shared: `packages/shared/src/{ranking-unit-table.ts,ranking-unit-table.test.ts}`
  - Worker: `apps/worker/src/ranking/load-unit-contributions.ts` (ledger+entry unit, stints, units, previous unit ranks)
  - API: `apps/api/src/modules/public-rankings/{public-unit-rankings.query.ts,public-unit-ranking.serializer.ts}`, `apps/api/src/modules/ranking-snapshots/ranking-snapshot-unit-rows.query.ts`, `apps/api/test/{ranking-unit-table.e2e-spec.ts,public-unit-rankings.e2e-spec.ts}`, `apps/api/test/support/ranking-unit-fixtures.ts`, `apps/api/test/playwright/{ranking-unit-table.seed.ts,ranking-unit-table.cleanup.seed.ts}`
  - Admin: `apps/admin/src/resources/ranking-lists/ranking-list-unit-table-fields.tsx`, `apps/admin/src/pages/ranking/{snapshot-unit-rank-table.tsx,snapshot-unit-contributors-table.tsx}`, `apps/admin/test/browser/ranking-unit-table.browser.mjs`
  - Client: `apps/client/src/app/[locale]/rankings/[listCode]/units/page.tsx`, `apps/client/src/components/rankings/{ranking-view-switch.tsx,unit-ranking-accordion-list.tsx,unit-ranking-row-summary.tsx,unit-contributors-panel.tsx}`, `apps/client/tests/e2e/rankings-unit-table.spec.ts`
- **Modify:**
  - DB: `packages/db/prisma/schema/{rankings.prisma,units.prisma}` (back-relation only)
  - Engine: `packages/ranking-engine/src/index.ts` (2 export lines)
  - Shared: `packages/shared/src/{index.ts,public-ranking-contract.ts}`
  - Worker: `apps/worker/src/processors/ranking-snapshot-processor.ts`, `apps/worker/src/ranking/write-snapshot-rows.ts` (optional `unitRows`)
  - API: `apps/api/src/modules/ranking-lists/{ranking-list-dtos.ts,ranking-lists.service.ts}`, `apps/api/src/modules/ranking-snapshots/{admin-ranking-snapshots.controller.ts,ranking-snapshots-query.service.ts (INCLUDE _count unitRows),ranking-snapshots.module.ts,ranking-snapshot-publish.service.ts (audit after.unitRows)}`, `apps/api/src/modules/public-rankings/{public-rankings.controller.ts,public-rankings.module.ts,public-ranking.serializer.ts (list select + hasUnitTable)}`, `apps/api/src/modules/units/units.service.ts` (usage `snapshotUnitRows`)
  - Admin: `apps/admin/src/resources/ranking-lists/ranking-list-form.tsx` (record type + mount fields + initial values), `apps/admin/src/pages/ranking/{snapshot-preview-page.tsx,ranking-snapshots-page.tsx (SnapshotRecord._count.unitRows)}`
  - Client: `apps/client/src/app/[locale]/rankings/[listCode]/page.tsx` (mount view switch), `apps/client/src/components/rankings/ranking-accordion.module.css` (unit badge, not-counted row), `apps/client/src/lib/public-data.ts` (`getUnitRankingList`), `apps/client/src/i18n/{vi,en}.json` (`rankings.views.*`, `rankings.units.*`), `apps/client/tests/e2e/support/api-world-runner.ts` (seed union)
- **Delete:** none.
- **Must not touch:** `packages/ranking-engine/src/{snapshot-builder.ts,competition-rank.ts,types.ts}`, `apps/worker/src/ranking/load-snapshot-ledger.ts`, recompute/ledger files, `cache-tags.ts`, `route-tag-coverage.ts`, settings registry, `docs/**` (docs-manager after).

### Shared files with parallel lanes (V5a draw reveal, V5c PWA, tail-fix)
| File | 06a change | Conflict risk | Rule |
|---|---|---|---|
| `apps/client/src/i18n/{vi,en}.json` | add keys under `rankings` only | V5a/V5c add keys elsewhere → textual merge | append inside `rankings`, never reorder; run `i18n-keys.test.ts` after merge |
| `packages/shared/src/index.ts` | 1 export line | V5a may add exports | append at end; trivial merge |
| `packages/db/prisma/schema/units.prisma` | 1 relation line | none expected | — |
| Migration folder | `20261208130100` reserved | V5a/V5c have no migration planned; tail-fix none | if another lane takes `…130000`, keep order; create migration **last**, against `main` at merge time |
| `cache-tags.ts`, `route-tag-coverage.ts`, `app-setting-registry.ts`, admin `audit-log-labels.ts` | **not touched** | — | new admin route is GET only; list PATCH already tagged; audit actions reuse `ranking.list.update` |
| Client `lib/public-data.ts` | 1 new fetcher | V5c (PWA offline) may touch fetch policy | add function at end of ranking block |

## Implementation Steps
1. **Tests first (F = must fail on HEAD):** engine `unit-attribution.test.ts`, `unit-snapshot-builder.test.ts`; shared `ranking-unit-table.test.ts`; API `ranking-unit-table.e2e-spec.ts` skeleton.
2. **Schema + migration** (`prisma migrate dev --create-only --name add_ranking_unit_table` on `_test`, rename folder to `20261208130100_add_ranking_unit_table`). Check SQL contains only: enum `UnitAggregation`, 4 `RankingList` columns, table + FKs + indexes. Hand-append: `ALTER TABLE "RankingList" ADD CONSTRAINT "RankingList_unitTopN_check" CHECK ("unitTopN" IS NULL OR "unitTopN" BETWEEN 1 AND 50);` and `CREATE TRIGGER "RankingSnapshotUnitRow_immutable_guard" BEFORE INSERT OR UPDATE OR DELETE ON "RankingSnapshotUnitRow" FOR EACH ROW EXECUTE FUNCTION "ranking_snapshot_row_guard"();` (comment: function only reads snapshotId). Append rollback block (below).
3. **Engine.** `attributeLedgerUnit`: entry unit if non-null, else first stint with `fromDate ≤ earnedAt` and (`toDate` null or `earnedAt ≤ toDate`), else null. `buildUnitSnapshotRows`: filter `earnedAt ≤ asOf < expiresAt` (same as players), attribute, drop unknown unit ids and kind mismatch (count as unattributed), group unit→player (sum points, count rows), sort contributors points desc then playerId, mark `counted` (ALL: all; TOP_N: first N), unit total = sum counted, `playersCounted` = counted count, rank via `competitionRank`, previous/movement from map. Units with total 0 and no contributors never appear; a unit whose counted total is 0 (all 0-point rows) still appears (players earned 0 = rule says 0).
4. **Shared:** constants + contract types; export.
5. **Worker.** `load-unit-contributions.ts`: (a) `rankingPointsEarned.findMany` same `where` as `loadSnapshotLedger`, select `id, playerId, points, earnedAt, expiresAt, entry: { select: { unitId } }`; (b) `playerUnitHistory.findMany({ where: { playerId: { in } } })` grouped by player; (c) `unit.findMany` for referenced ids; (d) previous unit ranks from latest PUBLISHED snapshot (same order as `loadPreviousRanks`). `buildSnapshot`: select `unitTableEnabled, unitAggregation, unitTopN, unitTableKind`; when enabled, load in the existing `Promise.all`, build, pass `unitRows` to `replaceDraftSnapshot`; return `{ outcome, snapshotId, rows, unitRows, unitUnattributed }`. `replaceDraftSnapshot`: after player rows, batch `createMany` unit rows (same batch size). Disabled path byte-identical behaviour.
6. **API admin.** DTO: `unitTableEnabled?: boolean`, `unitAggregation?: enum`, `unitTopN?: int 1..50 | null`, `unitTableKind?: enum | null`. Service `prepare`: merge with `existing`; if final aggregation `TOP_N` and final topN null → `fieldError('unitTopN', 'Nhập số VĐV được tính (1–50)')`. No `rankingTargets` change. `RankingSnapshotUnitRowsQuery.rows(snapshotId, query)`: paged, sort `rank|points|movement`, search `q` on `unitName|unitCode`; contributors resolved to `{id, code, fullName}` in one `player.findMany`. Controller `GET :id/unit-rows` `@RequirePermission('rankings','read')`. `INCLUDE._count` + `unitRows`. Publish audit `after.unitRows`. `units.service.ts` usage adds `snapshotUnitRows`.
7. **API public.** `PUBLIC_RANKING_LIST_SELECT` + `unitTableEnabled`; `toPublicRankingList` → `hasUnitTable`. `PublicUnitRankingsQuery.list(code, query)`: list `isActive && unitTableEnabled` else null (controller 404 like `list`); latest PUBLISHED snapshot; paged unit rows (`pageWindow`, page size = `tournamentSettings.publicListPageSize`, `publicPageSize` cap 100); load contributor players `PUBLIC_PLAYER_SELECT` in one query; serializer validates JSON shape (untrusted, like `publicBreakdown`), never spreads keys, drops entries whose player row is missing. Controller route `@Get('rankings/:listCode/units')` declared **before** nothing conflicting (`:listCode` route has no sub-path; Nest matches exact).
8. **Admin UI** (checklist first): `ranking-list-unit-table-fields.tsx` mounted after "Phân biệt hạng trong vòng bảng": Switch "Bảng xếp hạng đơn vị"; when on (`Form.useWatch`): Radio "Cách cộng điểm đơn vị", InputNumber "Số VĐV được tính" (TOP_N only, suffix "VĐV"), Select "Loại đơn vị" (allowClear, placeholder "Mọi loại", `UNIT_KIND_LABELS`); extra hint "Áp dụng từ bản nháp dựng sau. Kỳ đã công bố giữ nguyên." Create initial values `unitTableEnabled: false, unitAggregation: 'ALL'`. Snapshot preview: `Descriptions` item "Số đơn vị" when `_count.unitRows > 0`; `Tabs` "Vận động viên" (existing `SnapshotRankTable`) / "Đơn vị" (`SnapshotUnitRankTable`) only when unit rows exist, else render as today. Unit table: Hạng, Biến động (`SnapshotMovementCell`), Đơn vị (`code · name`), Loại, Số VĐV tính, Điểm; expandable `SnapshotUnitContributorsTable` (VĐV via `playerCodeName`, Số kết quả, Điểm, Tính vào tổng: "Có"/"Không").
9. **Client UI** (checklist first): `getUnitRankingList(code, query)` tags identical to `getRankingList`. `ranking-view-switch.tsx` = `PillNav` (pill) label `rankings.views.label`, items "Vận động viên" `/rankings/:code`, "Đơn vị" `/rankings/:code/units`; rendered under `RankingListSwitcher` on both pages only when `list.hasUnitTable`. Units page: same header, switcher, view switch, note line describing the rule ("Tổng điểm {n} VĐV cao nhất của mỗi đơn vị" / "Tổng điểm mọi VĐV của đơn vị") + "Điểm tính cho đơn vị VĐV đăng ký ở từng giải.", result count, `UnitRankingAccordionList` (native `<details>`, same grid as players: rank, change, unit name + code badge, kind, players counted, points, chevron), panel = table of contributors (VĐV link when slug, Số giải, Điểm, not-counted row text "Không tính"), `PaginationLinks`, snapshot note. No search/filter (YAGNI). Metadata: `${t.rankings.units.title} ${name}`. Not in sitemap.
10. **i18n** vi/en under `rankings`: `views.label` "Chọn cách xem"/"Choose view", `views.players` "Vận động viên"/"Players", `views.units` "Đơn vị"/"Units", `units.title` "Bảng xếp hạng đơn vị"/"Unit rankings", `units.unit` "Đơn vị"/"Unit", `units.kind` "Loại"/"Type", `units.kinds.{PROVINCE,SECTOR,CLUB}` "Tỉnh/Thành phố"/"Province", "Ngành"/"Sector", "Câu lạc bộ"/"Club", `units.players` "Số VĐV tính"/"Players counted", `units.ruleAll` "Điểm đơn vị là tổng điểm của mọi VĐV."/"Unit points are the total of all players.", `units.ruleTopN` "Điểm đơn vị là tổng điểm của {n} VĐV cao nhất."/"Unit points are the total of the top {n} players.", `units.attribution` "Điểm được tính cho đơn vị mà VĐV đăng ký ở từng giải."/"Points count for the unit the player registered with at each event.", `units.contributorsTitle` "VĐV đóng góp – {name}"/"Contributing players – {name}", `units.counted` "Tính"/"Counted", `units.notCounted` "Không tính"/"Not counted", `units.empty` "Kỳ chốt này chưa có bảng đơn vị."/"This period has no unit table yet.".
11. **Verify UI** with `ui-consistency:verifying` (admin desktop + 390 px; client 390×844, 1440).
12. **Docs** (docs-manager after merge): ranking section in `architecture-competition-and-public.md`, `public-site.md`, migration runbook entry, changelog.

## Rollback SQL (comment block at end of migration; rehearse `BEGIN … ROLLBACK` and once `COMMIT` + redeploy on `_test`)
```sql
-- 0. Export RankingSnapshotUnitRow if published rows exist (published periods lose their unit table).
DROP TRIGGER "RankingSnapshotUnitRow_immutable_guard" ON "RankingSnapshotUnitRow";
DROP TABLE "RankingSnapshotUnitRow";
ALTER TABLE "RankingList" DROP CONSTRAINT "RankingList_unitTopN_check";
ALTER TABLE "RankingList" DROP COLUMN "unitTableEnabled", DROP COLUMN "unitAggregation", DROP COLUMN "unitTopN", DROP COLUMN "unitTableKind";
DROP TYPE "UnitAggregation";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261208130100_add_ranking_unit_table';
```
Order: code rollback (revert merge) first, then SQL; old code never reads these. Soft rollback without SQL: set `unitTableEnabled=false` on every list.

## Todo List
- [ ] F tests red on HEAD (engine, shared, API e2e)
- [x] schema + migration `20261208130100` + rollback rehearsed on `_test`
- [x] engine attribution + unit snapshot builder
- [x] shared constants + public contract
- [x] worker loader + `buildSnapshot` + `replaceDraftSnapshot`
- [x] API list config validation, admin unit-rows, public units endpoint, unit usage guard
- [x] Admin form fields + snapshot “Đơn vị” tab (browser gate passed)
- [ ] Complete admin visual-checklist verification (partial code/UI checks exist)
- [x] Client units page + view switch + i18n; desktop/mobile Playwright includes no-JS, 390px fit and axe
- [ ] Complete client visual-checklist verification beyond those automated cases
- [x] admin browser spec, client Playwright spec
- [x] docs-manager handoff

## Success Criteria
Engine unit (F):
- `unit-attribution.test.ts`: entry unit wins over stint; null entry → stint covering `earnedAt` (inclusive both ends); open stint; earnedAt before first stint → null; transfer after event keeps old unit.
- `unit-snapshot-builder.test.ts`: ALL sum; TOP_N=2 with 3 players → top 2 counted, 3rd `counted:false`, `playersCounted=2`; ties 1,2,2,4 and tie display order; player split across two units (transfer inside validity window); expired / future rows ignored; unattributed + kind-mismatch counted in `unattributed`; previousRank/movement; empty ledger → `[]`.
- Regression: `snapshot-and-rank.test.ts`, `rule-and-points.test.ts`, `stage-reached.test.ts` unchanged and green.

API e2e (real Postgres + worker kit):
- **F** `ranking-unit-table.e2e-spec.ts`: flag off → draft has 0 unit rows and job result equals today's shape plus `unitRows: 0`; flag on → rows; entry unit beats current stint after a transfer; pre-02a entry (null unit) falls back to stint; doubles pair from two units splits; TOP_N; kind filter; published unit rows immutable (INSERT/UPDATE/DELETE → `integrity_constraint_violation`); DRAFT delete cascades; next period movement; list PATCH `TOP_N` without topN 422, topN 51 → 422, CHECK holds on raw SQL; `GET /admin/ranking-snapshots/:id/unit-rows` needs `rankings.read` (403 otherwise), sorts and searches; unit delete in use → 409 `IN_USE`; publish audit has `unitRows`.
- **F** `public-unit-rankings.e2e-spec.ts`: 404 when disabled/inactive/unknown; list info `hasUnitTable`; paging; private player contributor has no slug/photo; merged player no link; malformed contributors JSON dropped not spread; gzip body < 80 KiB for 60 units × 20 contributors.
- Regression: `public-rankings.e2e-spec.ts` (adjust only for additive `hasUnitTable`), `public-ranking-payload`, `ranking-admin-snapshots`, `ranking-admin-lists-rules`, `ranking-snapshot-immutability`, `ranking-triggers`, `ranking-flow`, `ranking-performance`, `units.e2e-spec.ts`, `cache-tags-coverage.e2e-spec.ts`.

Admin browser (mocked routes) **F** `ranking-unit-table.browser.mjs`: switch reveals fields; TOP_N shows N input and sends `{unitTableEnabled:true, unitAggregation:'TOP_N', unitTopN:3}`; off hides fields and sends `unitTableEnabled:false`; snapshot without unit rows has no tabs (today's DOM); with unit rows "Đơn vị" tab lists rows and expands contributors; 390 px no horizontal page scroll. Regression: `ranking-board-page-reset`, `ranking-date-context`.

Client Playwright **F** `rankings-unit-table.spec.ts` (seed `ranking-unit-table.seed.ts`): disabled list → no view switch, `/units` 404; enabled → switch on both pages with `aria-current`; unit row disclosure opens without JS and shows contributors with profile link and "Không tính" row; paging links; 390×844 no horizontal scroll; axe clean on the units page. Regression: `rankings-and-players.spec.ts`, `accessibility.spec.ts`, `i18n-keys.test.ts`.

Gate commands (lead sets env; `_test` DB only):
```bash
pnpm --filter @kamito/ranking-engine test && pnpm --filter @kamito/shared test && pnpm typecheck && pnpm lint
pnpm --filter @kamito/api exec vitest run test/ranking-unit-table.e2e-spec.ts test/public-unit-rankings.e2e-spec.ts test/public-rankings.e2e-spec.ts test/public-ranking-payload.e2e-spec.ts test/ranking-admin-snapshots.e2e-spec.ts test/ranking-admin-lists-rules.e2e-spec.ts test/ranking-snapshot-immutability.e2e-spec.ts test/ranking-flow.e2e-spec.ts test/units.e2e-spec.ts test/cache-tags-coverage.e2e-spec.ts
pnpm --filter @kamito/worker test && pnpm --filter @kamito/admin test && pnpm --filter @kamito/client test
node --test --test-concurrency=1 apps/admin/test/browser/ranking-unit-table.browser.mjs
pnpm --filter @kamito/client exec playwright test tests/e2e/rankings-unit-table.spec.ts tests/e2e/rankings-and-players.spec.ts
```

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Most historic entries have `unitId` null and no stints → near-empty table | H×M | Stint fallback; admin job result `unitUnattributed`; runbook: run 02a backfill + "Điền đơn vị" before enabling; table stays off by default |
| Unit table built from a ledger read that differs from the player read (two queries) | L×M | Same `where`; sub-events were cleaned just before; snapshot lock unchanged; documented |
| Reused trigger function message names wrong table | L×L | SQL comment; error code is what tests assert |
| Additive `hasUnitTable` breaks strict `toEqual` tests/consumers | M×L | Update affected expectations only; client ignores unknown fields |
| Doubles double-counting perceived as unfair | M×M | Rule shown on page; TOP_N counts players; open question to BTC |
| Migration ordering with parallel lanes | L×H | Reserved timestamp; create migration last on top of current `main`; inspect SQL for foreign objects |
| Payload size with big provinces | M×M | Paging + gzip test; contributors only id/points (names joined) |
| Unit delete now blocked by snapshot rows | L×L | Expected (history); usage check gives 409 not 500 |

## Security Considerations
- Public endpoint exposes only PUBLISHED snapshot data; contributors go through `PUBLIC_PLAYER_SELECT`/`toPublicPlayer` (private profile: name only, no link/photo, same as player table). No ids, no stint notes, no player club field beyond what player rows already show.
- Frozen JSON treated as untrusted (shape-checked, no key spread). `listCode` validated by existing `isUrlPart` client-side; API uses Prisma params only.
- Admin config writes behind existing ranking-lists permissions + audit `ranking.list.update` (diff includes new fields). Unit rows read behind `rankings.read`. Immutability enforced in DB, not only in code.

## Next Steps
- Dependencies: none beyond 02a on `main`. After: docs-manager; BTC decides when to enable on real lists after unit backfill.
- Follow-ups (not in scope): unit card on rankings overview/home; sitemap entries; showing unattributed points count in admin; unit table in exports/PDF; ELO (`RankingList.method`) remains its own P3 item.

## Decisions made in this plan
1. Unit rows are snapshot rows (frozen, published with the player table), not computed live.
2. Attribution = `Entry.unitId` → stint at `earnedAt` → none. No per-list switch for the fallback.
3. Contributors = players (doubles count each player); TOP_N picks players, not entries.
4. Config on `RankingList` (per list) instead of AppSetting; default off; changes apply from the next draft.
5. Optional `unitTableKind` filter included (provinces and clubs should not be mixed in one table).
6. Unit labels frozen in rows; renames do not alter published periods; no new cache tags.
7. Public view as separate URL `/rankings/:code/units` with `PillNav` pill switch; no search/filter on unit view.
8. Reuse `competitionRank` and `ranking_snapshot_row_guard()` instead of new copies.

## Unresolved questions
- Doubles lists: should a same-unit pair count once (entry) instead of twice (players)? Plan: players.
- Should 0-unit "unattributed" points be visible to BTC in the admin preview (needs a column on `RankingSnapshot`)? Plan: job result + worker log only.
- Default N for TOP_N suggested to BTC (3? 5?). Plan: no default, admin must enter.
- Show unit table on the public rankings overview / home? Plan: no (follow-up).

## PM sync — 2026-12-09

V5 hand-back records client 42/42 and admin 5/5 after fixes, followed by the full integration gate (unit-table spec also present in raw client log). Two migrations were rollback-rehearsed on `_test`. Phase 08 later adds owner-selected club-rule options. Historical red-on-base evidence and a complete calibrated checklist hand-back are not inferred from green tests.
