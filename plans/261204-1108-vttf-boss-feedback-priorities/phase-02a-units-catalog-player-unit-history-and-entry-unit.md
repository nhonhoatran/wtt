# Phase 02a — Units catalog, player unit history and entry unit (Group V2-A)

**Status: Done, merged into main (78045be, 2026-12-05)** · **Priority P1** · **Effort ~2.5 d** · **Schema migration: YES** (additive: enum `UnitKind`; tables `Unit`, `PlayerUnitHistory`; columns `Entry.unitId`, `Team.unitId`; one partial unique index + one CHECK in SQL)
Cook: `/ck:cook --parallel f:\wtt\plans\261204-1108-vttf-boss-feedback-priorities\phase-02a-units-catalog-player-unit-history-and-entry-unit.md`
Blocked by: V0 (W8 landed on `main`) + V1 gate. Parallel with 02d (file-disjoint). Migration order inside V2-A: **02a first**, then 02d.

## Context Links
- Plan D2 (`plan.md` "Quyết định"), gap analysis A3/C6 (`reports/gap-analysis-261204-boss-notes-vs-code.md`).
- Schema: `packages/db/prisma/schema/players-and-entries.prisma` (Player `club String?` + `@@index([club])`, Entry), `teams.prisma` (Team `club`), `draws-and-matches.prisma` (199 lines: Draw model moves out here, see step 1).
- Catalog pattern: `apps/api/src/modules/tiers/*`, `apps/api/src/common/crud/{catalog-crud.ts,catalog-fields.ts}`, `apps/admin/src/resources/{tiers/*,catalog-routes.tsx}`.
- Entry creation sites: `apps/api/src/modules/entries/entry-creation.service.ts:39-67` (also used by online-registration approval), `apps/api/src/modules/teams/team-entry.service.ts:68-80`, `apps/worker/src/import/commit-entry-write.ts:100`.
- Import header check is positional and strict: `apps/worker/src/import/xlsx-row-reader.ts:29-33` over `packages/shared/src/import-columns.ts`.
- Public profile: `apps/api/src/modules/public-players/{public-player-profile.query.ts,public-player.serializer.ts}`, `packages/shared/src/public-ranking-contract.ts:86` (`PublicPlayerProfile`), `apps/client/src/components/players/player-hero.tsx:29`.
- Migration/rollback practice: `docs/architecture-data-and-media.md` "Migration W7", `scripts/rehearse-w7-rollback.mjs`, `docs/code-standards.md` "Database và migration".

## Overview
Federation-managed unit catalog (Đoàn/Tỉnh, Ngành, CLB), a dated unit history per player (transfers), and a per-entry unit snapshot that 02b/02c separate by. `Player.club` stays and keeps being written/read; it is only no longer the separation source. Backfill script proposes units from distinct `Player.club` values (dry-run CSV first).

## Key Insights
- Separation must use the unit **registered for this tournament** (D2) → snapshot on `Entry`, not a live join to the player's current unit.
- Team entries: unit lives on `Team.unitId` (default for its entry) and is snapshotted to `Entry.unitId` like singles; no Competitor column (Competitor is shared across sub-events, the unit is per registration).
- Pair from two units: auto-fill only when unambiguous; otherwise `null` + warning `ENTRY_UNIT_AMBIGUOUS`, BTC picks. Never refuse an entry for a missing unit (default = current behaviour).
- `draws-and-matches.prisma` is at 199 lines and 02b/02c (Draw) and 02e (Match) both need it → this phase moves the `Draw` model verbatim to a new `draws.prisma` (Prisma multi-file schema: no SQL diff). Housekeeping, not deletion.
- Shared files of V2 owned here so later groups never collide: `audit-log-labels.ts` (adds 02d `group.autoLot`, 02e `match.tieSides.set` labels up front) and client `i18n/{vi,en}.json` (adds 02d keys `groups.lotMark`, `groups.lotNote`).

