# Code review: P08 batched auto-schedule apply

Worktree F:\wtt-wt\p08 (branch w1/p08-batched-auto-schedule, base 2693371), uncommitted. DB kamito_tt_w1p08_test.
Score: **7/10**. Not safe to commit as-is: one Important issue (a proven concurrency regression against HEAD) needs either a fix or an explicit decision from the lead to accept it.

## Scope
- `apps/api/src/modules/scheduling/auto-schedule-apply.ts` (new, 36 lines)
- `auto-schedule.service.ts` (51), `auto-schedule-data.ts` (69), `common/audit/audit.service.ts` (62)
- Tests: `auto-schedule-apply-batch.e2e-spec.ts` (new, 175), `audit-service.e2e-spec.ts`, `auto-scheduling.e2e-spec.ts`

## Verification run
- The 8 spec files from the implementer report: **8 files / 50 tests pass**.
- `@kamito/api` typecheck is clean. Lint of the 7 changed files is clean. Every file is under 200 lines.
- I wrote a race probe (real Postgres, real HTTP apply). It is in my session scratchpad, not in the repo: `C:\Users\Midomax\AppData\Local\Temp\claude\14644aa92283b031\a4a453d6-ad38-48f5-9510-785d4b444a84\scratchpad\probe\race.probe-spec.ts`. In each case a writer holds the SubEvent lock, the apply starts and blocks on that lock (confirmed through pg_stat_activity), and then the writer commits:

| Writer action during the apply's lock wait | P08 result | HEAD lock sequence |
|---|---|---|
| Moves target-session match M0 from T1#1 to T2#1 | **200, duplicate slot T2#1** (M0 plus a new assignment) | 40001 → STALE |
| Starts M0 (LIVE, startedAt +45 min) | **200**; the plan used the old scheduledAt | 40001 → STALE |
| Schedules a candidate | 409 AUTO_SCHEDULE_STALE (raw-UPDATE 40001 path works) | STALE |

## Critical
None.

## Important
**I1. The SERIALIZABLE snapshot is taken before the scope locks, so the session and SubEvent locks do not protect the rows the plan reads but does not write.**
- Where: `auto-schedule.service.ts:30` (the `candidateMatchIds` read is the first statement and fixes the snapshot) and `:43` (Serializable).
- Mechanism:
  - Postgres fixes a RR/SERIALIZABLE snapshot at the transaction's first statement, before any lock wait.
  - Manual schedule writers (`scheduling.service.ts:60`, READ COMMITTED) and result writers (start/confirm) take the same SubEvent and Session locks, write, and commit while the apply waits.
  - They only lock the SubEvent and EventSession rows; they do not modify them. So acquiring those locks raises no 40001.
  - The apply then plans from the stale snapshot. Its fingerprint equals the preview's, and it UPDATEs only candidates, so nothing detects the change.
  - HEAD caught this through `SELECT … FROM "Match" WHERE eventId … FOR UPDATE` (and FOR UPDATE on the Draw rows), which raised 40001.
- Consequences:
  - Silent double-booking: same table and same `orderInSession`. There is no unique index on `[sessionId, tableId, orderInSession]`.
  - Starts that happen during the wait are missed.
  - By the same mechanism (not probed): an unpublish of a draw with no scheduled matches only modifies the Draw row (`draw-post-publish.service.ts:73`), so the apply can schedule matches of a now-DRAFT draw.
- Related: the re-check in `lockScheduleScope` (`schedule-locks.ts:32-33`) can never fire under SERIALIZABLE, because `before` and `after` read the same snapshot. The helper was designed for READ COMMITTED.
- Impact:
  - The window is the lock wait, usually milliseconds. It needs two admins, or an admin and a referee, acting at the same moment, which is plausible on match day.
  - Schedule conflicts are warnings by design, but this breaks the phase's success criterion that the STALE contract stays "identical to today".
