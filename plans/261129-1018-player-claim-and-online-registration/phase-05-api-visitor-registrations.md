# Phase 05 — API visitor: registration context, submit, list, cancel (Wave 1)

Cook: `/ck:cook plans/261129-1018-player-claim-and-online-registration/phase-05-api-visitor-registrations.md`
Blocked by: P01, P02, P03. Parallel with P04, P06–P13.

## File ownership (this phase only)
- `apps/api/src/modules/public-account/registrations/**` (takes over shell `public-registrations.module.ts`): create `public-registrations.controller.ts`, `registration-submit.service.ts`, `registration-cancel.service.ts`, `registration-query.service.ts`, `registration-context.service.ts`, `public-registration-view.ts`
- `apps/api/test/public-account-registrations.e2e-spec.ts` (new)
- Must not touch: `entries/**` (P07), `public-account/common/**`, `public-account/claims/**`, kits, `app.module.ts`.

## Context Links
- `apps/api/src/modules/entries/entry-eligibility.service.ts` (`loadSubEvent`, `loadPlayers`, `assess`; messages contain names/birth years → must be sanitised)
- `packages/db/src/domain/entry-guards.ts` (`lockSubEvent`, `subEventsWithLockedDraw`), `apps/api/src/modules/public-scope/public-scope.ts`
- Lock order `docs/draws-and-groups.md:173-185`; draw publish also locks the SubEvent row
- Scout §Entry/Pair/Competitor, §Public site

## Consumes (from Wave 0, exact)
- Prisma (P01): `prisma.registration` `Registration {id, registrantId, subEventId, playerAId, playerBId?, status RegistrationStatus(PENDING|APPROVED|REJECTED|CANCELLED), locale, flags Json [{code, playerId?}], decisionNote?, entryId?, reviewedById?, reviewedAt?, cancelledAt?, notifiedAt?, createdAt, updatedAt}`; CHECK `playerAId < playerBId`; `Event.registrationOpensAt/ClosesAt`.
- `@kamito/db` (P01): `lockRegistrationForUpdate(tx, id)`, `ownedPlayerIds(db, publicUserId)`, existing `lockSubEvent`, `subEventsWithLockedDraw`.
- Audit (P01): `audit.record({..., actorPublicUserId}, tx)`.
- Shared (P02): `createRegistrationBody {subEventId: uuid, playerIds: uuid[1..2], locale}`; `PublicRegistrationView {id,status,event:{slug,name,nameEn},subEvent:{code,name,nameEn},players:PublicPlayerLookupItem[],needsReview,note,entryWithdrawn,byMe,canCancel,createdAt,decidedAt}`; `PublicRegistrationContext {event:{slug,name,nameEn,timezone,registration:{opensAt,closesAt}|null}, windowState, subEvents:{id,code,name,nameEn,competitorKind,genderRule,open}[], myPlayers}`; `registrationWindowState(window, now)` → `'DISABLED'|'NOT_YET_OPEN'|'OPEN'|'CLOSED'`; `subEventRegistrationOpen(state, hasPublishedDraw)`; `PUBLIC_REGISTRATION_PENDING_MAX=20`, `PUBLIC_ACCOUNT_LIST_MAX=100`.
- API common (P02): `@PublicAccountRoute()`, `@PublicUserId()`, `lookupVisiblePlayerWhere()`, `toPlayerBrief`, `visitorError(code)`, `rethrowEligibilityForVisitor(error)`.
- Limiter (P02): `enforceUser('account-write', userId, setRetryAfter)`.
- `EntriesModule` (existing) exports `EntryEligibilityService`; `PublicAuthModule` exports guards (P03).
- Kit/fixtures: `PublicAccountKit` (P03); `openEventForRegistration`, `createClaim(status:'APPROVED')`, `createRegistration` (P01); `createEventFixtures`, `createPlayer` (`test/support/entries-fixtures.ts`).

## Overview
Priority P1. Status: completed. Routes on `@Controller('public/account')`: `GET events/:slug/registration`, `GET registrations`, `POST registrations`, `POST registrations/:id/cancel`. Submit stores a PENDING request; no Entry/Competitor/Pair is created here.

