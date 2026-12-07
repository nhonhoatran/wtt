# Phase 03b report: annual membership and membership-fee QR

Branch `v3/03b` (from v3/03a b3eefea). Migration `20261207130100_add_memberships` (additive). Phase file status set to "done on v3/03b <sha>, awaiting review".

## What was built
- **Schema/migration:** enum `MembershipStatus`, table `Membership` (unique `(playerId, year)`, `@@index([year,status])`, FK `Restrict`), 5 hand-added CHECKs, rollback SQL as comment block. Rehearsed on `_test` with `scripts/rehearse-v3b-rollback.mjs`: seeded PAID, WAIVED and PENDING rows plus an AppSetting row, 4 CHECK rejections proven (PAID without paidAt, WAIVED without note, year 1999, duplicate player-year), rollback in one transaction verified and rolled back; then rollback APPLIED for real (`--apply`), `prisma migrate deploy` re-applied, `prisma migrate diff` = "No difference detected".
- **Shared:** `membership.ts` (statuses, year helpers, `normalizeMembershipCode`, stored-code and in-text finders), `membership-settings.ts` (`membership.feeVnd`), `membership-contract.ts` (admin bodies, row type), `PublicMembershipView`, routes and error code `PAYMENT_NOT_REQUIRED`, setting group `membership` "Hội viên" (placed before `payments` so `payments` stays last), `payment.memoPrefix` (`^[A-Z0-9]{2,6}$`, upper-cased on save, default `KMT`), `normalizePaymentCode(input, prefix)`, `normalizeStoredPaymentCode`, `paymentCodeInText`.
- **API admin** (`modules/memberships`): `GET /admin/memberships` (`?year=` or `filter[year]`, `filter[status]` PAID|WAIVED|PENDING|NONE, `q`, `filter[code]`), `POST paid|waive|undo|bulk`. Every write locks the Player row(s) FOR UPDATE (same first lock as merge and the visitor code request), is idempotent (same status = 200, no audit), audits `membership.paid|waive|undo` (bulk: one `recordMany`), 409 `PLAYER_MERGED`, 404 `PLAYER_NOT_FOUND`. Bulk is one transaction (all-or-nothing), duplicates counted once.
- **API visitor** (`public-account/memberships`): `GET /public/account/memberships` and `POST .../:playerId/payment-code` (account-write limiter, no-store, ownership by APPROVED claim else 404, fee 0 or decided row 409 `PAYMENT_NOT_REQUIRED`, no bank 409 `PAYMENT_UNAVAILABLE`, code issued once under Player share lock, unique race retried once, audit `membership.code.create` as PUBLIC_USER). QR is built server-side from `buildVietQrPayload` (reuse, no new provider); bank context reused from `RegistrationPaymentContextService`.
- **Prefix switch:** registration submit reads `payment.memoPrefix` once per request; admin registrations list returns `paymentCodePrefix`; code search matches the full stored code, so old `KMT...` codes are still found after a prefix change.
- **Merge:** memberships follow the source to the target; preview lists `membershipYears`; conflict `MEMBERSHIP_CONFLICT` "Hai hồ sơ cùng có hội viên năm {year}; xử lý trước khi gộp" returned as `409 MERGE_CONFLICT` with `issues[0].code` (same shape as 03a's IDENTITY_CONFLICT).
- **Admin UI:** `/memberships` (year select, status filter, name/code search, bank-line code search, table with status tags, row actions with confirm, waive modal with required reason, bulk bar with row selection), menu "Hội viên", 4 audit labels, merge modal shows membership years. UI checklist: `ui-consistency-checklist-p03b.md` (done by hand, the skill is not callable here).
- **Client:** `/account` section "Hội viên" after "VĐV của tôi" (pill, amount, "Lấy mã chuyển khoản", bank card + QR + copyable code, reusing `TransferDetails`/`PaymentQr`), section-only error, vi/en `account.membership.*`.

## Options picked / deviations (and why)
- **Permission:** `tournaments.update` (the registration-payment confirm permission, per lead decision) instead of the spec text `players.update`; both are ADMIN-only today. Even the list needs it (shows who paid and bank codes).
- **Spec CHECK bug fixed:** `length(trim("note")) >= 3` lets a NULL note through (NULL is not false). The migration uses `coalesce(length(trim("note")),0) >= 3`. Found by the rehearsal.
- **`normalizePaymentCode(input, prefix)` stays strict.** The spec said it should also accept any stored-shape full code, but the existing test "rejects XYZ7F3K9Q (wrong prefix)" must stay unchanged. The stored-shape rule is a separate `normalizeStoredPaymentCode`, used only by the admin search.
- **No `membership-dtos.ts`:** bodies live in shared `membership-contract.ts` (admin UI and API share them). Added `membership-view.ts` and `membership-merge.ts` in the module (size split).
- **Merge rule refined:** the spec's "same year on both = 409" would be unresolvable (undo leaves a PENDING row, rows cannot be deleted). Now only two decided (PAID/WAIVED) rows conflict; "Hoàn tác" on one of them clears it. A decided row beats a PENDING one (the PENDING row and its code are dropped, listed in the audit `memberships.dropped`); two PENDING keep the target's.
- **Admin `paidAt`:** API accepts `YYYY-MM-DD` (noon, Vietnam time, refused when more than a day ahead); the UI always sends "now" (no date picker, YAGNI).
- **Amount snapshot:** row created by admin snapshots current `membership.feeVnd`; a PENDING row without a code follows the current fee; once a code exists the amount is fixed (the QR encodes it).
- **Existing tests edited (expectation changed because the spec adds a payments setting):** `payment-settings.test.ts` and `registration-payment-foundation.e2e-spec.ts` now expect 4 payments keys (`payment.memoPrefix`). All other registration payment tests untouched and green.
- Two owners of one player are impossible (unique approved claim index), so the "two owners race" test became a concurrent double request by one owner.
- Tests-red-on-HEAD: new specs import modules absent on HEAD, so they cannot run there by construction (same as 03a).

## Security / data
- Admin routes `tournaments.update` only (RESULTS_OPERATOR 403, no session 401 tested). Visitor routes session-scoped, no-store, account-write limiter, ownership by APPROVED claim, not-owned and merged/inactive look the same (404). Bank data from settings only; QR drawn server-side.
- No PII in visitor view (brief name/club only). Audit never carries note-less personal data; audit actor of a code request is PUBLIC_USER.
- Route-tag coverage: 4 `none(...)` rules for the admin POSTs (cache-tags-coverage green).

## Tests
- shared: `membership.test.ts` (year from DATE, tz year at 31/12 23:30 UTC+7, code normalize incl. wrong length, prefix, bodies), prefix cases; all 399+ shared tests pass.
- api unit: `membership-view.test.ts`, `memberships.service.test.ts` (paidAtOf, merge plan).
- api e2e (real Postgres): `memberships` (list NONE/PENDING/PAID/WAIVED + filters, paid idempotent and concurrent, waive 422 without note, undo, bulk + cap + all-or-nothing, 403/401), `public-account-memberships` (owned only, one code under concurrency, QR has amount and code, fee 0 no transfer, bank missing, other's player 404, PAID/WAIVED hide transfer, no-store), `memberships-prefix-and-merge` (prefix VTTF gives `VTTF...` and `VTTFHV...`, old KMT code still found, pasted bank line found, merge conflict 409, move, drop).
- Unchanged and green: `registration-payment.test.ts`, `registration-payment-code.test.ts`, `admin-registration-payments*.e2e-spec.ts`, `public-account-registration-payments.e2e-spec.ts`, `player-merge`, `cache-tags-coverage`.

## Gate
`pnpm turbo run lint typecheck test --filter '...[main]' --continue` with the p36a env (`_test` DB): lint and typecheck green for all packages. Tests: shared, worker (24 files), client (76 files, 433 tests), admin green; API 274 files passed. Red items and why:
- API `session-lifecycle` "never leaves zero active admins when two admins demote each other at once": the known pre-existing red on clean main, not touched.
- `permission-coverage` expected 10 public/account handlers, now 12 (the two new membership routes, both behind SsrInternalGuard + PublicSessionGuard): expectation updated, rerun green.
- competition-engine 2 timing tests (`group-place-unit-exchange` 300 ms, `group-placement-properties` 1000 ms): flaky under the parallel load (1008 ms vs 1000 ms), engine untouched by this phase; both pass alone (14 tests).

## Browser specs affected (NOT run; lead runs)
- Admin: `registration-payment-settings.browser.mjs` (payments group gains a field), `registration-payment-inbox.browser.mjs`, `registration-payment-lookup.browser.mjs` (code search now reads the prefix from the list response), player merge modal specs (`player-consent`, `player-in-event-console` only if they open the merge modal), menu/sider specs.
- Client: `public-account.spec.ts`, `registration-payment.spec.ts`, `accessibility.spec.ts` (account page gets a section only when the visitor owns a player and a fee is set or a row exists).
- No new browser spec was requested by the spec.

## Docs note for docs-manager
- `registration-payments.md`: setting `payment.memoPrefix` (default KMT, `^[A-Z0-9]{2,6}$`), old codes keep their stored prefix and are found by full-code search; admin list returns `paymentCodePrefix`.
- New section "Hội viên hằng năm": table `Membership` (per player-year, PENDING|PAID|WAIVED, no webhook, manual confirm), code shape `{prefix}HV{6}` (11 chars vs registration 9), settings `membership.feeVnd` (0 = visitors get no QR, admin marking still works), admin routes and permission (`tournaments.update`), visitor routes, merge rule, audit actions `membership.paid|waive|undo|code.create`, rollback block.
- `auth-and-rbac.md`: the four admin routes and the audit actions; `online-registration.md`: `/account` section "Hội viên".
- Runbook: before the first collection set bank account, `membership.feeVnd`, decide `payment.memoPrefix` (KMT or VTTF), scan-test one QR with the receiving bank app.
- Changelog: feature entry (annual membership and membership QR); migration `20261207130100_add_memberships`.

## Unresolved questions
- None blocking. Q1 treasurer role: none (lead decision). Q2 prefix: default KMT, ops switches before first collection. Q3 single flat fee.
- Follow-ups: Excel export of a year's members, bank-statement bulk matching, a date picker for "ngày đóng".
