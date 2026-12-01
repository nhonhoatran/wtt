# Phase 16 — Cache tags, single-flight and k6 load test (Group G)

<!-- Updated: Validation Session 2 (2026-12-01) - lead: single-flight per process only (prod replica count unknown; Redis lock waits on owner action 5); k6 at 200 VUs; statement_timeout by the step-8 rule -->

**Status: completed (a9395a4)**

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-16-cache-tags-single-flight-and-k6-load-test.md`
Blocked by: W1–W2 gate (done). Runs **alone** in Group G: the k6 numbers need a quiet machine and a tree no other agent is editing. Blocks: P18 (refresh load), P19 (player tags on schedule writes).

## Related Code Files (file ownership, this phase only)
- **Modify (API):** `apps/api/src/modules/revalidation/{cache-tags.ts, cache-tag-contexts.ts, match-lifecycle-tags.test.ts, route-tag-coverage.ts (only if a route's tag set changes)}`, `apps/api/src/modules/scheduling/schedule-tag-context.ts`
- **Modify (shared):** `packages/shared/src/{public-cache-tags.ts, public-cache-tags.test.ts, public-cache-tag-sets.ts, public-cache-tag-sets.test.ts}`
- **Modify (client):** `apps/client/src/lib/{api-client.ts, public-data.ts}`
- **Create (client):** `apps/client/src/lib/public-single-flight.ts`, `apps/client/tests/unit/public-single-flight.test.ts`
- **Create (load):** `scripts/load/{matchday-churn.k6.js, run-matchday-load.mjs, run-matchday-load.test.mjs}`, `apps/api/test/playwright/{matchday-load.seed.ts, matchday-load.cleanup.seed.ts}`, `apps/api/test/public-card-query-cost.e2e-spec.ts`, `apps/api/test/matchday-tag-narrowing.e2e-spec.ts`
- **Modify (root):** `package.json` (one script `test:load:matchday`)
- **Conditional (step 8, statement_timeout):** `packages/shared/src/{db-pool-env.ts, db-pool-env.test.ts}`, `apps/api/src/common/filters/**` (57014 mapping), `.env.example`, `apps/api/test/db-pool-and-error-mapping.e2e-spec.ts`
- **Delete:** none.
- **Must not touch:** `apps/client/src/lib/public-response-cache.ts` (Lua scripts unchanged), `apps/worker/**` except reading `import-revalidate-tags.ts` (it inherits via `entryChangeTags`), client pages/components, admin, `docs/**`, `.env`, `test-results/**/test.env`.

## Context Links
- Backend audit B-F3 (`plans/reports/code-reviewer-261130-0924-backend-refactor-audit.md:64-80`), frontend audit F20 (string tags), P09 review M1 (`reports/code-reviewer-261130-p09-live-totals.md:46-50`), P03 (statement_timeout deferred, `phase-03-db-pool-timeouts-and-error-mapping.md:48,168`), P11 (saveProgress tags ⊇ start, `phase-11-score-drawer-hardening.md:21`).
- Tags: `cache-tags.ts:90-100` (`matchTags`, `matchWithPlayerTags`, `matchResultTags`), `:119-124` (lifecycle map), `:50-59` + `:161` (`player.create` = `playerTags` → emits `players`), `:83-88` (`scheduleTags` has no player tags). `schedule-tag-context.ts:5-9` loads slug + sub-event codes only. Draw contexts already carry both player slug forms (`draws/draw-tag-context.ts:31`).
- Client: `public-data.ts:48-112` (`players` on 13 loaders; `event` on getEvent/getSchedule/getEntries/getEventInfo), `:120-146` string-literal tags (F20); `api-client.ts:16-41` (no single-flight; Redis down → no cache, `:22-27`); `public-response-cache.ts` (generation + tag versions, no lock).
- Event header stats count OFFICIAL only (`public-events/public-event-detail.query.ts:61-70`) → LIVE changes never alter `getEvent`.
- P09 cost: `PUBLIC_MATCH_CARD_SELECT` has 3 `matchFormat` sub-selects (`public-competition/public-match.serializer.ts:23-26`).
- Statement timeout plumbing exists: `DB_STATEMENT_TIMEOUT_MS` (`packages/shared/src/db-pool-env.ts:22,43`), sent by `packages/db/src/prisma-client-factory.ts:22`; 57014 → 409 `CONCURRENT_UPDATE_RETRY` today (`docs/code-standards.md:431,440`).
- k6 is not installed; Docker runs only inside WSL2 (`wsl.exe -e docker …`).

## Overview
Priority P1. Effort M–L (~2.5 d). Partly done by W1–W2: P07 moved tags after commit, P09 settled live totals. Remaining:
1. Narrow match-lifecycle tags and add the strip (M1).
2. Split `players` so a walk-in player no longer flushes every match-day page.
3. Player tags on schedule writes (needed by P19).
4. Tag helpers instead of string literals (F20 tags only; the rest of F20 stays W8).
5. In-process single-flight + short micro-cache in `publicGet`.
6. A repeatable k6 churn run, the card-query cost probe, and the statement_timeout decision.

## Key Insights
- start / unStart / saveProgress do not change event-header data (OFFICIAL counts only). Dropping `event-<slug>` from them keeps `getEvent`, `getEventInfo` and `getEntries` warm during play. Confirm, amend and reopen keep it.
- M1: the strip shows LIVE matches + running totals, so lifecycle writes must emit `results-strip`. The tag is global, but it costs one query per miss and single-flight bounds the stampede.
- New lifecycle set = `matchTags − event + resultsStrip + players`. It stays ⊇ for saveProgress vs start (they share one builder).
- `players-list` tag: `player.create` and imports (`entryChangeTags.includePlayersList`) emit it instead of `players`. `getPlayerList` declares it. A new player has no match, bracket or ranking row yet, so no match-day page shows them. `player.update` / `merge` / `media.update` / `ranking.publish` keep the `players` catch-all.
- Per-session schedule tags (audit F3a) are skipped (YAGNI): any save on a table refreshes that session's schedule, and other sessions are rarely viewed live. k6 decides whether to reconsider.
- Single-flight scope: production client replicas are unknown (owner action 5). Per-process coalescing covers one replica. The cross-replica Redis lock waits on the k6 numbers and the replica count (unresolved Q2).

## Requirements
Functional
- `CACHE_TAGS['match.start'|'match.unStart'|'match.saveProgress'](c)` = `[schedule, draw, groups?, match…, results-strip, player…]`, with no `event-<slug>`. Confirm, amend and reopen are unchanged.
- `player.create` → `[players-list, player-<slug>…]`. `entryChangeTags({includePlayersList:true})` → `players-list` instead of `players`.
- `loadScheduleTagContext` also returns the `playerSlugs` (slug + `p-<UUID>` form) of the moved matches' sides. `scheduleTags` emits `player-*`. Covers `schedule.update`, `session.*` and auto-schedule apply.
- Client: every loader uses `publicCacheTags.*`. `getPlayerList` adds `players-list`. No string tags remain in `public-data.ts`.
- `publicGet`: concurrent identical misses in one process make one upstream call. When Redis is unavailable, a 2 s per-process micro-cache (max 500 keys) serves repeats. Policy `none` is never cached or shared.
Non-functional: files < 200 lines; no new runtime dependency (k6 runs from the `grafana/k6` image); load data only in a `_test` DB.

## Architecture
```ts
// apps/client/src/lib/public-single-flight.ts
export function singleFlight<T>(key: string, run: () => Promise<T>): Promise<T>; // shares the in-flight promise; deletes on settle (success or error)
export function microCache<T>(key: string, ttlMs: number, run: () => Promise<T>): Promise<T>; // only used when shared Redis is null/failed
// api-client.ts: publicGet = cache read → singleFlight(key, fetchAndWrite); Redis read failure → microCache(key, 2000, () => singleFlight(...))
```
Data flow: admin write → commit → revalidate job (narrowed tags) → worker → client `/api/revalidate` → tag versions bumped → next render misses → one upstream call per key per process.

k6 run (`scripts/load/run-matchday-load.mjs`, modelled on `admin-full-flow-process.mjs` helpers):
1. Refuses unless `DATABASE_URL` ends in `_test`, then prints the target.
2. Seeds through `vitest.playwright.config.ts`: `matchday-load.seed.ts` creates an ONGOING event today with 4 sub-events, published draws, one session × 6 tables, ~120 scheduled matches and 6 LIVE. It writes `test-results/<run>/world.json` (slug, match ids/versions, admin cookie) and sets `public.rateLimit.maxRequests=100000` in that DB.
3. Starts API dist, worker dist and `next start` on run ports 3431–3433.
4. Runs `wsl.exe -e docker run --rm --network host -v /mnt/f/wtt:/w grafana/k6 run /w/scripts/load/matchday-churn.k6.js`.
5. Cleans up (seed + settings) in `finally`.

Scenarios in `matchday-churn.k6.js`:
- `readers`: ramp to 200 VUs over 1 min, hold 4 min. Random pages: overview, `matches?state=live`, info `?session=`, bracket, match detail. Think time 1–3 s.
- `churn`: 1 VU saves progress every 5 s on a LIVE match and confirms one SCHEDULED match every 5 s.
- `api`: 5 VUs on the API schedule / matches / bracket endpoints directly, with the SSR secret.
- Summary: p50 / p95 / p99 per endpoint, 429 / 5xx counts, `DB_BUSY_RETRY` count.

## Implementation Steps
1. **Baseline first**, before any edit: build, then run `pnpm test:load:matchday` on HEAD. The runner script is written first and untracked, so HEAD code is measured. Save the summary as `reports/tester-261201-p16-k6-baseline.md`.
2. Shared: add `playersList: () => 'players-list'`; `entryChangeTags` uses it; update both tests.
3. API tags: new `matchLifecycleTags` for the three lifecycle keys; `player.create` → new `playerCreateTags`; `ScheduleTagContext.playerSlugs?` + `scheduleTags` emits them; `loadScheduleTagContext` selects side players (both slug forms, `publicPlayerSlug`). Update `match-lifecycle-tags.test.ts` (it asserts "not the results strip" today → **F**).
4. Client loaders: tag helpers everywhere; `getPlayerList` + `players-list`.
5. `public-single-flight.ts` + unit tests; wire into `publicGet`.
6. `public-card-query-cost.e2e-spec.ts`: seed ~300 matches. Time 30× `findMany({ select: PUBLIC_MATCH_CARD_SELECT })` against the same select with the three `matchFormat` keys removed. Log both medians. Assert ratio < 2 (loose, logs are the evidence).
7. After run: same runner on the phase's tree. Write `reports/tester-261201-p16-k6-after.md` with the baseline vs after table.
8. **Decide statement_timeout (measurable rule):** if the after-run API p99 < 1.5 s and no request > 5 s, set `API_DB_POOL_DEFAULTS.statementTimeoutMs = 15_000`. Then map 57014 to 503 `DB_BUSY_RETRY` + `Retry-After: 2` (a slow query is not a write conflict). Prove it with an e2e using `SELECT pg_sleep` under `DB_STATEMENT_TIMEOUT_MS=200`, and re-run the sitemap + export e2e with the 15 s default. Otherwise keep 0 and record why. Either way, write the decision into this file's Todo.
9. **Decide format lookups:** if step 6 ratio > 1.3 or the after-run schedule p95 regresses > 20 % vs baseline, hoist the formats (one query per draw set, reused by the serializer) as a follow-up in this phase. Otherwise record "kept".

## Tests (F = must fail on HEAD)
- Unit (API) `match-lifecycle-tags.test.ts` **F**: the lifecycle set contains `results-strip`, not `event-giai-2026`, and keeps every `player-*`. confirm/amend/reopen still contain `event-…`.
- Unit (shared) **F**: `entryChangeTags({includePlayersList:true})` = `['event-g','players-list']`; `publicCacheTags.playersList()` valid.
- Unit (client) `public-single-flight.test.ts` **F (new file)**: 10 concurrent calls → 1 run; rejection is shared and not cached; micro-cache expiry.
- API e2e `matchday-tag-narrowing.e2e-spec.ts` (real Postgres + Redis, revalidate queue probe `support/revalidate-queue-probe.ts`):
  - **F** start/save-progress enqueue `results-strip` and no `event-<slug>`;
  - **F** `PATCH` schedule move enqueues `player-<slug>` for both sides;
  - **F** `POST /admin/players` enqueues `players-list`, not `players`.
- Regression: `cache-tags-coverage`, `public-refresh-wiring`, `group-standings-revalidation`, `draw-publish-edit-tags`, `catalog-revalidation`, `imports-worker`, `public-results-strip`, `public-live-game-totals`; client unit suite; worker tests.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm db:print-target   # must print localhost:5433/kamito_tt_phase12_test
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/shared build && pnpm --filter @kamito/shared test
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run src/modules/revalidation test/matchday-tag-narrowing.e2e-spec.ts test/public-card-query-cost.e2e-spec.ts test/cache-tags-coverage.e2e-spec.ts test/public-refresh-wiring.e2e-spec.ts test/public-results-strip.e2e-spec.ts test/imports-worker.e2e-spec.ts
pnpm --filter @kamito/client typecheck && pnpm --filter @kamito/client lint && pnpm --filter @kamito/client test
node --test scripts/load/run-matchday-load.test.mjs
wsl.exe -e docker ps >/dev/null && pnpm test:load:matchday   # stop the dev worker and dev servers first
```

## Todo List
- [x] Baseline k6 on HEAD (report)
- [x] Shared + API tag changes, F tests red on HEAD then green
- [x] Client tag helpers + single-flight
- [x] Card-query cost probe
- [x] After-run k6 + comparison report
- [x] statement_timeout decision recorded: ENABLED, API default 15_000 ms (after-run API p99 124 ms, API max 636 ms < 5 s; rule applied to API requests because the timeout only bounds DB statements — site page max 6387 ms came from one saturated Next process at 200 VUs, not DB time); worker stays 0; 57014 → 503 DB_BUSY_RETRY + Retry-After 2. Format lookups decision: KEEP (card-query probe 315 matches: ratio 1.06 implementer / 1.04 reviewer, threshold 1.3).

## Success Criteria
- During play, `event-<slug>` is invalidated only by confirm, amend, reopen and non-match writes: visible in the e2e and in a worker log sample.
- The strip refreshes within one revalidate after start/save (no TTL wait).
- The after-run k6 shows fewer upstream API calls per page render than baseline at equal VUs (API request counter in the summary), 0 5xx, and the p95 recorded per page.
- Both decisions (statement_timeout, format hoist) are written with numbers.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| A page relied on `event` for live data | L×M | Audited loaders: live pages carry schedule/draw/groups/match tags; e2e checks the matches list + schedule refresh |
| Strip tag on every save → global misses | M×L | One small query; single-flight; measured in k6 |
| WSL Docker cannot reach Windows-hosted ports | M×M | First runner step probes `TARGET/healthz` from the k6 container. Fallbacks: bind 0.0.0.0 + the WSL gateway IP, or the owner installs the k6 Windows binary (ask, no auto-install) |
| Load numbers skewed by the 12 GB machine | M×M | Group G runs alone. Compare baseline vs after on the same machine; record the machine spec. Absolute numbers are indicative only |
| statement_timeout kills legit scans | L×H | Rule-based enable; sitemap + export e2e under 15 s; env override `API_DB_STATEMENT_TIMEOUT_MS=0` |
| Many player tags on big auto-schedule applies | M×L | `revalidateTagsJobs` already splits by `REVALIDATE_MAX_TAGS` |

## Security Considerations
- The k6 admin cookie lives only in `test-results/<run>/world.json` (gitignored) and is deleted at cleanup.
- The SSR secret comes from the test env, never written to reports.
- The rate-limit override only touches the `_test` DB.
- No public field changes.

## Next Steps
- Docs (docs-manager after G): `cache-revalidation.md` (new lifecycle set, `players-list`, schedule player tags, single-flight), `deployment-guide.md` (load runbook, statement_timeout decision), `code-standards.md` (57014 mapping if changed).
- Rollback: revert; tags are additive/removals only, with no data change. statement_timeout via env `0`.

## Unresolved questions
1. Expected peak concurrent viewers per event (audit F3 Q5). The run uses 200 VUs.
2. Production client replica count. If > 1, a Redis `SET NX PX` lock may be needed (re-check with these numbers).
