# Scout: player claim + online registration (2026-11-29)

## Player / consent
- `Player` (packages/db/prisma/schema/players-and-entries.prisma:11-61): private `phone`/`email`; `isPublicProfile` default false (:40), `noindex` default true (:42), `isActive`, `mergedIntoId/mergedAt` (:43-48). No account link.
- `PublicUser` (public-auth.prisma:3-16): no Player relation.
- Create: `POST /admin/players` (players.service.ts:93-133, audit `player.create`, CACHE_TAGS); import worker creates private players (apps/worker/src/import/commit-entry-write.ts:39). RESULTS_OPERATOR can't see phone/email/birthDate.
- Merge `POST /admin/players/merge` (players.manage + step-up; player-merge.service.ts:28-80; preview refusals player-merge-preview.ts:37-79). **New link/registration rows must be re-pointed in the merge tx, or merge blocked if both profiles claimed by different users.** `loadPlayers` refuses merged/inactive (`PLAYER_MERGED`, entry-eligibility.service.ts:41-61).
- Consent (plans/261127-debt-closure/btc-consent-decisions.md §3 :49-60, :58, :72): evidence kept outside app; public/noindex flags + audit ≠ proof; new profiles private; minors: responsible person decides procedure, no age threshold. **Claim approval must NOT flip isPublicProfile/noindex or attach photo/bio** — separate ADMIN `players.update`.

## Entry / Pair / Competitor
- `Entry` (:113-143): subEventId, competitorId, status CONFIRMED/WITHDRAWN, stage MAIN/QUALIFYING, quotaType DIRECT/WILDCARD/QUALIFIER, seed, eligibilityOverrideReason; unique (subEventId, competitorId), (subEventId, stage, seed).
- Entries → `Competitor` (PLAYER|PAIR); `findOrCreateCompetitor` packages/db/src/domain/competitors.ts:27-51 → store `playerIds` on request, create competitor only on approval (no orphan Pairs).
- Admin: admin-entries.controller.ts — GET entry-counts / sub-event entries (tournaments.list), POST sub-events/:id/entries (tournaments.create), bulk + PATCH (tournaments.update). DTO entry-dtos.ts:15-22 (playerIds 1-2, overrideReason ≥5 ADMIN).
- `EntriesService.create` (entries.service.ts:31-84): lock SubEvent → qualifying check → loadPlayers share locks → eligibility.assess → upsert competitor (reactivate WITHDRAWN; CONFIRMED → ALREADY_ENTERED) → audit entry.create/update/override → ranking recompute + refreshPublic.
- Eligibility: pure packages/shared/src/entry-eligibility.ts:84-98 (non-overridable PLAYER_COUNT, SAME_PLAYER; overridable GENDER, MIXED_PAIR, AGE_UNKNOWN/ABOVE/BELOW via Category min/max + `player.ageCalculation`); DB entry-eligibility.service.ts:67-86 (ALREADY_ENTERED thrown; CAPACITY overridable; count helper packages/db/src/domain/entry-guards.ts:49).
- Point of no return: import refuses non-DRAFT draw without override (worker commit-batch.ts:47-51,64-65); **admin POST entries does NOT check published draw** (only publish gate DRAW_STALE_ENTRIES draw-stale-entries.ts:11-33); withdraw/stage in published draw → 409 ENTRY_IN_PUBLISHED_DRAW (entries.service.ts:164-182); post-publish withdraw via POST /admin/draws/:id/withdraw-entry; structure lock docs/draws-and-groups.md:68. Recommended gate: `subEventsWithLockedDraw` (entry-guards.ts:75).
- Adding PENDING to EntryStatus touches 31 files filtering CONFIRMED → use separate `Registration` table.

## Tournament structure
- `Event` (tournament-event.prisma:7-51): publishStatus, isCancelled, start/endDate, timezone; lifecycle from dates. **No registration window fields anywhere.**
- `SubEvent` (:58-94): disciplineId, categoryId?, code, format, hasQualifying, maxEntries?.
- `Discipline` (catalog :77-90): competitorKind SINGLES/DOUBLES, genderRule MEN/WOMEN/MIXED/OPEN. `Category` (:49-63) kind AGE/SKILL/OPEN, min/maxAge.
- Only hook: global `site.registrationUrl` (packages/shared/src/public-site-display-settings.ts:102-107; public-site.query.ts:29,39; client registration-button.tsx, site-header.tsx).

