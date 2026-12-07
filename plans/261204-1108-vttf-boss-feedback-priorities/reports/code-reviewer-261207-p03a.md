# Code review: phase 03a (national ID storage + player-only import)

Branch `v3/03a`, range `f8b13d7..b12ee51` (10 commits, 72 files, +2271/−102). Whole range reviewed, including the docs tail commits.

**Score: 7/10.** The crypto, permission, step-up, no-store, inert-without-keys and boot-fail paths are correct and well tested. Existing ENTRIES imports keep working, and the migration plus rollback is sound. One API test that already exists now fails because of this branch (H1, a 2-line fix). 0 Critical, 1 High, 4 Medium, 7 Low, 4 UI (Low).

## Scope and method
- Read every changed source file. Traced every reader of `ImportJob.eventId` and `job.event` in api, worker, admin and the test harness.
- Probes:
  - Ran the rollback rehearsal again (in a transaction that is rolled back).
  - Ran a scratch vitest probe of `PlayerRowEvaluator` with a context as commit batch 2 would load it.
  - Ran a scratch probe of NUL bytes in xlsx cells. exceljs drops them, so nothing to report.
- Clean `main` (F:/wtt, f8b13d7) was used read-only, for the worker test comparison and the `session-lifecycle` comparison.

## Critical
None.

## High

### H1. `test/cache-tags-coverage.e2e-spec.ts` fails because the two new admin write routes have no cache-tag rule (CI red)
- Where: `apps/api/src/modules/revalidation/route-tag-coverage.ts`. The test fails at `cache-tags-coverage.e2e-spec.ts:57`.
- Received: `["PUT /admin/players/:id/identity", "POST /admin/players/:id/identity/reveal"]`. Expected: `[]`.
- Reproduced alone on `v3/03a`. The routes do not exist on main, so the failure comes from this branch.
- Fix, as 2 entries in `ROUTE_TAG_RULES`:
  - `'PUT /admin/players/:id/identity': none('national ID is never shown on a public page')`
  - `'POST /admin/players/:id/identity/reveal': none('read-only reveal; changes nothing public')`
- The dev report lists the test runs as green but never ran `cache-tags-coverage`. Run the whole API suite in the gate.

## Medium

### M1. The commit outcome depends on the 200-row batch boundary, so it can differ from the preview
- Where: `apps/worker/src/import/player-commit-batch.ts:30-32` and `player-import-context.ts:26-27`.
- What happens: validation evaluates the whole file against one context. Commit loads a new context per batch, and that context includes profiles created by earlier batches of the same job. The evaluator's in-file state (`seenNewKeys`, `seenHashes`) is also reset per batch.
- Probe (scratch vitest, real evaluator and matcher):
  - Row 5 has "Nguyen Van An", Nam, 01/05/1990, no CCCD. Row 250 has the same name, gender and date with CCCD.
  - Validation gives `VALID CREATE_PLAYER` for both rows.
  - At commit, batch 2 sees the profile created from row 5. Row 250 becomes `VALID UPDATE_PLAYER p1`, and its CCCD is written into row 5's profile.
  - With a different birth date, row 250 becomes `ERROR "Ngày sinh khác dữ liệu hệ thống…"`.
  - If both rows fall in the same batch, two profiles are created.
- The reverse order behaves the same way: a row without CCCD after a row with CCCD links to the profile just created.
- A NEEDS_CONFIRM row decided `NEW` can also become `LINK` at commit, ignoring the operator's choice. This happens when a profile created earlier in the job is the only exact match.
- Impact: with about 2000 rows there are always about 10 batches. Homonyms are common in VN. The operator approves one plan and a different one is applied, possibly merging two people's identity data.
- Fix: at commit, keep the index free of profiles created by this job. One way is to collect `createdEntityIds.playerId where created` of COMMITTED rows and pass them as `excludeIds` to `loadPlayerIndex` (the parameter already exists). Another is to carry a `newPlayerKey → playerId` map across batches, as the ENTRIES commit does with `createdByKey`. Add a worker or e2e test with `commitBatchSize: 1` and the two rows above.

### M2. `PUT /admin/players/:id/identity` does not lock the player, so it races merge
- Where: `apps/api/src/modules/players/player-identity.service.ts:48-63`.
- What happens: `set()` reads the player with a plain SELECT. Merge holds `FOR UPDATE` on both players (`player-merge.service.ts:37`), but a plain SELECT does not wait for that lock.
- Failure scenario (READ COMMITTED):
  1. Admin A changes the source's CCCD. The upsert on the `PlayerIdentity` row is not committed yet.
  2. Admin B's merge runs `moveIdentity`. It reads the old ciphertext, decrypts it and re-encrypts it.
  3. B's UPDATE blocks on A's row lock, then applies after A commits.
