# Phase 36b — Committed-write tails: entries and competition (Group AC)

**Status: landed on main `38db6d6` + integration test fix `362c9dd`; W8 gate GREEN** · **Schema migration: no** · **Depends on:** 36a runner usage remains stable; may run after 36a to simplify the common review.

Cook: `/ck:cook --auto F:/wtt/plans/261130-0948-match-day-hardening-and-feature-program/phase-36b-committed-write-tails-entries-and-competition.md`

## Scope and code ownership

Complete the Phase 07 inventory for entry, event, group, draw, player, sub-event, venue-table, and catalog-adjacent writes. Do not migrate routes that deliberately use manual revalidation without a transaction.

- **Modify:** `apps/api/src/modules/entries/{entries.service.ts,entry-bulk-actions.service.ts,entry-creation.service.ts}`; `events/events.service.ts`; `groups/group-admin.service.ts`; `draws/{draw-edit.service.ts,draw-post-publish.service.ts,draw-publish.service.ts,group-qualifier.service.ts}`; `players/{player-creation.service.ts,player-merge.service.ts,players.service.ts}`; `sub-events/sub-events.service.ts`; `venues/venue-tables.service.ts`; narrowly required module wiring and tag coverage.
- **Tests:** affected API e2e, entry lifecycle/merge/draw/group/venue tests, runner failure injection, tag coverage.
- **Must not touch:** standalone settings/revalidation controllers (no transaction); scheduling/session writes (36c); changes to entry or merge product rules unrelated to runner migration.

## Requirements

1. Build each returned view from the transaction's post-write rows; preserve existing audit writes, lock order, ranking dirty marks, `extra` fields, and warning behavior.
2. Preserve cleanup and tag logic for replacement, withdrawal, merge, and publication. Keep `publicTags`/tag builders inside the fail-soft post-commit boundary.
3. For `group-admin.service.ts`, specifically bring `respond()`'s post-commit group read and view construction inside the transaction; prove a failure after commit no longer answers 500.
4. Do not reorder the documented SubEvent → Draw/Group/Entry/Match locks. Do not make a cache refresh part of the database transaction.
5. Do not use the runner for settings/revalidation endpoints with no transaction unless a separate review proves it is needed.

## Validation

- Per-area API e2e on a confirmed `_test` DB: entry transitions and bulk ops; event publish; group admin; draw edit/publish/qualifier placement; player create/merge; sub-event/venue changes.
- Inject one response-view fault and one tail fault for representative services; assert commit, warning, audit, and idempotency.
- Run lock/concurrency suites for entries/draws and ranking regression where affected; verify tags in `route-tag-coverage.ts`.

## Risks

- Many services mutate standings or ranking queues; response-view refactors must not change the durable transaction or invalidate ranking marks early.
- Split implementation/review by modules to keep each change understandable; runner-wide interfaces remain owned by this phase series, not changed ad hoc by each service.

## Exit criteria

Every listed transactional tail is either migrated or explicitly documented as intentionally manual with evidence; API area suites and fault-injection tests pass.

## Implementation notes

- Migrated to `CommittedWriteRunner`: entries create/update/bulk; events create/update/publish/unpublish/cancel/uncancel/remove; group-admin (manual ranks, recompute); draw publish, `placeQualifiers`, group-qualifier `place`, post-publish unpublish/replace/withdraw; players create/update/merge; sub-events create/bulk/update/remove; venue-table update.
- `group-admin.respond()` removed: the group view is built in the transaction (`GroupViewService.forGroup(id, tx)`, `MatchQueryService.listForDraw(..., db)`); a failing post-commit read can no longer answer 500. Same for `PlayersService.get(id, role, tx)` on create/update.
- Post-publish ops: `operate()` runs a real run through the runner (30 s timeout) and keeps `executeOperation` for dry runs (rollback, no tail). The old post-commit `draw.findUnique` for the ranking id is gone: the sub-event id comes from the outcome.
- Services that already marked dirty in the transaction (entries create, events, draws) still pass the ids to the runner; the second mark in the same transaction holds the same locks and is harmless. Lock order (SubEvent, MAIN draw, GROUP rows) unchanged; no cache refresh inside a transaction.
- Intentionally manual: `EntryCreationService.afterCommit` and `PlayerCreationService.afterCommit` (called by registration approval and claim approval, which own their transactions; P37). Venue-table create/delete/bulk and `DrawPublishService.remove`/`swap`/`placeQualifiers` on draft draws have no public tag, so no tail.
- Warning order is now refresh first, ranking second; merge puts `RANKING_SNAPSHOT_REBUILD_SUGGESTED` first (in-transaction warnings lead).
- Tests: `entries-events-committed-tails.e2e-spec.ts` (8), `draws-groups-committed-tails.e2e-spec.ts` (4); red on 36c HEAD (11 of 12), green after.
