# Phase 07 — API admin: registration list/counts, approve (creates Entry) / reject (Wave 1)

Cook: `/ck:cook plans/261129-1018-player-claim-and-online-registration/phase-07-api-admin-registration-approval.md`
Blocked by: P01, P02, P03. Parallel with P04–P06, P08–P13.

## File ownership (this phase only)
- `apps/api/src/modules/online-registration-admin/registrations/**` (takes over shell `admin-registrations.module.ts`): create `admin-registrations.controller.ts`, `registration-approval.service.ts`, `registration-rejection.service.ts`, `registrations-query.service.ts`, `admin-registration-view.ts`
- `apps/api/src/modules/entries/{entries.service.ts,entry-creation.service.ts (new),entries.module.ts}`
- `apps/api/test/{admin-registrations,admin-registrations-concurrency}.e2e-spec.ts` (new)
- Must not touch: `entry-eligibility.service.ts` (used read-only by P05), `cache-tags.ts`, `route-tag-coverage.ts` (P03), kits, `players/**`.

## Context Links
- `apps/api/src/modules/entries/entries.service.ts:31-84` (create flow: lockSubEvent → loadPlayers → assess → resolveOverride → findOrCreateCompetitor → upsert → audit → ranking dirty → refreshPublic('entry.create'))
- `packages/db/src/domain/entry-guards.ts` (`subEventsWithLockedDraw`, `lockSubEvent`), `apps/api/src/modules/entries/entry-errors.ts` (`DRAFT_DRAW_WARNING`)
- `docs/cache-revalidation.md` §Quy tắc phủ route, `docs/draws-and-groups.md:173-185` (lock order)

## Consumes (from Wave 0, exact)
- Prisma (P01): `Registration {id, registrantId, subEventId, playerAId, playerBId?, status(PENDING|APPROVED|REJECTED|CANCELLED), locale, flags Json, decisionNote?, entryId? @unique, reviewedById?, reviewedAt?, cancelledAt?, notifiedAt?}`.
- `@kamito/db` (P01): `lockRegistrationForUpdate(tx, id)`, `ownedPlayerIds(db, publicUserId)`, existing `lockSubEvent`, `lockPlayersForShare`, `subEventsWithLockedDraw`.
- Shared (P02): `registrationApproveBody {note?, overrideReason?: 5..500}`, `registrationRejectBody {note?}`; `AdminRegistrationRow {id,status,createdAt,reviewedAt,note,flags:{code,playerId?}[],drawLocked,registrant:{id,email,name},registrantOwns:string[],subEvent:{id,code,name},players:{id,code,fullName,club,gender,birthYear}[],entryId}`; `AdminRegistrationCount {subEventId,pending}`; codes `REGISTRATION_NOT_FOUND`(404) `REGISTRATION_NOT_PENDING`(409) `SUB_EVENT_DRAW_LOCKED`(409) `REGISTRANT_NOT_OWNER`(409); warning `ACCOUNT_NOTICE_DELAYED`.
- Notices (P02): `AccountNoticeEnqueueService.enqueue('REGISTRATION', id)`.
- Routes (P03 rules): `POST /admin/registrations/:id/approve` = `tags('entry.create')`, `/reject` = `none`. Shell `AdminRegistrationsModule` imported.
- Kit/fixtures: `PublicAccountKit` (P03), `createClaim`, `createRegistration`, `openEventForRegistration` (P01), `createEventFixtures`/`createPlayer` (existing), `test/support/revalidate-queue-probe.ts`, `test/support/draw-fixtures.ts`.

## Overview
Priority P1. Status: completed. Routes (base `/api/v1/admin`, `@RequirePermission('tournaments','update')`): `GET registrations?eventId&subEventId&status=PENDING&page&pageSize`, `GET events/:eventId/registration-counts`, `POST registrations/:id/approve`, `POST registrations/:id/reject`. Approval creates the Entry through the **same code** as `POST /admin/sub-events/:id/entries`.