## Admin
- Event hub entries tab: apps/admin/src/pages/event-hub/{event-hub-page.tsx:31, entries-tab.tsx, entry-table.tsx, entry-columns.tsx, add-entry-form.tsx, use-add-entry.ts:28, entries-import-panel.tsx, entry-bulk-bar.tsx}. Players resources/players/*. app.tsx:47-60 registers resources.
- Permissions packages/shared/src/permissions.ts (ADMIN all; RESULTS_OPERATOR read tournaments/players + matches); admin `useCan` (entries-tab.tsx:23). permission-coverage.e2e-spec.ts:48-55 every route declares guard; public routes under `public/` or `public-auth/`.
- Audit `AuditService.record(...)` (common/audit/audit.service.ts); `AuditActorType` USER/SYSTEM only (audit-log.prisma); labels apps/admin/src/resources/audit-logs/audit-log-labels.ts.
- No approval UI exists; closest: contact inbox (ContactMessage.status content.prisma:111-124, PATCH /admin/contact-messages/:id, contact-message-list.tsx); dashboard cards apps/api/src/modules/dashboard/*.
- Every admin write route → `ROUTE_TAG_RULES` (apps/api/src/modules/revalidation/route-tag-coverage.ts) or cache-tags-coverage e2e fails.

## Public site
- Profile page players/[slug]/page.tsx:20-59 → 404 for private (public-player-profile.query.ts:51). Most players private → **claim flow must live in /account with a private, minimal, PII-free lookup**, not on the profile page.
- Event pages app/[locale]/events/[slug]/{page,info,players/[subEventCode],...}; CTA fits SubEventCards/EventQuickInfo. Account page app/[locale]/account/page.tsx.
- Public controllers `@Public()` + SsrInternalGuard; `publicScope.entry = {status:'CONFIRMED'}` (public-scope.ts:26).
- Cache: entry.create/update/bulk → entryChangeTags (packages/shared/src/public-cache-tag-sets.ts:13-18). Approval via EntriesService.create fires them. Visitor data never via `publicGet` (apps/client/src/lib/api-client.ts:16).

## Public auth integration
- `PublicSessionGuard` (public-auth/public-session.guard.ts:13-28): verified email required, 503 on lookup failure, sets req.publicAuth {userId, sessionId}. PublicAuthModule does NOT export guard/instance → add exports.
- permission-coverage.e2e-spec.ts:71 asserts exactly 9 handlers on public-auth controller; public-auth-isolation.e2e-spec.ts:49-63 asserts 404 elsewhere → new controller e.g. `public/account/...` with @Public + SsrInternalGuard + PublicSessionGuard.
- Rate limiter `PublicAuthRateLimiter.enforce(bucket, ip, ...)` (public-auth-rate-limiter.service.ts:61).
- Client: getPublicSession (public-session.ts:11-19); `callPublicAuth` typed to PUBLIC_AUTH_ROUTES (public-auth-api.ts:27-41) → generalise/sibling; `runAuthAction` (auth-action-runner.ts:53-73, example account-actions.ts:8-15); contracts packages/shared/src/public-auth-contract.ts.
- Mail outbox `PublicAuthMail` is auth-only (kinds VERIFY/RESET).

## Tests
- API e2e: entries, players, player-merge(+concurrency), draw-withdrawn-entries, draw-locks, imports-commit-guards, public-auth-*, cache-tags-coverage, permission-coverage. Kits test/support/{entries-fixtures,draw-fixtures,public-auth-kit (createVerifiedUser),auth-test-kit,public-api-kit}.ts.
- Admin browser fixtures apps/admin/test/browser/*.browser.mjs (+fixture.tsx); unit apps/admin/test/*.test.mjs.
- Client Playwright tests/e2e/public-account.spec.ts.

## Docs
- docs/development-roadmap.md:136 (keep core, layer accounts/registration/payment), :142-144 requirement rows. docs/auth-and-rbac.md:443 (no player link/registration in MVP). docs/draws-and-groups.md:25, :68, :173-185 (lock order SubEvent → Draw → Group → Player → counter), :200.