- Fix (recommended, small): run the apply transaction at READ COMMITTED and keep locks first, then load.
  - After the SubEvent and Session locks, each statement sees every lock-taking writer's commit. The loader then computes a fingerprint that differs from the preview → STALE.
  - The UPDATE guard (`sessionId IS NULL AND status = 'SCHEDULED'`, re-evaluated under READ COMMITTED) plus the row-count check becomes the real candidate protection. Today the row-count check cannot be reached.
  - The `lockScheduleScope` re-check starts working again.
  - Keep mapping 40P01 to STALE.
  - Turn the probe's first two cases into e2e tests (both must answer 409).
  - This contradicts "SERIALIZABLE stays" in the spec, so the lead must approve it.
- Alternative if SERIALIZABLE must stay: none is airtight. NOWAIT plus retry still leaves a window of a few microseconds. Otherwise, accept the risk and document it in scheduling.md.

## Minor
- **M1** `auto-schedule-apply.ts:31`: `now()` is the transaction start time, which can be earlier than the actual write by up to the length of the lock wait. Prisma's `@updatedAt` uses the app clock at write time. It only feeds sitemap `lastmod` (`public-site.query.ts:68`). For exact parity, bind `${new Date().toISOString()}::timestamptz` and apply `AT TIME ZONE 'UTC'`, or use `clock_timestamp()`.
- **M2** Test gap: test 4 in `auto-schedule-apply-batch.e2e-spec.ts:152` changes the candidate before the transaction, so it exercises the fingerprint path. Neither the in-transaction 40001 path nor the row-count path is covered. The probe's "candidate scheduled" case covers 40001 and could be added to the spec.
- **M3** `schedule-locks.ts:13`: `subEventsOf` filters on `sessionId IN body.sessionIds` without an `eventId` scope. A foreign session id gets locked before the loader answers 422 → STALE. This is harmless because it needs `tournaments.update` and the transaction rolls back. Noting it only.

## Checklist answers
- **Parameter binding:** every value is `Prisma.sql`-bound. There is no string building, and `Prisma.join` builds the VALUES list. Casts:
  - ids `::text`, matching the `String` columns;
  - `ord::int`;
  - `scheduledAt` is an ISO `Z` string cast with `::timestamptz` then `AT TIME ZONE 'UTC'`, so the `timestamp(3)` column gets the UTC wall clock. Same as `session-timeline.ts:39-44`, and test 3 asserts ISO equality.
- **Parameter limits:** at most 5,000 matches × 5 = 25k bind values for the UPDATE, under the 65,535 limit. `createMany` chunks automatically.
- **Version bumps:** `scheduleVersion + 1` and `updatedAt` are set; `version` and `status` are untouched. This matches HEAD's `tx.match.update`, and test 3 verifies it.
- **Row-count check → STALE:** present, but unreachable under SERIALIZABLE (a concurrent change raises 40001 first). It becomes meaningful under the I1 fix.
- **SERIALIZABLE kept; 40001 → STALE:** yes. The P2010 `originalCode` 40001 from the raw UPDATE maps through `isAutoScheduleWriteConflict` (probed: 409).
- **Audit:** `toRow` is shared, so actor resolution, PII masking and context fields are identical to `record`. The before and after payloads are unchanged. Covered by the two `recordMany` tests and test 3 (actor = admin, requestId set).
- **Fingerprint v2:** drops only `version`. It keeps `scheduleVersion`, status, startedAt, officialAt, winnerSide, resultType, sides and sources, each event match's session/table/order/scheduledAt, the session tables, draw status and version, duration formats, and the settings. Nothing plan-relevant is missing. Other events sharing venue tables are ignored by the engine too; that predates this phase.
- **Match started between preview and apply:** STALE through status/startedAt (the updated `auto-scheduling` case). A start *during* the apply's lock wait is not caught (I1).
- **Cache tags after commit:** the line is unchanged.
- **Tests:** they are real (HTTP, real Postgres, an instrumented PrismaClient). The statement-count test asserts exactly one `UPDATE "Match" AS m` and one AuditLog INSERT, which proves the count no longer grows with the number of assignments. The accepted bound is ≤ 40.

## Positive
- Small, readable diff that follows the plan sketch.
- The empty assignment list is handled in both `writeAssignments` and `recordMany`.
- `beforeEach` reset makes the new spec independent of test order.
- The OFFICIAL-lock test reproduces the HEAD problem it fixes.

## Unresolved questions
1. Will the lead accept dropping SERIALIZABLE for READ COMMITTED with locks first (the I1 fix), or accept and document the lock-wait race?

