# Phase 39 — Storage privacy and data lifecycle (Group AF)

**Status: pending** · **Schema migration: conditional** · **Risk: high; do data lifecycle work only after retention semantics are recorded.**

Cook: `/ck:cook --auto F:/wtt/plans/261130-0948-match-day-hardening-and-feature-program/phase-39-storage-privacy-and-data-lifecycle.md`

## Scope and files

Address W4/W8 object-storage and personal-data items. Separate safe orphan cleanup from the two policy-sensitive changes.

- **Receipt object cleanup:** `apps/worker/src/` registration retention processor/storage adapter and API/worker tests; delete only a registration-scoped object prefix after the database retention/cascade decision.
- **Receipt test setup:** receipt specs must fail fast if private receipt storage is not configured. Prefer the local storage driver for the gate or a private incoming bucket distinct from `S3_BUCKET`; split the overlong spec/world helper before adding guards.
- **Private imports:** `apps/api/src/modules/imports/`, storage config and deployment docs/runbook; pending objects are currently in the public bucket namespace (`private/imports/`) and deployment guidance warns that this is not a privacy boundary.
- **Retention:** `apps/api/src/modules/online-registration-admin/` and `apps/worker/src/` only after choosing duration and cancellation semantics for undecided PENDING registrations and NEW_PROFILE claims.
- **Receipt upload timeout:** registration upload/API client, storage adapter, tests with slow storage; target existing `API_FETCH_TIMEOUT_MS` budget (5 seconds).

## Required decision gates

1. Receipt cleanup: establish ownership by registration ID, list/prefix delete behavior, retry/idempotency, and what happens if the database row is gone. Prove no neighboring registration prefix can be deleted.
2. Private imports: before changing the bucket, write a drain/move runbook for pending imports, enumerate/list existing keys, verify destination private ACL, and define retry/rollback. The code change waits on this runbook.
3. P25a personal data: retention duration and time origin must be explicitly selected. The candidate cleanup closes never-decided `PENDING` rows and erases partner/claimant birth date and gender; do not choose “some days” autonomously. Until a duration is recorded, document as unresolved and do not ship destructive purge.
4. Keep receipt object deletion separate from registration cancellation/retention; a storage failure must not resurrect or silently mutate a registration state.

## Validation

- Crash-after-upload and DB-cascade tests prove orphan prefix cleanup; retry is idempotent; unrelated prefix remains.
- Private-bucket rehearsal on local/test storage: copy, verify key/metadata/private access, update DB pointer, remove old key only after verification; failure can resume without loss.
- Slow-storage test proves uploads finish within the client timeout or return an actionable failure without leaving an accepted-but-missing receipt.
- A receipt test with missing bucket/driver configuration exits with a clear setup error before waiting for the normal 90-second request timeout.
- Retention tests are written only after the policy gate is recorded; use a dedicated `_test` database and prove only eligible rows/fields are changed.

## Risks

Object deletion and personal-data erasure are irreversible. Do not run production cleanup, move live objects, or add a purge migration without the documented policy and rehearsal.

## Exit criteria

Safe receipt cleanup and timeout are tested. Private imports ship only with verified move/runbook. Retention remains explicitly deferred if no duration decision is recorded.
