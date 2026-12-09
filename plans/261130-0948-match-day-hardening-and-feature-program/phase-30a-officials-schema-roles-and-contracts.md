# Phase 30a — Officials schema, roles, permission scope and contracts (Group U)

**Status: completed** (296828f) · **Schema migration: YES** (additive: enum values `UserRole.UMPIRE`, `UserRole.CHIEF_REFEREE`; `EventSessionTable.umpireUserId`; `Match.umpireUserId`, `Match.amendedAt`, `Match.amendedById`; `Event.chiefRefereeName`)

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-30a-officials-schema-roles-and-contracts.md`
Blocked by: W5 gate (done). Runs alone in U: one migration + every shared type and helper the later W6 phases compile against.

## Related Code Files
- **Create:** `packages/db/prisma/migrations/<ts>_add_match_officials/migration.sql`; `packages/shared/src/officials-contract.ts` (+ `.test.ts`); `apps/api/src/modules/officials/effective-umpire.ts`, `apps/api/src/modules/officials/match-viewer.ts`; `apps/api/test/officials-roles.e2e-spec.ts`, `apps/api/test/support/officials-fixtures.ts`; `apps/admin/src/pages/results/use-official-options.ts`
- **Modify:**
  - DB: `packages/db/prisma/schema/{auth,sessions,draws-and-matches,tournament-event}.prisma`
  - shared: `packages/shared/src/{user-role.ts, permissions.ts, permissions.test.ts, public-event-contract.ts, index.ts}`
  - API: `apps/api/src/common/audit/request-context.ts` (+ `role`), `apps/api/src/modules/auth/auth-guards.ts` (sets it, :34-37), `apps/api/src/modules/events/{event-dtos.ts, event-view.ts}` (+ `event-write-data.ts` only if `chiefRefereeName` does not pass through `...rest`, :20-21), `apps/api/src/modules/public-events/public-event-detail.query.ts` (:35, :109)
  - admin compile-through: `apps/admin/src/layout/menu-groups.ts` (`ROLE_LABELS` + `homeKind`), `apps/admin/src/pages/results/match-types.ts`, `apps/admin/src/pages/event-hub/schedule-types.ts` (`SessionTable.umpire`), `apps/admin/src/resources/events/event-labels.ts` (`chiefRefereeName`)
  - client typed fixtures: `apps/client/tests/offline/bracket-print.test.ts` (:82), `apps/client/tests/unit/{json-ld,page-metadata}.test.ts` (`chiefRefereeName: null`)
- **Delete:** none
- **Must not touch:** `match-results/**`, `matches/**`, `sessions/**`, `scheduling/**`, `event-players/**`, `users/**` services, `app.module.ts` (30b/30c); admin pages other than the four type/label files above; client components/i18n (30f); `docs/**`.

## Context Links
- Plan Q1–Q7 + lead decisions: `reports/planner-261202-w6-detailing.md`. UI rules: `ui-consistency-checklist-w6.md` Blocking 1–5, (A) labels.
- Roles: `user-role.ts:1`; matrix `permissions.ts:18,38-47` (the "no new roles" comment, see Key Insights); force reopen hard-coded `match-reopen.service.ts:77`; admin `ROLE_LABELS`/`homeKind` `menu-groups.ts:149-159`; user DTO enum `users/user-dtos.ts:4,9` (follows `USER_ROLES`, no edit).
- Session tables are the session×table join `sessions.prisma` `EventSessionTable(sessionId, tableId, order)`; matches carry `sessionId/tableId` (`draws-and-matches.prisma:150-153`).
- `officialById` null is the "system walkover" sentinel (`match-reopen.service.ts:41`, engine `reopen-impact.ts:81`): never write it on amend → separate `amendedAt/amendedById`.

## Overview
Priority P1. Effort ~1.5 d. Schema, roles, permission grants, the "assigned scope" rule, shared contracts and the one API helper that answers "who umpires this match" — everything later phases share. No behaviour change for ADMIN / RESULTS_OPERATOR.

## Key Insights
- **Roles, not per-event grants (Q1 A):** an umpire's rights are narrower than RESULTS_OPERATOR (own matches only) and a chief referee's wider (reopen); per-event grants would need event-scoped permissions on every route (checklist Blocking 1/4). One organizer → global roles. Update the `permissions.ts:18` comment: "Resources are added here; roles only when the rights differ (W6 officials)."
- **Effective umpire:** not OFFICIAL → `Match.umpireUserId` (per-match choice) ?? the table's umpire of the match's session (`EventSessionTable.umpireUserId`); OFFICIAL → `Match.umpireUserId` only (30c freezes it at confirm). So moved matches follow their new table, and history never changes.
- `@@unique([sessionId, umpireUserId])`: PG unique treats NULLs as distinct, so many unassigned tables are fine and one person cannot sit at two tables of one session.
- ADD VALUE inside the migration transaction is fine on PG 17 as long as the new values are not used in the same migration (as W5).

## Requirements
Schema (exact):
```prisma
enum UserRole { ADMIN RESULTS_OPERATOR UMPIRE CHIEF_REFEREE }
model User { /* … */ umpireTables EventSessionTable[] @relation("SessionTableUmpire") umpiredMatches Match[] @relation("MatchUmpire") }
model EventSessionTable { /* … */ umpireUserId String? umpire User? @relation("SessionTableUmpire", fields: [umpireUserId], references: [id], onDelete: SetNull)
  @@unique([sessionId, umpireUserId]) @@index([umpireUserId]) }
