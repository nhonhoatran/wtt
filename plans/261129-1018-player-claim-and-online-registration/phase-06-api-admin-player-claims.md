# Phase 06 — API admin: player-claim inbox, approve / reject / revoke, new-profile create-player / link (Wave 1)

Cook: `/ck:cook plans/261129-1018-player-claim-and-online-registration/phase-06-api-admin-player-claims.md`
Blocked by: P01, P02, P03. Parallel with P04, P05, P07–P13.

## File ownership (this phase only)
- `apps/api/src/modules/online-registration-admin/claims/**` (takes over shell `admin-player-claims.module.ts`): create `admin-player-claims.controller.ts`, `player-claim-decision.service.ts`, `new-profile-decision.service.ts`, `player-claims-query.service.ts`, `player-claim-candidates.ts`, `admin-player-claim-view.ts`
- `apps/api/src/modules/players/{players.service.ts,players.module.ts,player-creation.service.ts (new)}` — behaviour-neutral extraction of the create path (P08 owns the merge files in `players/`, untouched here)
- `apps/api/test/admin-player-claims.e2e-spec.ts`, `apps/api/test/admin-new-profile-claims.e2e-spec.ts` (new)
- Must not touch: `players/{player-merge*,admin-players.controller,player-dtos,player-views,player-birth}.ts` (read/import only), `route-tag-coverage.ts` (P03 added the rules), `account-notices/**` (P02), kits, `cache-tags.ts`.

## Context Links
- Approval precedent: contact inbox `apps/api/src/modules/content/admin-content.controller.ts` (contact-messages routes); pagination `apps/api/src/common/pagination/pagination-query.ts`; `RequirePermission` `apps/api/src/modules/access-control/access-decorators.ts`
- Create path: `apps/api/src/modules/players/players.service.ts:93-133` (`create`: settings → `allocatePlayerIdentity` → `tx.player.create` → audit `player.create` → after commit `CACHE_TAGS['player.create']`), `player-dtos.ts` (`createPlayerBody`), `player-birth.ts` (`resolveBirth`); same extraction idea as P07's `EntryCreationService.createInTx`
- P2002 index mapping pattern: `apps/api/src/modules/entries/entry-errors.ts` (`violatedIndex`)
- Consent: `plans/261127-debt-closure/btc-consent-decisions.md` §3 + decision 2026-11-27 (new profiles never public by default)

## Consumes (from Wave 0, exact)
- Prisma (P01): `PlayerClaim {id, publicUserId, kind(CLAIM_EXISTING|NEW_PROFILE), playerId?, proposedFullName?, proposedGender?, proposedBirthDate? (@db.Date), proposedClub?, status(PENDING|APPROVED|REJECTED|REVOKED|CANCELLED), locale, decisionNote?, reviewedById?, reviewedAt?, notifiedAt?, createdAt, updatedAt}`; partial uniques `PlayerClaim_player_approved_key (playerId) WHERE status='APPROVED'`, `PlayerClaim_user_player_active_key (publicUserId, playerId) WHERE status IN (PENDING,APPROVED)`; CHECK `PlayerClaim_new_profile_state_check`: NEW_PROFILE decided rows must have `proposedGender`/`proposedBirthDate` NULL, APPROVED ⇒ playerId set, REJECTED ⇒ playerId NULL.
- `@kamito/db` (P01): `lockPlayerClaimForUpdate(tx, id)`, existing `lockPlayersForShare(tx, ids)`, `allocatePlayerIdentity`.
- Shared (P02): `claimDecisionBody {note?}` (note = `decisionNoteSchema`, ≤500, no control chars), `claimRevokeBody {reason: 3..500}`, `newProfileCreatePlayerBody {fullName 2..120, gender, birthDate YYYY-MM-DD (real, ≥1900, ≤today), club?|null, note?}`, `claimLinkBody {playerId: uuid, note?}`; `AdminPlayerClaimRow {id,kind,status,createdAt,reviewedAt,note, publicUser:{id,email,name}, player:{id,code,fullName,publicDisplayName,club,birthYear,isActive,merged}|null, proposed:{fullName,gender|null,birthYear|null,club}|null, otherActiveClaims}`; `AdminClaimReview {claimId, proposed:{fullName,gender,birthDate,club}, candidates: AdminPlayerCandidate[] ≤10}`; `AdminPlayerCandidate {id,code,fullName,publicDisplayName,club,gender,birthYear,isPublicProfile,linkedToAccount,match:'NAME'|'NAME_YEAR'}`; codes `CLAIM_NOT_FOUND`(404) `CLAIM_NOT_PENDING`(409) `CLAIM_NOT_APPROVED`(409) `CLAIM_KIND_MISMATCH`(409) `ALREADY_LINKED`(409) `PLAYER_ALREADY_CLAIMED`(409) `PLAYER_UNAVAILABLE`(409); warning `ACCOUNT_NOTICE_DELAYED`.
- Notices (P02): `AccountNoticesModule` → `AccountNoticeEnqueueService.enqueue('CLAIM', id): Promise<string[]>` (call after commit; same kind for both claim variants).
- Routes (P03 registered rules): `POST /admin/player-claims/:id/{approve,reject,revoke,link}` = `none(...)`; `POST /admin/player-claims/:id/create-player` = `tags('player.create')`; module shell `AdminPlayerClaimsModule` already imported.
- Kit: `PublicAccountKit` (`visitor()`, `adminCookie()`, `operatorCookie()`), fixtures `createClaim`, `createNewProfileClaim` (P01); admin player creation `createPlayer` (`test/support/entries-fixtures.ts`).

