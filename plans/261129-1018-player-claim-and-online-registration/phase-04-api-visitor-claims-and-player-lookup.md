# Phase 04 — API visitor: player lookup + profile claims (Wave 1)

Cook: `/ck:cook plans/261129-1018-player-claim-and-online-registration/phase-04-api-visitor-claims-and-player-lookup.md`
Blocked by: P01, P02, P03. Parallel with P05–P13 (file-disjoint).

## File ownership (this phase only)
- `apps/api/src/modules/public-account/claims/**` (takes over shell `public-claims.module.ts`): create `public-claims.controller.ts`, `player-lookup.service.ts`, `player-claims.service.ts`, `new-profile-claims.service.ts`, `public-claim-view.ts`
- `apps/api/test/public-account-claims.e2e-spec.ts` (new)
- Must not touch: `public-account/common/**`, `public-auth/**`, `app.module.ts`, `route-tag-coverage.ts`, test kits (W0-owned; request changes from lead).

## Context Links
- Scout: `plans/reports/scout-261129-1018-player-claim-and-registration.md` §Player/consent, §Public auth integration
- Consent: `plans/261127-debt-closure/btc-consent-decisions.md` §3
- Existing: `apps/api/src/modules/entries/entry-eligibility.service.ts` (`loadPlayers` share-lock pattern), `packages/db/src/domain/player-locks.ts` (`lockPlayersForShare`), `apps/api/src/modules/public-scope/public-scope.ts`
- Lock order: `docs/draws-and-groups.md:173-185` (+ new: PlayerClaim row after Player)

## Consumes (from Wave 0, exact)
- Prisma (P01): `prisma.playerClaim` model `PlayerClaim {id, publicUserId, kind PlayerClaimKind(CLAIM_EXISTING|NEW_PROFILE), playerId? (NULL for pending/rejected NEW_PROFILE), proposedFullName?, proposedGender? Gender, proposedBirthDate? @db.Date, proposedClub?, status PlayerClaimStatus(PENDING|APPROVED|REJECTED|REVOKED|CANCELLED), locale, decisionNote?, reviewedById?, reviewedAt?, notifiedAt?, createdAt, updatedAt}`; partial unique `PlayerClaim_user_player_active_key (publicUserId, playerId) WHERE status IN (PENDING, APPROVED)`; CHECKs: CLAIM_EXISTING ⇒ playerId set, proposed* null; NEW_PROFILE PENDING ⇒ playerId null + proposedFullName/Gender/BirthDate set.
- `@kamito/db` (P01): `lockPublicUserForUpdate(tx, publicUserId)`, existing `lockPlayersForShare(tx, ids)`.
- Audit (P01): `audit.record({ action, entity, entityId, after, actorPublicUserId }, tx)` → `actorType PUBLIC_USER`.
- Shared (P02): `PUBLIC_ACCOUNT_SEGMENT='public/account'`; `playerLookupQuery {q: trim 3..80, purpose:'claim'|'partner', subEventId?: uuid, required for partner}`; `createClaimBody {playerId: uuid, locale:'vi'|'en'}`; `newProfileClaimBody {fullName: trim 2..120, gender:'MALE'|'FEMALE', birthDate:'YYYY-MM-DD' (real, ≥1900-01-01, ≤ today UTC), club?: ≤PLAYER_CLUB_MAX_LENGTH, locale}`; `PublicPlayerLookupItem {id,name,club}`; `PublicClaimView {id, kind, status, player: PublicPlayerLookupItem|null, proposed: {fullName, gender|null, birthDate|null, club|null}|null, note, createdAt, decidedAt}`; `PUBLIC_LOOKUP_LIMIT=10`, `PUBLIC_CLAIM_PENDING_MAX=5`, `PUBLIC_NEW_PROFILE_PENDING_MAX=5`, `PUBLIC_ACCOUNT_LIST_MAX=100`; existing `cleanPersonName`, `normalizePersonName`.
- API common (P02, `apps/api/src/modules/public-account/common/`): `@PublicAccountRoute()` (Public + SsrInternalGuard + PublicSessionGuard), `@PublicUserId()`, `lookupVisiblePlayerWhere()`, `PLAYER_BRIEF_SELECT` + `toPlayerBrief(row)`, `visitorError(code)`.
- Rate limiter (P02): `PublicAuthRateLimiter.enforceUser('account-lookup'|'account-write', userId, setRetryAfter)` (429 / 503 fail-closed).
- Module exports (P03): `PublicAuthModule` exports `PublicSessionGuard, PUBLIC_AUTH_INSTANCE, PublicAuthRateLimiter, SsrInternalGuard`; shell `PublicClaimsModule` already in `app.module.ts`.
- Test kit (P03): `PublicAccountKit.start()`, `visitor()`, `get/post(path, body?, cookie)`, `adminCookie()`; fixtures (P01): `createClaim`, `createNewProfileClaim`, `openEventForRegistration`.

## Overview
Priority P1. Status: completed. Routes: `GET players/lookup`, `GET claims`, `POST claims`, `POST claims/new-profile` under `/api/v1/public/account`. Controller class `@Controller('public/account')` + `@PublicAccountRoute()`; P05 uses another controller on the same prefix (Nest allows it).

