# Phase 07 — Committed write runner (Group C)

**Status: completed (1c2ee2d)** · reports: `code-reviewer-261130-p07-write-runner.md`, `tester-261130-group-c-gate.md`

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-07-committed-write-runner.md`
Blocked by: P03 (its fail-fast pool makes the post-commit read failure likelier; P03's env is used here). Parallel with: P08, P09.
<!-- Updated: Validation Session 1 - fault injection on MatchQueryService.detail allowed for the post-commit failure test; DB and Redis stay real (lead) -->

## Related Code Files (file ownership, this phase only)
- **Create:** `apps/api/src/common/write/{committed-write-runner.ts,committed-write.module.ts}`, `apps/api/src/common/crud/catalog-row-lock.ts`, `apps/api/test/committed-write-runner.e2e-spec.ts`
- **Modify:** `apps/api/src/modules/match-results/match-write-runner.ts`, `apps/api/src/common/crud/catalog-crud.ts`, `apps/api/src/app.module.ts` (register the module; 2 lines)
- **Delete:** none.
- **Must not touch:**
  - the 4 match mutation services: `match-result`, `match-progress` (P11), `match-amend` and `match-reopen` (`.service.ts`), which hold 6 mutations; the runner signature stays;
  - catalog subclasses: `publicTags` / `prepare` signatures unchanged;
  - the 24 hand-rolled tails (W8 inventory below); `scheduling/**` (P08); `common/audit/**` (P08); `docs/**`.

## Context Links
- Audit B-F4 (folds B-F9's ordering part).
- Match writes:
  - `match-write-runner.ts:34-45` (commit → `query.detail(matchId)` outside the tx at `:42` → enqueue at `:43`).
  - `match-query.service.ts:98` (`detail(id, client)` accepts a tx). Callers: `match-result.service.ts:29,40`, `match-progress.service.ts:23,37`, `match-amend.service.ts:27`, `match-reopen.service.ts:65` (`extra: { impact }` at `:103`).
- Catalog writes:
  - `catalog-crud.ts:162-169` (`refreshed`: `before` read outside the tx `:163`, `after` read outside `:166`).
  - The in-tx `existing` is not row-locked unless `defaultLockName` (`:114-115`, `:132-133`).
  - Property injection at `:61`. Callers of `*Refreshed`: tiers, event-types, categories, disciplines, venues, ranking-lists (`ranking-lists.service.ts:86-91`).
- Tails: `revalidation-enqueue.service.ts:24-38` and `ranking-enqueue.service.ts:41-52` never throw. `publicTags` read through `this.prisma` (e.g. `venues.service.ts:45-48`).
- Wiring: `ranking-jobs.module.ts` (not global; exports `RankingEnqueueService`); `revalidation.module.ts` (global); `app.module.ts:50-110`.
- P02 (Group A) reads `existing._count` in MatchFormat / GSR `prepare` → keep `include: this.config.include` on the in-tx `existing` read.

## Overview
Priority P1. Status: completed. Effort: M (~1 d).
- One runner: the tx does the work, builds the response view, and marks ranking dirty. After commit, a tail that never throws enqueues revalidation and ranking and merges warnings.
- Migrated now: `MatchWriteRunner` (6 mutations, public signature unchanged) and `CatalogCrudService.*Refreshed` (6 catalogs with tags).
- Everything else is listed for W8 (P35).

## Key Insights
- **Today's failure mode:** a committed result can answer 500 when the post-commit detail read fails. The client then retries into `MATCH_VERSION_CONFLICT`, and revalidation is skipped (the 30 s TTL covers it; ranking is recovered by the sweep). Building the view inside the tx removes the read-after-commit.
- **Catalog `before`:** moving the `before` read into the tx is not enough. Without a row lock, a concurrent rename makes it stale (see test 6). So lock the row with `FOR NO KEY UPDATE` first.
  - That mode does not block the `KEY SHARE` locks FK checks take, so sub-event and draw inserts are not blocked.
  - Lock order: the default advisory lock (when configured), then the row, the same in update and remove.
- **Wiring:** a global `CommittedWriteModule` imports `RankingJobsModule` and exports the runner; catalogs keep property injection. W8 trap: a provider of `RankingJobsModule` must not inject the runner (module cycle) without `forwardRef`.
- **Tag builders** may read the DB. They run after commit inside `revalidation.enqueue`'s try, as today, so their signatures stay.
- **No `SET LOCAL lock_timeout`:** P03 sets it per connection. If production uses PgBouncer in transaction mode, add it here; this runner is the single place for it.
- **Response shape unchanged:** `{ data, ...extra, warnings? }`, e.g. reopen keeps `impact`.

## Requirements
Functional
- `CommittedWriteRunner.run(work, options)`:
  - commits `work`'s writes and the ranking dirty marks together;
  - returns `data` built inside the tx;
  - never turns a post-commit failure into an error: it adds `PUBLIC_REFRESH_DELAYED` / `RANKING_RECOMPUTE_DELAYED` instead;
  - merges in-tx warnings before post-commit ones.
- `MatchWriteRunner.run(mutation, matchId, work)`: same signature and same output. The detail is read with the tx client.
- Catalog `create` / `update` / `remove` keep their public signatures and outputs. `*Refreshed` use the runner; `publicTags(op, before, after)` gets the locked pre-image and the written row.
Non-functional: no extra round trip for match writes (the detail read moves, it is not added); files < 200 lines (`catalog-crud.ts` is 182 today, so the helpers go to `catalog-row-lock.ts`).

## Architecture
```ts
// common/write/committed-write-runner.ts
export interface CommittedWork<T> { data: T; tags?: string[] | (() => string[] | Promise<string[]>); rankingSubEventIds?: string[]; warnings?: string[]; extra?: object }
export interface CommittedWriteOptions { timeout?: number; maxWait?: number; isolationLevel?: Prisma.TransactionIsolationLevel }
@Injectable() export class CommittedWriteRunner {
  constructor(private prisma: PrismaService, private revalidation: RevalidationEnqueueService, private ranking: RankingEnqueueService) {}
  async run<T>(work: (tx: Tx) => Promise<CommittedWork<T>>, options: CommittedWriteOptions = {}) {
    const done = await this.prisma.$transaction(async (tx) => {
      const r = await work(tx);
      return { ...r, rankingSubEventIds: r.rankingSubEventIds?.length ? await markRankingDirty(tx, r.rankingSubEventIds) : [] };
    }, options);
    const warnings = [...(done.warnings ?? []), ...(await this.afterCommit(done))];
    return { data: done.data, ...done.extra, ...(warnings.length > 0 && { warnings }) };
  }
  private async afterCommit(done): Promise<string[]> { try { /* enqueue tags (fn or list), then ranking */ } catch (e) { this.logger.error(…); return [PUBLIC_REFRESH_DELAYED]; } }
}
// match-write-runner.ts (public signature unchanged)
run(mutation, matchId, work) {
  return this.committed.run(async (tx) => {
    const o = await work(tx);
    return { data: await this.query.detail(matchId, tx), tags: () => CACHE_TAGS[mutation](o.context), rankingSubEventIds: o.rankingSubEventIds, extra: o.extra };
  }, { timeout: MATCH_WRITE_TIMEOUT_MS });
}
// catalog-crud.ts: private createTx / updateTx / removeTx(tx, …) → { view, before, after }; update/remove call lockCatalogRow(tx, entity, id) before reading `existing`
// *Refreshed(…) = withUniqueCheck(() => this.writer.run(async (tx) => { const r = await updateTx(tx, …); return { data: r.view, tags: () => this.publicTags(op, r.before, r.after) }; }))
// catalog-row-lock.ts: lockCatalogRow(tx, entity, id) → `SELECT 1 FROM "<entity>" WHERE "id" = $1 FOR NO KEY UPDATE`; entity checked against /^[A-Z][A-Za-z]+$/ before Prisma.raw
```
Data flow: request → tx [locks → work → view → dirty marks] → commit → revalidation enqueue (fails soft) → ranking enqueue (fails soft) → merge warnings → response.

## Implementation Steps
1. **Runner:** `committed-write-runner.ts` + `committed-write.module.ts` (`@Global`, imports `RankingJobsModule`, provides and exports the runner). Register it in `app.module.ts`.
2. **`MatchWriteRunner`:** delegate as sketched. The constructor becomes `(committed, query)`; nothing else changes.
3. **`catalog-row-lock.ts`** and the `catalog-crud.ts` refactor:
   - Extract the 3 tx bodies.
   - `update` / `remove` take `lockDefault` (if any), then `lockCatalogRow`, then read `existing` with `config.include`.
   - Swap the `revalidation` property for `@Inject(CommittedWriteRunner) private readonly writer`.
   - `removeRefreshed` keeps `rethrowForeignKeyAsInUse`.
4. **Tests:** write them; run on HEAD first and record which fail; then the regression suites.
5. **Hand-off:** keep the W8 inventory below in this file; do not migrate those files.

## Tests (F = must fail on HEAD)
**API e2e `apps/api/test/committed-write-runner.e2e-spec.ts`** (real Postgres + Redis; revalidate probe with a run token; own rows cleaned up):
1. **F** The runner commits a real write (a tier rename through the runner's `tx` inside `work`). It returns `data` read in the tx and queues the given tags after commit. (HEAD: the module does not exist, so tests 1-4 fail.)
2. **F** A tag builder that throws → resolves with `warnings: ['PUBLIC_REFRESH_DELAYED']`, and the write is committed.
3. **F** `work` throws → rollback: no row, no tag job, `rankingDirtyAt` still null.
4. **F** `rankingSubEventIds` → the mark is set in the same commit. Use a runner built with a dead-Redis `RankingEnqueueService` (precedent: `ranking-recompute-race.e2e-spec.ts:71`).
   - Then `warnings` = in-tx warnings + `RANKING_RECOMPUTE_DELAYED`, in that order.
5. **F** `MatchWriteRunner` post-commit read. This is fault injection on a non-DB seam; the DB and Redis stay real.
   - Spy `kit.app.get(MatchQueryService).detail`: calls without a client reject (a simulated pool timeout); calls with a client run the real query.
   - `POST /admin/matches/:id/start` → 200 with the LIVE match.
   - HEAD: 500, while the match is LIVE in the DB.
6. **F** Stale catalog `before`. Deterministic, no injection.
   - A test tx runs `UPDATE "RankingList" SET code = B` and holds it.
   - Meanwhile `PATCH /admin/ranking-lists/:id { code: C }` is in flight; commit the test tx after 300 ms; the PATCH answers 200.
   - The revalidate tags include ranking(B) and ranking(C). HEAD: ranking(A) and ranking(C).

Regression: match-results, match-concurrency, match-amend-and-progress, match-reopen, match-reopen-group-winner-through-bye, match-reopen-qualifier-and-walkover, match-group-lifecycle, match-retired-format-and-redis-down, catalogs, catalog-revalidation, catalog-media-refs, ranking-admin-lists-rules, cache-tags-coverage, public-refresh-wiring, match-rule-lock (P02).

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm db:print-target   # must print localhost:5433/kamito_tt_phase12_test
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run test/committed-write-runner.e2e-spec.ts test/match-results.e2e-spec.ts test/match-concurrency.e2e-spec.ts test/match-amend-and-progress.e2e-spec.ts test/match-reopen.e2e-spec.ts test/match-reopen-group-winner-through-bye.e2e-spec.ts test/match-reopen-qualifier-and-walkover.e2e-spec.ts test/match-group-lifecycle.e2e-spec.ts test/match-retired-format-and-redis-down.e2e-spec.ts test/catalogs.e2e-spec.ts test/catalog-revalidation.e2e-spec.ts test/catalog-media-refs.e2e-spec.ts test/ranking-admin-lists-rules.e2e-spec.ts test/cache-tags-coverage.e2e-spec.ts test/public-refresh-wiring.e2e-spec.ts test/match-rule-lock.e2e-spec.ts
git diff --stat -- apps/api/src/modules/match-results   # only match-write-runner.ts changed
```
Stop the dev worker during API e2e.

