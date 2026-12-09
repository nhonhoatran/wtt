# Phase 03a — Player identity (CCCD, D4) and player-only import (Wave V3, group V3-A)

**Status: merged into main `e7870f5` (2026-12-08); V3/V4 integration gate GREEN (`tester-261207-v34-integration-gate.md`), subsequent V5/V8/V9 regression recorded** (03a review 7 → 8.5 after fix round 1; fix round 2 on bb40795) · **Schema migration: YES** (additive: table `PlayerIdentity`, enum `ImportKind`, `ImportJob.kind`; `ImportJob.eventId` relaxed to nullable + CHECK)
Cook: `/ck:cook --parallel f:\wtt\plans\261204-1108-vttf-boss-feedback-priorities\phase-03a-player-identity-cccd-and-player-only-import.md`
Blocked by: V2 migrations landed (schema lane), 02a for the unit column (optional, see step 8). Parallel with 03b after this phase's steps 1–2 are committed (hot files: see report `reports/planner-261204-v3-v4-files-touched.md`).

## Context Links
- Plan `plan.md` D4, core rules 1–4; gap analysis C4 (`reports/gap-analysis-261204-boss-notes-vs-code.md`).
- Docs: `docs/architecture-players-and-imports.md` (import states, matcher table, "Quyền xem dữ liệu cá nhân"), `docs/auth-and-rbac.md` (matrix, step-up, audit `maskPii`), `docs/architecture-data-and-media.md` (migration list + rollback format).
- Code: `packages/db/prisma/schema/{players-and-entries,imports}.prisma`; `apps/worker/src/import-worker.ts`, `processors/import-{validate,commit}-processor.ts`, `import/{xlsx-row-reader,player-matcher,player-lookup,import-row-types,import-revalidate-tags}.ts`; `apps/api/src/modules/imports/*`, `players/{player-views,players.service,player-merge.service,player-merge-preview,admin-players.controller}.ts`; `packages/shared/src/{permissions,import-columns}.ts`; `apps/api/src/common/audit/mask-pii.ts` (already masks keys containing `cccd`), `apps/api/src/common/logger/logger.module.ts:17` (`LOG_REDACT_PATHS`), `packages/shared/src/error-tracking.ts` (allow-list scrub: messages/extras never leave).
- Format reference: `plans/261130-0948-match-day-hardening-and-feature-program/phase-31a-team-schema-kinds-formats-and-contracts.md`.

## Overview
Priority P1 · Effort ~3 d. Store CCCD encrypted, dedupe imports by an HMAC, show only `••••••••1234`, reveal in full only to `players.viewIdentity` with an audit row. Add an import that creates/updates player profiles without an event (≈2000 VĐV), reusing the import job/row/worker pipeline.

## Key Insights
- `ImportJob.eventId` is NOT NULL and every processor reads it → a `kind` column + nullable `eventId` + CHECK keeps one pipeline (DRY) instead of a second job table.
- Validation stores only a preview; commit **re-reads the file** (`assertFileUnchanged`) → plaintext CCCD, birth date, phone, email never need to sit in `ImportRow.data` (doc rule: import rows hold no PII). Row data keeps `cccdLast4` + `cccdHash` only.
- A separate `PlayerIdentity` table (1:1) means no `findMany`/`include: player` ever drags ciphertext into a serializer; Player gains only a back-relation.
- Name every column `cccd*` so the existing `maskPii` substring rule (`cccd`) masks it in audit `before/after` for free.
- `PERMISSION_ACTIONS` is a flat list: adding `viewIdentity` gives ADMIN (`'all'`) the key for every resource; harmless, and `permissions.test.ts:47` (`resources × actions`) stays green.
- Photo bulk import is **out of scope**: it needs the media pipeline (upload intents, image worker, consent via `isPublicProfile`), GBs of files and a zip-by-code mapping. Per-player upload (`media-upload-field.tsx`) stays; follow-up "zip ảnh theo mã VĐV" if BTC asks.