## Requirements
```prisma
// units.prisma (new)
enum UnitKind { PROVINCE SECTOR CLUB }
model Unit { id String @id @default(uuid())  code String @unique  name String  nameEn String?  kind UnitKind
  isActive Boolean @default(true)  createdAt DateTime @default(now())  updatedAt DateTime @updatedAt
  history PlayerUnitHistory[]  entries Entry[]  teams Team[] }
// Current unit = the row with toDate NULL (partial unique index in SQL: one open row per player).
model PlayerUnitHistory { id String @id @default(uuid())  playerId String  player Player @relation(fields: [playerId], references: [id], onDelete: Cascade)
  unitId String  unit Unit @relation(fields: [unitId], references: [id], onDelete: Restrict)
  fromDate DateTime @db.Date  toDate DateTime? @db.Date  note String?  createdAt DateTime @default(now())
  @@index([playerId])  @@index([unitId]) }
// players-and-entries.prisma: Player.unitHistory PlayerUnitHistory[];
// Entry: // Unit registered for this sub-event (D2); snapshot, BTC-editable. Null = none.
//        unitId String?  unit Unit? @relation(fields: [unitId], references: [id], onDelete: Restrict)  @@index([unitId])
// teams.prisma: Team.unitId String?  unit Unit? @relation(fields: [unitId], references: [id], onDelete: Restrict)
```
SQL extras (hand-written in the migration): `CREATE UNIQUE INDEX "PlayerUnitHistory_open_key" ON "PlayerUnitHistory"("playerId") WHERE "toDate" IS NULL;` `ALTER TABLE "PlayerUnitHistory" ADD CONSTRAINT "PlayerUnitHistory_dates_check" CHECK ("toDate" IS NULL OR "toDate" >= "fromDate");`

Shared `packages/shared/src/unit-contract.ts` (exact names): `UNIT_KINDS`, `UNIT_KIND_LABELS` (`PROVINCE` "Tỉnh/Thành phố", `SECTOR` "Ngành", `CLUB` "Câu lạc bộ"), `createUnitBody {code: codeField-like, name 1..120, nameEn?, kind, isActive?}`, `updateUnitBody` (partial), `playerUnitStintBody {unitId uuid, fromDate YYYY-MM-DD, note? ≤200}`, `updatePlayerUnitStintBody {unitId?, fromDate?, toDate?: date|null, note?}`, `interface UnitBrief {id; code; name; nameEn: string|null; kind}`, `interface PlayerUnitStintView {id; unit: UnitBrief; fromDate; toDate: string|null; note: string|null}`, `UNIT_ERROR_CODES = ['UNIT_NOT_FOUND','UNIT_INACTIVE','UNIT_STINT_OVERLAP','UNIT_STINT_NOT_FOUND'] as const`, `normalizeUnitKey(text): string` (strip diacritics, lowercase, collapse spaces/punctuation, drop leading `clb|cau lac bo|club|doan|tp|thanh pho|tinh`).
Other contracts: `PublicPlayerProfile` + `unit: PublicUnit | null` and `unitHistory: {unit: PublicUnit; fromDate: string; toDate: string|null}[]` (`PublicUnit = {code; name; nameEn}`); team bodies + `unitId?: string|null`, `TeamView.unit: UnitBrief|null`; admin entry view + `unit: UnitBrief|null`.

