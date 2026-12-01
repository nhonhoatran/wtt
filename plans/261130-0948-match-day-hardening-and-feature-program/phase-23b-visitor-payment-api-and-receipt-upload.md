# Phase 23b — Visitor payment API: fee snapshot, transfer block, receipt upload (Group L)

<!-- Updated: Validation Session 3 (2026-12-01) - user: Q3 A - a visitor may cancel after paying; the row derives REFUND_NEEDED. Q1 A - a receipt uploaded while AWAITING keeps the row out of the expiry sweep (P23d) -->

**Status: completed (252953d)** · **Schema migration: no** (columns from P23a)

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-23b-visitor-payment-api-and-receipt-upload.md`
Blocked by: P23a (K). Parallel with: P23c, P23d. Owns the visitor registration API files in L.

## Related Code Files
- **Create:** `apps/api/src/modules/public-account/registrations/{registration-payment-code.ts, registration-payment-context.service.ts, registration-payment-view.ts, registration-payment-view.test.ts, registration-receipt.service.ts, receipt-image-sniff.ts, receipt-image-sniff.test.ts, public-registration-receipts.controller.ts}`, `apps/api/test/{public-account-registration-payments,public-account-registration-receipts}.e2e-spec.ts`
- **Modify:** `public-account/registrations/{registration-submit.service.ts (95 lines), public-registration-view.ts (replace the P23a placeholder), registration-cancel.service.ts, registration-query.service.ts, public-registrations.module.ts}`
- **Delete:** none
- **Must not touch:** `packages/**` (frozen after K; ask the lead), `online-registration-admin/**` + `sub-events/**` + `events/**` (P23c), `apps/worker/**` (P23d), `media/media-upload-stream.ts` (import only), client/admin apps, `docs/**`.

## Context Links
- Submit today: `registration-submit.service.ts:25-59` (tx: PublicUser → SubEvent → Player share), window check `:62-78`; views `public-registration-view.ts:6-30,47-66`; cancel CAS `registration-cancel.service.ts:23-26`; list `registration-query.service.ts:12-22`; routes + `account-write` limiter `public-registrations.controller.ts:15-48`.
- Raw image upload with byte cap already exists: `media/media-upload-stream.ts:30-66` (`receiveUpload`; JSON parsers skip `image/*`, `admin-media.controller.ts:19`).
- Contract from P23a (copied):
```ts
registrationPaymentState({ feeVnd, status, paidAt, refundedAt }): 'AWAITING'|'PAID'|'REFUND_NEEDED'|'REFUNDED'|'UNPAID'|null
PAYMENT_CODE_PREFIX = 'KMT'; PAYMENT_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ'; PAYMENT_CODE_RANDOM_LENGTH = 6
PAYMENT_RECEIPT_TYPES = ['image/jpeg','image/png','image/webp']; PAYMENT_RECEIPT_MAX_BYTES = 1_048_576
buildVietQrPayload({ bin, accountNumber, amountVnd, content }): string
paymentSettings.{paymentBankBin, paymentBankAccountNumber, paymentBankAccountName}; bankAccountFrom(bin, no, name): BankAccount | null
receiptKeyFor(registrationId, uuid) // private/payment-receipts/<id>/<uuid>;  hasPrivateStorage(env): boolean
interface PublicRegistrationPayment { feeVnd; code; dueAt; state; paidAt; receiptUploadedAt; canUploadReceipt; transfer: { bankName; bin; accountNumber; accountName; qrPayload } | null }
PublicRegistrationView += { payment: PublicRegistrationPayment | null; cancelReason: 'REGISTRANT'|'PAYMENT_EXPIRED'|null }
visitor codes: PAYMENT_UNAVAILABLE 409 · PAYMENT_NOT_AWAITING 409 · RECEIPT_INVALID 415 · RECEIPT_TOO_LARGE 413 · RECEIPT_UPLOAD_UNAVAILABLE 503
PUBLIC_ACCOUNT_ROUTES.receipt(id) = `registrations/${id}/receipt`
```
- Test helpers (P23a): `apps/api/test/support/registration-payment-fixtures.ts` (`configureBankAccount`, `setSubEventFee`, `createAwaitingRegistration`, `markPaid`); `support/media-test-kit.ts:22-28` `useTempUploadDir()` switches to the local (private-capable) driver.

## Overview
Priority P1. Effort M (~1.5 d).
1. Submit to a fee sub-event snapshots the fee, gives the row a unique transfer code and a due time (`now + event.paymentDeadlineHours`). Free sub-events are unchanged.
2. Every visitor view carries the payment block; while AWAITING it includes the bank details and the VietQR payload (built here, never by a third party).
3. `PUT registrations/:id/receipt`: optional receipt image, stored privately, replaceable while AWAITING.
4. The visitor's own cancel records `cancelReason = REGISTRANT`; a paid row then reads REFUND_NEEDED (derived).

## Key Insights
- Fee and hours come from rows the submit already reads: `loadSubEvent` returns all `SubEvent` scalars (`entryFeeVnd`), and the event query in `openSubEvent` adds `paymentDeadlineHours`.
- Bank settings are read once per request **before** the transaction (`AppSettingsService.getMany`), and fee > 0 with an incomplete account → 409 `PAYMENT_UNAVAILABLE` (fail closed: no row, no QR-less debt).
- Code uniqueness: `crypto.randomInt` per character (no modulo bias); pre-check up to 5 draws inside the tx, then insert; the unique index is the backstop (a race at 7.3e8 is negligible; it surfaces as a retryable error).
- One payment-view builder (pure) for submit, list, cancel and receipt responses: `toRegistrationView(row, callerId, ownedIds, ctx)` with `ctx = { bank: BankAccount | null, receiptsEnabled: hasPrivateStorage(env) }`. `canUploadReceipt = state === 'AWAITING' && (byMe || owns) && receiptsEnabled` (the same people who may cancel).
- `transfer` only while AWAITING: a paid or closed row stops showing the account.
- Receipt upload reuses `receiveUpload` (stream + cap + empty check) into a fresh private key, then sniffs magic bytes (JPEG `FF D8 FF`, PNG `89 50 4E 47 0D 0A 1A 0A`, WebP `RIFF????WEBP`) against the declared type; a mismatch deletes the object. Its admin-style error bodies are re-thrown as visitor codes (no server text reaches a visitor).
- The DB tx (row lock → re-check AWAITING + visibility → swap key → audit) runs **after** the upload; the old object is deleted after commit (best effort, orphan key logged). A failed tx deletes the new object.
- Lock order unchanged: submit keeps PublicUser → SubEvent → Player; receipt and cancel take only the `Registration` row lock (step 5).

## Requirements
- `POST registrations` (unchanged route): fee > 0 → row gets `feeVnd`, `paymentCode` (`KMT` + 6), `paymentDueAt`; audit `registration.create` after gains `feeVnd`. Response view includes `payment`.
- `GET registrations`, `POST registrations/:id/cancel`: views include `payment` + `cancelReason`; cancel writes `cancelReason: 'REGISTRANT'`. **If Q3 = B** (no cancel once paid): `canCancel` also needs `paidAt` NULL and the cancel CAS adds `paidAt: null` → a paid row answers 409 `PAYMENT_NOT_AWAITING`.
- `PUT registrations/:id/receipt` (`@PublicAccountRoute()`, `ParseUUIDPipe`, `account-write` limiter): raw body, `Content-Type` ∈ receipt types else 415 `RECEIPT_INVALID`; > 1 MiB (header or stream) → 413 `RECEIPT_TOO_LARGE`; empty → 415 `RECEIPT_INVALID`; not visible to the caller → 404 `REGISTRATION_NOT_FOUND`; not AWAITING → 409 `PAYMENT_NOT_AWAITING`; `!hasPrivateStorage(env)` → 503 `RECEIPT_UPLOAD_UNAVAILABLE` (checked before reading the body). 200 `{ data: PublicRegistrationView }`. Audit `registration.receipt.upload` `{ after: { mime, size } }`, actor = public user. Never returns the key. **If Q1 = C** (one extension): on the first receipt only, `paymentDueAt = max(paymentDueAt, now + 24 h)` in the same tx (Q1 = A/B: no change here; A lives in P23d's sweep).
Non-functional: files < 200 lines (submit stays ≤ ~125); no new dependency; no PII in logs.

## Architecture
```
PUT …/receipt → limiter → probe(visible, AWAITING, private storage) → receiveUpload(private key, cap) → sniff
  → tx { lockRegistrationForUpdate → re-check → set receiptKey/Mime/UploadedAt → audit } → delete old object → view
```

## Implementation Steps
1. `registration-payment-code.ts` (generator + pre-check helper) and `registration-payment-context.service.ts` (`load(): Promise<PaymentViewContext>`).
2. `registration-payment-view.ts` (pure) + unit test; wire into `public-registration-view.ts` (4th param) and its callers (submit, cancel, query).
3. Submit: settings before the tx; fee/hours reads; `PAYMENT_UNAVAILABLE`; insert columns.
4. Cancel: `cancelReason: 'REGISTRANT'` in the CAS update.
5. `receipt-image-sniff.ts` + test; `registration-receipt.service.ts`; `public-registration-receipts.controller.ts`; module providers.
6. E2E specs; checks.

## Tests (F = must fail on HEAD)
- Unit: **F** payment view per state (transfer only while AWAITING; `canUploadReceipt` false for a stranger or without private storage; QR payload equals `buildVietQrPayload(...)`); **F** sniff accepts the three types and rejects HTML/SVG/mismatch; **F** 2 000 generated codes match `^KMT[2-9A-HJKMNP-TV-Z]{6}$`.
- API e2e (real Postgres, `useTempUploadDir()`):
  - **F** submit to a 150 000 đ sub-event → `payment.state = AWAITING`, code pattern, `dueAt` = created + event hours (set 24 h on the event), `transfer` filled; DB snapshot;
  - **F** editing the sub-event fee afterwards leaves the row's `feeVnd`;
  - **F** fee sub-event with no bank account → 409 `PAYMENT_UNAVAILABLE`, no row;
  - **F** paid row (fixture) → PAID, `transfer` null; **F** visitor cancel of a paid row → `cancelReason: REGISTRANT`, state REFUND_NEEDED;
  - free sub-event → `payment: null` (unchanged);
  - **F** receipt PNG → 200, DB key under `private/payment-receipts/<id>/`, file in the temp dir; second upload replaces and deletes the first file;
  - **F** text/html body → 415; 1.1 MiB → 413; paid row → 409; another visitor → 404; partner-owner may upload; 21st write in the window → 429.
- Regression: `public-account-registrations`, `public-account-isolation`, `online-registration-cross-flow`, `media-upload`, `permission-coverage`.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm db:print-target
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run src/modules/public-account/registrations
pnpm --filter @kamito/api exec vitest run test/public-account-registration-payments.e2e-spec.ts test/public-account-registration-receipts.e2e-spec.ts test/public-account-registrations.e2e-spec.ts test/public-account-isolation.e2e-spec.ts test/online-registration-cross-flow.e2e-spec.ts test/media-upload.e2e-spec.ts test/permission-coverage.e2e-spec.ts
```
Never two API e2e suites at once (P23c shares the `_test` DB; the lead sequences).

## Todo List
- [x] F tests red on HEAD · [x] payment view + context · [x] submit snapshot · [x] cancel reason · [x] receipt route · [x] e2e green

## Success Criteria
- A visitor registering for a paid sub-event gets a code, a due time and a QR payload in one response; a free sub-event answers exactly as before.
- A receipt is stored only under `private/`, replaceable while AWAITING, and never echoed back.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Receipt kept in a public bucket | L×H | `private/` routing (P23a) + `hasPrivateStorage` fail closed |
| Polyglot/HTML upload | L×M | Type allowlist + magic-byte sniff; served only to admins as `image/*` with nosniff (P23c) |
| Orphan objects after a failed swap | M×L | Delete new on tx failure; delete old after commit; log key on failure |
| Settings change mid-flow | L×L | Transfer block reads settings per request (the current account is always shown) |

## Security Considerations
- Ownership: registrant or owner of a named player (same rule as cancel); others 404. SSR secret + session guard unchanged.
- Rate limit `account-write` per user; Redis down → fail closed (existing limiter).
- Receipts: private prefix only, byte cap before and during the stream, type + magic check, no key/URL in responses, audit without content.

## Next Steps
- P24a renders the block and calls the receipt route; P23c serves the receipt to admins; P23d expires AWAITING rows.

## Unresolved questions
- None for the user. Q3 answered A in Validation Session 3 (cancel after paying allowed; refund derived). The "If Q3 = B" branch above is not built.