- Result: `cccdHash` and `cccdLast4` describe the new number, but `cccdCiphertext` holds the old one. Reveal shows a number that does not match the masked form or the duplicate index.
- Variants:
  - `set()` on the target during a merge leads to a PK clash in `moveIdentity` (500 or 409, depending on the mapper).
  - `set()` on a source that was merged after the read creates an identity row on a merged profile.
  - The same missing lock also races the worker's `fillPlayer`, which does lock the player. The loser gets a mislabeled duplicate error (see L2).
- Fix: in the `set()` transaction, call `lockPlayersForUpdate(tx, [playerId])` first, then re-read `mergedIntoId`. This uses the same lock order as merge (players by id).

### M3. The last 4 CCCD digits reach roles without personal-data access through import row messages
- Where: `apps/worker/src/import/player-row-evaluator.ts:37,52,93-95` writes `CCCD …1234` into `ImportRow.messages`. `apps/api/src/modules/imports/import-rows.service.ts:118` returns `messages` unfiltered.
- `GET /admin/imports/:id/rows` needs only `tournaments.read`, which RESULTS_OPERATOR, CHIEF_REFEREE and UMPIRE all have. UMPIRE has no `players` permission at all.
- `sanitizeRowData` strips `cccdLast4` from `data` for these roles, but the messages still say "CCCD …3456 đã thuộc VĐV mã VTTF001" or "CCCD …3456 trùng với dòng 3". They also expose the full name and birth year of up to 2000 people to an UMPIRE.
- This contradicts the lead decision that RESULTS_OPERATOR sees no identity, not even masked.
- Fix (either or both):
  - For `kind=PLAYERS` jobs, require `players.read` on the rows/detail endpoints and `players.update` to see rows at all.
  - Mask `…\d{4}` in messages for roles where `!canSeePlayerPii`. Alternatively, drop the digits from the worker messages and rely on the masked `CCCD` column.
- Add an e2e asserting that a RESULTS_OPERATOR row listing has no `…\d{4}`.

### M4. `ImportRow.data` keeps `cccdHash` and `cccdLast4` forever, unused, and clearing the CCCD does not remove them
- Where: `player-row-evaluator.ts:60-61`.
- Nothing reads `data.cccdHash`. Commit re-reads the file, and the API only deletes the hash before sending.
- PLAYERS jobs have no event, so no cascade ever deletes them, and there is no ImportRow retention job.
- After "Xóa CCCD" (spec: removing personal data must always be possible), the hash and last 4 stay in every import row that carried the number. The hash is brute-forceable by anyone who also has the HMAC key: about 10^9 effective space, given the fixed province/century prefix.
- The spec does say "row data keeps cccdLast4 + cccdHash", so this is a lead call, not a defect against the spec.
- Fix options:
  - Do not store the hash at all; the preview needs only last 4.
  - Or null `cccdHash` (and `cccdLast4`) in `finishPlayerImport` and in `failImportJob` for PLAYERS jobs.

## Low

### L1. The template's sample CCCD `000000000000` is accepted
- Where: `packages/shared/src/player-import-columns.ts:20-29`.
- Real CCCDs start with a province code from 001 to 096. An operator who leaves the sample row in (the guide only asks them to delete it) imports "Nguyễn Văn A" with a fake identity, if a `HANOI` unit exists.
- After that, every later file that keeps the sample row links to that profile.
- Fix: refuse `000` prefixes (or the exact sample) in `normalizeCccd` or in the evaluator, with the message "Dòng mẫu, hãy xóa".

### L2. Unique-violation messages are mislabeled
- `player-commit-batch.ts:47-50` maps every P2002 to "CCCD trùng hồ sơ khác". That includes the `PlayerIdentity` PK (an API `set()` on the same player at the same moment), `PlayerUnitHistory_open_key` and slug/code.
- `player-identity.service.ts:69` maps every P2002 to "CCCD này đã thuộc VĐV khác", including a concurrent `set()` on the same player.
- Fix: check `meta.target` and use the CCCD wording only for `cccdHash`.

### L3. Key problems during merge give 503 or 500
- `moveIdentity` calls `requireKeys()` (503) and `decryptCccd` (a plain Error, so 500) inside the merge transaction.
- If keys are absent, or a key version was removed, every merge of a source that has a CCCD fails. The admin sees only a generic error.
- Fix: map the decrypt failure to a 409 `IDENTITY_KEYS_MISSING` with Vietnamese text. Document that merge needs the keys.

