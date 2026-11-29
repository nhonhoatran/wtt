# Phase 14 — API integration specs: guard coverage, isolation, cross-flow concurrency (Wave 2)

Cook: `/ck:cook plans/261129-1018-player-claim-and-online-registration/phase-14-api-integration-specs.md`
Blocked by: P04–P08 (all API W1 phases). Parallel with P15, P16.

## File ownership (this phase only)
- Modify: `apps/api/test/permission-coverage.e2e-spec.ts`, `apps/api/test/public-auth-isolation.e2e-spec.ts`
- Create: `apps/api/test/public-account-isolation.e2e-spec.ts`, `apps/api/test/online-registration-cross-flow.e2e-spec.ts`
- Late fixes to any API W1 file only after lead assigns (W1 owners are done).

## Context Links
- `apps/api/test/{permission-coverage,public-auth-isolation,cache-tags-coverage}.e2e-spec.ts`, `test/support/{public-account-kit,online-registration-fixtures,route-probes}.ts`
- Lock order (`docs/draws-and-groups.md:173-185` + new: PlayerClaim/Registration row after Player)

## Consumes (exact)
- Visitor routes (`/api/v1/public/account`): GET `players/lookup`, GET/POST `claims`, POST `claims/new-profile` (`{fullName, gender, birthDate, club?, locale}`), GET/POST `registrations`, GET `events/:slug/registration`, POST `registrations/:id/cancel` — 8 handlers on 2 controllers (`PublicClaimsController` 4, `PublicRegistrationsController` 4), each guarded by `SsrInternalGuard` + `PublicSessionGuard` via `@PublicAccountRoute()`.
- Admin routes: `player-claims` (GET list, GET `:id/review`, POST `:id/approve|reject|revoke|link` — `players.update`; POST `:id/create-player` `{fullName, gender, birthDate, club?, note?}` — `players.create`, tags `player.create`), `registrations` (GET, POST approve/reject), `events/:eventId/registration-counts` (`tournaments.update`).
- Kit: `PublicAccountKit.start()`, `visitor()`, `get/post`, `adminCookie()`, `operatorCookie()`; fixtures `createClaim`, `createNewProfileClaim`, `createRegistration`, `openEventForRegistration`.

## Overview
Priority P1. Status: completed (2026-11-29; full API suite 148 files / 902 tests green in final gate; NODE_ENV=test re-run pending, see plan.md). Assertions that span several W1 phases, so no single W1 owner could write them.

## Requirements / Implementation Steps
1. `permission-coverage`: keep "public-auth controller has exactly 9 handlers"; add: handlers under path prefix `public/account` = 8, every one has `SsrInternalGuard` **and** `PublicSessionGuard` (class or method `__guards__`); RESULTS_OPERATOR 403 on GET `/admin/player-claims`, GET `/admin/player-claims/:id/review`, POST `:id/create-player`, POST `:id/link`, GET `/admin/registrations`; `create-player` handler metadata = `players.create`.
2. `public-auth-isolation`: unlisted `public-auth/*` paths still 404 (unchanged) — add `public-auth/claims`, `public-auth/claims/new-profile` and `public-auth/registrations` probes → 404.
3. `public-account-isolation`: admin cookie → 401 on all 8 visitor routes (as-is and renamed to public cookie name); public cookie → 401 on `/api/v1/admin/player-claims` and `/admin/player-claims/:id/review`; unverified visitor 401; visitor A cannot see/cancel visitor B's claims/registrations (404) and B's GET claims never contains A's `proposed` values; no public endpoint (`/api/v1/public/players*`, lookup, event payloads) returns a NEW_PROFILE proposed name or any `birthDate`; unlisted `public/account/*` paths with SSR secret + cookie → 404.
4. `online-registration-cross-flow`: (a) merge ‖ visitor submit using the source player (Promise.all; both finish < 10 s; final state: either registration on target or submit refused `PLAYER_UNAVAILABLE`; never PENDING on a merged player); (b) merge ‖ claim approval on source (no deadlock; at most one APPROVED claim per player after); (c) end-to-end via HTTP: claim → approve → submit doubles → approve → Entry CONFIRMED, `entry.create` revalidate tags enqueued, both notice jobs present with `{kind,id}` payload only; (d) newcomer via HTTP: new-profile request → admin `create-player` (edited club) → Player private (`isPublicProfile:false`, `noindex:true`), `player.create` tags enqueued, claim notice job `{kind:'CLAIM', id}` → visitor context `myPlayers` contains it → singles submit 201 → approve → Entry CONFIRMED; (e) `link` ‖ merge of the linked target (no deadlock; ≤1 APPROVED claim per player); (f) Redis job payloads + bull data of (c)/(d) contain no `birthDate`/proposed name.
5. Run full API suite incl. `cache-tags-coverage` (must now be green: every rule from P03 has a route).

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api test
```
(Dev worker stopped.)

## Todo List
- [x] Coverage + isolation updates
- [x] Cross-flow spec
- [x] Full API suite green incl. cache-tags-coverage (148 files, 902 tests)

## Success Criteria
Full API suite green; counts 9 (public-auth) / 8 (public/account); newcomer flow (d) green.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Flaky races | M×M | Repeat each race 5× in a loop; assert invariants, not who wins |

## Security Considerations
Proves default-deny and cross-session isolation for the new surface.

## Next Steps
Feeds final gate (plan.md). Rollback: revert specs only.
