# Phase 02 — Shared contracts + contract-only API infra + client action types (Wave 0)

Cook: `/ck:cook plans/261129-1018-player-claim-and-online-registration/phase-02-shared-contracts-and-api-contract-infra.md`
Runs concurrently with P01, P03. Depends only on existing code (no new Prisma models used here).

## File ownership (this phase only)
- Create (`packages/shared/src/`): `public-account-contract.ts`, `public-account-views.ts`, `online-registration-admin-contract.ts`, `registration-window.ts`, `registration-window.test.ts`, `public-account-contract.test.ts`, `account-notice-job.ts`
- Modify (`packages/shared/src/`): `public-auth-settings.ts`, `public-event-contract.ts`, `index.ts`
- Create (API): `apps/api/src/modules/account-notices/{account-notices.module.ts,account-notice-enqueue.service.ts}`, `apps/api/src/modules/public-account/common/{public-account-route.decorator.ts,public-user-id.decorator.ts,player-lookup-visibility.ts,public-player-brief.ts,visitor-errors.ts,visitor-errors.test.ts}`
- Modify (API): `apps/api/src/modules/public-auth/{public-auth-rate-limiter.service.ts,public-auth-rate-limiter.test.ts}`
- Create (client): `apps/client/src/lib/public-account/account-action-types.ts`
- Must not touch: `permissions.ts` (reuse `players.update` / `tournaments.update`), `public-auth.module.ts` (P03), `app.module.ts` (P03), Prisma schema (P01).

## Context Links
- Precedents: `packages/shared/src/{public-auth-contract,public-mail-job,public-auth-settings,entry-eligibility}.ts`, `apps/api/src/modules/public-auth/{public-mail-enqueue.service,public-session.guard,public-auth-rate-limiter.service}.ts`, `apps/api/src/modules/public-scope/public-scope.ts`, `apps/api/src/modules/public-players/public-player.serializer.ts` (name rule), `apps/client/src/lib/public-auth/auth-action-state.ts`
- Consent rules: `plans/261127-debt-closure/btc-consent-decisions.md` §3 (no DOB/year/contact publicly; alias suppresses legal name)

## Overview
Priority P1, blocks W1. Status: completed (2026-11-29). Every cross-phase type/zod/constant, plus API helpers whose only dependencies are these contracts, so W1 phases import instead of re-implementing.

## Key Insights
- Visitors never see eligibility messages (contain partner names, birth years, ages): visitor gets `needsReview: boolean`; admins see codes/messages.
- Lookup returns `{id, name, club}`; name = `publicDisplayName ?? fullName`; search only on `normalizedPublicName` (searching legal names would reveal alias↔legal mapping). Visible players: active, unmerged, and already public somewhere (`isPublicProfile` OR a `CONFIRMED` entry in a published, non-cancelled event).
- Window state is time-dependent → pure fn evaluated at request time (API gate, client CTA), never baked into cached JSON.
- Admin enters the window as wall-clock date + `HH:mm` **in the event timezone**, exactly like sessions (`session-form-modal.tsx` sends `date` + `startTime` strings; API converts with `zonedTimeToInstant` in `apps/api/src/modules/sessions/session-time.ts`). DB/public payload keep UTC instants (decided 2026-11-29 by user).
- Self-declared new profile (decided 2026-11-29 by user) = claim variant `kind:'NEW_PROFILE'`: fullName, gender, full birthDate (age categories may use `EVENT_START_DATE`, needs day+month), optional club. Proposed values: visitor sees own; ADMIN sees in admin; nowhere else.
- `PublicEventDetail.registration` is optional (`?:`) so API compiles before P08 fills it; absent/null = no online registration.

