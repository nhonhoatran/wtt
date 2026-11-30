# Backend refactor & robustness audit (2026-11-30)

Read-only. Scope: `apps/api/src` (48 modules + common), `apps/worker/src`, `packages/{competition-engine,ranking-engine,shared,db}`. No build/test run. Library behavior checked in installed sources: bullmq 6.5.1, ioredis 6.0.0, pg 8.23.1, pg-pool 3.14.0, @prisma/adapter-pg 7.10.1.

## Overall

The write paths are very disciplined: fixed lock order SubEvent → Draw → Group → Session → Match, optimistic versions, and a real DB-backed outbox for ranking (dirty mark, compare-and-clear, sweep). Jobs use unique ids, account notices have a redrive, and lost revalidation falls back to a 30 s TTL. Authz is deny-by-default, and visitor routes are scoped by `publicUserId`. No IDOR found in claims or registrations. The gaps are around the locks, not in them:
- rule catalogs can be edited in the middle of an event;
- DB pool and timeout settings are left at their defaults;
- cache tags are too coarse for match day;
- side effects after commit run in an order that can be skipped;
- several pieces of copied code would fix bugs if extracted into one place.

## Duplication quantified (focus 1)

| Pattern | Count | Evidence | Extraction |
|---|---|---|---|
| Post-commit tail (tx → tag ctx → `revalidation.enqueue` → ranking enqueue → merge warnings) | 26 `revalidation.enqueue(` sites in 26 files (one of them, in `CatalogCrudService`, covers 8 catalogs); 28 copies of `...(warnings.length > 0 && { warnings })`; 13 `markRankingDirty`+`enqueueRecompute` pairs | match-write-runner.ts:35-45, catalog-crud.ts:162-169, events.service.ts:139-152, draw-publish.service.ts:26-44, sub-events.service.ts:154-162 | `CommittedWriteRunner` (F4) |
| Queue producers | 8 `new Queue(` in API, 2 different configs; `withTimeout` copied 3× | import-queue.ts:22, media-queue.ts:22 vs revalidation-enqueue.service.ts:16-20; ranking-enqueue.service.ts:95, readiness-checks.service.ts:18, shared with-timeout.ts:2 | `createProducerQueue()` (F6) |
| List endpoints | `prismaListQuery`: 8 services; hand-rolled findMany+count+skip: 10 files; 4 controllers inject Prisma | admin-content.controller.ts:35-157 (5 lists + 5 gets), admin-audit-logs.controller.ts:43-52, public-content.controller.ts | ListSpec + `prismaListQuery` (F10) |
| CRUD | `CatalogCrudService`: 8 catalogs. Hand-rolled but CRUD-shaped: content-writes, events, sub-events, sessions, venue-tables, users, players, entries | catalog-crud.ts | Do NOT widen the base class. Share the runner, list query and error map instead |
| Prisma error mapping | 11 files hand-map P2002/P2003/P2025, plus a content-only interceptor; 46 `OrThrow(` calls | content-errors.interceptor.ts:6, catalog-crud.ts:171-180 | Global fallback (F9) |
| Public player privacy rule | 4 definitions, 2 select shapes | public-bracket.serializer.ts:47-54, public-player.serializer.ts:21-29, public-players.query.ts:15, player-lookup-visibility.ts:16-18 | `public-scope/public-player-privacy.ts` (F11) |
| Settings reads | 74 `settings.get(` calls, 1 query each; `/site` runs 15 in one `Promise.all` | public-site.query.ts:18-34 | `getMany()` (F2) |
| Audit writes | 84 sites, 78 inside the tx | — | none needed |
| Step-up | global guard + decorator, 5 routes | auth-guards.ts:55-70 | none needed |

## Findings (ranked)