## Requirements
- CCCD = exactly 12 digits after stripping spaces/dots/dashes (`normalizeCccd`). Masked form `••••••••` + last 4 (U+2022 ×8).
- Encryption: AES-256-GCM, random 12-byte IV, AAD = `playerId`; stored `iv|tag|ciphertext` (Bytes) + `cccdKeyVersion`. HMAC-SHA256 hex of the normalized digits with a separate key → `cccdHash @unique`.
- Env (api + worker, **optional**): `PLAYER_IDENTITY_ENC_KEYS="1:<base64 32B>[,2:<base64 32B>]"` (highest version encrypts, all decrypt), `PLAYER_IDENTITY_HMAC_KEY=<base64 32B>`. Missing → identity routes 503 `IDENTITY_NOT_CONFIGURED`; import rows with a CCCD cell → ERROR "Chưa cấu hình mã hóa CCCD trên máy chủ".
- Never in: public API, any export, logs, error tracking, audit values, import row data, admin list payloads (only `identity.masked`).
- Player-only import columns (`PLAYER_IMPORT_COLUMNS`, sheet 1, exact headers): `Mã VĐV` (optional), `Họ tên`, `Giới tính`, `Ngày sinh` (dd/mm/yyyy or Excel date), `Số CCCD`, `Mã đơn vị`, `Điện thoại`, `Email`.
- Dedupe order per row: (1) CCCD hash hits a profile → that profile (name must match normalized, else ERROR "CCCD …1234 đã thuộc VĐV mã X"); (2) code → existing `matchPlayer`; (3) name/gender/birth year → existing `matchPlayer` (CREATE / LINK / NEEDS_CONFIRM). Same CCCD twice in file → ERROR on the later row. Linked profile holding a different CCCD → ERROR.
- Update policy for linked profiles: fill blanks only (birthDate, phone, email, identity, unit); a differing birth date → ERROR (same rule as `identityMismatches`); differing phone/email → keep system value silently.

## Architecture
```
xlsx ─▶ PUT file ─▶ validate (worker): readSheetRows(cols=PLAYER_IMPORT_COLUMNS) ─▶ PlayerRowEvaluator
        (HMAC only, no decrypt) ─▶ ImportRow{data:{code,fullName,gender,birthYear,unitCode,cccdLast4,cccdHash}}
commit (worker): re-read file by rowNo ─▶ per batch tx: advisory lock 'import-players' ─▶ create/update Player
        ─▶ encrypt CCCD (AAD playerId) ─▶ upsert PlayerIdentity ─▶ audit player.create/update (masked) ─▶ tags players, players-list
admin reveal: POST /admin/players/:id/identity/reveal (players.viewIdentity + step-up) ─▶ decrypt ─▶ audit player.identity.reveal ─▶ no-store
```
Schema (exact):
```prisma
// player-identity.prisma (new)
model PlayerIdentity {
  playerId String @id
  player Player @relation(fields: [playerId], references: [id], onDelete: Cascade)
  // iv(12) | tag(16) | ciphertext; AAD = playerId. Never selected outside identity services.
  cccdCiphertext Bytes
  cccdKeyVersion Int
  cccdHash String @unique   // HMAC-SHA256 hex, duplicate detection without decrypting
  cccdLast4 String
  updatedById String?       // admin user id, plain like Match.officialById
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
}
enum ImportKind { ENTRIES PLAYERS }
// Player: identity PlayerIdentity?   ImportJob: kind ImportKind @default(ENTRIES); eventId String?; event Event?
```
SQL extras: CHECK `PlayerIdentity_last4_check` (`"cccdLast4" ~ '^[0-9]{4}$'`), `PlayerIdentity_key_version_check` (`>= 1`), `ImportJob_kind_event_check` (`("kind"::text = 'ENTRIES' AND "eventId" IS NOT NULL) OR ("kind"::text = 'PLAYERS' AND "eventId" IS NULL)`). No backfill (default ENTRIES).