## Overview
Priority P1. Status: completed. Routes (base `/api/v1/admin`; `players.update` unless noted — list too, because it shows emails):
`GET player-claims?status=PENDING&kind=&q=&page=&pageSize=`, `GET player-claims/:id/review` (NEW_PROFILE: full proposed values + dedupe candidates), `POST player-claims/:id/approve {note?}` (CLAIM_EXISTING), `POST player-claims/:id/reject {note?}` (both), `POST player-claims/:id/revoke {reason}` (both, APPROVED), `POST player-claims/:id/link {playerId, note?}` (NEW_PROFILE), `POST player-claims/:id/create-player {fullName, gender, birthDate, club?, note?}` (NEW_PROFILE, **`players.create`** — same permission as `POST /admin/players`).

## Key Insights
- **Create-path extraction (behaviour-neutral):** new `PlayerCreationService` (`players/player-creation.service.ts`): `prepare(body)` (assertReadyMedia + code/country settings, outside tx), `createInTx(tx, body: CreatePlayerBody, prepared): Promise<{id, slug}>` (resolveBirth → allocatePlayerIdentity → `tx.player.create` → audit `player.create` exactly as today), `afterCommit(slug): Promise<string[]>` (revalidation `CACHE_TAGS['player.create']({playerSlugs:[slug], events:[]})`). `PlayersService.create` = prepare → `$transaction(createInTx)` (keeps its P2002 `PLAYER_CONFLICT` mapping) → afterCommit → `get`. `PlayersModule` provides + exports it. `players.service.ts` shrinks (stays <200).
- Approve (CLAIM_EXISTING) tx: probe claim (404; kind ≠ CLAIM_EXISTING → `CLAIM_KIND_MISMATCH`) → `lockPlayersForShare([playerId])` → `lockPlayerClaimForUpdate` → PENDING else 409 → player `isActive && !mergedIntoId` else `PLAYER_UNAVAILABLE` → update `{status:APPROVED, decisionNote, reviewedById: <admin id from request context>, reviewedAt}`; P2002 on `PlayerClaim_player_approved_key` → `PLAYER_ALREADY_CLAIMED`. Never updates `Player`.
- Create-player (NEW_PROFILE) tx: probe (404; kind ≠ NEW_PROFILE → `CLAIM_KIND_MISMATCH`) → `lockPlayerClaimForUpdate` → PENDING else 409 → body re-parsed through existing `createPlayerBody` with `{fullName, gender, birthDate, club, isPublicProfile:false, noindex:true}` (validation single-sourced) → `playerCreation.createInTx(tx, …)` (audit `player.create`, actor = admin) → claim `{status:APPROVED, playerId, decisionNote, reviewedById, reviewedAt, proposedGender:null, proposedBirthDate:null}` → audit `playerClaim.approve` `{status, kind, playerId, via:'create'}`. Lock note: the new Player row is invisible to other txs until commit, so claim-then-create cannot deadlock. P2002 slug race → existing `PLAYER_CONFLICT` 409 (tx rolled back, claim stays PENDING). After commit: `afterCommit(slug)` warnings + `enqueue('CLAIM', id)` warnings merged into `{data:{claim, playerId}, warnings?}`. Rejection never creates a Player.
- Link (NEW_PROFILE → existing) tx: probe (kind check) → `lockPlayersForShare([playerId])` → `lockPlayerClaimForUpdate` on this claim + the same user's active claims on the target, all in ascending id order → this claim PENDING else 409 → target active + unmerged else `PLAYER_UNAVAILABLE` → same user's claim on target: APPROVED → `ALREADY_LINKED`; PENDING CLAIM_EXISTING → set CANCELLED (dedupe, audit in same `after`) → update claim `{status:APPROVED, playerId, …, proposedGender:null, proposedBirthDate:null}`; P2002 `PlayerClaim_player_approved_key` → `PLAYER_ALREADY_CLAIMED`. Never updates `Player` (no consent flags touched). Audit `playerClaim.approve` `{via:'link', playerId, cancelledIds}`.
- Reject: lock → PENDING → REJECTED + note; NEW_PROFILE also nulls `proposedGender`/`proposedBirthDate` (CHECK requires it). Revoke: APPROVED → REVOKED (`reason` to audit only; no mail, not shown to visitor); a Player created via create-player is kept (BTC data now).
- After commit: approve/create-player/link/reject → `enqueue('CLAIM', id)`; warnings merged into `{data, warnings?}`.
- Audit `playerClaim.approve|reject|revoke`, entity `PlayerClaim`, `before {status}`, `after {status, kind, note, playerId?}` — never proposed name/DOB.
- Review (`GET :id/review`, NEW_PROFILE only, else `CLAIM_KIND_MISMATCH`): `proposed` with full `birthDate` (ADMIN-only screen) + `candidates` = active unmerged players with `gender = proposedGender` AND (`normalizedName = normalize(proposedFullName)` → `match:'NAME'` OR (`birthYear = year(proposedBirthDate)` AND `normalizedName` ends with the normalised last word (given name)) → `'NAME_YEAR'`), NAME first, `take 10`; includes private players (admin dedupe aid); `linkedToAccount` = has an APPROVED claim. Pure helper `player-claim-candidates.ts` builds the where.
- List: `q` matches player `normalizedName` (admin may search legal names), `publicDisplayName`, `proposedFullName` (insensitive), or user email; `kind` filter; `proposed.birthYear` derived (no DOB in list); `otherActiveClaims` = count of other PENDING/APPROVED claims of the same player (one groupBy per page; 0 for NEW_PROFILE without player).