### F1 — High — consistency/domain: match rules can be edited mid-event and apply backwards
- Evidence:
  - `SubEventsService.update` (sub-events.service.ts:104-133) takes no `lockSubEvent` and checks neither draw state nor match state. `updateSubEventBody` (sub-event-dtos.ts:42-44) accepts `format`, `matchFormatId`, `groupScoringRuleId`, `hasQualifying` and `maxEntries` at any time. The admin edit modal (`apps/admin/src/pages/event-hub/sub-event-edit-modal.tsx`) never locks these fields.
  - The draw does not snapshot its format: the create data at draw-generation.service.ts:46-63 has no `matchFormatId`. `pickMatchFormat` is `round ?? draw ?? subEvent` (round-format-view.ts:20), so confirm validation (`resolveMatchFormat`) and standings read the sub-event's *current* value.
  - Switching to KNOCKOUT sets `groupScoringRuleId` to null (sub-event-format.ts:33). Standings then fall back silently to the default rule (group-standings.service.ts:46).
  - Editing a MatchFormat or GroupScoringRule is not limited while it is in use: `prepare()` only validates (match-formats.service.ts:36-39, group-scoring-rules.service.ts:44-56), and `usage()` only guards delete. Group scoring recomputes walkover/retired awards from the current `bestOf`/`pointsPerGame` (competition-engine group-match-scoring.ts:67-81).
  - Stored standings are not recomputed when the rule changes, and the public page reads the stored rows (public-groups.query.ts:34,69). Groups of the same sub-event end up ranked under different rules until each gets a new result.
- Tournament day: one modal edit, or a change to a shared "Best of 5" format made for another event, changes validation of LIVE matches and can flip group qualification after the fact, across events.
- Fix, short term (S):
  - In `SubEventsService.update`, take `lockSubEvent`. Reject changes to the rule fields once a draw exists: DRAFT → ask to regenerate; PUBLISHED → 409 `SUB_EVENT_RULES_LOCKED`.
  - In the MatchFormat and GroupScoringRule `prepare()`, reject rule-affecting fields while any sub-event with a PUBLISHED draw references the row. Allow name, `isActive` and `isDefault`, and tell the user to duplicate the format instead.
  - Keep the round-level override (round-format.service.ts) as the approved path, since it already locks and checks versions.
- Fix, robust (M): snapshot `Draw.matchFormatId` and a new `Draw.groupScoringRuleId` at generation time, and read the rule from the draw.
- Effort: S guard / M snapshot.

### F2 — High — robustness: DB pool and timeout defaults
- Evidence:
  - `new PrismaPg({ connectionString })` (prisma-client-factory.ts:11) leads to `new pg.Pool(config)` (adapter-pg dist/index.mjs:776). pg-pool defaults are `max` 10 (index.js:89) and `connectionTimeoutMillis` 0, which means wait forever (index.js:206). One pool per API process is shared by both Better Auth instances, admin traffic, public SSR reads and all writes.
  - There is no `lock_timeout`, `statement_timeout` or `idle_in_transaction_session_timeout` anywhere in the repo. pg supports them as client options (connection-parameters.js:121-123).
  - Only about 12 of 83 `$transaction` sites set a timeout. The rest use Prisma's default of 5 s timeout / 2 s maxWait (e.g. draw-publish.service.ts:26, registration-approval.service.ts:27). The filter maps only P2034/40P01/40001 (http-exception.filter.ts:36-53), so an expired tx (P2028) or a pool wait becomes 500 `INTERNAL_ERROR`.
  - Some requests fan out wide: the event header runs 6 queries in parallel (public-event-detail.query.ts:62), the sitemap 7 (public-site.query.ts:46), and `/site` 15 single-row settings reads (public-site.query.ts:18-34). That is more than the whole pool.
  - The worker has 5 Prisma clients, so up to 50 connections (import-worker.ts:21, media-worker.ts:31, public-mail-worker.ts:39, publishing-worker.ts:15, ranking-worker.ts:16).
- Tournament day:
  - A long lock holder (F5, draw publish, timezone re-time) makes match writes wait while each holds a connection. The pool drains, and public cache misses then queue with no limit, so the public site and admin stall together.
  - Transactions on the 5 s default that wait behind a lock return 500 instead of a retryable 409.
  - Likely but unverified: when Prisma gives up, the backend keeps waiting on the lock, because adapter-pg does not cancel the query.
