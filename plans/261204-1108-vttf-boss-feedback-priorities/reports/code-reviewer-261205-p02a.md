# Code review: phase 02a (units catalog, player unit history, entry unit)

Branch `v2/02a` (worktree F:/wtt-wt/v2-02a), commits 61d1130..48f49cc, 87 files, +2493/-80. Read-only review.

## Verified
- Migration `20261205130000_add_units` only adds things: an enum, 2 tables, 2 nullable columns (`Entry.unitId`, `Team.unitId`) with no default (so no table rewrite), FKs (Restrict; history→Player Cascade), indexes, the partial unique `PlayerUnitHistory_open_key` and the CHECK `PlayerUnitHistory_dates_check`. No DROP. The rollback comment block is in the right order. The Draw model was moved verbatim (only a blank line differs). It sorts before 02d's `20261205130100`.
- `git merge-tree v2/02a v2/02d` merges clean: both branches add `groups.lotMark` and `groups.lotNote` with byte-identical hunks.
- Every new route has a permission: `admin/units` uses `tournaments.*`, `admin/players/:id/units` uses `players.read` and `players.update`, fill-units uses `tournaments.update`. Only ADMIN can write; UMPIRE cannot read stint notes. A merged player gets 409 on writes (`lockPlayersForUpdate` returns `mergedIntoId`).
- Public profile: the unit history is read only after the existing raw-SQL gate passes (merge chain end, `isActive`, `isPublicProfile`). It exposes code, name, nameEn and dates only (no ids, no notes). The e2e test pins the key set.
- Lock order: stint writes lock the Player row; fill-units takes the SubEvent lock before the Entry rows, which matches entry PATCH and `lockTeamEntry`. The updateMany guard `unitId: null` stops it from overwriting a value set concurrently.
- Entry creation sites: admin create, online approval, worker import and team create all set `unitId`. Approval warnings flow through `afterCommit`. Merge moves entries without touching `unitId`.
- Import: an old 15-column template still passes. An unknown code is a non-overridable row error. Commit re-checks that the unit is still active.
- Tests run (process env from the w1-p36a test.env, `_test` DB): `src/modules/units` + `units.e2e-spec` + `entry-units.e2e-spec` 30/30 passed; backfill script tests 6/6 passed.

## Critical
None.

## High
**H1. A pre-deploy entries export can no longer be re-imported** (`apps/worker/src/import/xlsx-row-reader.ts:32-38`, `packages/shared/src/import-columns.ts:26`, `apps/api/src/modules/exports/entries-export.service.ts:33-34`).
The export is built as "same columns as the template, so it can be edited and imported again". On main it writes 15 template columns plus `Trạng thái` in column 16. The reader used to check only 15 columns. Column 16 is now the optional `Mã đơn vị`, and a non-empty, different header is refused. Probe against the built worker:
```
old template 15 cols          OK
old export 16th=Trạng thái    FAIL Cột 16 phải có tiêu đề "Mã đơn vị", file đang có "Trạng thái"
new export                    OK
```
Scenario: BTC exports entries before the deploy, edits them offline, and uploads after the deploy. The whole file is rejected. The phase risk table names exactly this risk ("Strict import header breaks old files M×H"), but only the 15-column template case is tested. It fails loudly, with no data damage.
Fix: in `assertHeader`, treat an optional column whose header is `STATUS_HEADER` ('Trạng thái') as absent, and read that column as empty for the whole file. Generalised: an optional column whose header is not its own counts as missing. Add an e2e test that imports a 16-column legacy export.