### L4. A resumed commit does not refresh tags for earlier batches
- `refreshPublicAfterPlayerImport` uses only `written` from the current run.
- A commit resumed after a crash does not refresh tags for profiles filled by earlier batches. The unit stint can be public, so those pages stay stale until TTL.
- The ENTRIES path derives its tags from COMMITTED rows in the database. Do the same here.

### L5. `toRowView(row, players, seeIdentity = true)` fails open
- Where: `import-rows.service.ts:109`.
- A future caller that forgets the argument would leak `cccdLast4`. Make the parameter required.

### L6. Merge preview's `identityMoves` is not shown in the admin
- Spec step 6 says the preview shows the identity move. The API returns `identityMoves`, but `player-merge-modal.tsx` does not display it.
- `IDENTITY_CONFLICT` does show, through the generic conflicts list.

### L7. `apps/api/test/player-import.e2e-spec.ts` is 201 lines
- The rule is under 200. Trim one line or split.

## Out-of-spec edits (focus 4)
- `full-ui-worker-harness.ts:42`: one line. It refuses an event-less job with `UnrecoverableError` before `ownEvent`. Correct and minimal.
- `http-exception.filter.ts`: adds `playerCode` to `DETAIL_KEYS`. No existing exception carries a `playerCode` key (grep shows only the new one), so no existing body changes. Fine.
- `import-test-kit.ts`: `storeJob` takes `kind` (default ENTRIES) and `eventId: string | null`, plus optional `identityKeys`. All existing callers still pass `eventId`. Fine.

## Focus checks that passed
- **Crypto:**
  - AES-256-GCM with a random 12-byte IV per encryption and AAD = playerId (utf8). The stored layout is `iv|tag|ct` with a length guard.
  - The highest key version encrypts and every version decrypts. The HMAC uses its own key.
  - Boot fails on half-config or malformed keys, and the error message never echoes key material.
  - Only key fingerprints are logged.
  - Merge decrypts with the source id and re-encrypts with the target id at the current version. The hash does not change.
- **Leaks:**
  - The grep gate holds: `cccdCiphertext` appears only in the identity service, the worker writer and the crypto module.
  - `PlayerIdentity` is a separate table that no `include` pulls in.
  - List and detail views select only `cccdLast4`, and only for `canSeePlayerPii`. A RESULTS_OPERATOR gets no `identity` key.
  - Audit rows hold only `'set' | 'cleared' | 'none'`, field names and `source: 'import'`. Logs do not log request bodies, and `*.cccd` is redacted anyway.
  - Error bodies carry no digits.
- **RBAC:**
  - `players.viewIdentity` is ADMIN only, via `'all'`.
  - Reveal checks the permission first (403), then step-up (`STEP_UP_REQUIRED`), and returns `Cache-Control: private, no-store`. Set also sends no-store.
  - Creating a PLAYERS job and downloading its template also check `players.create`.
- **Migration `20261207130000`:**
  - Additive. `kind` has default ENTRIES, so no backfill is needed. The three CHECKs are present.
  - The rollback block is in the right order: delete PLAYERS jobs, then drop the CHECK, then SET NOT NULL. Re-run today: `Rollback rehearsal PASS`.
  - `prisma migrate status` on `_test`: up to date.
- **Readers of a nullable `eventId`:**
  - api: `toImportView` handles null `event`, `templateQuery` has a refine, the create union is in place.
  - worker: both processors guard ENTRIES without an event. `import-file-cleanup` does not read the event.
  - admin: list, detail, job panel and `entries-import-panel` handle null.
  - harness: guarded.
  - No path that assumes non-null was found. The `import-row-revalidation` decide path is never reached for PLAYERS jobs.
- **Worker:**
  - The advisory lock `import-players` is taken first, then the rows are re-read with `status: 'VALID'`, re-evaluated, and the players locked `FOR UPDATE`.
  - Each row gets a SAVEPOINT, with ROLLBACK TO on P2002 only.
  - The file is re-verified by sha256.
  - Fill-blanks re-reads the locked row and returns null when the profile was merged meanwhile.
  - The unit stint is dated "today" in `tournament.defaultTimezone`.
  - ENTRIES: `readEntryRows` is a wrapper with identical columns, and the validate/commit ENTRIES paths are unchanged apart from the null guard.
- **Dev concern 5 (worker tests failing on Redis/Mailpit):** not caused by 03a.
  - With `test.env` sourced, clean `main` passes 23 files / 142 tests, and `v3/03a` passes 24 / 151 (+1 file / +9 tests, the evaluator).
  - heartbeat, account-notice and public-mail are green on both. The dev's failures came from running without the test env (no `REDIS_URL` / `MAILPIT_API_URL`).

