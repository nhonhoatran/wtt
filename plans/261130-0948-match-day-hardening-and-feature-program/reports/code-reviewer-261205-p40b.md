# Code review: phase 40b (content and audit list query services)

Branch `w8/p40b`, commit cecf3e8, worktree `F:/wtt-wt/p40b`. Read-only review.

## Scope
- Files: `content/{content-query.service.ts, admin-content.controller.ts, content.module.ts}`, `audit-logs/{audit-log-query.service.ts, admin-audit-logs.controller.ts, audit-logs.module.ts}`, `public-content/{public-content.query.ts, public-content.controller.ts, public-content.module.ts}`, 3 unit tests, 1 e2e. +463/-91.
- Checks run: api `tsc --noEmit` clean, eslint on touched dirs clean, 3 unit files 10/10, phase e2e set (9 files) 60/60 on the p34b `_test` DB.
- Live probe (scratch, `_test` DB, rows removed afterwards): array `$transaction([findMany, pg_sleep(1), count, SHOW isolation])` with a concurrent insert from a second client.

## Overall
The move is faithful. Line by line, filters, `q` fields, sort whitelists (still in the controller rules), default sorts, include/select, response shape and key order (`newCount` last), permissions, the `INVALID_QUERY` 400 and the P2025→404 path through `ContentErrorsInterceptor` all match main. The public `published()` predicate and the article `publicScope` event filter are unchanged, so drafts do not leak. The public controller still injects Prisma for home, event content, footer, sponsors and contact. The main problem is the phase's headline claim: page and count are NOT read from the same snapshot.

## Critical
None.

## High
**H1. The array `$transaction` runs at READ COMMITTED, so page and count still use different snapshots.** Files: `content-query.service.ts:374,383,393,402,412`, `audit-log-query.service.ts:152`, `public-content.query.ts:588,597`.
- Prisma 7.10 with the client engine starts a batch transaction using `config.transactionOptions.isolationLevel`, which is unset (`packages/db/src/prisma-client-factory.ts` sets no `transactionOptions`). Postgres then uses its default, READ COMMITTED, where each statement takes a new snapshot.
- Probe result. Default: `{"pageRows":0,"total":1,"iso":"read committed"}`, so the page saw 0 rows and the count saw 1 because an insert committed between the two statements. With `{ isolationLevel: 'RepeatableRead' }`: `{"pageRows":1,"total":1,"iso":"repeatable read"}`, so the count ignored the concurrent insert.
- Failure scenario: a contact form post or audit write commits while an admin's list runs. `total` (and the contact `newCount`) can then disagree with `data`, which is exactly what the commit title ("same-snapshot count") and the spec's "count that matches the page" say cannot happen. The window is now smaller (one connection, statements in sequence), but it is still there.
- Fix (one line per call): `this.prisma.$transaction([...], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead })`. A read-only RR transaction never raises 40001, and it works with PgBouncer in transaction mode. `prismaListQuery` (`common/crud/prisma-list-query.ts:59`) has the same gap and is off limits here. Note it for 40e, together with the code-standards row "findMany + count trong một transaction để total khớp đúng trang", which overstates the same thing.
- Tests: the unit tests assert `$transaction` was called with `['FIND','COUNT']`, which passes either way. Add an assertion on the second argument (isolation level).

## Medium
**M1. The tie-order e2e cases do not pin the new `id` tiebreak. They also pass on main (the developer confirmed this).** `content-and-audit-list-snapshot.e2e-spec.ts:30-66`.
- Tied rows are inserted in ascending `uid(n)` order, so heap order equals id order. Postgres returns small sets of ties in input order, so main (no `id` key) produces the same ids.
- A regression that drops `{ id: 'asc' }` would stay green in e2e. Only the stub unit tests would catch it.
- Fix: insert tied rows in reverse id order (e.g. `uid(4)`, `uid(3)`, then `uid(2)`). Spec step 1 expected these cases to differ on main; that was never checked.

**M2. The developer report is missing.** `reports/fullstack-developer-261205-p40b.md` does not exist in `F:/wtt` or the worktree, so I could not check the dev's claims or deviations against a record.

## Low
- **L1. Batch-transaction timeouts now apply to 5 admin and 2 public lists.** Prisma's defaults `maxWait` 2 s and `timeout` 5 s apply (runtime `requestBatch` → `transaction("start", {}, {maxWait, timeout, isolationLevel})`).
  - Before this change, these lists only had API `statementTimeoutMs` 15 s and `connectTimeoutMs` 2 s.
  - A list that takes 5–15 s (for example a deep OFFSET) now fails with P2028, which `db-error-map` maps to "DB busy", where before it returned slowly.
  - This matches the audit list on main and `prismaListQuery`, and is unlikely for these small tables. Mention it in the 40e note.
- **L2. Round trips.** The public article list now runs BEGIN, the page query, 2 include queries, the count and COMMIT one after another, where main ran 2 requests in parallel. Responses are cached in Redis through `publicGet`, so the cost is small.
- **L3. Visible tie order.** Sorting by nullable `publishedAt` (all drafts tie at NULL) or by `footerOrder` (mostly the same value) now lists ties in UUID order. That looks random to an admin, where before it was heap order (roughly creation order).
  - `id` stays `asc` even when the primary sort is `desc`, so ties do not reverse when the direction is flipped.
  - This is deterministic and consistent with `prismaListQuery`, as the spec accepts. If admins notice, use `[primary, {createdAt:'desc'}, {id:'asc'}]` as the tiebreak.
