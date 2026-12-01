# Phase 23c — Organizer payment API: confirm, refund, approve gate, filters, fee and deadline settings (Group L)

<!-- Updated: Validation Session 3 (2026-12-01) - user: Q2 A - no reopen; late money after an auto-cancel = re-register or BTC adds the entry by hand -->

**Status: completed (255acec)** · **Schema migration: no** (columns from P23a)

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-23c-organizer-payment-api-and-fee-settings.md`
Blocked by: P23a (K). Parallel with: P23b, P23d. Owns the admin registration API, the sub-event/event DTOs and `route-tag-coverage.ts` in L.

## Related Code Files
- **Create:** `apps/api/src/modules/online-registration-admin/registrations/{registration-payment.service.ts, admin-registration-payments.controller.ts, registration-receipt-response.ts}`, `apps/api/src/modules/sub-events/sub-event-fee-guard.ts`, `apps/api/test/admin-registration-payments.e2e-spec.ts`
- **Modify:**
  - `online-registration-admin/registrations/{registration-approval.service.ts (paid gate), registration-rejection.service.ts (refundNeeded in the response), admin-registration-view.ts (replace the P23a placeholder), registrations-query.service.ts (filters, order, names), admin-registrations.module.ts}`;
  - `sub-events/{sub-event-dtos.ts, sub-events.service.ts (188 lines → ≤ 196)}`; `events/event-dtos.ts`;
  - `revalidation/route-tag-coverage.ts` (3 routes, `none`).
- **Delete:** none
- **Must not touch:** `packages/**` (frozen after K), `public-account/**` (P23b), `apps/worker/**` (P23d), admin/client apps, `docs/**`.

## Context Links
- Approve: `registration-approval.service.ts:20-73` (lock SubEvent → Player share → claims share → Registration, then `EntryCreationService.createInTx`); reject `registration-rejection.service.ts:20-34` (row lock only); list `registrations-query.service.ts:9-58` (`REGISTRATION_FILTER_KEYS` = eventId, subEventId, status; order createdAt); row `admin-registration-view.ts:23-38`; routes `admin-registrations.controller.ts:22-48` (`tournaments.update` = ADMIN only, `permissions.ts:38-46`).
- Sub-event writes: `sub-event-dtos.ts:23-29` (`formatDefaults` shared by create/update/bulk); create lists fields explicitly `sub-events.service.ts:44-56`, bulk `:83-88`; update spreads the body through `resolveRuleUpdate` (`sub-event-rules-lock.ts:32-49`, the fee is not a rule field so it stays editable after a draw).
- Event writes: `event-dtos.ts:43-62` `optionalFields` → `toEventFields` spreads `rest` (`event-write-data.ts:16-31`); detail uses `include` (all scalars).
- Write-route table: `route-tag-coverage.ts` (cache-tags-coverage e2e fails on a missing route).
- UI checklist W4 blocking 1–2: payment filter + code search keys, admin fee/deadline payload — delivered here.
- Contract from P23a (copied):
```ts
registrationPaymentState(row) / PAYMENT_FILTER_VALUES = ['AWAITING','PAID','REFUND_NEEDED'] / normalizePaymentCode(input): string | null
interface AdminRegistrationPayment { feeVnd; code; dueAt; state; paidAt; paidBy: string|null; receipt: { uploadedAt } | null; refundedAt; refundedBy: string|null }
AdminRegistrationRow += { payment: AdminRegistrationPayment | null; cancelReason: 'REGISTRANT'|'PAYMENT_EXPIRED'|null }
registrationPaymentActionBody = z.object({ note: decisionNoteSchema.optional() })
admin codes += PAYMENT_NOT_CONFIRMED | PAYMENT_NOT_REQUIRED | REFUND_NOT_NEEDED | RECEIPT_NOT_FOUND
ENTRY_FEE_MAX_VND = 50_000_000; PAYMENT_DEADLINE_HOURS = { min: 1, max: 336, default: 48 }
paymentSettings.*, bankAccountFrom(bin, no, name)
```
- Test helpers: `test/support/registration-payment-fixtures.ts` (P23a), `support/media-test-kit.ts` `useTempUploadDir()`.

## Overview
Priority P1. Effort M (~2 d). The organizer side of "pay first, approve after":
1. "Đã nhận tiền" (confirm), its undo while still pending, and "Đã hoàn tiền" for refund-needed rows — idempotent, row-locked, audited.
2. Approve refuses an unpaid fee registration (`PAYMENT_NOT_CONFIRMED`); reject of a paid one answers `refundNeeded: true`.
3. Inbox data: payment block per row, `payment` filter, event-wide code search, AWAITING sorted by due time.
4. Receipt stream for admins only.
5. Fee per sub-event (create, bulk defaults, PATCH) and payment deadline per event, with a guard: a fee > 0 needs the bank account first.

## Key Insights
- Confirm/unconfirm/refund take only the `Registration` row lock (step 5 of the online-registration order, like reject); the expiry sweep (P23d) uses a compare-and-set UPDATE on the same row, so a confirm and the sweep serialize: whichever commits first wins, the other sees the new row.
- Confirm is allowed while PENDING whatever `paymentDueAt` says (lenient until the sweep runs); after the sweep the row is CANCELLED → 409 `REGISTRATION_NOT_PENDING`. Late money then follows Q2 (default: re-register, or BTC adds the entry by hand).
- Idempotent writes: confirm on a paid row → 200 `{ alreadyConfirmed: true }`, no second audit; refund on a refunded row → 200; unconfirm on an unpaid pending row → 200.
- `paidBy` / `refundedBy`: one `user.findMany({ id in })` per page (names, like P22's officialBy).
- Code search: `normalizePaymentCode`, exact match on the unique index; `subEventId` optional, so the search spans the event. An invalid code returns an empty page (not 400).
- `REFUND_NEEDED` rows are REJECTED/CANCELLED; the UI clears the default `status=PENDING` filter when it asks for them (P24b), the API simply ANDs filters.
- The fee guard reads the 3 bank settings (`AppSettingsModule` is global) and throws a field error, so the admin form shows it on the fee input.

## Requirements
Routes (all `@RequirePermission('tournaments','update')`, `ParseUUIDPipe`, body `registrationPaymentActionBody`; note → audit `reason`):
- `POST /admin/registrations/:id/payment/confirm` → 200 `{ data: { id, state: 'PAID', paidAt }, alreadyConfirmed? }`; 404 `REGISTRATION_NOT_FOUND`; 409 `PAYMENT_NOT_REQUIRED` (fee 0); 409 `REGISTRATION_NOT_PENDING`. Audit `registration.payment.confirm`.
- `POST …/payment/unconfirm` → 200 `{ data: { id, state: 'AWAITING' } }`; 409 `REGISTRATION_NOT_PENDING` once approved/decided. Audit `registration.payment.unconfirm` (before `paidAt`).
- `POST …/payment/refunded` → 200 `{ data: { id, state: 'REFUNDED', refundedAt } }`; 409 `REFUND_NOT_NEEDED` unless paid and REJECTED/CANCELLED. Audit `registration.payment.refund`.
- `GET /admin/registrations/:id/receipt` → image bytes; headers `Content-Type` (stored mime), `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`, `Cross-Origin-Resource-Policy: same-origin`, `Content-Security-Policy: default-src 'none'; sandbox`, `Content-Disposition: inline; filename="<code>.<ext>"`; 404 `RECEIPT_NOT_FOUND`.
- Approve: after the row lock, `feeVnd > 0 && !paidAt` → 409 `PAYMENT_NOT_CONFIRMED` ("Chưa xác nhận đã nhận lệ phí"). Reject: response `data.refundNeeded = paidAt !== null`.
- List: filter keys `payment` (`PAYMENT_FILTER_VALUES`) and `code`; AWAITING = `PENDING, feeVnd > 0, paidAt null` ordered `paymentDueAt asc, id`; PAID = `PENDING, feeVnd > 0, paidAt set`; REFUND_NEEDED = `REJECTED|CANCELLED, paidAt set, refundedAt null`. Row: `payment` (null when fee 0) + `cancelReason`.
- Sub-events: `formatDefaults.entryFeeVnd = z.number().int().min(0).max(ENTRY_FEE_MAX_VND).optional()`; create and bulk write it; guard → 422 `fields.entryFeeVnd` (bulk `defaults.entryFeeVnd`) code `PAYMENT_ACCOUNT_MISSING`, message "Nhập tài khoản nhận tiền ở Cài đặt → Thanh toán trước khi đặt lệ phí".
- Events: `paymentDeadlineHours = z.number().int().min(1).max(336).optional()` (default 48 from the column); audit diff shows it.
- `route-tag-coverage.ts`: the 3 POST routes → `none('payment state is never public')`.
Non-functional: files < 200; no new dependency.

## Implementation Steps
1. `registration-payment.service.ts` (confirm/unconfirm/refunded; tx: `lockRegistrationForUpdate` → read → rule → update → audit) + controller + module.
2. Approve gate + reject flag.
3. Query: filter schema, where builders, order, names map; `toAdminRegistrationRow(row, drawLocked, owns, names)`.
4. Receipt GET (`registration-receipt-response.ts` builds headers; storage via `OBJECT_STORAGE`).
5. Fee DTO + `sub-event-fee-guard.ts` + service wiring; event DTO field.
6. Route-tag entries; e2e; checks.

## Tests (F = must fail on HEAD)
API e2e (real Postgres; `useTempUploadDir()` for the receipt):
- **F** confirm AWAITING → PAID + 1 audit; second confirm → 200 `alreadyConfirmed`, still 1 audit; two concurrent confirms → 1 audit;
- **F** confirm a free row → 409 `PAYMENT_NOT_REQUIRED`; a CANCELLED row → 409 `REGISTRATION_NOT_PENDING`;
- **F** approve unpaid → 409 `PAYMENT_NOT_CONFIRMED`; after confirm → APPROVED + entry; free rows approve as before;
- **F** reject a paid row → `refundNeeded: true`, listed under `payment=REFUND_NEEDED`; refunded → REFUNDED; again → 200; refunded on AWAITING → 409 `REFUND_NOT_NEEDED`;
- **F** unconfirm a paid pending row → AWAITING; on APPROVED → 409;
- **F** `payment=AWAITING` sorted by due time; `code=' kmt7f3k9q '` and `'7F3K9Q'` find the row across sub-events; `'0O1'` → empty;
- **F** receipt GET → 200 bytes + all listed headers; no receipt → 404; RESULTS_OPERATOR → 403 on all 4 routes;
- **F** PATCH sub-event `entryFeeVnd: 200000` without bank → 422 on `entryFeeVnd`; with bank → 200 (also after a draft draw); bulk defaults fee; **F** PATCH event `paymentDeadlineHours: 24` → 200, `0` → 422.
- Regression: `admin-registrations`, `admin-registrations-concurrency`, `online-registration-cross-flow`, `match-rule-lock`, `events`, `event-registration-window`, `catalogs`, `audit-service`, `permission-coverage`, `cache-tags-coverage`.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm db:print-target
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run test/admin-registration-payments.e2e-spec.ts test/admin-registrations.e2e-spec.ts test/admin-registrations-concurrency.e2e-spec.ts test/online-registration-cross-flow.e2e-spec.ts test/match-rule-lock.e2e-spec.ts test/events.e2e-spec.ts test/event-registration-window.e2e-spec.ts test/catalogs.e2e-spec.ts test/audit-service.e2e-spec.ts test/permission-coverage.e2e-spec.ts test/cache-tags-coverage.e2e-spec.ts
```
Never two API e2e suites at once (P23b shares the `_test` DB).

## Todo List
- [x] F tests red on HEAD · [x] payment service + routes · [x] approve gate / reject flag · [x] filters + row · [x] receipt GET · [x] fee/deadline DTOs + guard · [x] route tags + e2e

## Success Criteria
- An organizer can find a transfer by its code, confirm it once (double clicks harmless), approve only paid fee registrations, and track refunds to done.
- Fee and deadline are settable through the existing admin write routes; bank-less fees are refused at the field.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Wrong row confirmed | M×M | Undo while pending; confirm dialog shows amount + code (P24b) |
| Confirm vs sweep race | L×M | Row lock + CAS; e2e on both orders via P23d |
| `sub-events.service.ts` passes 200 lines | M×L | Guard + field writes live in `sub-event-fee-guard.ts`; ≤ 6 lines added |
| Receipt served with a sniffable type | L×M | Stored sniffed mime + nosniff + CSP sandbox + CORP same-origin |

## Security Considerations
- ADMIN-only (`tournaments.update`); new routes validate UUIDs. Audit rows carry actor, before/after and the note; no receipt bytes or keys in logs.
- Receipt stream: no caching, no cross-origin embedding; read from the private prefix only.

## Next Steps
- P24b builds the inbox UI on these routes; P23d's sweep relies on the same row-lock order. Docs after L: `online-registration.md` API table + states, `auth-and-rbac.md` routes.

## Unresolved questions
- None for the user. Q2 answered A in Validation Session 3 (confirm stays pending-only; no reopen).
