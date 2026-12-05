# Phase 40b — Content and audit list query services (Group AG)

**Status: Done, merged into main (27edbef, 2026-12-05)** · **Schema migration: none** · **Effort ~1 d** · **Depends on:** main 6e69bd3. File-disjoint from 40a, 40c, 40d, 40e.

Cook: `/ck:cook --auto F:/wtt/plans/261130-0948-match-day-hardening-and-feature-program/phase-40b-content-and-audit-list-query-services.md`
Worktree `F:/wtt-wt/p40b`, branch `w8/p40b` from main.

## Context links
- Parent: [phase-40](phase-40-runtime-client-and-release-hygiene.md) req 7(b) and req 15 (the same item: backend audit F10).
- Audit: [backend audit](../reports/code-reviewer-261130-0924-backend-refactor-audit.md) F10 and the "List endpoints" row.
- Rules: [code-standards](../../docs/code-standards.md) "Danh sách: một đường duy nhất" (`prismaListQuery`, `$transaction([findMany, count])`).
- Helper: `apps/api/src/common/crud/prisma-list-query.ts:47-70`.

## Current behaviour (verified)
- `AdminContentController` injects `PrismaService` and runs 5 lists (articles, videos, sponsors, static pages, contact messages) with `Promise.all([findMany, count])` (`admin-content.controller.ts:38,71,96,125,150`): two pool connections, count not in the page's snapshot. 5 gets call Prisma directly (`:42-44,75,100,129,154`).
- `AdminAuditLogsController` already counts in one `$transaction` (`admin-audit-logs.controller.ts:43-52`) but reads Prisma from the controller, then loads actor names in a second query.
- `PublicContentController` lists articles (`:62-65`) and videos (`:125-128`) with `Promise.all([findMany, count])`.
- Admin list `orderBy` has no `id` tiebreak except sponsors; `prismaListQuery` always adds `{ id: 'asc' }`.

## Requirements (→ phase-40 numbers)
1. **(req 7b/15)** New `content/content-query.service.ts` (`ContentQueryService`): the 5 admin lists and 5 gets move here unchanged in filters, search fields, sort whitelists, default sorts, `include`/`select` and response shape `{ data, total, page, pageSize }`. List and count run in one `prisma.$transaction([...])`. Use `prismaListQuery` only where its `ListSpec` reproduces today's where/sort exactly; otherwise keep the existing where builder and call `$transaction` directly. No new filters.
2. **(req 7b/15)** Sort stability: append `{ id: 'asc' }` as the last `orderBy` key where it is missing. This only fixes the order of rows with equal sort values; the primary order is unchanged.
3. **(req 7b/15)** New `audit-logs/audit-log-query.service.ts` (`AuditLogQueryService`): `buildWhere`, the list transaction and the actor-name lookup move out of the controller. Filters (`actorId`, `entity`, `action` prefix, `from`, `to`), the `INVALID_QUERY` 400 and the shape stay identical.
4. **(req 7b/15)** Public articles and videos lists: same move into `public-content/public-content.query.ts` (`PublicContentQuery`) with `$transaction`; settings reads stay outside the transaction. Single-item reads (`articles/:slug`, `videos/:slug`, `pages/:slug`) move with them. Home, event content, footer, sponsors and contact routes stay in the controller (no list/count pair; out of F10 scope).
5. Controllers keep routes, decorators, permissions (`content.list/read`, `audit-logs.list`), interceptors and status codes; they only delegate.

## Decisions taken
- No switch: same responses; the only observable difference is a deterministic order among ties and a count that matches the page.
- Files stay under 200 lines: the admin controller drops to write routes plus delegation.

