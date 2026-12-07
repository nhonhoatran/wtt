# Phase 03a report: player identity (CCCD) and player-only import

Branch `v3/03a` (from main f8b13d7). Migration `20261207130000_add_player_identity_and_player_imports` (additive). Phase file status set to "done on v3/03a, awaiting review".

## What was built
- **Schema/migration:** `PlayerIdentity` (1:1, own table), `ImportKind`, `ImportJob.kind` (default ENTRIES), `ImportJob.eventId` nullable, 3 hand-added CHECKs, rollback SQL as comment block. Rehearsed on `_test` (`scripts/rehearse-v3a-rollback.mjs`): seeded PLAYERS job + identity row, CHECK rejects ENTRIES without event, rollback in one transaction verified and rolled back; then rollback APPLIED for real (`--apply`), `prisma migrate deploy` re-applied, `prisma migrate diff` = "No difference detected".
- **Shared:** `cccd-format.ts` (`normalizeCccd`, `maskCccd`, `CCCD_MASK_BULLETS`, `CCCD_LEAK_PATTERN`), `player-import-columns.ts`, `players.viewIdentity` (ADMIN only through the `'all'` grant), node-only subpath `@kamito/shared/player-identity-crypto` (AES-256-GCM, AAD = playerId, key versions, HMAC-SHA256, env shape + boot refine, key fingerprint).
- **Env/log:** both optional vars in API and worker schemas (fail fast on malformed/half-set, absent = inert); logger redact `*.cccd`, `*.cccdCiphertext`; worker logs key fingerprints only.
- **API:** `PUT /admin/players/:id/identity` (players.update), `POST .../identity/reveal` (players.viewIdentity + `@RequireStepUp`, no-store, audit without value); masked `identity` in list/detail only when `canSeePlayerPii`; merge (IDENTITY_CONFLICT conflict, source-only identity re-encrypted with target AAD, `identityMoves` in preview); imports `kind` union (missing = ENTRIES), PLAYERS also needs `players.create`, template `?kind=PLAYERS`, list filter `kind`, null-safe event in views, rows endpoint strips `cccdHash` always and `cccdLast4` for roles without personal-data access; `playerCode` added to the error-body detail keys.
- **Worker:** `readSheetRows` (generic) + `readEntryRows` wrapper; `PlayerRowEvaluator` (pure), `player-import-context`, `player-commit-batch/-write`, `player-import-validate/-commit`; dispatch on `job.kind` in both processors; tags `players`, `players-list`, `player(slug)`.
- **Admin:** `player-identity-field.tsx` (masked, change, clear, reveal 30 s with step-up), `player-import-button.tsx` on the players list, `ImportUploadStep kind`, kind-aware detail page/preview table/history list, fix hints, 2 audit labels. UI checklist: `ui-consistency-checklist-p03a.md`.

## Options picked (spec open questions and my own)
- Q1 12 digits only; Q2 step-up on reveal yes; Q3 RESULTS_OPERATOR sees no identity key at all (lead decisions).
- Audit value key is `identity: 'set'|'cleared'` (spec said `cccd`, but `maskPii` would turn that value into `***` and lose the information).
- Merge conflict is returned as the existing `409 MERGE_CONFLICT` with `issues[0].code = IDENTITY_CONFLICT` (message as spec) rather than a second top-level code, so the admin merge modal keeps working unchanged.
- Clearing a CCCD needs no keys (removing PII is always allowed); set and reveal answer 503 `IDENTITY_NOT_CONFIGURED` without keys.
- Birth date (dd/mm/yyyy or Excel date) is required for every import row, like name and gender; CCCD, unit, phone, email cells may be blank and those header columns may be absent (`optional`).
- A same-name profile that already holds another CCCD is treated as a different person when the row has its own CCCD (needed, otherwise a second import of a homonym turns into NEEDS_CONFIRM at commit). Two new people with identical name/gender/year and no CCCD in one file: the later row is an ERROR.
- NEEDS_CONFIRM rows of a PLAYERS job reuse the existing decision endpoint (data keeps a one-slot `players` array); after the choice the row is VALID without entry rules; commit re-evaluates it and turns it into ERROR if data changed (birth date, other CCCD, other unit, merged).
- Commit re-reads the verified file (sha256) and re-evaluates each row under advisory lock `import-players`; per-row SAVEPOINT so a unique-hash race becomes row ERROR "CCCD trùng hồ sơ khác" instead of aborting the batch.
- Unit stint for an import is dated "today" in `event.defaultTimezone` AppSetting (no event exists for a PLAYERS job).
- Imported profiles are never public (`isPublicProfile=false`, `noindex=true`), same as entry imports.
- Phone/email stored lower-cased email; light format check only.

