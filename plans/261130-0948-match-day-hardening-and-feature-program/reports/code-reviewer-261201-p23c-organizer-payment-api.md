# P23c code review: organizer payment API and fee settings

Worktree `F:\wtt-wt\p23c` (branch w4/p23c, base 66accb9). The work is uncommitted. Reviewed 2026-12-01.

## Scope
- New files:
  - `registration-payment.service.ts` (92 lines)
  - `admin-registration-payments.controller.ts` (42)
  - `registration-receipt-response.ts` (13)
  - `sub-event-fee-guard.ts` (18)
  - `test/admin-registration-payments.e2e-spec.ts` (213)
- 9 modified files (+83/−18).
- Checked against:
  - the phase file and Validation Session 3;
  - the P23a contract and CHECKs;
  - P23b's cancel and receipt-upload services, read in `F:\wtt-wt\p23b`;
  - P23d's expiry sweep and receipt retention, read in `F:\wtt-wt\p23d`.

## What I ran and what I only read
Ran against the `_test` DB. Each run first printed `DB target: localhost:5433/kamito_tt_w1p23c_test` and passed the `_test` guard. Redis was db 11.
- `pnpm --filter @kamito/api typecheck`: clean. `lint`: clean.
- `test/admin-registration-payments.e2e-spec.ts`: 9/9 pass.
- The phase's regression list, all 11 files run in sequence: 86/86 pass.
- A scratch e2e probe with 5 tests, kept in the scratchpad (no worktree edits). Fixtures were removed afterwards and I checked the DB was clean. It covered:
  - filter combinations;
  - deviation 4;
  - unconfirm racing approve, in both lock orders;
  - the sweep's compare-and-set committing before a confirm;
  - receipts on the S3 driver with no private bucket, and with a key outside the prefix;
  - the fee guard on create, bulk, an unchanged fee, a changed fee and a fee of 0;
  - the audit row of a fee change;
  - a fractional fee.

Read only:
- P23b's cancel and receipt services; P23d's sweep and retention;
- the storage drivers and `assertSafeKey`;
- the permission matrix, `docs/auth-and-rbac.md` and `docs/online-registration.md`;
- Nest 12.3.2 `StreamableFile`.

I did not run the F tests on HEAD. I reasoned that each one fails there.

## Overall assessment
The change is small and well placed:
- Locking follows the documented order.
- Idempotency and the CHECKs hold under real races.
- The receipt stream is hardened, and no key leaks.

There is one contract bug in the inbox filters and a few minor items. There are no Critical findings.

## Critical
None.

## Important

### I1. The `payment` filter replaces `status` instead of ANDing with it
- **Where:** `registrations-query.service.ts:30-34` and `:47-53`.
- **Cause:** every `PAYMENT_WHERE` entry has its own `status`. The where is built by object spread, so that `status` overwrites `filter.status`.
- **Contract:** the spec's Key Insights and the P24b plan both say "the API simply ANDs filters".

Probe results, all in one event:

| Query | Returned | Expected with AND |
|---|---|---|
| `status=APPROVED&payment=AWAITING` | the PENDING awaiting row | `[]` |
| `status=CANCELLED&payment=REFUND_NEEDED` | the REJECTED row and the CANCELLED row | the cancelled row only |
| `status=PENDING&payment=REFUND_NEEDED` | both decided rows | `[]` |

**Failure scenario (P24b inbox):**
1. The organizer picks "Cần hoàn tiền" (refund needed).
2. They narrow the status to "Đã hủy" (cancelled) to refund the visitor-cancelled rows.
3. Rejected rows still appear.

Similarly, "Đã duyệt" (approved) with "Chờ chuyển khoản" (awaiting transfer) lists pending rows. In a money-tracking view, the filters on screen then contradict the rows.