## UI findings (by hand against `ui-consistency-checklist-p03a.md`; the skill was not callable here)
Siblings compared: `player-unit-history-section.tsx`, `entries-toolbar.tsx`, `entries-import-panel.tsx`, `player-merge-modal.tsx`, `import-*`. Most checklist items match. Differences:
- U1 (A, error display): failures other than duplicate, invalid or not-configured show as an inline `Alert type="error"` in the card. The checklist says `message.error`. Pick one, then update either the code or the checklist.
- U2 (A, not configured): the `IDENTITY_NOT_CONFIGURED` warning appears only after a failed attempt, and the input stays visible. The checklist says "instead of the input". Minor; it can stay if the lead accepts it.
- U3 (B, wording): the sibling import action is labelled "Nhập từ Excel", and this one is "Import hồ sơ VĐV". The spec mandates this label, so it is consistent with the spec but not with the sibling. Note only.
- U4 (merge modal): `identityMoves` is not shown (see L6).
- Passed: Card and width (`PLAYER_FORM_MAX_WIDTH`), block hidden when the `identity` key is absent, masked text with `Typography.Text code` and a secondary empty state, `useCan viewIdentity`, `stepUp: true`, 30 s re-mask with timer cleanup and reset on a player or masked change, field errors with `status`/`aria-invalid`/`role="alert"`, `ConfirmActionButton` danger "Xóa", refetch after a write, input attributes, header `Space` inside `CanAccess players.create`, Modal props and named width, template button, navigate to `/imports/:id`, a single `ImportUploadStep` with `kind`, back link and done action by kind, preview columns by kind with a masked CCCD only when allowed, "Hồ sơ VĐV" in the list, and the 2 audit labels. No developer words in the UI text.

## Tests run (process-only test env `kamito_tt_w1p36a_test`, keys generated per spec in-process)
- `pnpm turbo run lint typecheck test --filter '...[main]'`:
  - lint and typecheck: green for every affected package.
  - Tests:
    - shared: 378/378
    - competition-engine: 476/476
    - ranking-engine: 43/43
    - client: 76 files, 433/433
    - worker: 24 files, 151/151
    - admin: 296/296
  - API: the turbo run was stopped part-way, after 126 spec files. The other 65 files were re-run directly: 64 passed, 1 skipped, 214 tests passed, 2 skipped. All 191 API test files have now run.
- API failures (2):
  - `cache-tags-coverage` fails because of this branch (H1).
  - `session-lifecycle` "never leaves zero active admins…" (expected 2 active admins, got 4) fails the same way on clean main, twice in a row. Not caused by 03a; it most likely depends on how many admin users the shared DB holds.
- Targeted API e2e, all green: `player-identity` 5, `player-identity-inert` 2, `player-import` 7, `imports` 8, `imports-worker` 24, `imports-commit-guards`, `player-merge` 6, `player-merge-account-links` 7, `players` 12, `entry-units` 9, `media-import-committed-tails` 8.
- Worker tests on clean main vs `v3/03a` (dev concern): main has 23 files / 142 tests, the branch 24 / 151, all passing.
- Rollback rehearsal: PASS. `prisma migrate status`: up to date.
- Browser tests: not run (lead runs them).

## Recommended actions (priority)
0. H1: add the 2 route-tag rules, then re-run `cache-tags-coverage`.
1. M1: exclude profiles created by this job from the commit index (`excludeIds`), and add a test with `commitBatchSize: 1`.
2. M2: lock the player row in `PlayerIdentityService.set()`.
3. M3: gate or mask row messages of PLAYERS jobs for non-PII roles, with an e2e.
4. M4 (lead call): drop `cccdHash` from row data, or null hash and last 4 when the job finishes or fails.
5. L1 to L7 and U1/U2 as convenient.

## Unresolved questions
- M4: keep the spec's "row data keeps last4 + hash", or purge at DONE/FAILED (Decree 13 erasure)?
- M3: should UMPIRE / CHIEF_REFEREE see PLAYERS import jobs at all (names and birth years of about 2000 people), given they lack `players.read`?
- M1: when a row without CCCD matches a profile created earlier in the same file (same name, gender and full birth date), should it be one person (link) or always a new profile, as validation says today?

## Re-review (fix round 1)

Range `c7ae364..b3eefea`. **Score: 8.5/10.** All earlier findings are fixed or closed by a lead decision. One edge of M1 is still open (Medium, probe-confirmed), and one retention path in M4 is not covered (Low). The fixes introduced no regressions.