## Key Insights
- Search `normalizedPublicName` only (`contains` on the normalised query via `normalizePersonName` from shared) — searching legal names would reveal alias↔legal mapping. `where = lookupVisiblePlayerWhere()`; `take 10`; order by name.
- `purpose:'partner'` + `subEventId`: load sub-event discipline; `MEN` → `gender MALE`, `WOMEN` → `FEMALE`; MIXED/OPEN unfiltered. Gender never returned. Unknown sub-event → 404.
- Unknown and invisible player ids answer the same 404 `PLAYER_NOT_FOUND` (no existence oracle). Claims by other users on the same player are never revealed; BTC resolves at approval.
- Claim create tx: `lockPublicUserForUpdate(userId)` (makes the per-user cap exact; no other lock precedes it) → `lockPlayersForShare([playerId])` (serialises with merge, which holds Player FOR UPDATE) → re-check visible + active + unmerged (`PLAYER_UNAVAILABLE`) → own active claim exists → `CLAIM_EXISTS` (also catch P2002 on `PlayerClaim_user_player_active_key`) → pending CLAIM_EXISTING count ≥5 → `CLAIM_LIMIT` → insert (`kind CLAIM_EXISTING`) → audit `playerClaim.create` `{kind, playerId}`.
- New-profile tx (decided 2026-11-29 by user): `lockPublicUserForUpdate(userId)` → pending NEW_PROFILE of this user with same `normalizePersonName(fullName)` + birthDate → `CLAIM_EXISTS` → pending NEW_PROFILE count ≥5 → `CLAIM_LIMIT` → insert `{kind: NEW_PROFILE, playerId: null, proposedFullName: cleanPersonName(fullName), proposedGender, proposedBirthDate, proposedClub}` → audit `playerClaim.create` `{kind:'NEW_PROFILE'}` only (no name/DOB in audit). No Player is created or read; nothing touches lookup.
- View: `player = toPlayerBrief(row.player)` when `playerId` set, else null; `proposed` only for NEW_PROFILE rows (they are always the caller's own). Never log body fields.

## Requirements
- Lookup: rate-limit `account-lookup`; both claim POSTs: `account-write`; GET claims: no limit.
- GET claims: caller's claims newest first (≤100), view with `note = decisionNote`, `decidedAt = reviewedAt`.
- Files <200 lines; logs never include `q`.

## Implementation Steps
1. Services + view mapper + controller (4 handlers); fill `PublicClaimsModule` (imports `PublicAuthModule`; providers).
2. E2E `public-account-claims.e2e-spec.ts` (real DB/Redis, kit + fixtures):
   - 403 without SSR secret; 401 without/with admin cookie; unverified user 401.
   - q length 2 → 422; partner without subEventId → 422.
   - Player with alias found by alias, not by legal name; result keys exactly `id,name,club`; private never-shown player not found; player with a CONFIRMED entry in a published event found; merged/inactive not found.
   - Partner lookup in MEN sub-event excludes female player.
   - POST claim → 201 PENDING; audit row `PUBLIC_USER`; duplicate → 409 `CLAIM_EXISTS`; 6th pending → `CLAIM_LIMIT`; random uuid and invisible player both 404 with identical body.
   - Two users can both have PENDING claims on one player (no leak).
   - New profile: 201 `kind:'NEW_PROFILE'`, `player:null`, `proposed` echoes own values; `Player` count unchanged; audit `after` has no name/birthDate; identical resubmit → 409 `CLAIM_EXISTS`; 6th pending → `CLAIM_LIMIT` (claims of the other kind not counted); `2010-02-30`, future date, missing gender → 422; 6 parallel submits of distinct names by one user → exactly 5 created; GET claims of user B never lists A's request; lookup by the proposed name finds nothing.
   - Lookup limit: set `publicAccount.lookup.userMaxRequests` to 10 via setting row, 11th → 429 + `Retry-After`.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run test/public-account-claims.e2e-spec.ts test/permission-coverage.e2e-spec.ts test/public-auth-isolation.e2e-spec.ts
```
(Stop the dev worker first. `cache-tags-coverage` is excluded until the W1 gate.)

## Todo List
- [x] Lookup service (visibility, partner gender filter)
- [x] Claims service (locks, caps, audit)
- [x] New-profile service (user lock, dedupe, cap, no PII in audit/logs)
- [x] Controller + module
- [x] E2E green

## Success Criteria
Spec green; public-auth controller still 9 handlers; no response contains birth data, gender, code or legal name of an alias player.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Enumeration via lookup | M×M | Session + verified email, per-user limit, min 3 chars, ≤10, visibility rule |
| Merge race on claim create | L×H | Player share lock first |
| Spam / fake new profiles | M×M | Verified email, per-user write limit, ≤5 pending, dedupe, BTC review; nothing public until BTC acts |

## Security Considerations
Default-deny; minimal fields; same 404 for unknown/invisible; audit stores ids/kind only; proposed DOB returned only to its submitter.

## Next Steps
Feeds P10, P14, P15. Rollback: revert; shell module stays empty.
