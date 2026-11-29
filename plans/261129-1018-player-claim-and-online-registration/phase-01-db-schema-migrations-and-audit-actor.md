# Phase 01 — DB schema, migrations, lock helpers, audit actor, API test fixtures (Wave 0)

Cook: `/ck:cook plans/261129-1018-player-claim-and-online-registration/phase-01-db-schema-migrations-and-audit-actor.md`
Runs concurrently with P02, P03 (file-disjoint, no dependency between them).

## File ownership (this phase only)
- Create: `packages/db/prisma/schema/online-registration.prisma`, `packages/db/prisma/migrations/<ts>_add_player_claims_and_registrations/migration.sql`, `packages/db/prisma/migrations/<ts>_add_account_link_constraints/migration.sql`, `packages/db/src/domain/account-link-locks.ts`, `apps/api/test/support/online-registration-fixtures.ts`, `apps/api/test/account-link-constraints.e2e-spec.ts`
- Modify: `packages/db/prisma/schema/{players-and-entries,tournament-event,public-auth,audit-log}.prisma` (relation/field lines only), `packages/db/src/index.ts`, `apps/api/src/common/audit/audit.service.ts`, `apps/api/test/audit-service.e2e-spec.ts`
- Must not touch: `auth.prisma`, anything in `packages/shared`, `apps/client`, `apps/admin`.

## Context Links
- Scout: `plans/reports/scout-261129-1018-player-claim-and-registration.md` (§Player, §Entry, §Tournament)
- `docs/code-standards.md` §"Database và migration" (additive only; partial unique index lives in SQL; never hand-edit a generated migration)
- SQL-only migration precedent: `packages/db/prisma/migrations/20261112070130_add_single_default_partial_indexes/migration.sql`
- Lock helper style: `packages/db/src/domain/{entry-guards,player-locks}.ts`
- Audit: `apps/api/src/common/audit/audit.service.ts`, `packages/db/prisma/schema/audit-log.prisma`
- Test kit style: `apps/api/test/support/{entries-fixtures,public-auth-kit}.ts`

## Overview
Priority P1, blocks W1. Status: completed. Two request tables (PlayerClaim covers both "claim existing" and "self-declared new profile"), Event window columns, `PUBLIC_USER` audit actor, row-lock helpers, Prisma-level fixtures for W1 API tests.

## Key Insights
- Separate tables, not a new `EntryStatus` (31 files filter `CONFIRMED`). Competitor/Pair are created only at approval (W1).
- New-profile request = `PlayerClaim.kind NEW_PROFILE` (decided 2026-11-29 by user), not a new table: same inbox, statuses, mail kind, audit actions, merge code. `playerId` nullable (NULL while pending/rejected, set at approval). Tables are new in this plan → nullable from day one, migration stays purely additive.
- `proposedBirthDate` (full date) is required for NEW_PROFILE: events may compute age with `EVENT_START_DATE` (`packages/shared/src/age-on-event.ts`), which needs day+month; year-only falls back and can misplace a player at a category cutoff. Minimisation: on any decision the API clears `proposedGender` + `proposedBirthDate` (Player holds them if approved); `proposedFullName` / `proposedClub` stay so the visitor can recognise the request.
- `reviewedById` = plain string (admin `User.id`), no FK (keeps `auth.prisma` untouched; same as `AuditLog.actorId`).
- Players are never deleted (merge marks them) → `Restrict` safe. SubEvent delete is refused while entries exist; pending requests of a deleted sub-event are meaningless → `Cascade`. PublicUser → `Cascade` (future account deletion).
- `ALTER TYPE ... ADD VALUE` is legal in a tx on PG 17 if the value is unused in that migration.

