# Phase 39 — Storage privacy and data lifecycle (Group AF)

**Status: safe parts on main; free-registration/NEW_PROFILE retention shipped OFF in VTTF phase 07, adjustable days in phase 08; paid-pending policy and real S3 migration remain open** · **Schema migration: none** · **Risk: high; do data lifecycle work only after retention semantics are recorded.**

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

## Implementation notes (2026-12-04, branch `w8/p39`)

Done (safe parts):
- **Receipt orphan cleanup.** `ObjectStorage.list(prefix, {limit, startAfter})` (local and S3; the prefix must end in `/`, so `abc/` never matches `abc1/`). Worker `sweepOrphanReceipts` runs in the media cleanup job: per `<registration id>/` folder it deletes every object the row does not name, or all of them when the row is gone (cascade, crash after upload). Skips objects younger than 1 h, folders whose name is not a UUID, and keys outside the folder. Read-only on the DB; a storage or DB error is a counted failure and never changes a registration. Resumable cursor, 500 keys per run. Tests: real Postgres + local storage (stale sibling, row gone, idempotent re-run, neighbour prefix incl. `<id>1/`, storage failure then retry, paging). The retention processor test was moved onto a shared `ReceiptTestWorld` helper.
- **Receipt e2e fail-fast.** `assertReceiptStorageConfigured` (same rule as the API's `hasPrivateStorage`) runs first in the `pay` fixture and throws a clear setup error; unit-tested. Spec/world split: bank-lock helpers and photo helpers moved to their own support files (spec 199 lines, world 111). Gate guidance: use `STORAGE_DRIVER=local`.
- **Upload timeout.** Storage phase (stream into storage + read-back sniff) has a 3.5 s budget (client gives up at 5 s). Over budget: 503 `SERVICE_UNAVAILABLE` (new localized copy), no `receiptKey` written, the late object is deleted as soon as the slow write settles; the sweep is the safety net. Spec: `public-account-registration-receipt-slow-storage.e2e-spec.ts`.
- **Private imports.** Rehearsal passed on local storage (`moveObjects`: copy, size+SHA-256 verify, privacy hook, remove source only after verification, resumable, rollback by swapping stores). Routing change shipped **opt-in**: `S3_IMPORTS_PRIVATE=true` keeps `private/imports/` in `S3_INCOMING_BUCKET` (boot fails if the private bucket is missing or equals `S3_BUCKET`). Default stays off so deploying the code moves nothing. Runbook: `docs/deployment-guide.md` ("Chuyển file import sang bucket riêng"); tool `scripts/move-private-imports.mjs` (dry-run default, `--apply`, `--remove-source`, `--rollback`). The key is unchanged, so no DB pointer rewrite is needed; the flag is the pointer.

Retention: shipped switched off (phase 07.4 of plan 261204-1108); owner decides days and turns on (see docs/deployment-env-reference.md). Scope accepted for the first release: free registrations (feeVnd = 0) and NEW_PROFILE claims only. Fee registrations are skipped on purpose, because receipt retention clears the receipt columns 30 days after the event and a bank transfer without upload leaves no trace, so a missing receipt does not prove no money moved. OPEN OWNER QUESTION: what to do with stale PENDING fee registrations, which keep the typed partner gender and birth date until decided. Original deferral note:

Deferred (explicit gate, not implemented): retention purge of never-decided `PENDING` registrations and erasure of `NEW_PROFILE` partner/claimant birth date and gender. The owner has not chosen a duration or a time origin (creation date, event end, other). No job, no migration, no tests until recorded.

Not verified: S3 move against a real bucket (staging rehearsal first); client receipt e2e not run locally (needs the full dev stack and ports shared with other agents).

## PM sync — 2026-12-09

Safe storage changes landed on main and phase 07 of plan 261204 shipped bounded purge OFF for free registrations/NEW_PROFILE claims; retention days are adjustable per phase 08. The older “no job/no tests” paragraph is a pre-07 snapshot, superseded by phase 07. Paid pending rows and a real private-bucket move/staging rehearsal remain open.