## Contract produced (W1 phases copy the parts they use)
### Visitor API (`public-account-contract.ts`)
`PUBLIC_ACCOUNT_SEGMENT = 'public/account'` → base `/api/v1/public/account`. `PUBLIC_ACCOUNT_ROUTES = { lookup:'players/lookup', claims:'claims', newProfile:'claims/new-profile', registrations:'registrations', registrationContext:(slug)=>\`events/${slug}/registration\`, cancel:(id)=>\`registrations/${id}/cancel\` }`. All 8 routes `@Public()` + `SsrInternalGuard` + `PublicSessionGuard`, `no-store`.
| Method path | Input | 2xx | Errors |
|---|---|---|---|
| GET players/lookup | `playerLookupQuery {q: trim 3..80, purpose:'claim'\|'partner', subEventId?: uuid (required for partner)}` | 200 `PublicPlayerLookupItem[]` ≤10 | 422, 429, 503, 404 `SUB_EVENT_NOT_FOUND` |
| GET claims | — | 200 `PublicClaimView[]` | 401 |
| POST claims | `createClaimBody {playerId: uuid, locale:'vi'\|'en'}` | 201 `PublicClaimView` | 404 `PLAYER_NOT_FOUND`, 409 `PLAYER_UNAVAILABLE` `CLAIM_EXISTS` `CLAIM_LIMIT`, 429 |
| POST claims/new-profile | `newProfileClaimBody {fullName: trim 2..120, gender:'MALE'\|'FEMALE', birthDate: 'YYYY-MM-DD' real date, ≥1900-01-01, not after today (UTC), club?: trim ≤PLAYER_CLUB_MAX_LENGTH (blank→undefined), locale}` | 201 `PublicClaimView` (kind NEW_PROFILE) | 409 `CLAIM_EXISTS` (same user has PENDING NEW_PROFILE with same normalised name + birthDate) `CLAIM_LIMIT`, 422, 429 |
| GET registrations | — | 200 `PublicRegistrationView[]` | 401 |
| GET events/:slug/registration | — | 200 `PublicRegistrationContext` | 404 `EVENT_NOT_FOUND` |
| POST registrations | `createRegistrationBody {subEventId: uuid, playerIds: uuid[1..2], locale}` | 201 `PublicRegistrationView` | 404 `SUB_EVENT_NOT_FOUND` `PLAYER_NOT_FOUND`, 409 `REGISTRATION_CLOSED` `ALREADY_ENTERED` `REGISTRATION_EXISTS` `REGISTRATION_LIMIT` `PLAYER_UNAVAILABLE`, 403 `PLAYER_NOT_OWNED`, 422 `ENTRY_INELIGIBLE` (`issues:[{code}]` only), 429 |
| POST registrations/:id/cancel | — | 200 `PublicRegistrationView` | 404 `REGISTRATION_NOT_FOUND`, 409 `REGISTRATION_NOT_PENDING` |
`PublicAccountErrorCode` = union of the codes above + `UNAUTHORIZED RATE_LIMITED SERVICE_UNAVAILABLE VALIDATION_FAILED`. Constants: `PUBLIC_LOOKUP_LIMIT=10`, `PUBLIC_LOOKUP_MIN=3`, `PUBLIC_CLAIM_PENDING_MAX=5` (PENDING CLAIM_EXISTING per user), `PUBLIC_NEW_PROFILE_PENDING_MAX=5` (PENDING NEW_PROFILE per user, counted separately, same `CLAIM_LIMIT` code), `PUBLIC_REGISTRATION_PENDING_MAX=20`, `PUBLIC_ACCOUNT_LIST_MAX=100`. Shared `personBirthDateSchema` (the birthDate rule above) is reused by the admin create body.
### Views (`public-account-views.ts`)
`PlayerClaimStatusName = 'PENDING'|'APPROVED'|'REJECTED'|'REVOKED'|'CANCELLED'`; `PlayerClaimKindName = 'CLAIM_EXISTING'|'NEW_PROFILE'`; `RegistrationStatusName = 'PENDING'|'APPROVED'|'REJECTED'|'CANCELLED'`;
`PublicPlayerLookupItem {id; name; club: string|null}`;
`PublicClaimView {id; kind: PlayerClaimKindName; status; player: PublicPlayerLookupItem|null (null = NEW_PROFILE not approved); proposed: {fullName: string; gender:'MALE'|'FEMALE'|null; birthDate: string|null; club: string|null}|null (NEW_PROFILE only, caller's own row; gender/birthDate null once decided); note: string|null; createdAt; decidedAt: string|null}`;
`PublicRegistrationView {id; status; event:{slug;name;nameEn:string|null}; subEvent:{code;name;nameEn:string|null}; players: PublicPlayerLookupItem[]; needsReview: boolean; note: string|null; entryWithdrawn: boolean; byMe: boolean; canCancel: boolean; createdAt; decidedAt: string|null}`;
`PublicRegistrationContext {event:{slug;name;nameEn;timezone;registration: PublicRegistrationWindow|null}; windowState: RegistrationWindowState; subEvents:{id;code;name;nameEn;competitorKind:'SINGLES'|'DOUBLES';genderRule:'MEN'|'WOMEN'|'MIXED'|'OPEN';open:boolean}[]; myPlayers: PublicPlayerLookupItem[]}` (dates ISO strings).
### Public event payload (`public-event-contract.ts`)
`export interface PublicRegistrationWindow { opensAt: string; closesAt: string }`; `PublicEventDetail.registration?: PublicRegistrationWindow | null`.
### Window fn (`registration-window.ts`)
`type RegistrationWindowState = 'DISABLED'|'NOT_YET_OPEN'|'OPEN'|'CLOSED'`; `registrationWindowState(window: {opensAt: Date|string; closesAt: Date|string} | null | undefined, now: Date)` (`opensAt <= now < closesAt` → OPEN); `subEventRegistrationOpen(state, hasPublishedDraw: boolean) = state === 'OPEN' && !hasPublishedDraw`.
### Admin API (`online-registration-admin-contract.ts`), base `/api/v1/admin`
Zod: `decisionNoteSchema` (`\r\n`→`\n`, trim, ≤500, reject control chars other than `\n`, empty→undefined); `claimDecisionBody {note?}`; `claimRevokeBody {reason: trim 3..500}`; `newProfileCreatePlayerBody {fullName: trim 2..120, gender, birthDate: personBirthDateSchema, club?: ≤PLAYER_CLUB_MAX_LENGTH|null, note?}` (BTC-edited values, prefilled from the request); `claimLinkBody {playerId: uuid, note?}`; `registrationApproveBody {note?, overrideReason?: trim 5..500}`; `registrationRejectBody {note?}`;
`registrationWindowInput = z.object({opensDate: 'YYYY-MM-DD', opensTime: 'HH:mm', closesDate, closesTime}).refine(\`${opensDate}T${opensTime}\` < \`${closesDate}T${closesTime}\`, path ['closesTime'], 'Giờ đóng phải sau giờ mở').nullable()` — wall clock in `Event.timezone` (same strings the session form sends; API converts and re-checks after conversion).
| Route | Permission | ROUTE_TAG_RULES |
|---|---|---|
| GET player-claims?status&kind&q&page&pageSize | players.update | — |
| GET player-claims/:id/review | players.update | — |
| POST player-claims/:id/approve (CLAIM_EXISTING only) · /reject (both kinds) · /revoke (both kinds) | players.update | none |
| POST player-claims/:id/link (NEW_PROFILE → existing player) | players.update | none |
| POST player-claims/:id/create-player (NEW_PROFILE → new Player via players create path) | players.create | tags('player.create') |
| GET registrations?eventId&subEventId&status&page&pageSize | tournaments.update | — |
| GET events/:eventId/registration-counts | tournaments.update | — |
| POST registrations/:id/approve | tournaments.update | tags('entry.create') |
| POST registrations/:id/reject | tournaments.update | none |
Event routes (existing `POST /admin/events`, `PATCH /admin/events/:id`): optional input `registrationWindow: registrationWindowInput` (absent = unchanged, `null` clears). `GET /admin/events/:id` (+ write responses) return `registrationWindow: AdminRegistrationWindowView | null` = `{opensDate, opensTime, closesDate, closesTime}` (wall clock in event timezone) `& {opensAt: string; closesAt: string}` (ISO UTC).
Rows: `AdminPlayerClaimRow {id,kind,status,createdAt,reviewedAt,note, publicUser:{id,email,name}, player:{id,code,fullName,publicDisplayName,club,birthYear,isActive,merged:boolean}|null, proposed:{fullName,gender:'MALE'|'FEMALE'|null,birthYear:number|null,club}|null, otherActiveClaims:number}` (list carries birth **year** only; full DOB only via review);
`AdminClaimReview {claimId; proposed:{fullName,gender,birthDate,club}; candidates: AdminPlayerCandidate[] ≤10}`; `AdminPlayerCandidate {id,code,fullName,publicDisplayName,club,gender,birthYear:number|null,isPublicProfile:boolean,linkedToAccount:boolean,match:'NAME'|'NAME_YEAR'}`; `AdminRegistrationRow {id,status,createdAt,reviewedAt,note, flags:{code:string;playerId?:string}[], drawLocked:boolean, registrant:{id,email,name}, registrantOwns:string[], subEvent:{id,code,name}, players:{id,code,fullName,club,gender:'MALE'|'FEMALE',birthYear:number|null}[], entryId:string|null}`; `AdminRegistrationCount {subEventId; pending}`.
Error codes: `CLAIM_NOT_FOUND CLAIM_NOT_PENDING CLAIM_NOT_APPROVED CLAIM_KIND_MISMATCH ALREADY_LINKED PLAYER_ALREADY_CLAIMED PLAYER_UNAVAILABLE REGISTRATION_NOT_FOUND REGISTRATION_NOT_PENDING SUB_EVENT_DRAW_LOCKED REGISTRANT_NOT_OWNER`. Warning `ACCOUNT_NOTICE_DELAYED` (create-player may also return existing revalidation warnings). Merge conflict codes `CLAIMED_BY_DIFFERENT_USERS`, `PENDING_REGISTRATION_CONFLICT`.
### Notice job (`account-notice-job.ts`)
Queue `QueueName.PublicMail`; `ACCOUNT_NOTICE_JOB = 'send-account-notice'`; `type AccountNoticeKind = 'CLAIM'|'REGISTRATION'`; `interface AccountNoticeJob { kind; id }`; `accountNoticeJobOptions(kind, id)` → `{ jobId: \`pnotice-${kind.toLowerCase()}-${id}\`, attempts: 5, backoff:{type:'exponential',delay:10_000}, removeOnComplete:true, removeOnFail:{age:604_800} }`.
### Settings (`public-auth-settings.ts`, group `publicAccounts`)
`publicAccountLookupUserMax` key `publicAccount.lookup.userMaxRequests` default 60 (10–1000); `publicAccountWriteUserMax` key `publicAccount.write.userMaxRequests` default 20 (5–500). Window = `publicAuth.rateLimit.windowSeconds`.
### API infra
- Rate limiter: buckets `'account-lookup' | 'account-write'`; `enforceUser(bucket, publicUserId, setRetryAfter)` → 429 `RATE_LIMITED` + Retry-After; Redis error → 503 (fail-closed). Key subject `user:<id>` (hashed like others).
- `AccountNoticesModule` (exports `AccountNoticeEnqueueService`): `enqueue(kind, id): Promise<string[]>` — own `Queue(QueueName.PublicMail)` (pattern `public-mail-enqueue.service.ts`), `withTimeout(PUBLIC_MAIL_ENQUEUE_TIMEOUT_MS)`; returns `[]` or `['ACCOUNT_NOTICE_DELAYED']`; logs `{kind,id}` only; closes queue on destroy.
- `public-account/common/`: `@PublicAccountRoute()` = `applyDecorators(Public(), UseGuards(SsrInternalGuard, PublicSessionGuard))`; `@PublicUserId()` param decorator (reads `req.publicAuth.userId`); `lookupVisiblePlayerWhere(): Prisma.PlayerWhereInput`; `toPlayerBrief(row) → PublicPlayerLookupItem` + `PLAYER_BRIEF_SELECT`; `visitorError(code)` factory with fixed generic messages and right HTTP status; `rethrowEligibilityForVisitor(error)` (maps `ENTRY_INELIGIBLE` → `issues:[{code}]`, `ALREADY_ENTERED`/`PLAYER_MERGED`/inactive field errors → code-only). (`ownedPlayerIds` lives in `@kamito/db`, P01, because it needs the new delegate.)
### Client action types (`account-action-types.ts`)
```ts
export type LookupPurpose = 'claim' | 'partner';
export type LookupResult = { ok: true; items: PublicPlayerLookupItem[] } | { ok: false; message: string };
export type PlayerLookupAction = (input: { q: string; purpose: LookupPurpose; subEventId?: string; locale: Locale }) => Promise<LookupResult>;
export type ClaimAction = AuthAction;               // fields: locale, playerId
export type NewProfileClaimAction = AuthAction;     // fields: locale, fullName, gender, birthDate, club?
export type RegistrationAction = AuthAction;        // fields: locale, eventSlug, subEventId, playerId, partnerId?
export type CancelRegistrationAction = AuthAction;  // fields: locale, registrationId
```