## Related code files
- **Modify:** `apps/api/src/modules/content/{admin-content.controller.ts,content.module.ts}` · `apps/api/src/modules/audit-logs/{admin-audit-logs.controller.ts,audit-logs.module.ts}` · `apps/api/src/modules/public-content/{public-content.controller.ts,public-content.module.ts}`.
- **Create:** `apps/api/src/modules/content/content-query.service.ts` · `apps/api/src/modules/audit-logs/audit-log-query.service.ts` · `apps/api/src/modules/public-content/public-content.query.ts` · `apps/api/test/content-and-audit-list-snapshot.e2e-spec.ts`.
- **Must not touch:** `content-writes.service.ts`, `sponsor-order*.ts`, `prisma-list-query.ts` (reuse as is), admin source (`audit-log-labels.ts` is VTTF 02a's), every file in 40a/40c–40e.
- **V2 overlap:** none.

## Implementation steps
1. Pin today's behaviour first: the new e2e records, per list, the response for a fixed fixture (filters, `q`, each sort field both directions, page 2) on main. Confirm it passes on main except the tie-order cases.
2. Create the three query services; move code verbatim, then switch `Promise.all` to `$transaction`.
3. Slim the controllers; register providers in the modules.
4. Checks, then tester and code-reviewer.

## Tests
**E2E** `content-and-audit-list-snapshot.e2e-spec.ts` (real Postgres, own fixture rows with a unique prefix, cleaned in `afterAll`):
- every admin content list: filter/search/sort/paging results equal the main-branch expectations; rows with equal `createdAt` come back in `id` order on every call;
- **snapshot:** a unit test per query service with a stub client proves list and count go to one `$transaction([...])` call and nothing goes to `Promise.all`;
- audit list: each filter, the `from`/`to` 400, actor names present;
- public articles/videos: same page and total as main for category/event filters;
- permissions unchanged: one RESULTS_OPERATOR 403 per admin list (covered by `permission-coverage` too).
**Regression:** `articles`, `cms-resources`, `content-committed-tails`, `public-site`, `publishing`, `user-changes-audit`, `audit-service`, `permission-coverage`.

## Checks
```bash
cd /f/wtt && : "${PHASE_TEST_ENV:?lead sets the per-phase test env file}" && set -a && . "$PHASE_TEST_ENV" && set +a
pnpm db:print-target; case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm turbo run lint typecheck --filter @kamito/api
pnpm --filter @kamito/api exec vitest run test/content-and-audit-list-snapshot.e2e-spec.ts test/articles.e2e-spec.ts test/cms-resources.e2e-spec.ts test/content-committed-tails.e2e-spec.ts test/public-site.e2e-spec.ts test/publishing.e2e-spec.ts test/user-changes-audit.e2e-spec.ts test/audit-service.e2e-spec.ts test/permission-coverage.e2e-spec.ts
```

## Success criteria
- No controller in `content`, `audit-logs`, `public-content` list paths injects `PrismaService` for list/get reads (grep).
- Every list counts in the same transaction as its page (test).
- Response bodies equal main for the fixture, except the documented tie order.

## Risks
| Risk | L×I | Mitigation |
|---|---|---|
| `prismaListQuery`'s `AND`/`contains` shape differs subtly (e.g. article `eventId` relation filter) | M×M | use it only where the spec reproduces today's where; otherwise `$transaction` with the existing builder |
| `$transaction([...])` on a busy pool waits for one connection | L×L | one connection instead of two; same statement timeout |
| Tie-order change surprises an admin | L×L | only rows with equal sort values; deterministic now |

## Security
- Permissions stay on the controller decorators; services take parsed queries only. Contact-message `select` (no internal fields) unchanged.

## Rollback
Revert the branch commit. No schema or setting.

## Next steps
- 40e adds a short note under "Danh sách: một đường duy nhất" in `code-standards.md`.

## Gate result (2026-12-05)
- Work: `w8/p40b` commits cecf3e8, 8602f45. Gated on `w8/p40-int` 0e39f45. Not merged into main.
- Review (`code-reviewer-261205-p40b.md`): 7.5/10 first pass, 9/10 after fixes. H1 fixed: `RepeatableRead` on all 8 list transactions, unit assertions, and a snapshot e2e that fails without the option. M1 fixed (tied fixtures inserted in reverse id order). M2 fixed (developer report written).
- Gate (`tester-261205-p40abd-regression-gate.md`): API full run 1521 pass; the 2 fails are the gate-DB login-limit pair (env), not this phase.
- Success criteria: content and audit list/get paths in the 3 services; no Prisma injection in the admin content and audit controllers; the public controller still injects Prisma for routes outside F10 scope (home, event content, footer, sponsors, contact). Every list counts in its page's transaction (snapshot e2e).
- Open, carried to 40e: batch transactions now carry Prisma's 5 s timeout (reviewer L1); `prismaListQuery` has the same READ COMMITTED gap and stays untouched.