## Medium
**M1. A future-dated transfer becomes the "current unit" at once** (`apps/api/src/modules/units/unit-stint-rules.ts:23-29`, `unit-brief.ts:16`, `entry-unit-fill.ts:12`, `commit-entry-write.ts:55`, `public-player-profile.query.ts:80`).
"Current" means the open row (`toDate IS NULL`), and `planTransfer` does not limit `fromDate`. Scenario: on 2026-12-05 BTC records a move to Hà Nội from 2027-01-01. Effects:
- The old stint closes on 2026-12-31 and the open row is Hà Nội.
- Every December entry created after that (admin, approval, import, fill-units) defaults to Hà Nội. Under D2 the unit should be the one registered for that tournament.
- The public hero shows Hà Nội, and the history reads "01/2027 – nay".

PATCHing `toDate` on the open stint has the mirror problem: the player loses a current unit straight away.
Fix (pick one): refuse `fromDate > today` (event timezone) with 422, or define the current unit as the stint covering today. Better still, default the entry from the stint covering the event start date.

**M2. The fill-units audit has no per-entry trail** (`apps/api/src/modules/entries/entries.service.ts:127-137`).
It writes one `entry.fillUnits` row with counts only (`{filled, ambiguous: n}`). Changed entry ids and units are not recorded, and no `entry.update` row is written per entry. The precedent in `entry-bulk-actions.service.ts:60-74` audits each entry, with `bulk: action` added. As a result an entry's audit history never shows that fill-units set its unit, and a wrong fill cannot be traced or reverted.
Fix: have `fillEntryUnits` return `[{entryId, unitId}]` and record `entry.update` per entry with `{unitId}`, `bulk: 'fillUnits'`. Or at least put the id→unit map in the summary row.

**M3. The backfill CSV cannot merge two normalised keys into one unit** (`scripts/backfill-units-from-club.mjs:120`, asserted in `backfill-units-from-club.test.mjs:52`).
`validateRows` refuses a code used by more than one row. Real spellings normalise to different keys: "TP.HCM" gives `hcm`, while "Thành phố Hồ Chí Minh" gives `ho chi minh`; "Hà Nội" and "HN" do the same. The reviewer can only drop a row, which leaves those players without a stint, or run apply twice with split CSVs. D2 says BTC previews the dry-run "trước khi gộp", so the review step exists to merge.
Fix: allow duplicate codes when name and kind match, and map each key to that unit. Keep refusing duplicates whose name or kind differ.

**M4. The backfill apply runs in an interactive `$transaction` with the default 5 s timeout** (`backfill-units-from-club.mjs:146-165`).
`createPrismaClient` sets no transaction options. Apply makes 1–2 round trips per CSV row plus a full player scan. With a few hundred distinct clubs over a remote `--confirm-target` link it can expire ("Transaction already closed") and roll back. That is safe, but the real run cannot complete.
Fix: pass `{ timeout: 120_000, maxWait: 10_000 }`, or batch the unit lookups with one `findMany({ where: { code: { in } } })`.

**M5. Stints cannot be corrected in admin** (`apps/admin/src/resources/players/player-unit-history-section.tsx`).
The API has PATCH and DELETE, but the UI only offers "Chuyển đơn vị". A transfer with a wrong date or unit cannot be fixed from admin. A later correct transfer must start after the wrong one, and anything earlier gets 422 overlap. The spec only listed the transfer modal, so this is a gap rather than a deviation. Suggest per-row edit and delete actions in a follow-up.