## Deviations / notes
- Tests-red-on-HEAD: the new test files import modules that do not exist on HEAD, so they cannot run there by construction; I wrote implementation and tests in the same step for shared/crypto, then ran them (not a separate red run).
- `apps/api/test/playwright/full-ui-worker-harness.ts` edited minimally (1 line): `eventId` is nullable now, harness refuses an event-less job. Not in the spec's file list but required for typecheck.
- `apps/api/test/support/import-test-kit.ts` edited (optional `identityKeys`, `kind`, nullable `eventId` in `storeJob`), new `player-import-kit.ts`.
- Pre-existing worker test failures (real Redis/Mailpit missing in this environment: heartbeat, account-notice, public-mail) fail the same without my change; all import tests pass.
- `rg cccdCiphertext apps/api/src apps/worker/src`: only `player-identity.service.ts` (incl. merge move), `player-commit-write.ts` (writer); nothing selects it elsewhere.

## Tests run (all with `_test` DB, keys generated per run, never written to files)
- shared `vitest`: 376+ passed (cccd-format, crypto round-trip / wrong AAD / tampered tag / v1 decrypts after v2 / hash stable / env refine, permissions viewIdentity, player columns).
- worker: `player-row-evaluator.test.ts` (9) + existing import tests green (26 in `src/import`).
- api e2e: `player-identity` (5), `player-identity-inert` (2: 503 path, half-configured boot refused), `player-import` (7: template headers, eventless job + permissions, 3-row VALID/VALID/ERROR + no PII in `ImportRow.data`/audit + commit + identity decrypt, fill-blanks policy, NEEDS_CONFIRM decision, keys-absent path, wrong header), regression `imports`, `imports-commit-guards`, `imports-worker`, `player-merge`, `players`, `entry-units` (69 passed); `express-router-allowlist`, `auth`, `chief-referee-rights`, `audit-service` and `src` unit run at the end (see Status).
- admin: 296 node tests (new hint test), lint, typecheck. `pnpm turbo run lint typecheck --filter '...[main]'`: 17/17 green.

## Admin browser specs touching these pages (NOT run, lead runs them)
- `apps/admin/test/browser/import-row-decision-select.browser.mjs` (import preview decision select)
- `apps/admin/test/browser/player-consent.browser.mjs`, `player-in-event-console.browser.mjs` (player pages)
- `apps/admin/test/browser/failed-jobs-card.browser.mjs` (imports list data, only if it reads kind)
- Full-UI Playwright flow `apps/api/test/playwright/full-ui-*` (entries import + players); client public player e2e unaffected (no public change).
- No new browser spec was requested by the spec.

## Docs note for docs-manager
- `architecture-players-and-imports.md`: new import kind PLAYERS (columns, dedupe order, fill-blanks policy, ImportRow data holds `cccdLast4`+`cccdHash` only, commit re-reads file), "Quyền xem dữ liệu cá nhân" gains national ID (masked, reveal audited + step-up, ADMIN only, RESULTS_OPERATOR sees nothing).
- `auth-and-rbac.md`: new action `players.viewIdentity` (ADMIN), audit actions `player.identity.set|reveal`, step-up on reveal, `maskPii` already covers `cccd*`.
- `architecture-data-and-media.md`: migration `20261207130000_...` + rollback block, `PlayerIdentity`, `ImportKind`, `ImportJob.eventId` nullable + CHECK.
- Deployment/runbook: env `PLAYER_IDENTITY_ENC_KEYS` (`1:<b64 32B>[,2:...]`) and `PLAYER_IDENTITY_HMAC_KEY` (b64 32B), generate with a CSPRNG, keep 2 offline copies BEFORE the first write, never rotate the HMAC key without a rehash, boot log shows key fingerprints only; feature is inert until both are set (identity routes 503, CCCD cells in import = ERROR).
- Changelog: feature entry (national ID storage, player-only import). No change for existing entry imports.

## Unresolved questions
- None blocking. Follow-ups from the spec stay open: CCCD search filter, key-rotation CLI, photo zip import.