**Fix:** AND the payment and code conditions.
```ts
const where: Prisma.RegistrationWhereInput = {
  ...(filter.status && { status: filter.status }),
  ...(filter.subEventId && { subEventId: filter.subEventId }),
  ...(filter.eventId && { subEvent: { eventId: filter.eventId } }),
  AND: [filter.payment ? PAYMENT_WHERE[filter.payment] : {}, filter.code ? codeWhere(filter.code) : {}],
};
```
Add two e2e assertions:
- `status=CANCELLED&payment=REFUND_NEEDED` returns only the cancelled row;
- `status=APPROVED&payment=AWAITING` returns `[]`.

## Minor

### M1. Every storage error on the receipt read becomes a silent 404
- **Where:** `registration-payment.service.ts:79-83`.
- **Problem:** all of these become 404 `RECEIPT_NOT_FOUND` ("Chưa có ảnh chuyển khoản", no receipt image yet):
  - the S3 error "payment receipts need the private bucket";
  - an S3 outage;
  - a genuinely missing object.

  Nothing reaches the logs or error tracking.
- **Probe:** the GET returned 404 while the list row still showed `receipt: { uploadedAt }`. The client gets a clean error, so the requirement is met, but operations cannot see the failure.
- **Fix:**
  - Map only not-found errors (`ENOENT`, `NoSuchKey`, `NotFound`, HTTP 404) to `RECEIPT_NOT_FOUND`, and rethrow the rest. `HttpExceptionFilter` then answers a generic 500 `INTERNAL_ERROR`, logs it with `safeErrorSummary` and reports it.
  - At minimum, `logger.warn({ id, err: safeErrorSummary(error) })` before the 404.

### M2. A `code` longer than 40 characters gives 400, not an empty page
- **Where:** `registrations-query.service.ts:14`.
- **Spec:** "An invalid code returns an empty page (not 400)".
- **Probe:** a 47-character pasted statement line ("KMT… NGUYEN VAN A CHUYEN KHOAN…") returned 400 `INVALID_QUERY`.
- **Scenario:** the organizer pastes a bank-statement line into the code search and sees a request error instead of "no registration with this code".
- **Fix:** drop `.max(40)`. `parsePaginationQuery` already caps filter values at `maxQueryLength`, and `normalizePaymentCode` returns null for such input, which gives an empty page.

### M3. A fee-change audit row does not record the old fee
- **Where:** `sub-events.service.ts:130`.
- **Probe:**
  - `before`: `{format, matchFormatId, rankingListId, groupScoringRuleId}`;
  - `after`: `{entryFeeVnd: 130000, …}`.
- **Problem:** the history of a money setting cannot show what the fee was before.
- **Fix:** add `entryFeeVnd: locked.entryFeeVnd` to `before` on the same line. The file stays at 195 lines.

### M4. Bind the receipt key to its registration and allowlist the content type
- **Where:** `registration-payment.service.ts:78` and `registration-receipt-response.ts:6`.
- **Today:**
  - any key under `private/payment-receipts/` is served for any registration id;
  - `Content-Type` is whatever `receiptMime` holds (the `?? 'bin'` fallback expects unknown types).
- **Risk:** low. Both values are written by the server (P23b), and the driver's `assertSafeKey` blocks traversal, so this is defence in depth only.
- **Fix:** require the key to start with `` `${PAYMENT_RECEIPT_PREFIX}${id}/` `` and `PAYMENT_RECEIPT_TYPES.includes(mime)`; otherwise return 404.

### M5. Test gaps
My probe confirmed the behaviour below, but no test protects it:
- the filter combinations (I1);
- the guard on a single create, and on bulk without a bank account (`defaults.entryFeeVnd`);
- the unchanged-fee skip (deviation 8);
- `refundedBy` resolving to a name;
- the reject audit's `refundNeeded`.

Add the assertions to the existing tests.

### M6. A space was lost in an unrelated line
- **Where:** `route-tag-coverage.ts:24` now reads `const ACCOUNT_LINK ='links…'`.
- eslint does not flag it. Restore `= '`.

