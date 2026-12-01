# Docs report: W4 groups K and L (P23a–P23d)

Date: 2026-12-01 · Code checked: `main` at `682ba19` · Hand-off: `reports/docs-handoff-261201-w4.md`
Nothing committed. Nothing outside `docs/**` changed (the report file here is the only exception, as requested). No tests run.

## Files changed (line counts)

| File | Before | After | Change |
|---|---|---|---|
| `docs/registration-payments.md` | — | 332 | New. Payment feature doc, linked from `online-registration.md`, `auth-and-rbac.md`, `architecture-data-and-media.md`, `deployment-guide.md`, `development-roadmap.md` |
| `docs/online-registration.md` | 302 | 316 | Overview, "Ngoài phạm vi", data model rows, rule 3 (fee pairs pay once), statuses, approve gate, visitor and admin route tables, error-code pointer, expiry lock note, notices pointer, known limit #8, Liên quan |
| `docs/auth-and-rbac.md` | 548 | 567 | Route table (PUT receipt), controller list, `account-write` bucket, audit actions, new "Quyền thanh toán đăng ký (W4)" section, three `payment.bank.*` settings rows, out-of-scope row, Liên quan |
| `docs/architecture-data-and-media.md` | 193 | 214 | Migration list (items 23–25 are the three 2026-11-29 migrations, 26 is check-ins, 27 is the W4 migration), schema file list, `payments` settings group, storage table, new "Biên lai thanh toán (W4)" section |
| `docs/code-standards.md` | 674 | 678 | Database section: the 8 new CHECKs and 2 indexes |
| `docs/deployment-guide.md` | 758 | 775 | `S3_INCOMING_BUCKET` row, receipt prefix and lifecycle note under "Bucket công khai", "Migration W4 (2026-12-01)" subsection (rollback pointer, deploy order, owner checklist pointer, 1 MiB proxy note) |
| `docs/development-roadmap.md` | 168 | 169 | W4 status blockquote at top; public-account status row "Thanh toán đăng ký" updated. The 2026-11-25 "Khoảng trống" snapshot row is left as history |
| `docs/project-changelog.md` | 459 | 481 | New top entry for W4 groups K and L (Thêm, Đổi, Breaking và lưu ý, Kiểm chứng) |

All files under 800 lines. `deployment-guide.md` is at 775, so the payment ops notes went to `registration-payments.md` as the hand-off allowed.

## Corrections to the hand-off (checked against code)

1. **Confirm repeat.** Hand-off: "a repeat on a decided paid row gets 409". Code: a repeat on a PENDING paid row returns 200 with no second audit. 409 `REGISTRATION_NOT_PENDING` only when the row is APPROVED, REJECTED or CANCELLED. Doc follows the code.
2. **"Waived fee".** No waiver path or state exists. A waiver is BTC pressing confirm; audit records who and when. Doc says so.
3. **"Refund is derived, not stored as a flag".** `refundedAt`/`refundedById` are stored columns. Only the `REFUNDED` state is derived from them. Doc says so.
4. **Duplicate pending on fee sub-events.** Hand-off says free sub-events accept and flag; fee sub-events block. Code: on both, a PENDING row of another registrant that names a requested player is accepted and flagged `DUPLICATE_PENDING`. Fee sub-events additionally block (409 `REGISTRATION_EXISTS`) when that row is the caller's own (caller is registrant, or the row names a player the caller owns). Doc follows the code.
5. **Fail closed wording.** Hand-off: "driver not `local`, or same name as `S3_BUCKET`". Code (`hasPrivateStorage`): driver `local` is always allowed; driver `s3` is refused when `S3_INCOMING_BUCKET` is unset or equal to `S3_BUCKET`. Doc follows the code.
6. **Commit mapping.** Hand-off lists `f035df1, 268cd8e, 255acec, 252953d` for P23a–P23d in that order. `git log` and plan.md give P23a `f035df1`, P23b `252953d`, P23c `255acec`, P23d `268cd8e`. Doc uses the latter.
7. **Rollback SQL.** Used the SQL in `reports/fullstack-developer-261201-p23a-payment-foundation.md`, which drops constraints and indexes explicitly before the columns and type.
8. **Expiry lock.** Hand-off says the sweep "takes only the Registration row lock". Code: the sweep's transaction also inserts SYSTEM audit rows (no lock on other tables). Doc says "only UPDATE on Registration; audit insert in the same transaction; no lock on SubEvent or Player".

