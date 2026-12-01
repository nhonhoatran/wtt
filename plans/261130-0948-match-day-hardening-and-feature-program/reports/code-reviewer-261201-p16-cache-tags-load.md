# Code review: P16 cache tags, single-flight, k6 load (worktree F:\wtt-wt\p16, uncommitted on 193f037)

Score: **8/10**. The tag narrowing is correct: every page that declares `event-<slug>` was checked. statement_timeout and the 57014 mapping are safe. One Important bug in single-flight (a stale reuse after a revalidation) has a one-line fix. The rest are Minor.

## Scope
- 19 modified + 9 new files (~1.1k LOC incl. tests/load). Spec: phase-16 (validation marker honored: per-process single-flight only, 200 VUs, step-8 rule).
- Verified by running (test DB `localhost:5433/kamito_tt_w1p16_test`, Redis db 1):
  - shared unit 15/15; API revalidation + filters unit 59/59; client single-flight 7/7; runner `node --test` 6/6.
  - API + client typecheck clean; eslint clean on all changed/new files.
  - e2e `matchday-tag-narrowing` + `db-pool-and-error-mapping` + `public-sitemap` (15 s default active, env unset): 14/14 passed.
  - `public-card-query-cost`: 315 matches, median 17.6 vs 17.0 ms, **ratio 1.04**, so the step-9 "kept" decision is supported.
- Not run: k6/load runner (as instructed), export e2e (exports page by id cursor, so per-statement cost is bounded).

## Claim verification
| Claim | Verdict |
|---|---|
| Lifecycle drops `event-<slug>`, adds strip + players; confirm/amend/reopen unchanged | **Holds.** `public-event-detail.query.ts:61-75`: only `playedMatches`/champions use OFFICIAL; `realMatches`, `scheduledMatches`, `days`, `tabs` depend on draw publish/BYE/slot, not on status. start/unStart/saveProgress write only `status/startedAt/version/games` (`match-progress.service.ts:27,48,50`). Other `event`-tagged loaders: `getEventInfo` (info body only), `getEntries` (no match/status fields), `getEventRankingPoints`, `getEventContent`: none show live state. Live state reaches the public site only through the match card serializer (schedule/matches/groups/bracket/match/strip/player results) and `public-live-games`. All of these keep tags that are still emitted (schedule, draw, groups, match, results-strip, player). |
| `players-list` split | **Holds.** The public list filters only `isActive/isPublicProfile/mergedIntoId` (`public-players.query.ts:15,36`), not entries. Club filter options are in the same response. Search and sitemap use policy `none`. Rankings do not list unranked players. Event player counts and entries refresh through `event-<slug>` from entry/import writes. Creation paths: `POST /admin/players` and claims `create-player` (private) go through `player-creation.service.ts:73`. The worker import inherits `players-list` via `entryChangeTags`. |
| Schedule player tags | **Holds.** Constant statement count (event 1, match+subEvent 2, entry+competitor+pair 3, player 1). Pairs resolve via `loadPlayerIdsOfEntries`. Withdrawn sides are included (no status filter). Both slug forms are emitted. It runs after commit inside `enqueue`, so failures become `PUBLIC_REFRESH_DELAYED`. |
| singleFlight/microCache | Mostly holds: errors are not cached, the entry is removed on settle, a sync throw becomes a rejection, policy `none` bypasses both, and the key has no user/locale input (`publicGet` sends only the SSR secret; account/session loaders never use it). **But see I1.** |
| statement_timeout 15 s (API only, worker 0), 57014 → 503 | **Holds.** No single API statement scales unbounded: exports page by cursor; sitemap/public queries are bounded or index-backed; lock waits are capped first by `lock_timeout` 10 s < 15 s. Migrations use the Prisma CLI (startup param not set). `isRetryableDbConflict` still excludes 57014, so the auto-schedule retry loop does not re-run slow queries. Admin `CONCURRENT_UPDATE_RETRY` handling (`use-match-actions.ts:47`) is unaffected; a 57014 now shows the generic busy message. |
| Load runner safety | Mostly holds: refuses non-`_test`/non-local/unconfirmed targets; cleans up in `finally`; redacts the SSR secret in k6 output; reports have no secrets; services are stopped in `finally`. Gaps: M1, M2. |
| Files < 200 lines | Holds (max `cache-tags.ts` 177). |

## Critical
None.

## Important
**I1. A single-flight joiner can render data from before a revalidation it already saw.** `apps/client/src/lib/api-client.ts:45-53` (flight key = response key, no generation)
- Scenario: request A reads generation G1, misses, and starts flight `key`. A's API read lands before an admin commit. The worker then invalidates, so the generation becomes G2. Request B arrives while A's fetch is still running: Redis says G2, miss, and `singleFlight(key)` hands B **A's promise**. A's write is correctly refused (G1 ≠ G2), but B still renders the pre-commit answer even though the revalidation finished before B started.
- Before P16, B fetched on its own and got fresh data. This breaks the contract "`expire: 0` makes the very next request render fresh data" (`app/api/revalidate/route.ts:10`) and the P16 success criterion "strip refreshes within one revalidate".
- Exposure: highest on `results-strip` (site header, every page, invalidated on every save) and under load, when upstream calls slow down. It is one stale render per overlapping flight, not persistent.
- Fix (one line): `singleFlight(`${key}#${generation ?? 'none'}`, …)`. Joiners then only share a flight started under the same generation; the micro-cache path is unchanged. Add a unit test with a fake cache whose generation changes between two `publicGet` calls during one held fetch.

