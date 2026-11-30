# Code review — P07 Committed write runner

Worktree `F:\wtt-wt\p07` (branch w1/p07-committed-write-runner, base 2693371), uncommitted. Read-only review; tests run on `kamito_tt_w1p07_test`.

## Scope
- Modified: `apps/api/src/app.module.ts` (+2), `common/crud/catalog-crud.ts` (195 lines), `modules/match-results/match-write-runner.ts`
- New: `common/write/committed-write-runner.ts` (61), `common/write/committed-write.module.ts` (8), `common/crud/catalog-row-lock.ts` (13), `test/committed-write-runner.e2e-spec.ts` (165)
- Ownership: only `match-write-runner.ts` changed under `modules/`; no match services or catalog subclasses touched.

## Verification
- DB target: `localhost:5433/kamito_tt_w1p07_test`; no dev worker running.
- `typecheck` clean, `lint` clean.
- 16 e2e files (new spec + 15 regression): **16/16 files, 98/98 tests pass** (157 s).
- `vitest run src`: **293/293 pass**.

## Score: 8.5/10. Safe to commit: yes. No critical or blocking findings.

## Focus checks
| Focus | Result |
|---|---|
| Lock order | OK. Every writer of the 8 catalog tables goes through `CatalogCrudService`. A grep finds no other `.update/.delete/.updateMany` on those delegates and no raw `UPDATE`. Advisory locks are taken only by `lockDefault` / `resolveDefaultFlag` and by sponsor-order, which uses a different key. update and remove take the advisory lock, then the row. create takes the advisory lock in `prepare`, then `updateMany` on the old default, with no row lock before it. Taking the advisory lock again in `prepare` is re-entrant. So there is no cycle among catalog writers. FK child inserts (sub-event, draw, round) take `KEY SHARE`, which `NO KEY UPDATE` does not block. A `code` change still upgrades to `FOR UPDATE` at the UPDATE, as before. ranking-lists `prepare` runs `markRankingDirty` (RankingList row, then SubEvents in id order). Match writes never lock RankingList, so there is no cycle there either. P02's `_count` include is kept on the locked `existing` read. |
| `Prisma.raw` guard | Safe. `/^[A-Z][A-Za-z]+$/` cannot contain a quote, a space or a `;`, and the value is a config constant. `id` is bound as a parameter, and ids are `text`, so `= $1` is fine. No `@@map` exists, so model name = table name. A whitelist is optional (see M3). |
| Tail never throws | OK. `revalidation.enqueue` awaits `buildTags()` inside its try, so a sync throw, a rejection or an invalid tag gives `PUBLIC_REFRESH_DELAYED`, logged at warn. `enqueueRecompute` catches per id. The outer catch is defence in depth and logs at error with `safeErrorSummary`. One gap: M2. |
| Rollback leak | None. `data` and `tags` leave only through a resolved `$transaction`. On a throw, the tags closure never runs. Test 3 checks the row, the tag queue and `rankingDirtyAt`. |
| Timeouts | Match writes keep `{ timeout: MATCH_WRITE_TIMEOUT_MS }`, and the detail read now counts inside that bound. Catalogs keep Prisma's defaults, as before. The new row-lock wait is bounded by P03's `lock_timeout` and the tx timeout. |
| Parity, 6 match mutations | Same shape `{ data, ...extra, warnings? }` in the same spread order, so reopen's `impact` is kept. The `markRankingDirty` call with an empty list is skipped, which gives the same `[]`. `detail(id, client)` makes one `findUnique` on the client, so nothing reads through `this.prisma` inside the tx. |
| Parity, 8 catalogs | create / update / remove: same outputs. `*Refreshed`: same `{ data, warnings? }`. `before` and `after` now carry `config.include`, a superset. Each `publicTags` reads only `id` / `code` (ranking-lists, venues `after!.id`, and the rest). No subclass overrides create / update / remove, so dropping the `this.update()` dispatch changes nothing. FK→IN_USE and the unique / default-index mapping are kept. |
| Fault-injection test | Matches Validation Session 1. Only `MatchQueryService.detail` without a client is rejected. Calls with a client run the real query, and the DB and Redis are real. Test 4 uses a dead-Redis `RankingEnqueueService` at port 1 (an existing precedent). |
| 200-line limit | 195 lines, at risk (M4). |

## Critical
None.

## Important
None blocking.

## Medium
**M1. `removeTx` locks with `NO KEY UPDATE`, so the delete-vs-child-insert race stays open** (`catalog-crud.ts:175-181`, `catalog-row-lock.ts:12`). This is not a regression.
- Scenario, MatchFormat delete:
  1. `usage()` counts draws and rounds = 0.
  2. A concurrent draw or round insert with `matchFormatId = X` takes `KEY SHARE`, which `NO KEY UPDATE` allows, and commits.
  3. The DELETE (`FOR UPDATE`) waits for it, then succeeds.
  4. `Draw.matchFormatId` / `Round.matchFormatId` are `onDelete: SetNull` (`draws-and-matches.prisma:25,78`), so the round silently loses its format. That is exactly what `usage()` exists to prevent.