## Implementation Steps
1. `PlayerCreationService` extraction; run `test/players.e2e-spec.ts` → unchanged green before going on.
2. View mapper + query service (existing `parsePaginationQuery` + list settings) + candidates helper.
3. Decision services (existing-claim + new-profile); controller (7 handlers, `@HttpCode(200)` on POSTs); fill module (imports `AccountNoticesModule`, `PlayersModule`).
4. E2E `admin-player-claims.e2e-spec.ts`:
   - RESULTS_OPERATOR → 403 on all 7; anonymous 401.
   - Approve → APPROVED; `Player` row deep-equal before/after (isPublicProfile, noindex, photoMediaId, bio, bioEn, publicDisplayName); audit row; job `pnotice-claim-<id>` in queue `public-mail` with data exactly `{kind:'CLAIM', id}` (read via BullMQ `Queue.getJob`, remove after).
   - Second user's claim on same player → approve 409 `PLAYER_ALREADY_CLAIMED`; after revoke of the first → approvable.
   - Approve non-pending → 409; approve a NEW_PROFILE → `CLAIM_KIND_MISMATCH`; reject with note stores note; note with control char → 422.
   - Merged player → `PLAYER_UNAVAILABLE`.
   - Enqueue failure (Nest test module overriding `AccountNoticeEnqueueService` queue with an unreachable Redis URL via env for that app instance) → 200 + `warnings:['ACCOUNT_NOTICE_DELAYED']`, status still APPROVED.
   - List filters `status`, `kind`, `q` (email, alias, proposed name), `otherActiveClaims`; NEW_PROFILE row has `player:null`, `proposed.birthYear`, no `birthDate` key anywhere in the list JSON.