## Related Code Files
- **Create:** `packages/db/prisma/schema/player-identity.prisma`; `packages/db/prisma/migrations/<ts>_add_player_identity_and_player_imports/migration.sql`; `packages/shared/src/{cccd-format.ts, player-import-columns.ts}` (+ `.test.ts`); `packages/shared/src/player-identity-crypto/index.ts` (node-only subpath `@kamito/shared/player-identity-crypto`, + test); `apps/api/src/modules/players/{player-identity.service.ts, player-identity.controller.ts, player-identity-env.ts}`; `apps/worker/src/import/{player-row-evaluator.ts, player-commit-batch.ts, player-import-context.ts}` (+ tests); `apps/api/test/player-identity.e2e-spec.ts`, `apps/api/test/player-import.e2e-spec.ts`; `apps/admin/src/resources/players/{player-identity-field.tsx, player-import-button.tsx}`; `scripts/rehearse-v3a-rollback.mjs`
- **Modify:** `packages/db/prisma/schema/{players-and-entries.prisma (back-relation only), imports.prisma}`; `packages/shared/src/{permissions.ts, index.ts, package.json exports}`; `apps/api/src/common/config/env-schema.ts`; `apps/worker/src/worker-env.ts`; `apps/api/src/common/logger/logger.module.ts` (`'*.cccd'`); `apps/api/src/modules/imports/{imports.service.ts, import-dtos.ts, import-template.service.ts, admin-imports.controller.ts, import-rows.service.ts}`; `apps/api/src/modules/players/{player-views.ts, players.service.ts, players.module.ts, player-merge.service.ts, player-merge-preview.ts}`; `apps/worker/src/{import-worker.ts, processors/import-validate-processor.ts, processors/import-commit-processor.ts, import/xlsx-row-reader.ts, import/import-revalidate-tags.ts}`; `apps/admin/src/{components/import-wizard.tsx, components/import-preview-table.tsx, resources/imports/{import-list.tsx, import-labels.ts, import-job-panel.tsx}, resources/players/{player-form.tsx, player-list.tsx}, resources/audit-logs/audit-log-labels.ts}`
- **Delete:** none
- **Must not touch:** `entry-eligibility.ts` (03c), payments/membership files (03b), `row-evaluator.ts`/`commit-row.ts`/`validation-context.ts` (03c), unit tables (02a), client app.