## Deviations, judged
1. `useTempUploadDir()`: OK; the phase file names it.
2. Error envelope `{ error: { code, message, fields } }`: OK; it is the global filter's shape.
3. Local `z.infer`: OK; packages are frozen.
4. A repeat confirm on a decided paid row returns 409. **Accept.**
   - Probe: an APPROVED paid row and a REJECTED paid row both return 409 `REGISTRATION_NOT_PENDING`, with no audit.
   - Double clicks on the same state still get `alreadyConfirmed`. A 409 only follows a decision made in between, and it is accurate.
   - Document this in the docs pass (`online-registration.md`).
5. Unconfirm on an unpaid pending row returns 200 with no audit. This is the spec's own text, not a deviation.
6. Refund on a free row returns 409 `REFUND_NOT_NEEDED`. This follows the spec ("unless paid and REJECTED/CANCELLED").
7. Unknown id gives `REGISTRATION_NOT_FOUND`; a known id with no receipt gives `RECEIPT_NOT_FOUND`. **Accept.** The route is admin-only and the split is more precise; P24b's `<img onError>` does not depend on the code.
8. Unchanged-fee skip: **accept; it is the right call**, because the admin form re-sends the fee on every PATCH.
   - Probe: unchanged fee plus another field → 200; changed fee → 422; fee set to 0 → 200.
   - It still needs a test (M5).

## Results by focus area

### 1. Authorization: OK
- All four routes use `tournaments.update`, which is ADMIN only (`permissions.ts` `PERMISSION_MATRIX`). Approve, reject and the list use the same permission, matching `docs/auth-and-rbac.md:507`.
- RESULTS_OPERATOR gets 403 on all four (e2e).
- The guards are global (Session → MustChangePassword → Permission). POSTs also go through the Origin (CSRF) middleware.
- The app has no per-event scoping: roles are global. An ADMIN acting on another event's registration is by design.
- W6 note: any role later given `tournaments.update` also gets the payment actions.

### 2. Concurrency: OK
- Payment actions take only the `Registration` row lock (step 5 of the lock order).
- The approve gate runs after approve's own row lock (`registration-approval.service.ts:38`).
- The default isolation is READ COMMITTED, so the read after the lock sees fresh data.
- Probes:
  - unconfirm queued behind approve: the row ends APPROVED and paid; unconfirm gets 409 `REGISTRATION_NOT_PENDING`;
  - approve queued behind unconfirm: the row ends PENDING and unpaid; approve gets 409 `PAYMENT_NOT_CONFIRMED`;
  - in both orders, an APPROVED row was always paid;
  - sweep compare-and-set committed first: confirm gets 409, with no audit row.
- P23b's cancel (row lock + compare-and-set) and P23d's sweep (an UPDATE that repeats its full predicate) serialize correctly with these actions.
- 3 concurrent confirms write 1 audit row (e2e).
- No deadlock is possible: each action holds a single row lock and takes nothing after it.

### 3. State machine and CHECKs: OK
- Writes always pair `paidAt`/`paidById` and `refundedAt`/`refundedById`.
- Under the lock, the code requires:
  - fee > 0 for confirm and unconfirm;
  - PENDING for confirm and unconfirm;
  - paid and REJECTED/CANCELLED for refund.
- So none of these CHECKs can fail: `payment_shape`, `paid_by`, `refund`, `cancel_reason`.
- The DTO bounds equal the SubEvent and Event CHECKs. A fractional fee returns 422.

### 4. Receipt stream: OK
- The e2e checks all six headers exactly. `StreamableFile` sets `Content-Length` from the Buffer.
- The key never appears in any JSON: list, action responses or audits.
- `assertSafeKey` and the prefix check both apply. A key outside the prefix returns 404 (probe).
- S3 without a private bucket returns a clean 404 (probe). See M1 and M4.