model Match { /* … */
  // Per-match umpire; frozen to the effective umpire at confirm (30c).
  umpireUserId String? umpire User? @relation("MatchUmpire", fields: [umpireUserId], references: [id], onDelete: SetNull)
  // Last score amendment; plain columns like officialById.
  amendedAt DateTime? amendedById String?
  @@index([umpireUserId]) }
model Event { /* … */ chiefRefereeName String? } // Q5 A/C; skip if Q5 = B
```
Shared (exact names):
```ts
// permissions.ts
PERMISSION_RESOURCES += 'officials'
UMPIRE: { tournaments: READ_ONLY, matches: ['list','read','update','confirm'] }
CHIEF_REFEREE: { tournaments: READ_ONLY, players: READ_ONLY, matches: ['list','read','update','confirm','amend','reopen'], officials: ['list','read','update'] }
RESULTS_OPERATOR: + officials: ['list','read']          // unchanged otherwise
export type MatchScope = 'all' | 'assigned';
export const MATCH_SCOPE: Record<UserRoleName, MatchScope>;   // UMPIRE 'assigned', others 'all'
export const matchScopeOf = (role) => MATCH_SCOPE[role];
export const canForceReopen = (role) => role === 'ADMIN';
export type EnteredResultType = 'NORMAL' | 'WALKOVER' | 'RETIRED' | 'DISQUALIFIED'; // no shared alias exists today (literal unions in public-*-contract.ts)
export const resultTypesFor = (role): readonly EnteredResultType[]; // UMPIRE ['NORMAL','RETIRED'], others all four
export function canEnterMatch(role, viewerId, umpireId: string | null): boolean; // 'all' → can(role,'matches','update'); 'assigned' → umpireId === viewerId
// officials-contract.ts
export interface MatchUmpireView { id: string; name: string; source: 'MATCH' | 'TABLE' }
export interface OfficialOption { id: string; name: string; role: UserRoleName }
export const setUmpireBody = z.object({ userId: z.string().min(1).nullable() }); export type SetUmpireBody
// public-event-contract.ts PublicEventDetail: chiefRefereeName: string | null
```
API helpers (exact):
```ts
// officials/effective-umpire.ts
export async function effectiveUmpires(client, rows: { id; status; umpireUserId; sessionId; tableId }[]): Promise<Map<string, MatchUmpireView | null>>; // 2 queries max
export async function effectiveUmpireId(client, row): Promise<string | null>;
export async function umpireMatchWhere(client, userId: string): Promise<Prisma.MatchWhereInput>; // OR [{umpireUserId:userId}, {umpireUserId:null, status:{not:'OFFICIAL'}, OR: myPairs}]
// officials/match-viewer.ts
export function currentViewer(): { id: string; role: UserRoleName } | null; // from getRequestContext()
```
Admin types: `MatchListItem.umpire: MatchUmpireView | null`, `MatchListItem.canEnter: boolean`, `MatchDetail.amendedAt: string | null`, `MatchDetail.amendedBy: { name: string } | null`; `SessionTable.umpire: { id: string; name: string } | null`; `ROLE_LABELS` UMPIRE "Trọng tài", CHIEF_REFEREE "Tổng trọng tài"; `homeKind(role)` = `'results'` when `role !== 'ADMIN' && can(role,'matches','list')`. `useOfficialOptions()` = one react-query of `GET /admin/officials` (route lands in 30b), `enabled` by `useCan({resource:'officials', action:'list'})`, options `{ value: id, label: name }`.

## Implementation Steps
1. Prisma schema + `prisma migrate diff` → migration; check it only adds (no drops); write the rollback SQL below into the migration folder as a comment block.
2. Shared: roles, matrix, scope helpers, contract; tests; build.
3. API: request context `role`; helpers; event field in DTO (`optionalText(MAX_NAME)` like `presentedBy`, `event-dtos.ts:53`), admin view select (`event-view.ts:34`), public detail (`public-event-detail.query.ts:35,109`).
4. Fixtures `officials-fixtures.ts`: `createUmpire(kit, name)`, `scheduledMatchOnTable(…)` (published draw, session with 2 tables, match scheduled), `setTableUmpire(prisma, sessionId, tableId, userId)` (direct Prisma — the route is 30b's).
5. Admin/client compile-through; all typechecks.

## Tests (F = must fail on HEAD)
- **F** `permissions.test.ts`: grants above (UMPIRE no amend/reopen/officials; CHIEF_REFEREE reopen + officials.update, no users/settings; RESULTS_OPERATOR officials.list only); `matchScopeOf`, `canForceReopen`, `resultTypesFor`, `canEnterMatch` (umpire own/other/null).
- **F** `officials-contract.test.ts`: `setUmpireBody` accepts null, refuses ''.
- **F** `officials-roles.e2e-spec.ts`: ADMIN creates UMPIRE / CHIEF_REFEREE users (POST /admin/users), they sign in, `/auth/me` permissions match the matrix; UMPIRE gets 403 on `/admin/users`, `/admin/settings`; `effectiveUmpires`: table umpire (source TABLE), per-match wins (MATCH), OFFICIAL with null column → null, moved match follows the new table; `umpireMatchWhere` returns exactly the umpire's matches; second table in one session for the same umpire → P2002; PATCH event `chiefRefereeName` → admin detail + `GET /public/events/:slug` return it (trimmed, '' → null).
- Regression: `auth.e2e-spec.ts`, `permission-coverage.e2e-spec.ts`, `user-changes-audit.e2e-spec.ts`, `events.e2e-spec.ts`, `session-lifecycle.e2e-spec.ts`, `match-results.e2e-spec.ts`, client unit + offline print.

## Checks
```bash
cd /f/wtt && : "${PHASE_TEST_ENV:?lead sets the per-phase test env file}" && set -a && . "$PHASE_TEST_ENV" && set +a
pnpm db:print-target
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/db exec prisma migrate deploy && pnpm --filter @kamito/db build
pnpm --filter @kamito/shared test && pnpm --filter @kamito/shared build
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run test/officials-roles.e2e-spec.ts test/auth.e2e-spec.ts test/permission-coverage.e2e-spec.ts test/user-changes-audit.e2e-spec.ts test/events.e2e-spec.ts test/session-lifecycle.e2e-spec.ts test/match-results.e2e-spec.ts
pnpm --filter @kamito/admin typecheck && pnpm --filter @kamito/admin lint && pnpm --filter @kamito/admin test
pnpm --filter @kamito/client typecheck && pnpm --filter @kamito/client test && pnpm --filter @kamito/client test:print
pnpm --filter @kamito/worker typecheck
```

## Rollback SQL (sketch; docs-manager copies it to `architecture-data-and-media.md` "Migration W6")
```sql
-- 0. Before rolling back code: old code cannot read the new enum values.
UPDATE "User" SET "role"='RESULTS_OPERATOR', "isActive"=false WHERE "role" IN ('UMPIRE','CHIEF_REFEREE');
DELETE FROM "Session" WHERE "userId" IN (SELECT "id" FROM "User" WHERE "isActive"=false);
ALTER TABLE "Match" DROP CONSTRAINT "Match_umpireUserId_fkey"; DROP INDEX "Match_umpireUserId_idx";
ALTER TABLE "Match" DROP COLUMN "umpireUserId", DROP COLUMN "amendedAt", DROP COLUMN "amendedById";
ALTER TABLE "EventSessionTable" DROP CONSTRAINT "EventSessionTable_umpireUserId_fkey";
DROP INDEX "EventSessionTable_sessionId_umpireUserId_key"; DROP INDEX "EventSessionTable_umpireUserId_idx";
ALTER TABLE "EventSessionTable" DROP COLUMN "umpireUserId"; ALTER TABLE "Event" DROP COLUMN "chiefRefereeName";
ALTER TYPE "UserRole" RENAME TO "UserRole_old"; CREATE TYPE "UserRole" AS ENUM ('ADMIN','RESULTS_OPERATOR');
ALTER TABLE "User" ALTER COLUMN "role" DROP DEFAULT, ALTER COLUMN "role" TYPE "UserRole" USING "role"::text::"UserRole", ALTER COLUMN "role" SET DEFAULT 'RESULTS_OPERATOR';
DROP TYPE "UserRole_old"; DELETE FROM "_prisma_migrations" WHERE "migration_name" = '<ts>_add_match_officials';
```
Use the constraint/index names the generated migration actually has.

## Todo List
- [ ] F tests red on HEAD · [x] schema + migration on `_test` · [x] rollback rehearsed on `_test` · [x] shared roles/scope/contract · [x] API context + helpers + event field · [x] fixtures · [x] compile-through green

## Success Criteria
- Migration applies and rolls back cleanly on a `_test` DB; all packages typecheck; ADMIN can create the two new roles; `/auth/me` shows the grants; existing suites unchanged.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Old code after rollback crashes on unknown enum values | M×H | Step 0 of the rollback; deploy note in plan owner actions |
| FK/index on Match locks writes during deploy | L×M | Columns null, small table; outside match hours, `lock_timeout` |
| Request-context role missing on some path (worker, CLI) | L×L | `currentViewer()` returns null → `canEnter` false, never true by default |

## Security Considerations
- Deny-by-default stays: new roles get only the listed grants; PII still gated by `players.update` (ADMIN). UMPIRE sees what RESULTS_OPERATOR sees read-only (events, draws, sessions) — no registrations, no PII.
- The lookup type `OfficialOption` carries no email.

## Next Steps
- V: 30b (officials API, read side) ‖ 30c (write rules). W: 30d ‖ 30e ‖ 30f.

## Unresolved questions
- Q5 = B (nothing public) → drop `Event.chiefRefereeName`, its DTO/view/public field and the client fixtures edit.

## PM sync — 2026-12-09

PM backfill: implementation is on main; mapped to completed phase commit in plan.md and W6 GREEN result in `plan.md` (2026-12-03). Only checklist items with code/gate evidence are checked. Historical F-red claims without explicit retained proof, full UI-checklist sign-off and coverage-specific requirements remain open. Tests in these historical gates are not represented as a new run on today's changes.