- Restrict FKs (SubEvent) are fine: they give P2003 → IN_USE.
- Fix: a `mode: 'NO KEY UPDATE' | 'UPDATE'` argument (a closed union, no new injection surface), with `removeTx` passing `'UPDATE'`. The child insert then waits and fails its FK check after the delete commits.
- If you keep this, document it next to the existing "left open on purpose" note in `match-formats.service.ts:38`.

**M2. One `try` for both tails** (`committed-write-runner.ts:53-59`).
- If `revalidation.enqueue` ever threw (it is not supposed to), the ranking enqueue is skipped. The response then carries only `PUBLIC_REFRESH_DELAYED`, with no `RANKING_RECOMPUTE_DELAYED`.
- The sweep recovers, so impact is low. Keep the two guards independent:
```ts
const refresh = await this.guard(() => tags === undefined ? [] : this.revalidation.enqueue(typeof tags === 'function' ? tags : () => tags), PUBLIC_REFRESH_DELAYED);
const ranking = await this.guard(() => this.ranking.enqueueRecompute(rankingSubEventIds), RANKING_RECOMPUTE_DELAYED);
```

## Minor
**M3. Identifier guard** (`catalog-row-lock.ts:6,11`).
- The regex is sufficient. For a compile-time check, type `CatalogConfig.entity` as `Prisma.ModelName` (`catalog-crud.ts:26`): a typo then fails `tsc`, with no runtime cost and the same line count.
- A runtime `Object.values(Prisma.ModelName)` whitelist adds little. The real future failure is a `@@map` rename, which makes the table name differ from the model name and gives 42P01 on every update and delete. The catalogs e2e would catch that.
- Precedent: `content-writes.service.ts:151` uses the same `Prisma.raw` pattern with no guard at all.

**M4. `catalog-crud.ts` at 195/200.**
- Suggested split: move `Tx`, `CrudDelegate`, `CatalogConfig`, `notFound`, `assertExists` and `UsageChecks` (lines 13-50, about 38 lines) to `common/crud/catalog-crud-types.ts`, and re-export them from `catalog-crud.ts` so the 8 subclasses keep their imports.
- This also removes the type-only cycle `catalog-row-lock.ts` → `catalog-crud.ts`.

**M5. The return type loses `extra` typing** (`committed-write-runner.ts:41`).
- `& Record<string, unknown>` makes reopen's `impact` `unknown` at the type level. Typecheck passes today.
- Optional: `run<T, E extends object = {}>(work: (tx) => Promise<CommittedWork<T> & { extra?: E }>)` returning `{ data: T; warnings?: string[] } & Partial<E>`.

**M6. Test 6 does not prove the PATCH waited on the lock** (`committed-write-runner.e2e-spec.ts:147-163`).
- If the request reaches `lockAndRead` after the holder's 400 ms commit, it passes without the lock. On HEAD it would also pass in that case, so "F on HEAD" depends on timing.
- Optional hardening: assert that the PATCH latency is ≥ ~300 ms, or poll `pg_locks` / `pg_stat_activity` for a waiting backend before releasing the holder.

**M7. Info: pg deprecation warning** seen in match-results e2e, traced with `--trace-deprecation`.
- Prisma 7.10's interpreter sends nested include queries concurrently (`Array.map`) on a `PgTransaction`. pg 8.23 warns "client.query() when the client is already executing", and pg@9 removes that queueing.
- The detail read is now in-tx, which adds to this. Other in-tx include reads already exist (catalog `lockAndRead` with include, for example).
- I did not check whether HEAD warns too. Not P07's to fix: pin `pg` below 9 until Prisma serialises in-tx relation loads.

## Edge cases checked
- Not found: the lock selects 0 rows, then `findUnique` is null and returns 404, as before.
- The default advisory lock taken again inside `resolveDefaultFlag` stacks, which is harmless.
- Nest dedupes the `RankingJobsModule` import in `CommittedWriteModule` (a singleton `RankingEnqueueService`, controller registered once). There is no provider cycle today, and the W8 trap is documented in the module JSDoc.
- Media delete with `SetNull` on `Tier.logoMediaId` racing a Tier update that sets the same media is a possible deadlock (40P01). It existed before, because the UPDATE locks the row and then checks the FK. The explicit lock only widens the window, and PG detects it.
- A `ranking-lists.updateAndEnqueue` read after commit outside any try is already in the W8 inventory.

## Positive
- Small, focused runner. The match runner keeps its signature with 11 net lines. One write path replaces 2 reads outside the tx with zero added round trips (+1 for the catalog row lock).
- The tests use the real DB and Redis, clean up their own rows, use a run token for queue probes, and cover the failure and rollback paths.

## Recommended actions
1. (Optional before commit) M1: lock with `FOR UPDATE` in `removeTx`.
2. M2: separate the tail guards.
3. Next touch: M4 split, M3 `Prisma.ModelName` type.

## Unresolved questions
- M1: is `NO KEY UPDATE` on delete intentional (spec "same in update and remove"), or should delete use `FOR UPDATE`? That is the lead's call.
- M7: does HEAD emit the same pg deprecation? Not verified.
