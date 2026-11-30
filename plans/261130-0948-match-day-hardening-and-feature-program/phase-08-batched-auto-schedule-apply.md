# Phase 08 — Batched auto-schedule apply (Group C)

**Status: completed (239bfa7)** · reports: `fullstack-developer-261130-p08-auto-schedule.md`, `code-reviewer-261130-p08-auto-schedule.md` (9/10)

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-08-batched-auto-schedule-apply.md`
Blocked by: Groups A and B done (test 2 relies on P03's `lock_timeout`). Parallel with: P07, P09.
<!-- Updated: Validation Session 1 - lead approved Unresolved 1: fingerprint hashes plan-relevant fields only (drop result `version`); auto-schedule-data.ts + auto-scheduling.e2e-spec.ts added to ownership -->

## Related Code Files (file ownership, this phase only)
- **Modify:** `apps/api/src/modules/scheduling/auto-schedule.service.ts`, `apps/api/src/modules/scheduling/auto-schedule-data.ts` (fingerprint: drop `version`, keep `scheduleVersion`, status, `startedAt`, `officialAt`, `winnerSide`, sides), `apps/api/src/common/audit/audit.service.ts` (`recordMany`), `apps/api/test/audit-service.e2e-spec.ts` (`recordMany` case), `apps/api/test/auto-scheduling.e2e-spec.ts` ("stale result version" case → a status change makes it stale; a saveProgress between preview and apply no longer does)
- **Create:** `apps/api/src/modules/scheduling/auto-schedule-apply.ts`, `apps/api/test/auto-schedule-apply-batch.e2e-spec.ts`
- **Delete:** none.
- **Must not touch:**
  - `auto-schedule-engine.ts`, `schedule-locks.ts` (reused as is), `session-timeline.ts`, `auto-schedule-conflict.ts`;
  - the post-commit tail (W8, see P07's inventory); the admin modal; `docs/**`.

## Context Links
- Audit B-F5.
- Today's apply: `auto-schedule.service.ts:27-60`.
  - SERIALIZABLE at `:43`; 2 statements per assignment at `:38-41`.
  - Lock phase at `:52-60`: every SubEvent of the event (one statement each), every Draw, every Session, every Match `FOR UPDATE`.
- `schedule-locks.ts:19-34`: `lockScheduleScope(tx, { sessionIds, matchIds })` = sub-events of (matches in the sessions ∪ the given matches) in id order → sessions in id order → re-check. Its comment explains why SubEvent locks prevent cycles with confirm (winner advance).
- `session-timeline.ts:39-44`: the batched `UPDATE … FROM (VALUES …)` pattern; `(v.at AT TIME ZONE 'UTC')` for `timestamp(3)` columns.
- `auto-schedule-data.ts:12-20,51,66`: the fingerprint hashes every match row of the event, including `version`.
- `auto-schedule-engine.ts:46-47`: candidates = playable, published, SCHEDULED, `sessionId` null.
- `audit.service.ts:32-53`: one insert per entry, actor from the request context.
- `scheduling-errors.ts:25-26`: `concurrentScheduleRetry` = 409 `CONCURRENT_UPDATE_RETRY`.
- `draws-and-matches.prisma` Match: `updatedAt @updatedAt` (managed by Prisma, no DB default); indexes `[eventId, status]`, `[sessionId, tableId, orderInSession]`.

## Overview
Priority P1. Status: completed. Effort: S (~0.5 d).
- Apply in O(1) statements: one batched UPDATE and one `createMany` for the audit rows.
- Lock only what the write needs: the sub-events of candidate and target-session matches, the target sessions, and the updated rows. OFFICIAL rows and other sessions' rows are not locked.
- Kept unchanged: SERIALIZABLE, the fingerprint and the 30 s tx bound.

## Key Insights
- **Why today's apply goes STALE so often:** under SERIALIZABLE, `FOR UPDATE` on a row that changed after the snapshot raises 40001, which becomes `AUTO_SCHEDULE_STALE`. Locking every match of the event turns any saveProgress anywhere during the lock phase into STALE. Locking only the updated rows removes that.
- **Why SubEvent locks are still needed:** result writers lock the SubEvent first, then update a match and the next one (winner advance), and the next one can be a candidate. Holding the SubEvent of each candidate and each target-session match keeps them serial instead of deadlocking (`schedule-locks.ts:19-25`).
- **Draw locks are implied:** every draw writer opens with the SubEvent lock (`loadDrawLocked`).
- **Session locks:** manual schedule writers lock the sessions they write → hold the target sessions.
- **Read-only rows may move concurrently** (other sub-events and sessions). Serial order "apply first" is still valid, and schedule conflicts are warnings only by design.
- **SERIALIZABLE stays:** one snapshot feeds the fingerprint and the plan. Rows written by others after the snapshot still fail 40001 → `isAutoScheduleWriteConflict` → STALE.
- **`updatedAt` parity:** the raw UPDATE must set `"updatedAt" = (now() AT TIME ZONE 'UTC')`, as `tx.match.update` does today.
- **Audit parity:** same action, entity, before and after, and the same request actor. One `createMany` through `AuditService.recordMany` (PII masking and actor logic shared with `record`).
- **Found, not fixed (see Unresolved):** the fingerprint includes each match's result `version` (`auto-schedule-data.ts:13`), so any saveProgress between preview and apply returns STALE. The spec asserts this on purpose (`auto-scheduling.e2e-spec.ts:65-76`).

## Requirements
Functional
- **Same API and same answers:** same route, body, fingerprint check, plan and response. A stale fingerprint, a mismatched update count or a 40001 → 409 `AUTO_SCHEDULE_STALE`; nothing is written.
- **Same row effects:** each assigned row gets `sessionId`, `tableId`, `orderInSession`, `scheduledAt`, `scheduleVersion + 1` and `updatedAt`; `version` and `status` are untouched. One `match.schedule` audit row per assignment with the same `before` / `after`.
- **Lock set:** SubEvents (sorted) of candidates ∪ target-session matches → target sessions (sorted) → assigned Match rows (through the UPDATE). Nothing else.
Non-functional: statement count independent of the number of assignments; tx timeout `SCHEDULE_TX_TIMEOUT_MS` (30 s); files < 200 lines.

## Architecture
```ts
// auto-schedule-apply.ts
export async function candidateMatchIds(tx: Tx, eventId: string): Promise<string[]> // eventId, sessionId null, status SCHEDULED, isVoided false, draw PUBLISHED (superset of the engine's pending)
export async function writeAssignments(tx: Tx, assignments: AutoAssignment[]): Promise<void> {
  const values = Prisma.join(assignments.map((a) => Prisma.sql`(${a.matchId}::text, ${a.sessionId}::text, ${a.tableId}::text, ${a.orderInSession}::int, ${a.scheduledAt}::timestamptz)`));
  const rows = await tx.$queryRaw<{ id: string }[]>`
    UPDATE "Match" AS m SET "sessionId" = v.session_id, "tableId" = v.table_id, "orderInSession" = v.ord,
      "scheduledAt" = (v.at AT TIME ZONE 'UTC'), "scheduleVersion" = m."scheduleVersion" + 1, "updatedAt" = (now() AT TIME ZONE 'UTC')
    FROM (VALUES ${values}) AS v(id, session_id, table_id, ord, at)
    WHERE m."id" = v.id AND m."sessionId" IS NULL AND m."status" = 'SCHEDULED'
    RETURNING m."id"`;
  if (rows.length !== assignments.length) throw autoScheduleStale();
}
// auto-schedule.service.ts apply(): tx (SERIALIZABLE, SCHEDULE_TX_TIMEOUT_MS)
//   await lockScheduleScope(tx, { sessionIds: body.sessionIds, matchIds: await candidateMatchIds(tx, eventId) });
//   input = loadAutoSchedule(tx, …) → fingerprint check → plan → if (plan.assignments.length) { writeAssignments; audit.recordMany(entries, tx) }
// audit.service.ts: private toRow(entry) shared by record() and recordMany(entries, tx) → tx.auditLog.createMany({ data })
```
Statements per apply ≈ 1 (candidates) + 2 (scope reads) + one per locked sub-event + 1 (sessions) + 4 (load) + 1 (UPDATE) + 1 (createMany). That is constant in the number of assignments; today it is ≈ 2 × assignments + one per sub-event + 4 + 4.
Data flow: POST apply → tx [candidates → scope locks → snapshot load → fingerprint → plan → batched write + audit] → commit → tag enqueue (unchanged) → `{ data: plan, warnings? }`.

## Implementation Steps
1. **`auto-schedule-apply.ts`:** as sketched (export the `stale` builder from the service file or move it here).
2. **`AuditService`:** extract `toRow`; add `recordMany(entries, tx)`. An empty list is a no-op.
3. **`auto-schedule.service.ts`:** replace `lock()` with `lockScheduleScope`; replace the loop with `writeAssignments` + `recordMany`. The catch block is unchanged (`isAutoScheduleWriteConflict` → STALE).
4. **Tests:** write them and run them on HEAD first; record which fail.

## Tests (F = must fail on HEAD)
**API e2e `apps/api/test/auto-schedule-apply-batch.e2e-spec.ts`** (real Postgres).
- Own fixture: `createEventFixtures(['MS'])`, `DrawFixtureKit.addEntries(MS, 0, 32)` → generate + publish MAIN (16 round-one matches). A venue with 4 tables; one session 08:00-18:00 on all 4 (API, like `auto-scheduling.e2e-spec.ts:27-28`).
1. **F** Statement count. Build the service on an instrumented client:
   - `new AutoScheduleService(counting as never, new AuditService(counting as never), kit.app.get(RevalidationEnqueueService))`, where `counting` = `new PrismaClient({ ...buildPrismaClientOptions({ connectionString }), log: [{ emit: 'event', level: 'query' }] })` (query events verified with the adapter).
   - Apply all 16 assignments → ≤ 20 statements (HEAD ≈ 45).
2. **F** No lock on OFFICIAL rows.
   - Mark one round-one match OFFICIAL, then preview.
   - A test tx holds `SELECT … FROM "Match" WHERE id = <official> FOR UPDATE`.
   - The HTTP apply answers 200 within 3 s. HEAD waits on the row → 409 after `lock_timeout` (10 s).
3. Row effects:
   - session, table, order and `scheduledAt` equal the proposal; `scheduleVersion` +1; `updatedAt` moved; `version` and `status` unchanged;
   - non-assigned rows are byte-equal;
   - one `match.schedule` audit row per assignment, actor = the admin user, requestId set.
4. Guard: a candidate scheduled by a direct update between preview and apply → 409 `AUTO_SCHEDULE_STALE`, no partial write (regression).

**API e2e `audit-service.e2e-spec.ts`:** **F** `recordMany` writes N rows in one call, masks PII keys, and uses the system actor outside a request.

Regression: `auto-scheduling.e2e-spec.ts` (whole file: stale matrix, double-apply race 200/409, preserved slots), scheduling, scheduling-edge-cases, scheduling-outputs, match-concurrency, cache-tags-coverage.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm db:print-target   # must print localhost:5433/kamito_tt_phase12_test
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run test/auto-schedule-apply-batch.e2e-spec.ts test/audit-service.e2e-spec.ts test/auto-scheduling.e2e-spec.ts test/scheduling.e2e-spec.ts test/scheduling-edge-cases.e2e-spec.ts test/scheduling-outputs.e2e-spec.ts test/match-concurrency.e2e-spec.ts test/cache-tags-coverage.e2e-spec.ts
```
Stop the dev worker during API e2e.

## Todo List
- [x] F tests fail on HEAD (statement count, OFFICIAL lock, preview→apply, recordMany on HEAD all FAIL)
- [x] `recordMany` + `writeAssignments` + scope lock
- [x] Apply rewired; regression green (auto-schedule-apply-batch 5/5, race 4/4)

## Success Criteria
- The apply's statement count no longer grows with assignments (≤ 20 for 16).
- The apply never waits on locks of OFFICIAL rows or non-target sessions.
- Results, audit rows and the STALE contract are identical to today.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Deadlock with confirm / advance | L×M | SubEvent locks of the whole scope taken first (documented order); 40P01 → retry anyway |
| Raw UPDATE drifts from the Prisma write (`updatedAt`, timezone) | M×L | UTC casts as in session-timeline; test 3 compares rows |
| Audit rows differ (actor, masking) | L×M | `toRow` shared by `record` / `recordMany`; tests 3 and `recordMany` |
| Apply still STALE on a busy match day (fingerprint) | H×M | Fixed in this phase: plan-relevant fingerprint (Validation Session 1); new test: preview → saveProgress → apply = 200 |

## Security Considerations
All values are bound parameters (`Prisma.sql`); there is no string building. Permission unchanged (`tournaments.update`). Audit content unchanged.

## Next Steps
- Docs (docs-manager after Group C): scheduling.md (apply locks and batch).
- The tail moves to the runner in W8.
- Rollback: revert; there is no data change.

## Resolved (Validation Session 1, 2026-11-30)
1. Fingerprint hashed each match's result `version` (`auto-schedule-data.ts:13,66`), so any saved game between preview and apply made it STALE. Decision (lead): hash plan-relevant fields only — drop `version`, keep `scheduleVersion`, status, `startedAt`, `officialAt`, `winnerSide` and sides. Tests: the "stale result version" case uses a status change instead (must still 409); add preview → saveProgress → apply = 200 (must fail on HEAD).