## Minor
- **M1. A failed seed leaks data and an ADMIN session.** `matchday-load.seed.ts:48` clears `kit.userIds` before fixtures exist. `world.json` is written only at the end (`:106`), and the cleanup seed returns early when the file is missing (`matchday-load.cleanup.seed.ts:24`). Any failure between `:45` and `:105` (for example a draw publish 4xx) leaves the user and session, event, 128 public players, pairs and venue in the `_test` DB. Fix: write a partial world (userId, fx, venueId) right after each create, or clean up by `fx.tag`.
- **M2. Interrupting the runner skips cleanup.** It has no SIGINT/SIGTERM handler (`run-matchday-load.mjs:77-130`), so Ctrl+C skips `finally`: seed data and the 100000 rate-limit override remain. The `docker run` behind `wsl.exe` may keep loading the ports. Cleanup also deletes the setting key instead of restoring the previous value (`cleanup.seed.ts:33`); acceptable in `_test`, but say so.
- **M3. `DB_BUSY_RETRY` is counted twice on confirm.** `matchday-churn.k6.js:43` (via `record`) and `:106`. Both reports show 0, so the numbers are unaffected; drop line 106.
- **M4. The step-8 rule was applied to API requests only, and the record is missing.** The rule says "no request > 5 s". The after-run site renders peaked at 6387 ms (info_session) and 5637 ms (bracket), while API max was 636 ms. The API-only reading is reasonable, since statement_timeout bounds API statements, but write it down explicitly. The plan Todo (`phase-16…md:113-118`) still has `___` for both decisions; record: statement_timeout = 15 s (API p99 124 ms, API max 636 ms); formats = kept (ratio 1.04).
- **M5. The micro-cache holds up to 500 full payloads in memory with no expiry sweep.** `public-single-flight.ts:21-29`. Brackets and results can be large. Entries stay until the process restarts, because after Redis recovers `microCache` is never called again. Consider sweeping expired entries on insert, or a byte cap.
- **M6. Mixed-version deploy.** A new API with an old client means a new player never refreshes `/players` until TTL, because the old `getPlayerList` lacks `players-list`. Deploy the client together with or before the API, and add a line in the deployment guide.
- **M7. Stale docs (docs-manager after Group G).** `docs/code-standards.md:431,440` (57014 = 409) and `docs/deployment-guide.md:265` (default 0) no longer match. The `.env.example` comment is right.
- **M8. Test gaps.** The e2e does not cover `unStart`, and schedule player tags are not proven for doubles. The pair path is shared with `loadPlayerIdsOfEntries`, so risk is low. The statement-timeout e2e checks the mapping through `toErrorBody` on a tight client, not the API's env default wiring; the default is covered only by the `db-pool-env` unit test. With the old mapping the e2e would fail (409), so it is a valid red/green.
- **M9. DRY.** `schedule-tag-context.ts:25` re-implements `profileSlugs` (`public-tag-context.ts:9`); export and reuse it.
- **M10. Observability.** 57014 now logs as a warn `database busy` and is excluded from Sentry (`http-exception.filter.ts:93`). A statement timeout usually means a runaway query (a bug), not load. Consider a throttled Sentry report when `sqlState === '57014'`.
- **Note.** The k6 churn does 0.2 saves/s; a real match day with 6–12 tables doing auto-save per game is several times higher. The strip invalidates on every save, so P18 should re-measure strip misses at realistic churn. Single-flight bounds it to about one upstream call per invalidation per replica.

## Positive
- Narrowing derived from data, with a single shared builder that keeps saveProgress ⊇ start, plus a regression test for that invariant and for confirm keeping `event`.
- Single-flight cleanup uses an identity check (`inFlight.get(key) === promise`). Policy `none` skips the cache entirely, and the micro-cache is limited to the no-generation path.
- Runner guard is strict (`_test` + `MIGRATE_CONFIRM_TARGET` + `APP_ENV` + `QUEUE_PREFIX` + local Redis) and unit tested. Secrets are redacted, and the cookie world file is deleted at cleanup.
- k6 result: upstream calls per render went from 1.733 to 0.135, site p95 from about 10.6 s to about 3.3 s, API p99 from 732 to 124 ms, with zero 5xx.

## Recommended actions
1. Fix I1 (generation in the flight key) and add the unit test.
2. Record both decisions in the plan Todo with numbers (M4).
3. Harden seed cleanup (M1) and drop the k6 double count (M3); the SIGINT handler (M2) is optional.
4. Hand M6/M7 to docs-manager.

## Unresolved questions
- Does any other agent's test env share Redis db 1 + `QUEUE_PREFIX=kamito-tt:test`? If so, the load-run worker (w1p16 DB) and their workers would consume each other's jobs. The runner checks only that Redis is local.