## Key Insights
- Submit tx order (fixed lock order SubEvent → Player share → insert):
  1. `lockSubEvent(subEventId)`; load sub-event + event; event `PUBLISHED`, not cancelled, window `OPEN`, `subEventsWithLockedDraw([id])` empty — else 409 `REGISTRATION_CLOSED`.
  2. Players: each id must match `lookupVisiblePlayerWhere()` **or be in `ownedPlayerIds(caller)`** (a profile BTC created from the caller's NEW_PROFILE request is private but usable by its owner; decided 2026-11-29) — else 404 `PLAYER_NOT_FOUND`; `eligibility.loadPlayers(tx, ids)` (share locks; merged/inactive → `PLAYER_UNAVAILABLE` via `rethrowEligibilityForVisitor`).
  3. Ownership: `ownedPlayerIds` ∩ ids non-empty else 403 `PLAYER_NOT_OWNED`.
  4. Caller PENDING count ≥ 20 → `REGISTRATION_LIMIT`; any id already in a PENDING registration of this sub-event → `REGISTRATION_EXISTS`.
  5. `eligibility.assess(tx, subEvent, players)` wrapped by `rethrowEligibilityForVisitor` (non-overridable → 422 `issues:[{code}]`; `ALREADY_ENTERED` generic). Returned overridable issues → `flags = issues.map(({code, playerId}) => ({code, playerId}))`.
  6. Insert sorted ids, `locale`; audit `registration.create` `{subEventId, playerIds, flagCodes}`.
- Cancel tx: load visible row (registrant = me OR a player ∈ `ownedPlayerIds`) else 404; `lockRegistrationForUpdate`; PENDING else 409; set CANCELLED, `cancelledAt`; audit `registration.cancel`.
- List: registrant = me OR playerA/B ∈ owned (≤100, newest first); `needsReview = flags.length>0`; `byMe`; `canCancel = PENDING && (byMe || owns)`; `entryWithdrawn = entry?.status === 'WITHDRAWN'`; names via `toPlayerBrief`.
- Context: event via `publicScope.event(slug)` (404 `EVENT_NOT_FOUND`); sub-event `open = subEventRegistrationOpen(state, hasPublishedDraw)`; `myPlayers` from owned claims.

## Requirements
POST routes rate-limited `account-write`; GETs not. No Set-Cookie. Files <200 lines. Logs ids/codes only.

## Implementation Steps
1. View mapper, query + context services.
2. Submit + cancel services; controller (4 handlers); fill `PublicRegistrationsModule` (imports `PublicAuthModule`, `EntriesModule`).
3. E2E `public-account-registrations.e2e-spec.ts`:
   - Window DISABLED / NOT_YET_OPEN / CLOSED → 409 `REGISTRATION_CLOSED`; event unpublished or cancelled → closed; published draw → closed; draft draw → allowed.
   - Not owner → 403; singles → 201 PENDING `needsReview:false`; doubles with unclaimed partner → 201; Entry/Competitor/Pair counts unchanged.
   - MEN sub-event + female partner → `needsReview:true`, DB flags `[{code:'GENDER',playerId}]`, response body has no `tuổi`/`sinh`/partner legal name; age out of range → flagged; `maxEntries` reached → `CAPACITY` flag.
   - Same player twice → 422 `issues:[{code:'SAME_PLAYER'}]`; 3 ids → 422 validation; player already CONFIRMED → 409 `ALREADY_ENTERED` with generic message; second pending with one shared player → `REGISTRATION_EXISTS`; 21st pending → `REGISTRATION_LIMIT`.
   - Cancel by registrant OK; by partner owner OK; by stranger 404; twice → 409; list shows `byMe` true/false for the two users.
   - Context: `open` per sub-event; `myPlayers` only APPROVED claims (incl. an APPROVED NEW_PROFILE claim whose Player has `isPublicProfile:false`, no entries).
   - Owner registers that private, never-shown own player → 201; another visitor naming it as partner → 404 `PLAYER_NOT_FOUND`.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run test/public-account-registrations.e2e-spec.ts test/entries.e2e-spec.ts test/permission-coverage.e2e-spec.ts
```
(Dev worker stopped. `cache-tags-coverage` excluded until the W1 gate.)

## Todo List
- [x] Query/context
- [x] Submit (locks, gates, sanitised eligibility, flags)
- [x] Cancel
- [x] Controller + module
- [x] E2E green

## Success Criteria
Spec green; no eligibility message text in any visitor response; existing entries spec unchanged.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Message leak through an unwrapped call | M×H | Every `EntryEligibilityService` call wrapped; e2e text assertions |
| Deadlock with approval/merge | L×H | Fixed order; P14 cross-flow concurrency spec |
| Spam registrations naming random partners | M×M | Ownership of ≥1 player, pending cap, per-user limit, BTC review |

## Security Considerations
Registrant email never returned to partner owners; partner data = public name/club only.

## Next Steps
Feeds P10, P14, P15. Rollback: revert; shell stays empty.