- Fix (S):
  - `buildPrismaClientOptions` takes env-driven `{ max, connectionTimeoutMillis: 5000, idleTimeoutMillis, lock_timeout: 10000, idle_in_transaction_session_timeout: 60000 }`. If PgBouncer runs in transaction mode, set these at role level or with `SET LOCAL` instead, because startup parameters are not forwarded.
  - Map P2028/P2024 to 503 `DB_BUSY_RETRY` with Retry-After, and 55P03/57014 to 409 retry.
  - Add `AppSettingsService.getMany(defs)` (one query).
  - Worker: one shared Prisma client created in main.ts.
  - Optional: a second, small pool for public reads, so writes and reads cannot starve each other.
- Effort: S.

### F3 — High (code paths verified, load impact unverified) — hot reads: invalidation granularity and stampede
- Evidence:
  - Every match mutation, including start, unStart and saveProgress, emits the event tag, the whole-event schedule tag and the draw tag (plus groups): cache-tags.ts:90-96, 119-124.
  - The client puts `event-<slug>` on the header, info, schedule and entries fetches, and `players` on 13 fetches (apps/client/src/lib/public-data.ts:48-110). `player.create` emits `players` (cache-tags.ts:51,161), so adding one walk-in player flushes every matchday page of every event.
  - The client cache has no single-flight: on a miss, every concurrent render calls the API (apps/client/src/lib/api-client.ts:16-41; public-response-cache.ts takes no lock). If Redis is down, there is no cache at all (api-client.ts:24-27).
  - An event header miss costs 7 queries (F2). The schedule returns the whole event with a nested card select per match (public-schedule.query.ts:30-55, public-match.serializer.ts:8-27).
- Tournament day: with N tables saving progress after each game, the event header and the schedule are almost never warm. Each invalidation causes concurrent misses × 7-10 queries against a 10-connection pool.
- Fix (M):
  - (a) Narrow the tags:
    - start/unStart/saveProgress emit only match + draw/groups tags;
    - header stats change only on confirm/amend/reopen, or move them to a separate `event-stats-<slug>` tag;
    - schedule tags per session (`schedule-<slug>-<session>`);
    - remove the `event` tag from the entries and info fetches;
    - split `players` into `players-list` (emitted by player.create) and the display catch-all (emitted only by player.update/merge).
  - (b) Single-flight with serve-stale in `publicGet`, using Redis `SET NX PX`, or an in-process promise map with a 1-2 s micro-cache in the API public controllers.
  - (c) A k6 run with revalidation churn (a confirm every 5 s, 200 VUs on event, schedule and bracket).
- Effort: M.

### F4 — Medium — write paths: post-commit ordering (fold in F9)
- Evidence: match-write-runner.ts:42-43 reads `query.detail` after commit but before the enqueue. If that read fails, a committed result returns 500 and neither revalidation nor ranking is queued (ranking is recovered by the sweep; the public site waits for the 30 s TTL). The client retries and gets 409 `MATCH_VERSION_CONFLICT`, and the operator may reopen or re-enter the match. Same shape in catalog-crud.ts:162-169: the `before` read happens outside the tx, so tags are built from a stale before-row, and the `after` read can throw. Fixing F2 (fail-fast pool) makes this path more likely, so ship them together.
- Fix (M): `common/write/committed-write-runner.ts`:
  - `run(work(tx) → { data, tags?, rankingSubEventIds?, notices?, extra? }, { timeout?, isolationLevel? })`;
  - inside the tx: `SET LOCAL lock_timeout`, run the work, then `markRankingDirty`;
  - after commit, in a block that never throws: revalidation enqueue, ranking enqueue and notices, then merge the warnings;
  - build the response view inside the tx; `query.detail(id, tx)` already accepts a client (match-query.service.ts:98).
  - Migrate in this order: MatchWriteRunner (6 mutations), then `CatalogCrudService.refreshed` (8 catalogs), then about 20 hand-rolled tails.
- Effort: M.

### F5 — Medium — scheduling: auto-schedule apply freezes the whole event
- Evidence: auto-schedule.service.ts:53-59 locks every SubEvent, Draw, Session and Match of the event FOR UPDATE under SERIALIZABLE (:43). It then runs 2 statements per assignment one after another inside the 30 s tx (:38-41).
- Tournament day: applying the afternoon schedule while morning results are being entered blocks every confirm and start of the event for the whole apply (about 600 round trips for 300 matches). Transactions on the 5 s default queued behind it get a 500 (F2).
- Fix (S): one `UPDATE "Match" ... FROM (VALUES ...)` (the same pattern already exists at session-timeline.ts:39-44) plus one `auditLog.createMany`. Lock only matches that are candidates or in the target sessions, not OFFICIAL rows.
- Effort: S.