### Earlier findings, verified
| Finding | Verdict |
|---|---|
| H1 route tags | Fixed. Both identity routes are `none(...)`. `cache-tags-coverage` is green. |
| M1 commit = preview | Fixed for rows that validation marked VALID. `createdBefore` reads the job's COMMITTED rows with `created=true` inside each batch transaction, so a resumed commit or a FAILED retry still excludes the earlier creations. `notIn` only hides profiles from the name and code index. An operator's NEW is never overridden, and a chosen candidate cannot be a job-created profile because candidates come from validation. The residual below remains. |
| M2 lock | Fixed. `lockPlayersForUpdate(tx,[playerId])` runs first, then the merged re-check (409 PLAYER_MERGED). Lock order: set and clear hold only one Player lock and take no other row lock that merge or import holds before it, so no cycle is possible. Merge locks players sorted by id, and the import batch locks sorted plan targets. The only extra wait is the unique-index wait on an uncommitted equal `cccdHash`, and the holder of that lock does not wait on set. No deadlock. |
| M3 gating | Fixed on every PLAYERS endpoint. list (`baseWhere {kind:'ENTRIES'}` is ANDed by `buildListWhere`, so `filter[kind]=PLAYERS` returns `[]`, which the e2e asserts), get, rows, and decide (`requireJob` returns 404 without players.read and 403 for read-only roles). For upload, uploaded, validate and commit, `findForActor` requires players.create, and create already required it. The template requires players.create, which is stricter than the dev note's "template = players.read". That is harmless because the template holds no personal data. Row messages carry no digits: grep finds no `last4` left in any message. |
| M4 strip | Fixed for DONE (inside the finishing `$transaction` array) and FAILED (`failImportJob` is now one interactive transaction: status, then strip). A FAILED retry commit re-reads the stored file, so the stripped markers are not needed. Upload-expired jobs have no rows. There is no CANCELLED status. |
| L1 fake CCCD | Fixed in the API set, the worker parser and the template sample. |
| L2 unique label | Fixed. The probe confirmed that the Prisma 7 + adapter-pg P2002 `meta` contains `"constraint":{"index":"PlayerIdentity_cccdHash_key"}`, so `isIdentityHashViolation` matches. |
| L3, L5, L6, L7, U1, U2 | Fixed. The clear button stays available when keys are missing, so personal data can still be removed. |
| L4 | Known, not changed (accepted). |

### Remaining findings
**M1-r (Medium, probe-confirmed). Two NEEDS_CONFIRM rows that are both decided NEW still depend on the batch boundary, and the commit differs from the preview.** Setup: an existing profile with the same name, then two rows in the file with the same name, gender and birth date and no CCCD. Validation marks both NEEDS_CONFIRM. `seenNewKeys` is only filled for CREATE rows, and decide sets PLAYERS rows to VALID without any in-file check. At commit, the decision NEW becomes CREATE and `checkNewDuplicate` runs, but only within one batch:
- Default batch size (200): row 2 COMMITTED, row 3 ERROR "Trùng dòng 2 trong file" (the preview had shown VALID).
- `commitBatchSize: 1`: both rows COMMITTED, which creates 2 new profiles for what the in-file rule treats as one person.

Fix: in `ImportRowsService.decide`, for a PLAYERS row with choice NEW and no CCCD, refuse with a field error or mark the row ERROR when another row of the job is VALID with the same `newPlayerKey` (or is decided NEW) and has no hash. Also seed the batch evaluator's `seenNewKeys` from the `newPlayerKey` of rows this job created earlier, so a crash or retry cannot split the pair.

**L-r1 (Low). Markers stay on VALIDATED PLAYERS jobs whose file the retention sweep deleted.** `cleanupImportFiles` sets `fileDeletedAt` on old jobs in any status except VALIDATING or COMMITTING. A VALIDATED job then can never be committed (FILE_DELETED), but its rows keep `cccdHash` and `cccdLast4` forever. Fix: call `stripPlayerIdentityMarkers(deps.prisma, job.id)` in the same loop (it is a no-op for ENTRIES).

**Info.** The dev report says "template = players.read", but the code requires players.create. Correct the note, not the code.

### Tests run (process-only `kamito_tt_w1p36c_test`, `migrate deploy` applied 20261207130000)
- API e2e: `player-identity`, `player-import`, `player-import-guards`, `cache-tags-coverage`, `player-merge*`: 7 files, 39/39 passed.
- Worker `src/import`: 27/27. Shared: 378/378. Admin `import-fix-hints`: 4/4.
- `turbo lint typecheck` for api, worker, admin and shared: 12/12.
- Scratch probes (not committed): decided-NEW twins at batch sizes 200 and 1 (results above), and the P2002 meta shape.
