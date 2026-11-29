# Phase 10 — Client server layer: account API caller, loaders, server actions, sign-in `next`, proxy (Wave 1)

Cook: `/ck:cook plans/261129-1018-player-claim-and-online-registration/phase-10-client-account-server-layer.md`
Blocked by: P02, P03. Parallel with P04–P09, P11–P13 (does not need the API running: unit tests only).

## File ownership (this phase only)
- Create `apps/client/src/lib/public-account/`: `public-account-api.ts`, `account-loaders.ts`, `player-lookup-action.ts`, `claim-actions.ts`, `registration-actions.ts`, `safe-next-path.ts`, `account-error-copy.ts`
- Modify: `apps/client/src/lib/public-auth/{public-auth-api.ts,auth-action-runner.ts,auth-actions.ts}`, `apps/client/src/proxy.ts`
- Tests: `apps/client/tests/unit/{safe-next-path,account-error-copy,proxy-account-paths,account-actions-fields}.test.ts`
- Must not touch: `account-action-types.ts` (P02), components, pages, i18n JSON (P03; report missing keys to lead → P15), `public-session.ts`, `api-client.ts`.

## Context Links
- `apps/client/src/lib/public-auth/{public-auth-api.ts,auth-action-runner.ts,auth-actions.ts,account-actions.ts,public-session.ts,auth-form-fields.ts}`, `apps/client/src/proxy.ts:11` (`AUTH_PAGE_PATH`), `apps/client/src/lib/public-rate-limit.ts` (`clientIp`)
- Previous plan pattern: `plans/261128-1036-public-account-mvp/phase-06-client-server-actions-session-proxy.md`

## Consumes (from Wave 0, exact)
- Shared (P02): `PUBLIC_ACCOUNT_SEGMENT = 'public/account'`; routes `players/lookup` (GET `?q&purpose&subEventId`), `claims` (GET, POST `{playerId, locale}`), `claims/new-profile` (POST `newProfileClaimBody {fullName 2..120, gender 'MALE'|'FEMALE', birthDate 'YYYY-MM-DD' real ≥1900 ≤today, club?, locale}` → 201 `PublicClaimView`; 409 `CLAIM_EXISTS` `CLAIM_LIMIT`, 422, 429), `registrations` (GET, POST `{subEventId, playerIds, locale}`), `events/:slug/registration` (GET), `registrations/:id/cancel` (POST); `playerLookupQuery`, `createClaimBody`, `createRegistrationBody`; views `PublicClaimView`, `PublicRegistrationView`, `PublicRegistrationContext`, `PublicPlayerLookupItem`; `PublicAccountErrorCode`; existing `SSR_SECRET_HEADER`, `VERIFIED_CLIENT_IP_HEADER`, `PUBLIC_SESSION_COOKIE`, `API_GLOBAL_PREFIX`.
- Client types (P02, `lib/public-account/account-action-types.ts`): `PlayerLookupAction = (input: {q, purpose:'claim'|'partner', subEventId?, locale}) => Promise<{ok:true; items} | {ok:false; message}>`; `ClaimAction` / `NewProfileClaimAction` / `RegistrationAction` / `CancelRegistrationAction` = `AuthAction` (form fields: claim `locale, playerId`; new profile `locale, fullName, gender, birthDate, club?`; register `locale, eventSlug, subEventId, playerId, partnerId?`; cancel `locale, registrationId`).
- Copy (P03): `account.errors.<CODE>` (+ `generic`), `account.players.claimSent`, `account.newProfile.{sent,fields.{fullName,gender,birthDate,club}}`, `account.registrations.cancelled`, `auth.signIn.continueToRegister`.

## Overview
Priority P1. Status: completed (2026-11-29). Server-only calls to `/api/v1/public/account/*` (never `publicGet()`, always `no-store`, only the public session cookie forwarded), per-request loaders, 5 server actions, safe `next` after sign-in, proxy coverage for `/{locale}/account/register/<slug>`.