## Implementation Steps
1. **ui-consistency:finding-patterns** on players form, players list toolbar, import wizard/detail (record patterns before any UI step).
2. Schema + `prisma migrate diff` → migration; hand-add the 3 CHECKs; append rollback SQL as a comment block (below). Apply on `_test`; rehearse rollback in one transaction with a PLAYERS job + identity row (`scripts/rehearse-v3a-rollback.mjs`, same shape as `rehearse-w7-rollback.mjs`).
3. Shared: `cccd-format.ts` (`normalizeCccd(s): string|null`, `maskCccd(last4)`, `CCCD_MASK_BULLETS`); `player-import-columns.ts` (columns + `PlayerImportRawRow`); permissions: add `'viewIdentity'` to `PERMISSION_ACTIONS` (no other role gets it); crypto subpath: `parseIdentityKeys(env)`, `encryptCccd(digits, playerId, keys)`, `decryptCccd(row, playerId, keys)`, `cccdHash(digits, hmacKey)` (node:crypto, `timingSafeEqual` not needed for lookup).
4. Env: both schemas accept the two optional vars; validate base64 → 32 bytes at boot (fail fast on malformed, allow absent). `player-identity-env.ts` exposes `identityKeysOrNull()`.
5. API identity: `PUT /admin/players/:id/identity` `{cccd: string|null}` (`players.update`): normalize → hash → 409 `IDENTITY_DUPLICATE` `{playerCode}` if another profile holds it → upsert/delete; audit `player.identity.set` `after:{cccd:'set'|'cleared'}`. `POST /admin/players/:id/identity/reveal` (`players.viewIdentity`, `@RequireStepUp()`, `Cache-Control: private, no-store`) → `{cccd}`; audit `player.identity.reveal` (no value). Detail/list views add `identity: {masked} | null` only when `canSeePlayerPii(role)`; select `{cccdLast4}` only.
6. Merge: preview shows identity move; both profiles have identity with different hashes → 409 `IDENTITY_CONFLICT` "Hai hồ sơ có CCCD khác nhau: không phải cùng một người"; only source has one → `UPDATE "PlayerIdentity" SET playerId=target` **after re-encrypting with AAD = target id** (decrypt with source id).
7. Imports API: create body = discriminated union `{kind:'ENTRIES', eventId,…} | {kind:'PLAYERS',…}` (missing kind = ENTRIES, current clients unchanged); PLAYERS also needs `can(role,'players','create')`; template `?kind=PLAYERS` (one sheet, headers + 1 sample row with fake CCCD `000000000000`); list filter `kind`, `event` nullable in views; rows endpoint returns `cccdLast4` masked only.
8. Worker: `xlsx-row-reader.ts` gains `readSheetRows(bytes, columns, …)`; `readEntryRows` stays as a wrapper (no behavior change). Dispatch in both processors on `job.kind`. `PlayerRowEvaluator` (pure, uses `matchPlayer` + hash index loaded by `player-import-context.ts`) → `plannedAction CREATE_PLAYER|UPDATE_PLAYER`. Unit code (02a contract: `Unit.code @unique`, `isActive`; `PlayerUnitHistory {playerId, unitId, fromDate @db.Date, toDate null = current}`, partial unique index `PlayerUnitHistory_open_key` = one open row per player): resolve active `Unit` by code (unknown/inactive → ERROR, reuse 02a's `UNIT_NOT_FOUND`/`UNIT_INACTIVE` copy); commit inserts one open stint `fromDate = today (event.defaultTimezone)` for a new profile or a profile without an open stint (worker writes the row directly — the Nest `player-unit-history.service.ts` is API-only); a different open stint → ERROR "Đơn vị khác hệ thống (đang ở {X}); đổi đơn vị trong hồ sơ". If 02a has not landed: column must be blank, else ERROR "Chưa có danh mục đơn vị".
9. `player-commit-batch.ts`: per batch tx, `pg_advisory_xact_lock(hashtext('import-players'))`, re-read cells by rowNo from the verified file, create via `nextPlayerCode`/`uniquePlayerSlug`, encrypt + insert identity (unique violation → row ERROR "CCCD trùng hồ sơ khác"), audit `player.create`/`player.update` with `source:'import'`. Tags `players`, `players-list` (+ `player(slug)` on update).
10. Admin: `player-identity-field.tsx` in player form (masked text, "Đổi CCCD" input, "Xem đầy đủ" button only with `players.viewIdentity` → step-up modal → shows number 30 s then re-masks); players list toolbar "Import hồ sơ VĐV" → modal with `ImportUploadStep kind="PLAYERS"` → navigate `/imports/:id`; preview table columns by kind; import list "Giải" cell shows "Hồ sơ VĐV" for PLAYERS. Audit labels: `player.identity.set` "Cập nhật CCCD", `player.identity.reveal` "Xem số CCCD đầy đủ".
11. **ui-consistency:verifying** on every changed screen.

## Rollback SQL (copy to migration comment; rehearse on `_test`)
```sql
-- Loses every stored CCCD: take a DB backup first. Old code cannot read PLAYERS jobs.
DELETE FROM "ImportJob" WHERE "kind"::text = 'PLAYERS';            -- cascades ImportRow
ALTER TABLE "ImportJob" DROP CONSTRAINT "ImportJob_kind_event_check";
ALTER TABLE "ImportJob" ALTER COLUMN "eventId" SET NOT NULL;
ALTER TABLE "ImportJob" DROP COLUMN "kind"; DROP TYPE "ImportKind";
DROP TABLE "PlayerIdentity";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '<ts>_add_player_identity_and_player_imports';
```

## Todo List
- [x] finding-patterns · [x] F tests (new files cannot run on HEAD; see report) · [x] schema+migration+rollback rehearsed · [x] shared helpers/crypto · [x] env · [x] identity API + merge · [x] imports API kind · [x] worker player import · [x] admin UI · [ ] verifying (separate checker) · [x] docs note for docs-manager (report)

## Success Criteria (F = must fail on HEAD)
- **F** `cccd-format.test.ts`, crypto test: round-trip; wrong AAD/tampered tag throws; v1-encrypted row decrypts after adding v2; hash stable.
- **F** `player-identity.e2e-spec.ts`: set/duplicate 409/clear; RESULTS_OPERATOR gets no `identity`; reveal 403 without permission, 403 `STEP_UP_REQUIRED` without step-up, 200 + audit row with no digits; audit `before/after` contain no 12-digit run; public `GET /public/players/:slug` has no `identity`/`cccd` key; merge conflict 409 and move re-encrypts.
- **F** `player-import.e2e-spec.ts`: template headers; 3-row file (new, CCCD hit, duplicate CCCD in file) → VALID/VALID/ERROR; `ImportRow.data` contains no 12-digit run, phone, email or birth date; commit creates/updates, identity stored; ENTRIES import e2e unchanged (`imports.e2e-spec.ts` regression).
- Grep gate: `rg -n "cccdCiphertext" apps/api/src apps/worker/src` only in identity service, crypto, commit batch, merge.

## Checks
```bash
cd /f/wtt && : "${PHASE_TEST_ENV:?lead sets the per-phase test env file}" && set -a && . "$PHASE_TEST_ENV" && set +a
pnpm db:print-target; case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/db exec prisma migrate deploy && pnpm --filter @kamito/shared test
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api exec vitest run test/player-identity.e2e-spec.ts test/player-import.e2e-spec.ts test/imports.e2e-spec.ts
pnpm --filter @kamito/worker typecheck && pnpm --filter @kamito/worker test && pnpm --filter @kamito/admin typecheck
```
Tests set `PLAYER_IDENTITY_*` in the spec's own setup (never edit `.env` / `test.env`).

## Switch
No business switch: purely additive (new field, new import kind, new permission). Inert until the owner sets the two env keys (deployment config, not a business toggle). Existing entry imports keep `kind=ENTRIES` by default.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Encryption key lost → CCCD unrecoverable | L×H | Owner action: 2 offline copies before first write; rotation CLI later |
| HMAC key changed → duplicate detection silently misses | L×H | Boot log of key fingerprint (first 8 hex of SHA-256 of key) only; documented "never rotate HMAC without rehash" |
| `eventId` nullable breaks a typed consumer | M×M | typecheck all packages; CHECK keeps ENTRIES rows non-null; list view handles null |
| PII leaking via row data/logs | M×H | data keeps last4+hash; `'*.cccd'` redact; e2e grep for 12-digit runs |
| 2000-row commit slow (crypto per row) | L×L | AES/HMAC ~µs; batches of 200 as today |

## Security Considerations
- Decree 13/2023: purpose-bound storage, least privilege (ADMIN only reveal), audit every reveal, no export. Reveal requires step-up (5 min TTL). AAD binds ciphertext to its player. Keys only in env/secret store, never in `AppSetting`, never logged.

## Next Steps
- 03b (Membership) and 03c (gate) follow. Follow-ups: CCCD search filter for admins, key-rotation CLI (`apps/api/src/cli`), photo zip import.

## Unresolved questions
- Q1 Accept 9-digit CMND too? (recommend no; CMND expired 2025). Alternative: `^\d{9}$|^\d{12}$`, mask last 4 either way.
- Q2 Step-up on reveal? (recommend yes). Alternative: audit only.
- Q3 Should RESULTS_OPERATOR see the masked form? (recommend no, same as phone/email).

## Lead decisions (Session 2 — override defaults above where they differ)
- Accept only 12-digit CCCD / personal ID number (9-digit CMND invalid since 2025-01-01). Reveal requires step-up (password re-entry). RESULTS_OPERATOR sees no identity field, not even masked.
See [decisions](decisions.md).