## Implementation Steps
1. Shared files (each <200 lines); index exports (no `node:` imports in barrel files).
2. Tests: window boundaries (null → DISABLED; `now==opensAt` OPEN; `now==closesAt` CLOSED; locked draw → closed); zod (q<3, partner w/o subEventId, playerIds 0/3, note control chars/`\n`/501, window wall-clock opens≥closes incl. same date later time, bad `HH:mm` `24:00`, missing one half → 422, `null` accepted); `newProfileClaimBody` (fullName 1 char, gender missing, birthDate `2010-02-30` / future / `1899-12-31` / year-only `2010` rejected; blank club → undefined); `newProfileCreatePlayerBody` + `claimLinkBody` shapes; jobId prefix; payload keys exactly `kind,id`.
3. Limiter buckets + unit test (real Redis 6380; fail-closed via `redis://127.0.0.1:1`).
4. Notices module/service.
5. `public-account/common/*` + `visitor-errors.test.ts` (no message text from eligibility survives).
6. Client types file.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm --filter @kamito/shared test && pnpm --filter @kamito/shared build
pnpm typecheck && pnpm lint
pnpm --filter @kamito/api exec vitest run src/modules/public-auth src/modules/public-account/common
```

## Todo List
- [x] Shared contracts + tests
- [x] Settings
- [x] Limiter buckets + test
- [x] Notices module
- [x] Visitor common helpers + test
- [x] Client types
- [x] Checks green

## Success Criteria
All checks green; nothing registers routes (no behaviour change yet).

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Contract gap found in W1 | M×M | W1 agent reports to lead; lead edits this phase's files (sole owner) and notifies |
| Barrel pulls server code into client bundle | L×M | API helpers live in `apps/api`, not shared |

## Security Considerations
Views exclude player email/phone/birth data (only exception: `PublicClaimView.proposed` = the caller's own submitted values); admin list rows carry proposed birth year, full DOB only in the per-claim review; error factory never echoes server messages; note schema blocks control chars.

## Next Steps
Unblocks P04–P13. Rollback: revert (additive).