## Architecture
```
Unit (catalog) ─┬─ PlayerUnitHistory (player, from, to)  ──current──┐
                │                                                  ▼
Entry create (admin / online approval / import / team) ── defaultEntryUnit(players|team) ─► Entry.unitId (snapshot)
                                                                  ▲ PATCH entry / "Điền đơn vị" bulk (nulls only)
02b/02c draw engine reads Entry.unitId only.   Public profile reads current + history (isPublicProfile only).
```
Lock order: history writes lock the `Player` row (order #5); entry writes keep SubEvent → Entry (unchanged). `defaultEntryUnit` lives in `apps/api/src/modules/units/entry-unit-default.ts` (pure: singles → current; pair → equal or the only non-null; else null + `ambiguous`).

## Switch
| Key | Default | Where read | Effect |
|---|---|---|---|
| none (data-driven) | no units / no stints | entry create, public profile | Without units nothing changes: `Entry.unitId` null, hero shows `club` as today, draws ignore units until 02b flags are on |
`Player.club` keeps its form field, import column and public display fallback (no drop).

## Related Code Files
- **Create:** `packages/db/prisma/schema/{units.prisma,draws.prisma}`; `packages/db/prisma/migrations/<ts>_add_units/migration.sql`; `packages/shared/src/unit-contract.ts` (+ `.test.ts`); `apps/api/src/modules/units/{units.module.ts,units.service.ts,admin-units.controller.ts,player-units.controller.ts,player-unit-history.service.ts,entry-unit-default.ts,entry-unit-default.test.ts}`; `apps/api/src/modules/entries/entry-unit-fill.ts`; `apps/api/test/{units.e2e-spec.ts,entry-units.e2e-spec.ts}`; `apps/api/test/support/unit-fixtures.ts`; `apps/admin/src/resources/units/{unit-list.tsx,unit-form.tsx}`; `apps/admin/src/components/unit-select.tsx`; `apps/admin/src/resources/players/{player-unit-history-section.tsx,player-unit-stint-modal.tsx}`; `apps/admin/src/pages/event-hub/entry-unit-cell.tsx`; `apps/admin/test/browser/{units-and-entry-unit.browser.mjs,units-and-entry-unit-support.mjs}`; `apps/client/src/components/players/player-unit-history.tsx`; `scripts/{backfill-units-from-club.mjs,backfill-units-from-club.test.mjs}`
- **Modify:** DB `packages/db/prisma/schema/{players-and-entries,teams,draws-and-matches}.prisma` · shared `packages/shared/src/{index.ts,import-columns.ts,import-columns.test.ts,public-ranking-contract.ts,team-contract.ts}` · API `apps/api/src/app.module.ts`, `apps/api/src/modules/entries/{entry-creation.service.ts,entry-dtos.ts,entry-view.ts,entries.service.ts,admin-entries.controller.ts}`, `apps/api/src/modules/teams/{team-entry.service.ts,team-view.ts}`, `apps/api/src/modules/players/player-views.ts`, `apps/api/src/modules/imports/import-template.service.ts`, `apps/api/src/modules/exports/entries-export.service.ts`, `apps/api/src/modules/public-players/{public-player-profile.query.ts,public-player.serializer.ts}`, `apps/api/src/modules/revalidation/{route-tag-coverage.ts,cache-tags.ts}` · worker `apps/worker/src/import/{xlsx-row-reader.ts,entry-row-mapper.ts,import-row-types.ts,validation-context.ts,commit-entry-write.ts}` · admin `apps/admin/src/resources/{catalog-routes.tsx,audit-logs/audit-log-labels.ts,players/player-edit.tsx}`, `apps/admin/src/pages/event-hub/{entry-columns.tsx,entry-labels.ts,add-entry-form.tsx,add-team-entry-form.tsx,entries-toolbar.tsx}` · client `apps/client/src/components/players/player-hero.tsx`, `apps/client/src/app/[locale]/players/[slug]/page.tsx`, `apps/client/src/i18n/{vi,en}.json`
- **Delete:** none
- **Must not touch:** `packages/competition-engine/**`, `apps/api/src/modules/{draws,groups,group-scoring-rules,match-results,matches}/**`, `tournament-catalog.prisma`, `groups-and-standings.prisma`, `tournament-event.prisma` (02d/02e), `docs/**`.

## Implementation Steps
1. **Schema.** Move the `Draw` model block (+ its comments) verbatim from `draws-and-matches.prisma` to `draws.prisma`; `prisma validate` and `migrate diff` must show no change for it. Add `units.prisma` + relations above.
2. **Migration** (serialize: start only when no other V2 phase is mid-migration): `prisma migrate dev --create-only --name add_units` on the `_test` DB; confirm the SQL only creates the enum/tables/columns/FKs/indexes of this phase (no `DROP`, no `*_single_default` change); hand-append the partial unique index + CHECK; append the rollback block (below) as a comment.
3. **Shared** `unit-contract.ts` (+ tests for bodies and `normalizeUnitKey`), export from `index.ts`; `import-columns.ts`: append `{ key: 'unitCode', header: 'Mã đơn vị', width: 12, optional: true }` as the **last** column (`optional` flag added to the column type).
4. **Units API** (Tier pattern, `CatalogCrudService`): `admin/units` list/get/create/update/delete, permission `tournaments` like other catalogs; list filters `isActive`, `kind`; search `code,name,nameEn`; `usage` = entries + teams + history → 409 `IN_USE`. `publicTags`: `unit.write` mutation in `cache-tags.ts` = profile tags of players with a stint in the unit (reuse the player-profile tag helper used by `player.update`).
5. **Player history API** `player-units.controller.ts` (permission `players`): `GET /admin/players/:id/units`, `POST` (transfer: closes the open stint at `fromDate − 1 day`; 422 `UNIT_STINT_OVERLAP` if the new `fromDate` ≤ the open stint's `fromDate` or overlaps a closed one), `PATCH /:stintId`, `DELETE /:stintId` (data correction). All under `SELECT … FROM "Player" … FOR UPDATE`; audit `player.unit.add|update|remove`; tags `player.update`. Merged players (`mergedIntoId`) → 409 like player edit.
6. **Entry unit.** `entry-dtos.ts`: create + update accept `unitId?: uuid|null` (active unit else 422 `UNIT_INACTIVE`/`UNIT_NOT_FOUND`). `entry-creation.service.ts`: `unitId = body.unitId !== undefined ? body.unitId : defaultEntryUnit(...)`; ambiguous → warning `ENTRY_UNIT_AMBIGUOUS` in the response `warnings`. Team create/update (`team-entry.service.ts`, `team-contract.ts`): `Team.unitId`, entry snapshot from it. `entry-view.ts` + `player-views.ts` return `unit`/current unit. `entries.service.ts` PATCH writes `unitId` with audit `entry.update`.
7. **Bulk fill** `POST /admin/sub-events/:id/entries/fill-units` (`tournaments.update`): under SubEvent lock, set `unitId` only where null and `defaultEntryUnit` is unambiguous; returns `{filled, ambiguous: entryIds}`; audit `entry.fillUnits`; route rule `none('entry units are not shown on public pages yet')`.
8. **Import (worker).** `xlsx-row-reader.ts`: header check skips an `optional` column whose header cell is empty (old 15-column files stay valid; a wrong non-empty header still fails). Mapper reads `unitCode`; `validation-context.ts` loads active units by upper-cased code; unknown → row error `Mã đơn vị "X" không có trong danh mục`; `commit-entry-write.ts` writes `unitId` = column unit ?? default. Template + export add the column.
9. **Public.** Profile query/serializer add current unit + history (public profiles only, already enforced); hero shows `unit.name` (locale `nameEn` fallback) instead of `club` when a unit exists; `player-unit-history.tsx` section "Lịch sử đơn vị" (`MM/YYYY – nay`). i18n keys (vi/en): `players.unit` "Đơn vị"/"Unit", `players.unitHistory` "Lịch sử đơn vị"/"Unit history", `players.present` "nay"/"present"; plus for 02d `groups.lotMark` "Bốc thăm"/"By lot", `groups.lotNote` "Có thứ hạng xếp bằng bốc thăm tự động."/"Some places were decided by an automatic draw of lots.".
10. **Admin UI** — first run `ui-consistency:finding-patterns` (catalog list/form, inline cell editor like `entry-seed-cell.tsx`, player edit sections). Catalog "Đơn vị (Đoàn/CLB)" (columns Mã, Tên, Tên tiếng Anh, Loại, Đang dùng); `unit-select.tsx` (search, active only); player edit section "Đơn vị thi đấu" (table + "Chuyển đơn vị" modal: Đơn vị, Từ ngày, Ghi chú); entries list column "Đơn vị" with inline `entry-unit-cell.tsx`; add-entry/add-team forms optional "Đơn vị" (prefilled from player/team); toolbar "Điền đơn vị từ hồ sơ VĐV"; audit labels for `unit.*`, `player.unit.*`, `entry.fillUnits`, `group.autoLot` ("Bốc thăm tự động thứ hạng bảng"), `match.tieSides.set` ("Nhập bốc thăm bên A-B-C"). Last: `ui-consistency:verifying` (desktop + 390 px).
11. **Backfill script** (`scripts/backfill-units-from-club.mjs`, guard copied from `rehearse-w7-rollback.mjs`; non-local targets need `--confirm-target host:port/db`): `--dry-run [--out file.csv]` (default) prints CSV `key,proposedCode,proposedName,kind,players,variants` grouping `Player.club` by `normalizeUnitKey`; `--apply file.csv --from-date YYYY-MM-DD` upserts `Unit` by code (never renames an existing one) and creates one open stint for players **without any stint** whose club key maps; one transaction; idempotent (second run creates 0). Entries are never backfilled by the script (use step 7 per sub-event).

## Todo List
- [ ] F tests red on HEAD · [x] Draw move + units schema · [x] migration + rollback rehearsed on `_test` · [x] shared contract · [x] units + history API · [x] entry/team/import unit · [x] fill-units · [x] public profile · [x] admin UI (checklist → verifying by a separate calibrated checker, closed: reports/ui-verify-261205-v2-admin.md) · [ ] backfill script dry-run on a dev copy (dry-run and `--apply` run on `_test` only; no dev copy)

## Success Criteria
Tests (F = must fail on HEAD):
- **F** `unit-contract.test.ts`: bodies; `normalizeUnitKey('CLB Hà  Nội')` = `normalizeUnitKey('ha noi')`; prefixes stripped.
- **F** `entry-unit-default.test.ts`: singles current; pair same/one null/different (ambiguous); team.
- **F** `units.e2e-spec.ts`: CRUD + unique code 409; delete in use 409 `IN_USE`; history transfer closes open stint; overlap 422; second open stint refused by DB (partial index, 23505); CHECK dates (23514); merged player 409; audit rows; `PublicPlayerProfile.unit/unitHistory`; private profile 404 unchanged.
- **F** `entry-units.e2e-spec.ts`: admin create defaults unit; pair ambiguous warning; explicit `unitId` wins; inactive 422; PATCH audited; team entry snapshot; online approval path defaults; fill-units fills nulls only; import with and without `Mã đơn vị` column (old file still valid), unknown code row error.
- **F** `scripts/backfill-units-from-club.test.mjs`: grouping/CSV pure functions.
- **F** browser `units-and-entry-unit.browser.mjs` (mocked routes): catalog create/edit; "Chuyển đơn vị" sends `{unitId, fromDate}`; entries column edit sends PATCH; ambiguous warning shown.
- Regression: shared/engine unit; `entries.e2e-spec.ts`, `team-entries.e2e-spec.ts`, `players.e2e-spec.ts`, `player-merge.e2e-spec.ts`, `public-players.e2e-spec.ts`, `cache-tags-coverage.e2e-spec.ts`; worker tests; client unit + `i18n-keys.test.ts`.
```bash
cd /f/wtt && : "${PHASE_TEST_ENV:?lead sets the per-phase test env file}" && set -a && . "$PHASE_TEST_ENV" && set +a
pnpm db:print-target; case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/db exec prisma migrate deploy && pnpm --filter @kamito/shared test && pnpm typecheck && pnpm lint
pnpm --filter @kamito/api exec vitest run test/units.e2e-spec.ts test/entry-units.e2e-spec.ts test/entries.e2e-spec.ts test/team-entries.e2e-spec.ts test/players.e2e-spec.ts test/player-merge.e2e-spec.ts test/public-players.e2e-spec.ts test/cache-tags-coverage.e2e-spec.ts
pnpm --filter @kamito/worker test && pnpm --filter @kamito/admin test && pnpm --filter @kamito/client test && node --test scripts/backfill-units-from-club.test.mjs
node --test --test-concurrency=1 apps/admin/test/browser/units-and-entry-unit.browser.mjs
```

## Rollback SQL (comment block at the end of the migration; rehearse inside `BEGIN … ROLLBACK` and once `COMMIT` + re-deploy on `_test`)
```sql
-- 0. Export first if data exists: Unit, PlayerUnitHistory, Entry(id, unitId), Team(id, unitId).
ALTER TABLE "Entry" DROP CONSTRAINT "Entry_unitId_fkey"; DROP INDEX "Entry_unitId_idx"; ALTER TABLE "Entry" DROP COLUMN "unitId";
ALTER TABLE "Team" DROP CONSTRAINT "Team_unitId_fkey"; ALTER TABLE "Team" DROP COLUMN "unitId";
DROP TABLE "PlayerUnitHistory"; DROP TABLE "Unit"; DROP TYPE "UnitKind";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '<ts>_add_units';
```
Code rollback is safe after the SQL (old code never reads these). The `Draw` file move needs no rollback.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Parallel migration generation picks up 02d's schema edits | M×H | Serialized migration step; inspect SQL for foreign objects before commit |
| Strict import header breaks old files | M×H | `optional` trailing column test with a 15-column file |
| Club names normalise wrongly (merge distinct clubs) | M×M | Dry-run CSV reviewed by BTC; apply never renames; idempotent |
| Pair default picks a unit BTC did not want | L×M | Only unambiguous auto-fill; warning + inline edit |

## Security Considerations
- Units/history are sports data; public only for `isPublicProfile` players (existing gate). Notes on stints are admin-only (never serialized publicly).
- Writes behind `tournaments.*` (catalog) and `players.update` (history); every write audited. Script refuses non-`_test`/non-confirmed targets.

## Next Steps
- 02b/02c read `Entry.unitId` (`DrawEntry.unitId`). V3a reuses the unit column in profile import. Docs (docs-manager after the wave): `architecture-players-and-imports.md`, `architecture-data-and-media.md` "Migration V2".

## Unresolved questions
- Player merge: stints are **not** moved (decision: keep source history on the merged profile). Alternative: move non-overlapping stints to the target in `player-merge.service.ts` (+0.5 d).
- Should the public event player list show the entry unit instead of club? Not in V2 (needs client copy; V5b candidate).

## Lead decisions (Session 2 — override defaults above where they differ)
- Player merge: move non-overlapping PlayerUnitHistory rows to the kept profile; overlapping rows stay and the merge result lists a warning.
See [decisions](decisions.md).

## Gate result (2026-12-05)

Branch `v2/02a` (merged with 02d in integration branch `v2/a-int`, gate HEAD `b96c378`). Not merged, not pushed. Sources: `reports/tester-261205-v2a-regression-gate.md`, `reports/code-reviewer-261205-p02a.md`, `reports/ui-verify-261205-v2-admin.md`, `reports/ui-verify-261205-v2-public.md`, `reports/fullstack-developer-261205-p02a.md`.

- **Code review:** 8/10 first pass (H1: pre-deploy export no longer re-importable; M1-M5). Fixed in 768dbee…02f5c7d. Re-check 9/10, no merge blockers.
- **UI verify (admin + public):** all differences fixed by re-check 2. Code-level only; rendering at 390 px not checked by the checker (browser spec covers 390 px).
- **Fix c03c62d (02d, mobile):** lot badge at ≤640 px sits under the name; rank cell keeps the number (was: badge widened the rank cell, overflowed 390 px final table).
- **Gate numbers:** lint + typecheck 18/18; build 9/9; shared 356, ui-tokens 15, ranking 43, competition 406; worker 142; client unit 411; admin unit 279; scripts `node --test` 63 pass / 0 fail / 1 skip; API 1504 pass / 2 fail / 2 skip (fails = login-limit pair on gate DB, green on clean p33a 14/14); admin browser 316/317 (`phone-score-entry` 390 px flake, isolated 13/13), new units + group-rule-lots specs 23/23; full-flow desktop + mobile 8/8 each; client Playwright prod, CSP enforce: 264 pass / 0 fail / 30 skip after c03c62d (was 263/1/30). Migrate: 34 applied, up to date, add-only.
- **Not probed:** AppSetting leftovers (no psql).

**Open items**
- L3 import gives no notice on ambiguous pair (stores null).
- L4 entry PATCH on a team entry changes `Entry.unitId` only (drifts from `Team.unitId`).
- L5 re-confirming a withdrawn entry re-snapshots the unit (import keeps stored unit).
- L7 unit rename tags every player with a stint (no cap).
- L10 duplicate-code answer is 422 field error (spec said 409); `Team.unitId` has no index.
- R1 clearing the prefilled unit in add-entry falls back to the profile default; the field looks empty.
- Backfill: choose `--from-date` and review CSV before any real run. `--apply` only run on `_test`.
- Gate recipe: receipt-upload specs need `STORAGE_DRIVER=local` + scratch `UPLOAD_LOCAL_DIR`; gate `test.env` has `s3` with no private bucket (26 `registration-payment` tests red). Record this override in the recipe.
- Merge order: 02a before 02d. 02d commit 7d18365 duplicates the `groups.lotMark` / `groups.lotNote` keys (identical hunks; drop it or let them auto-merge).
- Plan 261130 phase 40c rebases on 02a after merge (textual conflict in `public-player-profile.query.ts`).