## Low
- L1. **Re-importing a row whose unit is now inactive fails that row** (`validation-context.ts`, `row-evaluator.ts:42-44`). `unitsByCode` holds active units only. A re-imported export row whose entry already has a deactivated unit gets the error 'Mã đơn vị "X" không có trong danh mục', even though nothing would change. The message is also misleading.
- L2. **Stray cell text becomes a unit code.** On an old 15-column file, any text in column 16 of a data row (no header) is now read as `unitCode`. It becomes a row error, or makes a row "filled" when that row is otherwise empty.
- L3. **Import gives no ambiguous-pair notice** (`commit-entry-write.ts:51-57`). The API returns `ENTRY_UNIT_AMBIGUOUS`; import silently stores null. Fill-units lists those entries later.
- L4. **Two paths write a team entry's unit.** Entry PATCH on a team entry changes `Entry.unitId` only, so it drifts from `Team.unitId`, and the roster drawer shows the team unit. A later team-unit change then overwrites the entry snapshot. Acceptable, but undocumented.
- L5. **Re-confirming a withdrawn entry re-snapshots its unit** (`entry-creation.service.ts:60-72`). Re-entry through POST takes the current default, so a unit BTC picked earlier is lost. The import update path keeps the stored unit instead, so the two paths behave differently.
- L6. **No same-unit check on transfer.** A transfer to the unit of the open stint creates a redundant stint.
- L7. **Unit rename tags every player with a stint** (`units.service.ts:38-42`). It tags non-public players too, with no cap; a big province unit can produce hundreds of tags per rename. The tags are harmless, just volume.
- L8. **The client does not default missing fields** (`player-unit-history.tsx:11`, `player-hero.tsx:15`). `history.length` throws if the API response lacks `unitHistory`, for example if the API is rolled back while this client stays. The rollback note says "code rollback is safe". Use `player.unitHistory ?? []` and `player.unit ?? null`.
- L9. **The backfill script has smaller issues:**
  - `--from-date 2026-02-30` passes (`Date.parse` rolls over) and is stored as 2026-03-02.
  - Apply writes no AuditLog rows.
  - An existing *inactive* unit with a matching code still receives stints.
  - The main guard compares `import.meta.url` to `argv[1]`, so running it through a junction or symlink path silently does nothing.
- L10. **Spec wording differs on duplicate unit codes.** The spec says 409; the implementation and tests use 422 field errors, following the catalog pattern. `Team.unitId` has no index (the spec asked for none; the usage count does a seq scan on a small table).

## Overlaps
- **02d:** the i18n keys `groups.lotMark` and `groups.lotNote` are byte-identical on both branches and merge-tree is clean. 02a owns `audit-log-labels.ts` (it adds `group.autoLot` and `match.tieSides.set`); 02d does not touch it.
- **40c:** 02a did **not** modify `public-player.serializer.ts`, despite the spec listing it, so the overlap is only `public-player-profile.query.ts`. 02a rewrote the `Promise.all` block at lines 57-62 (adding `unitHistory`), and 40c req 7d replaces the wins/losses counts in that same block. Expect a textual conflict: 40c must rebase after 02a lands, as its plan says. When 40c swaps the raw-SQL predicate, `unitHistory()` keeps its privacy because it only runs after the gate.

## Score
8/10. The schema, locking, permissions, public exposure and snapshot semantics are solid and tested against real Postgres. One backward-compat regression on the import path needs fixing before merge (H1). M1 and M2 should be fixed or explicitly accepted.