## Todo List
- [x] F tests fail on HEAD — tests 5 (500 vs 200) and 6 failed on stashed src; M1 delete-wait and test 6 also proven failing with the lock removed (lead, from implementer hand-back)
- [x] Runner + global module; MatchWriteRunner delegates
- [x] Catalog tx bodies + row lock + `*Refreshed` via runner
- [x] Regression green; W8 inventory kept (P07 M7 pg<9 pin is in W8 row)

## Success Criteria
- A committed match write never answers 500 because of post-commit work; its view comes from the committing tx.
- Catalog tags are built from the row version the write replaced.
- No edits to the 4 match services or the catalog subclasses.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Module cycle when W8 migrates ranking services | M×M | Documented; use `forwardRef` or keep that tail hand-rolled |
| Row lock adds waits on hot catalogs | L×L | Catalog edits are rare admin actions; lock held only for the tx |
| Behaviour drift in `*Refreshed` (unique / FK mapping) | L×M | Wrappers kept; catalogs + catalog-revalidation regression |
| Detail read inside the tx lengthens lock hold | L×L | One indexed read (≈ms); the 30 s bound unchanged |

## Security Considerations
No new routes or data. `Prisma.raw` gets only the config constant `entity`, checked against an identifier regex. Logs: `safeErrorSummary` only.