5. E2E `admin-new-profile-claims.e2e-spec.ts`:
   - Review returns full proposed DOB + candidates (same name+gender → NAME; same given name + birth year → NAME_YEAR; other gender excluded; merged excluded; private player included).
   - Create-player with edited fullName/club → 200; new Player has edited values, `birthDate`/`birthYear` from body, `isPublicProfile:false`, `noindex:true`; audit rows `player.create` + `playerClaim.approve` in the same tx (ids only in the claim row); claim APPROVED with `playerId`, `proposedGender`/`proposedBirthDate` NULL; revalidation job for `player.create` probed; notice job `{kind:'CLAIM', id}`.
   - Create-player invalid birthDate → 422, claim still PENDING, no Player; twice → second 409 `CLAIM_NOT_PENDING`; on CLAIM_EXISTING → `CLAIM_KIND_MISMATCH`.
   - Link to candidate → APPROVED with that playerId, Player row unchanged; same user's PENDING claim on that player → CANCELLED; same user already APPROVED on it → `ALREADY_LINKED`; target approved for another user → `PLAYER_ALREADY_CLAIMED`; merged target → `PLAYER_UNAVAILABLE`.
   - Reject NEW_PROFILE → REJECTED, Player count unchanged, gender/DOB NULL, `proposedFullName` kept.
   - Concurrency: create-player ‖ reject on the same claim (Promise.all ×5) → exactly one wins, never a Player without an APPROVED claim.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run test/admin-player-claims.e2e-spec.ts test/admin-new-profile-claims.e2e-spec.ts test/permission-coverage.e2e-spec.ts test/players.e2e-spec.ts test/player-merge.e2e-spec.ts
```
(Dev worker stopped, otherwise it consumes the notice job. `cache-tags-coverage` runs at the W1 gate.)

## Todo List
- [x] `PlayerCreationService` extraction, players spec unchanged green
- [x] Query + views + review/candidates
- [x] Approve / reject / revoke with locks + audit + notice
- [x] Create-player / link with locks + audit + revalidation + notice
- [x] Controller + module
- [x] Both E2E specs green

## Success Criteria
Specs green; approval/link leave existing Player untouched; create-player produces a private Player via the single create path (one `player.create` audit + tags); one APPROVED claim per player enforced by DB and mapped to 409; no DOB in list JSON, audit, logs or job payloads.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Wrong person approved | M×H | Banner (P12) + BTC verification outside app; revoke route |
| Duplicate Player created instead of linking | M×M | Review candidates shown before create (P12); merge exists as fallback |
| Create-path refactor changes admin create | L×H | Pure extraction; `players.e2e-spec.ts` before/after |
| P2002 surfaces as 500 | M×M | Map by index name; slug race keeps `PLAYER_CONFLICT` |
| Merge race | L×H | Player share lock before claim lock (link/approve) |
| Phase larger than siblings (6h) | M×L | Steps ordered so extraction lands first; report if >15 files |

## Security Considerations
ADMIN-only (emails, proposed DOB); create-player needs `players.create`; note text length/char-limited; job payload ids only; proposed gender/DOB erased at decision.

## Next Steps
Feeds P12, P14, P15, P16. Rollback: revert (extraction reverts with it; `PlayersService.create` returns to inline tx); shell stays empty.