## Re-review (after the I1 fix)

**Verdict: safe to commit. Score: 9/10.** Nothing must be fixed first.

### What changed
- The apply now runs at READ COMMITTED.
- Order inside the transaction:
  1. `candidateMatchIds`
  2. `lockScheduleScope`: SubEvent locks, then the target sessions
  3. Load the snapshot and check the fingerprint
  4. Batched UPDATE (guard plus row count) and `recordMany`
- `updatedAt` is now `clock_timestamp() AT TIME ZONE 'UTC'`, which fixes M1.
- New spec `test/auto-schedule-apply-race.e2e-spec.ts`. It has three cases where a writer changes data while the apply waits for its locks (a match is moved, a match is started, a candidate is scheduled), each expecting 409. A fourth case calls `writeAssignments` directly to test the guard. This closes M2.

### Runs (p08 env, kamito_tt_w1p08_test)
- **9 spec files:** the race spec plus the 8 regression files all pass, 54 tests in total.
- **Typecheck and lint:** typecheck is clean, and lint of `scheduling/`, `audit/` and the two new specs is clean.
- **Scratch probe (6 cases):** every writer change that commits during the apply's lock wait now answers **409 AUTO_SCHEDULE_STALE**, and no slots are duplicated:
  - a target-session match is moved;
  - a target-session match is started;
  - a candidate is scheduled;
  - **an unpublish changes only the Draw row** (DRAFT, version + 1);
  - **the session start time moves by 1 h**.

  The probe's emulation of HEAD's lock sequence still raises 40001, as before.

### The three questions
1. **Remaining slip paths: none found among the writers that take our locks.**
   - Every Match and Draw writer takes the SubEvent lock first:
     - draw edits go through `loadDrawLocked` (publish, unpublish, post-publish, swap, qualifier, withdrawal);
     - `generate` and `setFormat` call `lockSubEvent` directly;
     - result writers go through `loadMatchLocked` / `loadMatchLockedAcrossDraws` / `lockForWrite`, which all reach `loadDrawLocked`;
     - schedule and session writers go through `lockScheduleScope`.
   - **Unpublish:** it locks the SubEvent through `openPublished`. The draw's unscheduled matches are candidates, so the apply holds that SubEvent. The loader then sees the draw as DRAFT, the fingerprint no longer matches, and the apply answers STALE (probed).
   - **Session time change, table change, timezone change:** they go through `lockScheduleScope` on the session, so the loader sees the new session times or tables and the apply answers STALE. A session delete makes the loader answer 422, which maps to STALE.
   - **Venue table delete:** blocked by the Restrict foreign key from `EventSessionTable`.
   - **Venue table update** (code, isActive): takes no lock. The code is display-only and the engine ignores isActive; both predate this phase.
   - **Writers that take none of our locks:** matches in other sub-events and sessions, setting edits, player renames. They are accepted by design as read-only inputs. The matches are read in one statement, so the snapshot of all matches is consistent.
   - **New candidates that appear after the `candidateMatchIds` read:** the fingerprint check catches them. They cannot reach the UPDATE without making the apply STALE, so every row the UPDATE touches belongs to a SubEvent the apply holds.
2. **An explicit Draw lock is not needed.** Every Draw writer locks the SubEvent before the Draw, the apply holds the SubEvent of every candidate, and under READ COMMITTED the loader sees the committed draw status and version. Adding a Draw lock would only add statements.
3. **Deadlocks:** the apply takes SubEvent (sorted), then Session (sorted), then the candidate Match rows. Every other writer of those rows already holds the same SubEvent, so it cannot interleave with the apply. A 40P01 would still map to STALE.

### Remaining minor notes (non-blocking)
- `isAutoScheduleWriteConflict` still maps 40001. That path is now dead but harmless; keep it as defence.
- The `lockScheduleScope` re-check can now fire `CONCURRENT_UPDATE_RETRY` (409, a different code from STALE) when a sub-event joins a target session while the apply waits. It is rare. The admin modal should handle it as a generic 409.
- Docs: scheduling.md should describe the apply as "READ COMMITTED, locks first, then the fingerprint" (docs-manager).
