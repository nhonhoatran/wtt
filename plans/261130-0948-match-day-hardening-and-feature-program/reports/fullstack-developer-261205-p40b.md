# Phase 40b report: content and audit list query services

Branch `w8/p40b` (worktree `F:/wtt-wt/p40b`). Commits: `cecf3e8` refactor (query services), `8602f45` fix (repeatable-read snapshot, tie-order tests). Not pushed.

## Delivered
- `content/content-query.service.ts`: 5 admin lists + 5 gets, moved with the same where builders, sorts, include/select and response shape. `prismaListQuery` not used (its `AND` wrapper and `ListSpec` cannot reproduce the article `eventId` relation filter, the sponsor sort or the fixed contact order). `id: 'asc'` appended as last sort key where missing. Contact `newCount` now runs in the same transaction.
- `audit-logs/audit-log-query.service.ts`: `buildWhere`, list transaction, actor names; `INVALID_QUERY` 400 unchanged; `id` tiebreak added.
- `public-content/public-content.query.ts`: article/video lists + slug reads (article, video, static page). Settings reads stay in the controller.
- Controllers delegate only; routes, decorators, permissions unchanged. Admin content and audit controllers no longer inject `PrismaService`; the public controller still does for home/event content/footer/sponsors/contact (out of scope).

## Review fixes (8602f45)
- H1: an array `$transaction` runs at READ COMMITTED, so page and count used different snapshots. All 8 list transactions (incl. contact `newCount`) now pass `{ isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead }`. Unit tests assert the option (4 assertions across 3 files).
- Real-Postgres test "reads page and count from one snapshot...": a proxy inserts a `pg_sleep(1)` between page and count inside the same transaction; a second client commits a matching static page during the gap. Asserts `total` equals the page rows and the late row is absent. Red without the option: `expected 5 to be 4`. Green with it.
- M1: tied rows in the e2e fixtures are now inserted in descending id order (`rev(...)`), so physical order differs from expected id order. With `{id:'asc'}` removed from the content service, 5 e2e tests fail (articles, videos, sponsors, static pages, contacts); restored, all pass. Audit tie order is covered by the audit unit test (`orderBy` has the id key); it was not part of the removal experiment.
- M2: this report.

## Validation (p34b `_test` DB, Redis 14)
- `turbo run lint typecheck --filter @kamito/api`: 6/6 tasks pass.
- Unit + e2e: 20 files, 116 tests pass (new unit tests, existing content/audit-logs/public-content unit tests, new snapshot e2e 9 tests, and articles, cms-resources, content-committed-tails, public-site, publishing, user-changes-audit, audit-service, permission-coverage).
- Error-level log lines in output come from content-committed-tails tests that fail on purpose.

## Notes and deviations
- `prismaListQuery` untouched (same READ COMMITTED gap; for 40e, with the code-standards "findMany + count trong một transaction" wording).
- Batch transactions now get Prisma defaults (maxWait 2 s, timeout 5 s); a list slower than 5 s fails with P2028 instead of returning slowly (reviewer L1; for the 40e note).
- Tie order is now `id` ascending even when the primary sort is descending; nullable `publishedAt` / repeated `footerOrder` ties list in UUID order (reviewer L3, accepted per spec).
- Slug reads in `PublicContentQuery` are `async` with `return await` to avoid TS2883 non-portable Prisma types.
- The snapshot test uses the real service with a proxied client, so it also exercises option pass-through.

## Open questions
- None.