## Unresolved questions
1. M1: should "current unit" mean the open row (the spec's literal wording) or the stint covering today or the event date? Should future `fromDate` be refused?
2. H1: should old exports be accepted silently (treat `Trạng thái` in column 16 as no unit column) or with a warning?
3. Should fill-units skip WITHDRAWN entries? It currently fills all statuses and both stages.
4. Should the ambiguous warning get a clean label in `write-warnings.ts`? This is the developer's open question, and the file is outside the phase.

**Status:** DONE_WITH_CONCERNS
**Summary:** 02a is well built and tested; one High (pre-deploy exports refused on re-import, reproduced) and five Mediums (future-dated stint becomes current, fill-units audit granularity, backfill cannot merge keys, backfill tx timeout, no stint correction UI).
**Concerns:** H1 should be fixed before merge; M1 needs a lead decision on what "current unit" means.

---

## Re-check (fix commits 768dbee..02f5c7d)

### Findings re-verified
| Finding | Fix | Verdict |
|---|---|---|
| H1 old export refused | `assertHeader` returns the set of absent optional columns: an empty header or `Trạng thái` means absent and the column's cells are read as `''`; any other text still fails. Reader test has 4 cases, incl. the 16-column legacy export and stray text under an empty header (also covers L2). | Fixed |
| M1 future stint | `assertNotFuture` (Asia/Ho_Chi_Minh) on transfer `fromDate` and on PATCH `fromDate`/`toDate`. e2e covers transfer, the PATCH `toDate` case and the field names. "Current = open row" kept, as the lead decided. | Fixed |
| M2 fill-units audit | One guarded `updateMany` per entry. Each change gets its own `entry.update` row `{before:{unitId:null}, after:{unitId, bulk:'fillUnits'}}`; the summary row stays. WITHDRAWN is skipped, and e2e asserts no audit row for it. | Fixed |
| M3 merge spellings | `validateRows` allows a repeated code when name and kind match. Keys map to the unit through its code. | Fixed |
| M4 tx timeout | `{timeout: 600 s, maxWait: 10 s}`; existing codes are read with one `findMany`; stints and audit rows are written in chunks of 1000. | Fixed |
| M5 stint correction UI | Edit modal (PATCH, field-level 422 errors) and Xóa via ConfirmActionButton. | Fixed |
| L1 / L6 / L8 / L9 | Inactive code now says "đã ngừng sử dụng". Same-unit transfer returns 422 `fields.unitId`. Client defaults `unit`/`unitHistory`. Backfill: `isRealDate`, SYSTEM audit rows (same `actorId:'system'` precedent as the payment-expiry job), inactive unit rolls back the run, realpath main guard with a loud mismatch, and `--apply` outside `_test` needs `--production`. | Fixed |
| Ambiguous warning | API sends the code `ENTRY_UNIT_AMBIGUOUS`; admin `WARNING_LABELS` maps it. Add-entry, team and online-registration hooks all go through `showWarnings`. | Fixed |

Creation paths are unchanged apart from the warning text: admin create, approval, import, team create and fill-units default the same way as before, and the entry-units e2e test still passes.

### New observations (Low, non-blocking)
- **R1** `add-entry-form.tsx`: clearing the prefilled unit omits `unitId`, so the API still applies the profile default. The field looks empty while the entry gets a unit, and the form cannot create an entry with no unit on purpose. This matches the coordinator's round-3 decision. The inline cell can clear it afterwards.
- **R2** `backfill-units-from-club.mjs`: `--from-date` is not bounded by "today", unlike the API (M1). A future from-date recreates the M1 situation for every backfilled player. Suggest reusing the same today check.
- **R3** `entry-unit-fill.ts`: one `updateMany` plus one audit insert per entry inside `CommittedWriteRunner`, so about 2N round trips. Fine for sub-event sizes (≤ a few hundred).
- Still open by decision: L3, L4, L5, L7, L10.

### Tests run (p36a test.env, `_test` DB, migrations up to date)
- API: `src/modules/units`, units, entry-units, imports, imports-worker, imports-commit-guards, entries, team-entries, players, public-players and cache-tags-coverage e2e: **12 files, 131 tests pass**.
- Worker: full suite **23 files, 142 pass** (includes `xlsx-row-reader.test.ts`).
- Backfill: `backfill-units-from-club.test.mjs` + `backfill-units-from-club.apply.test.mjs` (real `--apply` on `_test`; data tagged per run and cleaned up): **12/12 pass**.
- Not re-run by me: admin browser specs, client vitest/Playwright (developer reports 19/19 browser and 405 client).

### Updated score: 9/10
Merge blockers: **none**. R2 is a quick follow-up; R1 is a UX choice the coordinator already made.

**Status:** DONE
**Summary:** All High/Medium findings and L1/L2/L6/L8/L9 are fixed with tests that prove them. 131 API e2e, 142 worker and 12 backfill tests (incl. the real `--apply`) pass. No merge blockers; three Low notes (R1–R3).