## Contract produced (W1 phases copy this)
```prisma
enum PlayerClaimStatus { PENDING APPROVED REJECTED REVOKED CANCELLED }  // CANCELLED = system dedupe on merge
enum PlayerClaimKind { CLAIM_EXISTING NEW_PROFILE }
enum RegistrationStatus { PENDING APPROVED REJECTED CANCELLED }

model PlayerClaim {
  id           String @id @default(uuid())
  publicUserId String;  publicUser PublicUser @relation(fields: [publicUserId], references: [id], onDelete: Cascade)
  kind         PlayerClaimKind @default(CLAIM_EXISTING)
  playerId     String?; player Player? @relation("PlayerClaims", fields: [playerId], references: [id], onDelete: Restrict)
  proposedFullName  String?            // NEW_PROFILE only (kept after decision)
  proposedGender    Gender?            // NEW_PROFILE, PENDING only (cleared at decision)
  proposedBirthDate DateTime? @db.Date // NEW_PROFILE, PENDING only (cleared at decision)
  proposedClub      String?            // NEW_PROFILE only, optional
  status       PlayerClaimStatus @default(PENDING)
  locale       String            // 'vi' | 'en', language of the decision mail
  decisionNote String?           // BTC text shown to the visitor and mailed
  reviewedById String?           // admin User.id, no FK
  reviewedAt   DateTime?
  notifiedAt   DateTime?
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt
  @@index([playerId, status]) @@index([publicUserId]) @@index([status, createdAt])
}
model Registration {
  id           String @id @default(uuid())
  registrantId String;  registrant PublicUser @relation(fields: [registrantId], references: [id], onDelete: Cascade)
  subEventId   String;  subEvent SubEvent @relation(fields: [subEventId], references: [id], onDelete: Cascade)
  playerAId    String;  playerA Player  @relation("PlayerRegistrationA", fields: [playerAId], references: [id], onDelete: Restrict)
  playerBId    String?; playerB Player? @relation("PlayerRegistrationB", fields: [playerBId], references: [id], onDelete: Restrict)
  status       RegistrationStatus @default(PENDING)
  locale       String
  flags        Json @default("[]")   // [{code, playerId?}] eligibility codes only, never messages
  decisionNote String?
  entryId      String? @unique;  entry Entry? @relation(fields: [entryId], references: [id], onDelete: SetNull)
  reviewedById String?;  reviewedAt DateTime?;  cancelledAt DateTime?;  notifiedAt DateTime?
  createdAt    DateTime @default(now());  updatedAt DateTime @updatedAt
  @@index([subEventId, status]) @@index([registrantId, createdAt]) @@index([playerAId]) @@index([playerBId]) @@index([status, createdAt])
}
// Event: registrationOpensAt DateTime?  registrationClosesAt DateTime?   (both null = no online registration)
// AuditActorType: USER SYSTEM PUBLIC_USER  (actorId = PublicUser.id)
```
SQL-only migration `add_account_link_constraints` (header: "Prisma cannot model WHERE/CHECK"):
```sql
CREATE UNIQUE INDEX "PlayerClaim_player_approved_key" ON "PlayerClaim"("playerId") WHERE "status" = 'APPROVED';
CREATE UNIQUE INDEX "PlayerClaim_user_player_active_key" ON "PlayerClaim"("publicUserId","playerId") WHERE "status" IN ('PENDING','APPROVED');
-- NULL playerId rows (pending NEW_PROFILE) never collide in either partial unique (NULLs are distinct).
ALTER TABLE "PlayerClaim" ADD CONSTRAINT "PlayerClaim_kind_shape_check" CHECK (
  ("kind" = 'CLAIM_EXISTING' AND "playerId" IS NOT NULL AND "proposedFullName" IS NULL AND "proposedGender" IS NULL AND "proposedBirthDate" IS NULL AND "proposedClub" IS NULL)
  OR ("kind" = 'NEW_PROFILE' AND "proposedFullName" IS NOT NULL));
ALTER TABLE "PlayerClaim" ADD CONSTRAINT "PlayerClaim_new_profile_state_check" CHECK ("kind" <> 'NEW_PROFILE' OR (
  ("status" = 'PENDING' AND "playerId" IS NULL AND "proposedGender" IS NOT NULL AND "proposedBirthDate" IS NOT NULL)
  OR ("status" = 'REJECTED' AND "playerId" IS NULL AND "proposedGender" IS NULL AND "proposedBirthDate" IS NULL)
  OR ("status" IN ('APPROVED','REVOKED','CANCELLED') AND "playerId" IS NOT NULL AND "proposedGender" IS NULL AND "proposedBirthDate" IS NULL)));
ALTER TABLE "Registration" ADD CONSTRAINT "Registration_pair_order_check" CHECK ("playerBId" IS NULL OR "playerAId" < "playerBId");
ALTER TABLE "Event" ADD CONSTRAINT "Event_registration_window_check" CHECK (("registrationOpensAt" IS NULL) = ("registrationClosesAt" IS NULL) AND ("registrationOpensAt" IS NULL OR "registrationOpensAt" < "registrationClosesAt"));
```
`@kamito/db` exports (`account-link-locks.ts`): `lockRegistrationForUpdate(tx, id): Promise<{ id: string } | null>`, `lockPlayerClaimForUpdate(tx, id): Promise<{ id: string } | null>` (raw `SELECT "id" ... FOR UPDATE`), `lockPublicUserForUpdate(tx, id): Promise<{ id: string } | null>` (serialises one visitor's own request creation so pending caps are exact; taken first, only by the two visitor claim-create txs (P04)), `ownedPlayerIds(db, publicUserId): Promise<string[]>` (playerIds of APPROVED claims, `playerId: { not: null }`). Lock position of claim/registration rows: after Player (level 5 in `docs/draws-and-groups.md:173-185`), before `EventMatchCounter`.
Audit: `AuditEntry.actorPublicUserId?: string` → row `actorType: PUBLIC_USER, actorId: <publicUserId>`; takes precedence over request-context `userId`.
Fixtures (`online-registration-fixtures.ts`, Prisma only, real rows): `openEventForRegistration(prisma, eventId, { opensAt?, closesAt? })` (sets `publishStatus PUBLISHED`, window default now−1h..now+1d), `createClaim(prisma, { publicUserId, playerId, status?, locale? })` (kind CLAIM_EXISTING), `createNewProfileClaim(prisma, { publicUserId, fullName?, gender?, birthDate?, club?, locale? })` (PENDING NEW_PROFILE, defaults: unique name, MALE, 2010-05-04), `createRegistration(prisma, { registrantId, subEventId, playerIds, status?, flags? })` (sorts ids), `cleanupAccountLinks(prisma, { publicUserIds })` (claims + registrations of those users; Players stay, as in other specs).

## Implementation Steps
1. `cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a`; `pnpm db:print-target` → must be the local `*_test` DB; Postgres 5433 up.
2. Write schema + back-relations (`PublicUser.{playerClaims,registrations}`, `Player.{claims,registrationsAsA,registrationsAsB}`, `SubEvent.registrations`, `Entry.registration`); reuse existing `Gender` enum for `proposedGender`; `pnpm --filter @kamito/db exec prisma validate`.
3. `pnpm --filter @kamito/db exec prisma migrate dev --create-only --name add_player_claims_and_registrations`; read SQL: only CREATE TYPE/TABLE/INDEX, nullable ADD COLUMN, ADD VALUE, FKs; no `DROP`, no `*_single_default`. Apply.
4. `--create-only --name add_account_link_constraints` (empty) → write SQL above → apply → `prisma generate`. Re-run `--create-only --name drift_probe`: must be empty (delete dir).
5. Lock helpers + `index.ts` export.
6. Audit actor change + e2e case in `audit-service.e2e-spec.ts` (`actorPublicUserId` → `PUBLIC_USER`).
7. Fixtures file.
8. `apps/api/test/account-link-constraints.e2e-spec.ts` (new, Prisma only): CLAIM_EXISTING without playerId → CHECK violation (`23514`); NEW_PROFILE PENDING with playerId → 23514; NEW_PROFILE REJECTED still holding birthDate → 23514; two PENDING NEW_PROFILE of one user → allowed; second APPROVED claim on one player → P2002 `PlayerClaim_player_approved_key`; `lockPublicUserForUpdate` returns null for unknown id.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm --filter @kamito/db exec prisma migrate status
pnpm --filter @kamito/db build && pnpm typecheck && pnpm lint
pnpm --filter @kamito/api exec vitest run test/audit-service.e2e-spec.ts test/account-link-constraints.e2e-spec.ts test/entries.e2e-spec.ts test/player-merge.e2e-spec.ts
```

## Todo List
- [x] Schema (incl. `PlayerClaimKind`, nullable `playerId`, `proposed*`) + 2 migrations applied to test DB, no drift
- [x] CHECKs `PlayerClaim_kind_shape_check`, `PlayerClaim_new_profile_state_check` smoked
- [x] Lock helpers exported (incl. `lockPublicUserForUpdate`)
- [x] Audit `PUBLIC_USER` + test
- [x] Fixtures
- [x] Checks green

## Success Criteria
`migrate status` clean; repo typecheck/lint green; audit + constraints specs green; existing entries/merge specs unchanged.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Future `migrate dev` wants to drop partial indexes | M×M | Same known rule as `*_single_default`; P16 documents names |
| Relation name clash on `Player` | L×L | Explicit names above |
| Enum ADD VALUE in tx | L×M | PG 17 allows; unused in migration |
| Nullable `playerId` breaks a consumer's type | M×L | CHECK guarantees non-null for CLAIM_EXISTING and decided-approved rows; consumers filter `playerId: { not: null }` |

## Security Considerations
`flags` stores codes + playerIds only (eligibility messages contain names/birth years). `proposed*` = personal data of a possible minor: ADMIN-only in admin API, never in public lookup/Redis/mail/logs; gender + DOB cleared at decision (CHECK-enforced). No PII added to audit (claim audit rows carry ids/status only).

## Next Steps
Unblocks P04–P09, P14. Rollback: revert code; tables/columns stay unused; enum value harmless.