## Key Insights
- Extract `EntryCreationService` (in `entries/`): `createInTx(tx, subEventId, body: CreateEntryBody, role) → { view, rankingDirty, playerIds, subEventId }` (body of today's transaction, unchanged) and `afterCommit(result) → warnings` (ranking enqueue + `refreshPublic('entry.create', ...)`). `EntriesService.create` = `$transaction(createInTx)` + `afterCommit` + `mapSeedConflict`. Export from `EntriesModule`. Pure move; existing entries e2e is the regression gate.
- Approve tx (lock order SubEvent → Player share → Registration):
  probe row (404) → `lockSubEvent` → `subEventsWithLockedDraw` non-empty → 409 `SUB_EVENT_DRAW_LOCKED` → `lockPlayersForShare(ids)` → `lockRegistrationForUpdate` → re-read: PENDING and same subEvent/players else 409 `REGISTRATION_NOT_PENDING` → `ownedPlayerIds(registrantId)` ∩ ids empty → 409 `REGISTRANT_NOT_OWNER` → `createInTx(tx, subEventId, {playerIds, stage:'MAIN', quotaType:'DIRECT', seed:null, notes:null, overrideReason}, role)` (re-locks are re-entrant) → update `{status:APPROVED, entryId, decisionNote, reviewedById, reviewedAt}` → audit `registration.approve`. Draft draw present → add `DRAFT_DRAW_WARNING`. Entry errors pass through unchanged for admins (`ENTRY_INELIGIBLE` 422 with full `issues`, `ALREADY_ENTERED`, `PLAYER_MERGED`, `OVERRIDE_FORBIDDEN`).
- After commit: `afterCommit` warnings + `enqueue('REGISTRATION', id)` warnings.
- Reject: lock row → PENDING → REJECTED + note; audit; notice. Allowed even when draw locked or window closed.
- Capacity: only CONFIRMED entries count (existing `confirmedEntryCount`); `CAPACITY` needs `overrideReason`.

## Implementation Steps
1. Extract `EntryCreationService`; run existing entries/draws/imports specs (unchanged).
2. Query service (+ `drawLocked` via one `subEventsWithLockedDraw` per page, `registrantOwns` via one claims query, counts via `groupBy`).
3. Approval + rejection services; controller; fill module (imports `EntriesModule`, `AccountNoticesModule`).
4. E2E `admin-registrations.e2e-spec.ts`: RESULTS_OPERATOR 403 (all 4); singles approve → Entry CONFIRMED MAIN/DIRECT/seed null, `entryId` set, audits `entry.create` + `registration.approve` share `requestId`, revalidate job tags include `event-<slug>` and player tags (probe); doubles → Pair created only now; published draw → 409, no Entry; draft draw → 200 + draft warning; full capacity → 422 `CAPACITY` then with `overrideReason` → 200 + `entry.override` audit + `eligibilityOverrideReason`; GENDER flag → same override path; claim revoked → `REGISTRANT_NOT_OWNER`; competitor already CONFIRMED → `ALREADY_ENTERED`; previously WITHDRAWN competitor → reactivated; reject → REJECTED + job `pnotice-registration-<id>` payload `{kind,id}`; approve twice → 409; counts and filters correct.
5. E2E `admin-registrations-concurrency.e2e-spec.ts`: approve ‖ cancel (raw service/HTTP race; exactly one wins; no orphan Entry); two approvals with one slot left → one 200, one 422 `CAPACITY`; approve ‖ draw publish → both finish < 10 s, no deadlock, final state consistent.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run test/admin-registrations.e2e-spec.ts test/admin-registrations-concurrency.e2e-spec.ts test/entries.e2e-spec.ts test/draw-withdrawn-entries.e2e-spec.ts test/imports-commit-guards.e2e-spec.ts test/draw-locks.e2e-spec.ts
```
(Dev worker stopped. `cache-tags-coverage` at W1 gate.)

## Todo List
- [x] EntryCreationService extracted; regressions green
- [x] Query + counts
- [x] Approve / reject
- [x] 2 e2e specs green

## Success Criteria
Approval produces exactly the side-effects of the admin add-entry route (audit, ranking dirty, `entry.create` tags) plus the registration update, in one tx.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Refactor changes entry behaviour | M×H | Pure move; existing specs |
| Deadlock with merge/cancel/publish | L×H | Fixed order; concurrency spec; P14 cross-flow spec |
| Lost notice | M×L | Warning to admin; status visible in /account |

## Security Considerations
`overrideReason` internal only; `note` is the only visitor-facing text; lists ADMIN-only.

## Next Steps
Feeds P13, P14, P16. Rollback: revert module; refactor commit is behaviour-neutral and may stay.