### F6 — Medium — worker/Redis: producer config drift
- Evidence: ImportQueue and MediaQueue pass only `{ connection: { url } }` (import-queue.ts:22, media-queue.ts:22). That leaves the ioredis defaults `enableOfflineQueue: true` and `maxRetriesPerRequest: 20` (RedisOptions.js:46,57), with BullMQ reconnect backoff of 1-20 s (redis-connection.js:113-115). During a Redis outage, `add()` hangs for roughly 4 minutes (computed, not measured) before the revert path runs (imports.service.ts:139-145, media.service.ts:109-114). The other 6 producers fail within 2 s. These two producers and the bull-board queues (bull-board-mount.ts:50) have no error listener, so errors go to `console.error` through BullMQ's fallback (queue-base.js:76-89) instead of pino.
- Fix (S): `createProducerQueue(name, env, logger)` (fail-fast connection plus a pino listener) and `addWithTimeout()`, used by all 8 producers; delete the local `withTimeout` copies.
- Effort: S.

### F7 — Medium — hot reads: sitemap is unbounded and uncached
- Evidence: `getSitemap` uses policy `none` (public-data.ts:86). The chunk route is `force-dynamic` and reloads the full payload for every chunk (app/sitemap/[id]/route.ts:4-13), and the response is `no-store` (sitemap-xml.ts:66). The API loads every OFFICIAL match of every public event plus every event's `infoBody`, and sanitizes it on every request (public-site.query.ts:46-90).
- Tournament day: a crawler fetching the index and k chunks causes k+1 full scans of Match, and that grows with every season.
- Fix (S-M): cache the payload (standard TTL, content tags). Use keyset paging or per-type sitemap endpoints. Store a `hasInfo` flag at save time instead of loading `infoBody`.
- Effort: S-M.

### F8 — Medium-Low — worker: redundant ranking recomputes
- Evidence: every enqueue gets a unique job id (shared ranking-job-options.ts:37-38), so each confirm creates one recompute. The processor recomputes even when the dirty mark is already cleared; only a missing sub-event exits early (ranking-recompute-processor.ts:25-27). Concurrency is 1 (worker-env.ts:28) on a queue shared with snapshot builds and the sweep.
- Tournament day: K confirms cause K full serial recomputes, and an admin's snapshot build waits behind them.
- Fix (S):
  - Return early (`clean`) when `startedDirtyAt` is null. All 13 producers mark dirty first, so this is safe.
  - Use BullMQ debounce: `deduplication: { id, ttl: 3000, extend: true, replace: true }`; the options exist in 6.5.1 (types/deduplication-options.d.ts:11-21).
  - Optionally give snapshot builds their own queue.
- Effort: S.

### F9 — Low — error contract: Prisma errors become 500
- Evidence: only HttpException and P2034/40P01/40001 are mapped (http-exception.filter.ts:36-53). 11 files map errors by hand, and the content module has its own interceptor.
- Fix: a fallback in `toErrorBody`:

  | Error | Response |
  |---|---|
  | P2025 | 404 |
  | P2003 | 409 `IN_USE` |
  | P2002 | 409 `DUPLICATE` |
  | P2028/P2024 | 503 |
  | 55P03/57014 | 409 retry |

  Module mappers still take priority. Drop `content-errors.interceptor.ts`.
- Effort: S.

### F10 — Low — structure: lists and controllers that skip the service layer
- Evidence: admin-content.controller.ts:35-157 (5 lists + 5 gets on Prisma), admin-audit-logs.controller.ts:43-52, public-content.controller.ts. The hand-rolled lists use `Promise.all`, which takes 2 connections and does not count in the same snapshot as the page. `prismaListQuery` uses `$transaction([findMany, count])` instead.
- Fix: a ListSpec per resource with `prismaListQuery`, moved into ContentQueryService and AuditLogQueryService.
- Effort: S-M.