## Next Steps
W8 (P35) hand-off inventory — post-commit tails still hand-rolled (`revalidation.enqueue` and/or `enqueueRecompute` after their own tx). The 2 marked "W8 audit" also read outside any try after commit, the same 500 risk as F4.
- **content:** `content-writes.service.ts`, `sponsor-order.service.ts`
- **draws:** `draw-edit.service.ts`, `draw-post-publish.service.ts` (+ranking), `draw-publish.service.ts` (+ranking), `group-qualifier.service.ts`
- **entries:** `entries.service.ts`, `entry-bulk-actions.service.ts`, `entry-creation.service.ts` (all +ranking)
- **events, groups:** `events/events.service.ts` (+ranking); `groups/group-admin.service.ts` (+ranking; W8 audit: `respond()` reads the group and its views after commit)
- **players:** `player-creation.service.ts`, `player-merge.service.ts` (+ranking), `players.service.ts`
- **media:** `media/media.service.ts`
- **ranking:** `ranking-rules/ranking-rules-save.service.ts` (+ranking); `ranking-snapshots/ranking-snapshot-publish.service.ts`; `ranking-lists/ranking-lists.service.ts` (`updateAndEnqueue`, ranking only); `ranking-jobs/ranking-recompute-request.service.ts` (ranking only, module cycle)
- **scheduling, sessions:** `scheduling/auto-schedule.service.ts` (P08 edits it now); `scheduling/scheduling.service.ts` (W8 audit: `findUniqueOrThrow` after its tx at `:61`); `sessions/sessions.service.ts`
- **sub-events, venues:** `sub-events/sub-events.service.ts` (+ranking; its slug read sits inside the enqueue builder, so it is safe); `venues/venue-tables.service.ts` (own `updateRefreshed`)
- **controllers:** `settings/admin-settings.controller.ts`, `revalidation/admin-revalidation.controller.ts` (no tx; manual refresh, likely stays)

Docs (docs-manager after Group C): system-architecture (write path), code-standards "Route ghi admin…" (use the runner). Rollback: revert; no data change.

## Unresolved questions
1. Is fault injection on `MatchQueryService.detail` (test 5) acceptable under the no-mocks rule? It replaces no DB/Redis path. The alternative is a real pool-starvation variant (P03 pool `max: 1`, a queued `pg_sleep` grabbing the connection after commit), which is timing-sensitive.