## Key Insights
- DRY: extract `callInternalPublicApi(path, call)` from `callPublicAuth` (headers, timeout, `redirect:'manual'`); `callPublicAuth(route, call)` keeps its signature; new `callPublicAccount(path, call)`.
- `runAuthAction` spec gets optional `send?(call): Promise<Response>` (default `callPublicAuth(spec.route, call)`) and optional `errorCopy?(code): string | undefined` → account actions reuse locale/zod/verified-IP/error mapping; no second runner.
- Loaders (React `cache`): no cookie → `null`; 401 → `null`; 404 (context) → `'not-found'`; other non-OK → throw (error boundary), like `getPublicSession`.
- `playerIds` are assembled server-side from `playerId` + `partnerId` (never trust a client array).
- `next`: accept only `^/(vi|en)/account/register/[a-z0-9-]{1,120}$` with the form's locale; else `/{locale}/account`. Sign-in action reads hidden `next`.
- Proxy: `AUTH_PAGE_PATH` also matches `/(vi|en)/account/register/[^/]+` → `X-Robots-Tag: noindex` + per-IP POST ceiling (lookup is a server-action POST; UI uses a search button, so 30/min is enough).

## Contract produced (consumed by P15 pages)
| Export | File | Notes |
|---|---|---|
| `callPublicAccount(path, call)` | `public-account-api.ts` | server-only |
| `getMyClaims(): Promise<PublicClaimView[] \| null>` | `account-loaders.ts` | |
| `getMyRegistrations(): Promise<PublicRegistrationView[] \| null>` | `account-loaders.ts` | |
| `getRegistrationContext(slug): Promise<PublicRegistrationContext \| null \| 'not-found'>` | `account-loaders.ts` | |
| `lookupPlayersAction: PlayerLookupAction` | `player-lookup-action.ts` | `'use server'`; 401/422/429/503 → `{ok:false, message}` |
| `claimPlayerAction: ClaimAction` | `claim-actions.ts` | `'use server'`; success `{status:'success', message: claimSent}` (component calls `router.refresh()`) |
| `requestNewProfileAction: NewProfileClaimAction` | `claim-actions.ts` | `'use server'`; zod `newProfileClaimBody` with field errors from `account.newProfile.fields.*`; blank club omitted; success `{status:'success', message: newProfile.sent}`; never echoes submitted values in the state or logs |
| `submitRegistrationAction: RegistrationAction` | `registration-actions.ts` | success → `redirect(/{locale}/account?registered=1[&review=1])` outside try/catch |
| `cancelRegistrationAction: CancelRegistrationAction` | `registration-actions.ts` | success `{status:'success', message: cancelled}` |
| `safeRegisterNext(locale, value): string \| null` | `safe-next-path.ts` | pure |
| `accountErrorMessage(copy, code)` | `account-error-copy.ts` | pure |

## Implementation Steps
1. Generic caller; keep existing tests green.
2. Runner hooks (`send`, `errorCopy`), no behaviour change for auth actions.
3. Loaders, actions, helpers.
4. Sign-in `next`; proxy regex.
5. Unit tests: `safe-next-path` (accepts same-locale register path; rejects `//evil`, `https://x`, other locale, `..`, `%2F`); `account-error-copy` (every code has copy, unknown → generic); `proxy-account-paths` (noindex on `/vi/account/register/x`, none on `/vi/events/x`); `account-actions-fields` (builds `playerIds` from fields, ignores a posted `playerIds`; new-profile body built only from `fullName, gender, birthDate, club, locale` — extra posted keys such as `playerId`/`isPublicProfile` dropped; blank club omitted).

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm --filter @kamito/client typecheck && pnpm --filter @kamito/client lint && pnpm --filter @kamito/client test
```

## Todo List
- [x] Generic caller + runner hooks
- [x] Loaders + 5 actions (incl. `requestNewProfileAction`) + helpers
- [x] Sign-in `next` + proxy
- [x] Unit tests green

## Success Criteria
Client unit suite green (existing 227 + new); existing `public-account.spec.ts` stays green in P15.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Runner refactor breaks auth forms | M×H | Hooks optional; existing tests; P15 reruns auth e2e |
| Open redirect | L×H | Strict regex + tests |

## Security Considerations
SSR secret server-only; no admin cookie forwarded; responses never cached; submitted DOB only travels form → server action → API (no client storage, no logs).

## Next Steps
Feeds P15. Rollback: revert; auth forms unaffected.