### F11 — Low — public privacy rule duplicated
- Evidence:
  - the "public profile" predicate exists 4 times (public-bracket.serializer.ts:52, public-player.serializer.ts:22, public-players.query.ts:15, player-lookup-visibility.ts:16-18);
  - there are 2 player select shapes (public-bracket.query.ts:8-10 vs public-player.serializer.ts:5-16).
- Risk: a new privacy flag added in only one place leaks through the bracket and match cards.
- Fix: one module exporting `PUBLIC_PROFILE_WHERE`, the name select, `publicNames()` and `publicProfileSlug()`, with a single test matrix.
- Effort: S.

### F12 — Low — worker health is static and shutdown has no deadline
- Evidence: health is set once at boot (main.ts:21-31) and `/health` always returns 200 (worker-health-server.ts). Shutdown closes the 6 workers one after another with no deadline (main.ts:48-58).
- Tournament day: a worker with a dead Redis link or a growing revalidate backlog still reports healthy.
- Fix (S): report `redis.status`, last completed/failed time per queue (from worker events) and the revalidate waiting count. Surface them in API `/health/ready` or the admin dashboard. Close workers in parallel with a deadline shorter than the container stop timeout.
- Effort: S.

### F13 — Low (query plan unverified) — player results query shape
- Evidence: public-player-results-where.ts:4-15 ORs across `side1Entry`/`side2Entry` → competitor → pair relation filters. The profile runs 2 counts (public-player-profile.query.ts:59-60) and the results tab runs findMany + count (public-player-results.query.ts:21-28). This likely becomes a sequential scan of Match as history grows.
- Fix: resolve the player's entry ids first, then filter on `side1EntryId`/`side2EntryId IN` (both indexed); one groupBy for wins and losses. Run EXPLAIN on data of production size first.
- Effort: S.

### F14 — domain engine gaps (feasibility)
- **advancePerGroup > 2.** The limits sit at draw-dtos.ts:14, draw-preview.ts:56-57 and group-to-knockout-placement.ts:23-25 (placement of 2nd places :57-66, bye cap :53). The types are already generic (types.ts:12 `place: number`; `qualified` flag at group-standings-calculator.ts:127).
  - Places 3-4 need a rule that keeps them out of the quarter of their own group's 1st/2nd: M.
  - "Best thirds" (uneven advancement) needs cross-group ranking and tiebreaks: L.
- **Third-place match.** Only the winner path exists (`nextMatchId`, draws-and-matches.prisma:130-131). Needed: a migration adding a loser path, derive-matches + round-codes ('3P'), loser advance in bracket-advance, loser cascade in reopen-impact, 3rd/4th stage codes in ranking stage-reached, and the public serializer. Effort L.
- **Tiebreaks.** Covered: head-to-head points/game/point ratio, overall game/point ratio, games won and lots (tiebreak-resolvers.ts:38-54). The only gap is cross-group comparison for best thirds.

## Positive

- Lock helpers enforce the documented order. `lockScheduleScope` re-checks the sub-event set after locking (schedule-locks.ts:26-34).
- The ranking outbox uses a monotonic `GREATEST` mark plus compare-and-clear (ranking-dirty-marker.ts, ranking-recompute-processor.ts).
- Unique job ids prevent BullMQ from silently dropping later enqueues. Import commit can be re-run safely and checks `attemptNo`.
- `PermissionGuard` is deny-by-default. The SSR secret compare is timing-safe. Visitor reads and writes are scoped by owner and rate-limited.
- There is a single public-scope definition, and the knockout/group reads use a bounded number of queries.

## Recommended order

1. F1 guard, before the first real event.
2. F2 pool/timeout config + error mapping.
3. F5 batch writes.
4. F6 producer factory.
5. F4 runner + F9.
6. F3 tags + single-flight, with the k6 churn test.
7. F7, F8.
8. F10-F13 as the code is touched.

## Unresolved questions

1. Prod Postgres `max_connections`, pooler (PgBouncer mode?), and whether role-level timeouts are already set.
2. API replica count on Dokploy, which sets the pool budget.
3. Is changing the match format mid-event a real BTC need (e.g. switching to best-of-3 when running late)? If yes, allow it only through the round-level path or an explicit "remaining rounds" action.
4. `RESULTS_OPERATOR` can write matches of any event (no per-event scoping). Intended?
5. Expected peak concurrent viewers per event, to size the F3 work.
