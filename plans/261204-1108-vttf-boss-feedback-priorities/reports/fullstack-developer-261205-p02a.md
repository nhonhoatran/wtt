# Phase 02a report: units catalog, player unit history, entry unit

Worktree F:/wtt-wt/v2-02a, branch v2/02a (base main 6e69bd3). Not pushed, not merged.

## Commits (oldest first)
- 61d1130 feat(db): unit catalog, player unit history, entry/team unit columns (migration `20261205130000_add_units`)
- 0e83a5b feat(shared): unit contract, unit fields on team/public profile, optional `unitCode` import column
- c082e45 feat(api): units CRUD, player unit history, entry/team unit, fill-units, import unit column (+ worker import changes)
- 52c4ede test(api): public profile and entry export expectations updated for unit fields
- b2bc07c feat(admin): audit labels (unit crud, player.unit.*, entry.fillUnits, group.autoLot, match.tieSides.set, entity Unit)
- 085e445 feat(client): unit and unit history on public profile; i18n keys (incl. 02d lot-mark keys)
- 2737ab2 feat(scripts): backfill-units-from-club.mjs (+ test)
- 45a2dee docs(plan): ui-consistency-checklist-p02a.md
- 0a925fb feat(admin): units catalog pages, player "Đơn vị thi đấu" section + "Chuyển đơn vị" modal, entry "Đơn vị" column/forms/toolbar
- 5bf5ae6 test(admin): units-and-entry-unit browser spec
- 48f49cc test(worker): import entry unit default

## Per todo item
- Migration: add-only; unique partial index for open stint, CHECK toDate >= fromDate, rollback SQL in file. Applied to the _test DB; rollback rehearsed in a rolled-back transaction, committed once, re-deployed; `migrate diff` empty. Folder sorts before 02d's 20261205130100.
- Shared: unit-contract (kinds, bodies, views, `normalizeUnitKey`, pure `defaultEntryUnit`), team/public contracts, optional trailing import column `Mã đơn vị`.
- API: `admin/units` catalog, `admin/players/:id/units` (list/transfer/update/remove, Player row lock), `POST admin/sub-events/:id/entries/fill-units`, entry/team `unitId` with default and ambiguous warning, entry export column, import template, player merge moves non-overlapping stints (overlapping stay, warning), public profile `unit` and `unitHistory`. Cache tag `unit.write` and route-tag coverage updated.
- Worker: unit column read, validated and committed; blank cell takes current unit.
- Audit labels file owned; `group.autoLot` and `match.tieSides.set` pre-created.
- Client i18n keys vi/en incl. 02d keys; public player hero and history list.
- UI checklist hand-written (no Skill tool), committed before pages; pages built from it (A catalog, B modal+section, C entry cell+toolbar). Not self-verified; reviewer to verify.
- Backfill: dry-run default, local `*_test` only otherwise `--confirm-target`; `--apply` needs reviewed CSV. Only unit-tested and dry-run on _test; no apply run anywhere.

## Tests (all with test.env, DB kamito_tt_w1p36a_test)
- `pnpm build`: 9/9. `pnpm typecheck`: 14/14. `pnpm lint`: 9/9.
- shared vitest: 47 files, 356 tests pass.
- worker vitest: 22 files, 138 tests pass (2 existing tests in commit-entry-write.test.ts broke on the new unit lookup; fixed the mock and added one new test).
- admin node tests: 276 pass. Admin browser: units-and-entry-unit 12/12 (6 cases x 1440 and 390 px); team-entries + team-roster 15/15.
- client vitest: 70 files, 404 pass (incl. i18n-keys).
- API (src + units, entry-units, entries, entries-events-committed-tails, team-entries x3, players, player-merge x3, public-players, cache-tags-coverage, imports x3): 86 files, 561 tests pass.
- backfill script test: 6 pass.
- Not run: whole API e2e suite, client Playwright, other admin browser specs (only those touching entries).

## Deviations
- Toolbar "Điền đơn vị từ hồ sơ VĐV" shown with `canUpdate` (the endpoint needs tournaments update), not `canCreate` as the checklist said.
- Add-team form placeholder "Đơn vị (không bắt buộc)" (a team has no profile default); add-player form "Đơn vị (mặc định theo hồ sơ)".
- Catalog list status column reads "Trạng thái" (shared piece), not the phase's "Đang dùng".
- Ambiguous-pair warning is shown as the API sentence (contains code `ENTRY_UNIT_AMBIGUOUS` in parentheses); not added to WARNING_LABELS.
- Browser test covers catalog create only (edit uses the same shared form pages).

## Open questions
- Run backfill apply on real data only after the owner reviews the CSV; from-date to choose.
- Should the ambiguous warning get a clean label in `write-warnings.ts` (file outside this phase)?

## Fixes (review round, after coordinator decisions)

Commits on v2/02a after 48f49cc: 768dbee, 60f13f2, 71c0f30, 9a2c5f6, f341f4d, 3abf77c, 76d0cd6, 7d4ae5e.