- **L4. Index support is fine.**
  - AuditLog has no `createdAt` index, so the unfiltered list was already a top-N sort and the extra key costs almost nothing.
  - With `actorId`, `(actorId, createdAt)` plus incremental sort covers it.
  - ContactMessage has `(createdAt)` and `(status, createdAt)`.

## Edge cases checked (no issue)
- Public `category` arrives as an array (`?category=a&category=b`): `includes` is false, so the filter is dropped, the same as main. An empty or array `event` is dropped, the same as main.
- `published()` is evaluated once per call, and slug reads keep `publishedAt <= now` (pages keep status-only), the same as main.
- The audit actor-name lookup stays outside the transaction, as the spec says. A deleted actor gives `actorName: null`, as before.
- `sortBy` cannot get `id` as the primary key because no whitelist contains it.
- Files are under 200 lines (public controller 183, admin controller 152).

## Positive
- Verbatim move with small helpers (`contains`, `contactSelect`, `pageArgs`). It does not force `prismaListQuery` where its `AND` shape would differ, which follows the spec's risk note.
- `newCount` moved into the same batch, so it uses one connection instead of a third request.
- The e2e covers every filter, every search field (contacts by email and organization), the 400 on `from` and `to`, actor names, the RESULTS_OPERATOR 403 on all 6 lists, and public event filtering with `eventSlugs`.

## Recommended actions
1. Add `{ isolationLevel: RepeatableRead }` to the 7 list transactions and assert it in the 3 unit tests (H1).
2. Reorder the tied fixture inserts so the e2e fails on main (M1).
3. Write the developer report (M2).
4. In 40e, note the RR gap in `prismaListQuery` and the code-standards row, plus the 5 s batch timeout (L1).

## Score: 7.5/10

## Unresolved questions
- Should the "same snapshot" guarantee be real (RR here, and later in `prismaListQuery`), or should the wording drop to "one transaction, one connection"? Making it real is my recommendation.
- Is the developer report missing, or was it written somewhere else?

**Status:** DONE_WITH_CONCERNS
**Summary:** Behaviour preservation is exact (filters, sorts, include/select, shapes, permissions, 400/403/404, public predicates), and typecheck, lint, unit tests and the 60 e2e tests are green. The same-snapshot claim is false: Prisma's array `$transaction` runs at READ COMMITTED (proven by probe), and the tie-order e2e does not catch a missing `id` tiebreak.
**Concerns:** H1 needs a one-line isolation fix per call plus unit assertions. M1 needs a fixture reorder. The developer report is missing.

## Re-check (fix commit 8602f45)

Reviewed only `git show 8602f45` (7 files, +53/-18). On the p34b `_test` env: api `tsc --noEmit` clean, and the snapshot e2e plus 3 unit files gave 4 files and 19/19 tests green.

- **H1 fixed.** `REPEATABLE_READ = { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead }` is passed to all 8 list transactions: 5 in `content-query.service.ts`, 1 in `audit-log-query.service.ts`, 2 in `public-content.query.ts`.
  - The `Prisma` value import from `@kamito/db` follows the same pattern as `users.service.ts:2`.
  - Each unit test now checks the options argument.
  - The new e2e does this: a Proxy wraps `$transaction`, puts `pg_sleep(1)` between page and count, a second client commits a page 400 ms in, and the test asserts `total === before`. Under READ COMMITTED the count would be `before + 1`, which matches my earlier probe. So the test is red without the option, as claimed.
  - The `not.toContain(late.id)` assertion passes either way because the page runs first. `total` is the assertion that catches the bug, and that is enough.
  - Small flake risk: RepeatableRead takes its snapshot at the first statement, not at BEGIN. If BEGIN plus the page query were delayed past 400 ms on a loaded machine, both reads would include the late row and the test would fail falsely. This is unlikely with `fileParallelism: false`. Not blocking.
- **M1 fixed.** `rev(...)` inserts every tied fixture in descending id order, so heap order is the opposite of the expected id order. The tie cases now depend on the `id` key.
- **M2 fixed.** `reports/fullstack-developer-261205-p40b.md` now exists.
- **Still open, not blocking:** L1–L4 as above.
  - The RepeatableRead gap in `prismaListQuery` and the code-standards row is left for 40e.
  - L1 remains: the batch transaction has a 5 s timeout, while the API statement timeout is 15 s. RepeatableRead does not change this.

**Updated score: 9/10. Nothing blocks merge.**

**Status:** DONE
**Summary:** Fix commit 8602f45 closes H1 (RepeatableRead on all 8 list transactions, unit assertions, and a real-Postgres snapshot e2e that fails without the option), M1 (tie fixtures inserted in reverse id order) and M2 (developer report). Typecheck is clean and the snapshot e2e and unit tests are 19/19 green. Mergeable; 40e should carry the `prismaListQuery` RepeatableRead note.