## Hand-off items not verified

| Item | Reason | How the doc handles it |
|---|---|---|
| Scan the QR with 3 bank apps before fees go live | Needs real bank apps and the owner. No code can prove it | Written as an owner checklist item; known limit #6 |
| Check the 12 BIN values against the current NAPAS list | Code cites an SBV list dated 2023-12-31. No live NAPAS list was fetched in this pass | Owner checklist item; known limit #7 |
| Bucket lifecycle rules limited to `incoming/` | No lifecycle config in the repo; a bucket-side setting | Written as a deployment rule, not as a repo fact |
| Front proxy body limit allows 1 MiB | Repo has no proxy config for `/api/v1/public/`. `docker/admin-nginx.conf` does not route that path. Real proxy is Traefik in Dokploy, not in the repo | Written as a requirement; marked "not checked on staging" |
| Client sends receipt with `Content-Length` | Client upload path is P24a, not on main | Marked unverified in the payment doc |
| Migration "briefly locks Event, Registration and SubEvent" | Taken from the hand-off and the P23a report; not measured on a database | Written as "khóa ngắn", with the ops advice to run outside match hours |
| Sweep vs merge deadlock resolves via `40P01` (review M5) | Code paths are consistent: merge locks Registration rows in ascending id, the sweep's `UPDATE` is unordered, and `40P01` maps to 409 `CONCURRENT_UPDATE_RETRY` in the API. Not reproduced by a test | Documented as a reviewer finding, not as tested behaviour |
| Ambiguous commit is "theoretical" (known limit) | Reasoning only; no code path or test checked | Listed in known limit #3 as documented-only |
| Rollback SQL works | Not executed. Only checked against PostgreSQL DROP semantics and the P23a report (which says the migration was applied to `_test`) | Known limit #9 wording in the doc; "chưa chạy trên DB thật" |
| `prisma migrate resolve --rolled-back …` step | Prisma CLI command recalled, not run | Stated as a step to run after the SQL |
| Receipt upload returns 429 | Assumed from the `account-write` limiter, not exercised | Listed in the route table |

## Not done, and why

- **`docs/codebase-summary.md` and the repomix compaction** (generic docs-manager step). Skipped: repomix writes `./repomix-output.xml` at the repo root, which breaks "change nothing outside docs/**". Summary is not part of the W4 K/L scope. Needs a lead decision.
- **Pre-existing broken links** (not introduced here). `deployment-guide.md`, `development-roadmap.md` and `project-changelog.md` link to `../plans/261125-0951-figma-ui-redesign-admin-client/reports/tester-261125-client-figma-regression.md`, which is not in the repo. The same link exists at HEAD. Left alone.
- **`validate-docs.cjs` did not finish.** Run on the full `docs/` (twice) and on a copy of the eight changed docs, it ran past 100 s with no output (user CPU about 0.06 s, so it was blocked on a child process). Exit 124 on the copy. Its checks were replaced by the local link and anchor resolver described below. A node process from the first run may still be alive; I could not tell whether it belongs to the background integration test run, so it was not killed.

## Link check

Every new link and anchor in the eight changed docs was checked with a local resolver (file exists; heading slug exists). Only the pre-existing broken link above and a false positive from a code sample in `code-standards.md` were reported.

## Unresolved questions

1. Who decides whether `codebase-summary.md` and repomix run for this docs pass?
2. Is the 2026-11-25 "Khoảng trống" snapshot row in `development-roadmap.md` to be refreshed, or kept as history?
3. Should the rollback SQL be rehearsed on `_test` before W4 deploy?
