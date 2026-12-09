# Phase 36a — Committed-write tails: content and media (Group AC)

**Status: landed on main `fe5b366` + `be693e8`; W8 gate GREEN** · **Schema migration: no** · **Depends on:** committed-write runner from phase 07.

Cook: `/ck:cook --auto F:/wtt/plans/261130-0948-match-day-hardening-and-feature-program/phase-36a-committed-write-tails-content-and-media.md`

## Scope and files

Move only the reviewed post-commit work for content/media into the established runner pattern. The transaction builds the response; revalidation and queue work run as independent fail-soft tails.

- **Modify:** `apps/api/src/modules/content/content-writes.service.ts`, `sponsors/sponsor-order.service.ts`, `media/media.service.ts`; required module wiring and route-tag coverage only if needed.
- **Tests:** focused API e2e for content publish/update/delete, sponsor ordering, media intent/complete/publication, cache tags, injected tail failures, and media/import queue outages.
- **Reference:** `phase-07-committed-write-runner.md`, section “W8 hand-off inventory”; `docs/code-standards.md` runner contract.
- **Must not touch:** entries/draw/ranking/scheduling tails (36b/36c), storage-bucket migration policy (38), runner public response shape.

## Requirements

1. Audit each method for the exact current transaction boundary and response reads before changing it.
2. Return the response view from the transaction. Do not re-read committed rows after commit where that read can turn a successful write into a 500.
3. Enqueue every existing route tag after commit through the runner and preserve each route's current tag set.
4. Failures after commit add the established warning code and are logged safely; transaction failures still abort the write.
5. Idempotent media completion and duplicate requests retain their existing behavior.
6. Verify queue failure returns bounded `503 QUEUE_UNAVAILABLE` and restores the source status for import validate/revalidate and media complete. A fast producer rejection alone does not prove rollback; add a test for each path if absent.

## Validation

- API typecheck/lint and focused real-Postgres e2e against a confirmed `_test` database.
- Fault-inject response-loader failure and revalidation enqueue failure separately; prove database writes commit once, response remains successful with warning, and retry does not duplicate content/media records.
- Verify route tags against `route-tag-coverage.ts` and public fetches.

## Risks

- Media lifecycles have multiple phases; only move transaction-complete writes. Do not make private media public on a failed completion.
- Keep queue and revalidation errors independent, as the runner contract requires.

## Exit criteria

All migrated writes preserve response contracts, successful commits no longer fail due solely to post-commit work, and focused failure-injection tests pass.

## Implementation notes

- **Content** (`content-writes.service.ts`): every write goes through `CommittedWriteRunner`; the row, audit and response view commit in one transaction, `content.write` tags queue after commit. Contact status keeps no tags (route is `none`). Article schedule/cancel stays a separate never-throwing tail whose warnings are merged ahead of the runner's.
- **Sponsor reorder** (`content/sponsor-order.service.ts`, not `sponsors/`): runner; no tags when the order is unchanged.
- **Media update**: pre-image read moved into the transaction; view built there; `media.update` tags (with the banner event-slug read) run after commit as a runner tail.
- **Media complete**: status move and `media.complete` audit now commit together (the audit was after the enqueue and could 500 a queued job). The queue enqueue stays a fail-hard step, not a fail-soft tail: failure reverts to AWAITING_UPLOAD in a transaction that records `media.complete.revert`, then 503 `QUEUE_UNAVAILABLE`. A repeat complete keeps its 409 `NOT_AWAITING_UPLOAD`.
- **Import validate/revalidate/commit**: `imports.service.ts` untouched; tests added for revalidate and commit outage (validate was covered by `queue-producers-redis-down-revert`).
- **Tests**: `test/content-committed-tails.e2e-spec.ts`, `test/media-import-committed-tails.e2e-spec.ts`; unit kits now build a real runner over the mocked prisma.

### Review follow-up and known limits

- Media complete revert is now best-effort: a failed revert is logged and the client still gets 503 (the stuck PROCESSING row is left to the cleanup sweep). Admin label added for `media.complete.revert`.
- Worker `processImage` only deletes the upload when its READY update matched a row; a reverted complete keeps the upload so it can be retried.
- Import `commit` and `revalidate` now write their audit in the same transaction as the status move.
- **Known limit (M4):** if the revert matches no row (worker or sweep already moved it), the client still gets 503 although the asset may be READY.
- **Known limit (M8):** media update reads its before-image without a row lock, so under concurrent edits the audit `before` can be stale (pre-existing).