1. H1/L2 (768dbee): optional column 16 is absent when its header is empty or "Trạng thái" (old export); other text still fails. New worker test file xlsx-row-reader.test.ts (4 cases incl. 16-column legacy export).
2. M1 (71c0f30): stint `fromDate`, and `toDate` on PATCH, later than today (Asia/Ho_Chi_Minh) gives 422 with `fields`. L6: transfer to the unit of the open stint gives 422 `fields.unitId`. e2e added.
3. M2/#4 (9a2c5f6): fill-units writes an `entry.update` audit row per changed entry (before/after unitId, `bulk: 'fillUnits'`) plus the summary row; skips WITHDRAWN entries. e2e extended.
4. #8 (9a2c5f6): API sends `ENTRY_UNIT_AMBIGUOUS`; `WARNING_LABELS` in apps/admin/src/api/write-warnings.ts maps it to Vietnamese.
5. L1 (60f13f2): import says "đã ngừng sử dụng" for a switched-off unit code.
6. M3/M4/L9 (f341f4d): backfill CSV accepts duplicate codes with equal name and kind (different name/kind refused); one transaction with 600 s timeout and chunked writes; `isRealDate` check; stints refused (run rolled back with a message) when a matching unit is switched off; SYSTEM audit rows for created units and stints; the main-file check uses real paths and fails loudly when the file was named but not recognised. Apply path was NOT run against any DB (dry-run only, as instructed), so it is covered by unit tests of its pure parts only.
7. #7, #10-#14 (3abf77c): unit-history table has "Sửa" and "Xóa" (confirm) per row; one modal serves transfer and correction; 422 field errors go on the field they name, other failures are toasts; history load failure uses `LoadError inline` with retry; entry unit cell has `aria-invalid` and only UNIT_INACTIVE/UNIT_NOT_FOUND inline, others toast "Không lưu được đơn vị"; unit form uses the default "Hiển thị" hint; add-player form prefills the players' shared current unit and sends `unitId` only when changed (null when cleared). Add-team form has no profile to prefill from, so it keeps the empty "Đơn vị (không bắt buộc)" placeholder.
8. #15-#18, L8 (76d0cd6): `formatMonthYear` added to lib/format-date-time.ts and used; history rows use `--radius-card`; hero line has no hidden label; `unit` and `unitHistory` default to none. Plain name and hidden empty section kept.
9. #19 (7d4ae5e): checklist A-C corrected, section D (public) added.

Left as decided: L3, L4, L5, L7, L10.

### Counts after fixes (test.env, _test DB)
- typecheck 14/14, lint 9/9
- shared 356 pass; worker 142 pass (23 files, +4 reader tests); client 405 pass (71 files, +1 month/year test); admin node tests 276 pass
- admin browser units-and-entry-unit: 18/18 (9 cases at 1440 and 390 px; new: stint edit with field error and delete, history load retry, non-field failure as toast, prefilled unit)
- API: 86 files, 562 pass (units e2e 10, entry-units e2e 9; both extended)
- backfill script tests: 8 pass
- Not re-run: whole API e2e suite, client Playwright, other admin browser specs.

### Open
- Add-team prefill ("team's unit") has nothing to read at creation time; left empty on purpose.
- Backfill `--apply` still unexercised against a database.

## Fixes round 2: backfill --apply tested on the _test DB
- Guard: `checkTarget` already refused any target that is not a local `*_test` DB unless `--confirm-target host:port/db` matched. Added `assertApplyAllowed`: `--apply` on a DB whose name does not end in `_test` also needs `--production`.
- New `scripts/backfill-units-from-club.apply.test.mjs` (node --test, skipped without a `_test` DATABASE_URL): seeds players with clubs, writes a reviewed CSV with two spellings sharing one code, runs the real script with `--apply`, asserts units, stints (from-date, open stint), a player with an existing stint left alone, a player without club left alone, SYSTEM audit rows; a second run creates 0 units and 0 stints; a switched-off unit rolls back with nothing written; non-_test target refused before connecting (with and without `--confirm-target`). It deletes its own rows (checked: 0 leftover players, units, backfill audit rows).
- backfill tests: 12 pass (8 old + new guard test + 3 apply tests).

## Fixes round 3: admin UI re-check
- "Xóa" on a stint no longer catches its own error: delete, refetch, success toast, failures handled by ConfirmActionButton.
- One name "dòng lịch sử đơn vị": edit success "Đã sửa dòng lịch sử đơn vị", edit modal title "Sửa dòng lịch sử đơn vị", audit label "Sửa dòng lịch sử đơn vị của VĐV".
- Add-entry: clearing the prefilled unit omits `unitId` (profile default), never null; `use-add-entry.ts` takes `unitId?: string`.
- Checklist row-action and add-form lines updated.
- Admin tsc and eslint clean; admin node tests 276 pass; browser units-and-entry-unit 19/19 (new case: cleared unit sends no unitId).
- R2: backfill `--from-date` later than today (Asia/Ho_Chi_Minh) is refused before connecting; unit test added; backfill tests 13 pass.