### 5. Inbox query: OK except I1 and M2
- Code normalization works: `' kmt…'` and the 6-character suffix both match; `'0O1'` gives an empty page.
- Ordering:
  - AWAITING sorts by `paymentDueAt, id`;
  - the default sorts by `createdAt, id`;
  - both are stable.
- One `user.findMany` per page. The number of queries per page is fixed (no per-row queries).
- All queries are parameterized by Prisma, so there is no SQL injection path.

### 6. Fee and deadline: OK
- The DTO bounds are correct. The guard works on create, bulk and update.
- The fee is not a rule field. `omitRuleFields` keeps it, so it stays editable after a draft or published draw.
- No cache work is needed:
  - the fee and deadline are read live by the uncached account route `registration-context.service.ts`;
  - no public page shows them;
  - sub-event and event PATCH already enqueue their existing tags;
  - the 3 new POST routes are `none`, and `cache-tags-coverage` passes.

### 7. Tests
- The 9 F tests are meaningful. Each fails on HEAD because:
  - the new routes return 404;
  - approve succeeds for an unpaid fee registration;
  - the unknown filter key returns 400;
  - unknown body keys are stripped, so the requests return 200.
- Gaps: see M5.

### 8. Standards
- Sizes are within limits (`sub-events.service.ts` 195 lines, the payment service 92). The 213-line e2e spec matches repo practice for spec files.
- Error codes match `OnlineRegistrationAdminErrorCode`. `PAYMENT_ACCOUNT_MISSING` is a sub-event field error; the shared contract lists no sub-event codes, so leaving it out is consistent.
- Audit rows hold the fee, payment code, timestamps, status and the admin note. They hold no PII and no keys.

## Scout findings outside the diff (not blocking)
- **S1.** Unconfirming an overdue row that has no receipt makes it eligible for the sweep at once. The next P23d run auto-cancels it and mails the registrant. That is correct by the rules, but P24b's "Hủy xác nhận" (undo confirm) dialog should warn when `dueAt` has passed.
- **S2.** A mistaken confirm followed by a visitor cancel or a reject leaves the row in REFUND_NEEDED. The only way to clear it is to record a refund that never happened, because unconfirm works only on PENDING rows, as the spec says.
- **S3.** An APPROVED paid row shows the state PAID, but `payment=PAID` lists only PENDING rows, as the spec defines it. Either:
  - P24b labels that option as "paid, awaiting approval"; or
  - after I1, the PAID filter drops its own `status` and relies on AND.
- **S4.** Pre-existing: once an event is unpublished, a sub-event with pending (possibly paid) registrations and no entries can be deleted (`sub-events.service.ts:142-155`). The registrations are cascade-deleted together with their payment record and receipt. A later W4 phase should refuse the delete when registrations exist.
- **S5.** For P24b: antd `InputNumber` sends `null` when cleared, and the API rejects `null` for `entryFeeVnd` and `paymentDeadlineHours`. The form must map `null` to 0 or omit the field.

## Recommended actions
1. Fix I1 and add its two e2e assertions. This is required before the commit.
2. M2 and M6: one-line fixes.
3. M1 and M3: small and cheap.
4. M4 and M5: defence in depth and regression protection.

## Unresolved questions
1. S2: should unconfirm also work on REJECTED/CANCELLED paid rows that have no `refundedAt`, so a mistaken confirm can be undone? The CHECKs allow it. This needs a product answer.
2. S3: what should the PAID filter mean?
3. Waived fees (free entries): today the only way to approve a fee registration without payment is to confirm a payment that never happened. This is outside P23c; raise it with the user.

**Status:** DONE
**Summary:** P23c is correct on authorization, locking, idempotency, CHECK safety and receipt hardening. Typecheck and lint are clean, the e2e runs pass (9/9 and 86/86), and the race probes pass. One Important filter bug (payment overrides status instead of ANDing) and six Minor items remain.
**Verdict:** approve-with-fixes (fix I1 with a test before the commit; M1–M6 are recommended and cheap).
