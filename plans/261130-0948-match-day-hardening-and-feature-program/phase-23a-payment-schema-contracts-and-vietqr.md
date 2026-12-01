# Phase 23a — Payment schema, contracts and VietQR (Group K)

<!-- Updated: Validation Session 3 (2026-12-01) - user: pay first, fee per sub-event, per-event deadline 48 h, manual confirm (binding); then all recommended options - receipt before the deadline stops the auto-cancel (Q1 A); no reopen after an auto-cancel (Q2 A); visitor may cancel after paying, refund derived (Q3 A); typed doubles partner (Q4 A); 5 question types, one set per event (Q5/Q6 A); W4 UI extractions and defaults accepted (Q7/Q8 A) -->

**Status: completed (f035df1)** · **Schema migration: YES** (additive: payment columns on `Registration`, `SubEvent.entryFeeVnd`, `Event.paymentDeadlineHours`, enum `RegistrationCancelReason`, SQL CHECKs)

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-23a-payment-schema-contracts-and-vietqr.md`
Blocked by: W3 done (9fd09d4). Runs alone in K: sole owner of `packages/db/**` and `packages/shared/**`. Every L phase compiles against this output; nothing user-visible changes (fee 0 everywhere).

## Related Code Files
- **Create (DB):** `packages/db/prisma/migrations/<ts>_add_registration_payments/migration.sql`
- **Modify (DB):** `packages/db/prisma/schema/{online-registration.prisma, tournament-event.prisma}`
- **Create (shared):** `packages/shared/src/{registration-payment, vietqr-payload, payment-settings}.ts` + one `.test.ts` each
- **Modify (shared):** `app-setting-registry.ts` (spread `paymentSettings`), `app-setting-definition.ts` (group `{ key: 'payments', label: 'Thanh toán' }` appended last), `public-account-views.ts`, `public-account-contract.ts`, `online-registration-admin-contract.ts`, `index.ts`, `media/media-contract.ts`, `media/storage-env.ts`, `object-storage/s3-object-storage.ts` + `s3-object-storage.test.ts`
- **Modify (API, compile-through; final shape, logic lands in L):** `apps/api/src/modules/public-account/common/visitor-errors.ts` (final), `public-account/registrations/registration-context.service.ts` (final), `public-account/registrations/public-registration-view.ts` (select new columns, `payment: null` placeholder → P23b), `online-registration-admin/registrations/admin-registration-view.ts` (`payment: null` placeholder → P23c)
- **Modify (client test fixture):** `apps/client/tests/unit/registration-form-state.test.ts:5` (`feeVnd: 0`; the type gains a required field)
- **Create (API tests):** `apps/api/test/registration-payment-foundation.e2e-spec.ts`, `apps/api/test/support/registration-payment-fixtures.ts` (L phases import it read-only)
- **Delete:** none. **Must not touch:** submit/approve/reject/cancel/query services (L), worker, admin/client UI, `docs/**`, `.env*`, `test-results/**`.

## Context Links
- User decisions 2026-12-01 (binding): pay first then approve; fee per sub-event, per entry (a pair pays once), 0 = today's flow; unpaid → auto-cancel after a per-event deadline (default 48 h) with the existing mail path; manual "Đã nhận tiền", unique transfer code per registration, optional private receipt; no bank webhook.
- `docs/online-registration.md`: model `:65-83`, flow `:121-137`, locks `:259-271`, limit #8 `:291`.
- Storage: `s3-object-storage.ts:53-55` sends only `incoming/` to `S3_INCOMING_BUCKET`; `deployment-guide.md:290-297` — a whole-bucket public-read policy exposes any key.
- Settings: registry `app-setting-registry.ts:21-43`; groups `app-setting-definition.ts:72-86`; the generic page makes a `choice` required (`apps/admin/src/pages/settings-field.tsx:91`, checklist-w4 §C) → "Chưa chọn" must be a non-empty value.
- UI checklist W4 blocking 1–2 (inbox filters, admin fee/deadline payload): contracts here, logic in P23c.

## Overview
Priority P1. Effort M (~2 d). The data model and every shared contract W4 builds on: columns + CHECKs + migration; payment state/code helpers and `formatVnd`; a VietQR payload builder (no external call); bank account settings in a new "Thanh toán" group; a private storage prefix for receipts; view and error contracts; test fixtures.

## Key Insights
- **Snapshot, not live:** `Registration.feeVnd` and `paymentDueAt` are fixed at submit; a later fee or deadline edit never changes what an existing registrant owes or when it expires.
- **Free = 0:** existing rows default `feeVnd = 0` with all payment columns NULL; a CHECK keeps that shape.
- **Refund is derived:** `paidAt IS NOT NULL AND status IN (REJECTED, CANCELLED) AND refundedAt IS NULL`. No flag that can drift.
- **`cancelReason`** separates the visitor's cancel from the expiry sweep (copy + mail). Legacy CANCELLED rows stay NULL.
- **QR built in code** (EMVCo MPM, NAPAS GUID `A000000727`, service `QRIBFTTA`, currency `704`, country `VN`, content in tag 62/08, CRC-16/CCITT-FALSE). img.vietqr.io rejected: it sends account, amount, code and the visitor's IP to a third party at render time and adds a match-day runtime dependency.
- **Golden vector** (two independent implementations agree, 2026-12-01): `{ bin:'970436', accountNumber:'0011001234567', amountVnd:150000, content:'KMT7F3K9Q' }` → `00020101021238570010A00000072701270006970436011300110012345670208QRIBFTTA530370454061500005802VN62130809KMT7F3K9Q6304C68F`; `crc16('123456789') = '29B1'`. Not yet scanned by a bank app (owner action). Point of initiation `12` (dynamic, fixed amount); sources disagree, so it is one constant.
- **Private receipts:** keys under `private/payment-receipts/…`; the S3 driver routes `incoming/` **and** `private/` to `S3_INCOMING_BUCKET`. Without it (and not `local`) receipts are refused: `hasPrivateStorage(env)` (fail closed).
- **Compile-through:** new required fields in shared views break API typecheck unless the serializers set them, so this phase sets final shapes with `payment: null` placeholders.

## Requirements
Prisma (exact):
```prisma
enum RegistrationCancelReason { REGISTRANT  PAYMENT_EXPIRED }   // one per line in the file
// Registration — after `notifiedAt`:
  feeVnd            Int                       @default(0)   // VND per entry at submit; 0 = free
  paymentCode       String?                   @unique       // e.g. KMT7F3K9Q; set iff feeVnd > 0
  paymentDueAt      DateTime?
  paidAt            DateTime?
  paidById          String?                                 // admin User.id, plain string like reviewedById
  receiptKey        String?                                 // private/payment-receipts/<id>/<uuid>; never served publicly
  receiptMime       String?
  receiptUploadedAt DateTime?
  refundedAt        DateTime?
  refundedById      String?
  cancelReason      RegistrationCancelReason?
  @@index([status, paymentDueAt])
// Event: paymentDeadlineHours Int @default(48)    SubEvent: entryFeeVnd Int @default(0)
```
SQL CHECKs (hand-written in the migration): `Registration_payment_shape_check` (`feeVnd = 0` ⇒ code, due, paidAt, receiptKey NULL; `feeVnd > 0` ⇒ code and due NOT NULL), `Registration_paid_by_check` (`(paidAt IS NULL) = (paidById IS NULL)`), `Registration_refund_check` (`refundedAt` only with `paidAt` and status REJECTED/CANCELLED; `(refundedAt IS NULL) = (refundedById IS NULL)`), `Registration_receipt_check` (key, mime, uploadedAt all NULL or all set), `Registration_cancel_reason_check` (`cancelReason IS NULL OR status = 'CANCELLED'`), `Registration_fee_check` (`feeVnd >= 0`), `SubEvent_entry_fee_check` (`0..50000000`), `Event_payment_deadline_check` (`1..336`).

Shared contract (exact; L phases copy it):
```ts
// registration-payment.ts
export type RegistrationPaymentState = 'AWAITING' | 'PAID' | 'REFUND_NEEDED' | 'REFUNDED' | 'UNPAID';
export type RegistrationCancelReasonName = 'REGISTRANT' | 'PAYMENT_EXPIRED';
export const PAYMENT_FILTER_VALUES = ['AWAITING', 'PAID', 'REFUND_NEEDED'] as const;
export const PAYMENT_CODE_PREFIX = 'KMT';
export const PAYMENT_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ'; // no 0/1/I/L/O/U
export const PAYMENT_CODE_RANDOM_LENGTH = 6;
export const ENTRY_FEE_MAX_VND = 50_000_000;
export const PAYMENT_DEADLINE_HOURS = { min: 1, max: 336, default: 48 } as const;
export const PAYMENT_RECEIPT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const PAYMENT_RECEIPT_MAX_BYTES = 1_048_576;
export const PAYMENT_RECEIPT_RETENTION_DAYS = 30;
export const REGISTRATION_PAYMENT_EXPIRY_JOB = 'registration-payment-expiry';
export function registrationPaymentState(r: { feeVnd: number; status: RegistrationStatusName; paidAt: Date | string | null; refundedAt: Date | string | null }): RegistrationPaymentState | null; // null = free
export function normalizePaymentCode(input: string): string | null; // ' kmt 7f3k-9q ' | '7F3K9Q' → 'KMT7F3K9Q'; else null
export function formatVnd(amount: number, locale: 'vi' | 'en'): string; // '150.000 đ' | '150,000 VND'
// vietqr-payload.ts
export interface VietQrInput { bin: string; accountNumber: string; amountVnd: number; content: string }
export const VIETQR_POINT_OF_INITIATION = '12';
export function crc16CcittFalse(text: string): string;            // 4 uppercase hex
export function buildVietQrPayload(input: VietQrInput): string;   // RangeError on bad input
// payment-settings.ts — keys payment.bank.bin | payment.bank.accountNumber | payment.bank.accountName, group 'payments'
export const VIETQR_BANKS: readonly { bin: string; name: string }[]; // 12 banks, SBV list 2023-12-31
export const BANK_NOT_SET = 'NONE';
export const paymentSettings: { paymentBankBin; paymentBankAccountNumber; paymentBankAccountName };
export interface BankAccount { bin: string; bankName: string; accountNumber: string; accountName: string }
export function bankAccountFrom(bin: string, accountNumber: string, accountName: string): BankAccount | null;
// public-account-views.ts
export interface PublicRegistrationTransfer { bankName: string; bin: string; accountNumber: string; accountName: string; qrPayload: string }
export interface PublicRegistrationPayment { feeVnd: number; code: string; dueAt: string; state: RegistrationPaymentState;
  paidAt: string | null; receiptUploadedAt: string | null; canUploadReceipt: boolean; transfer: PublicRegistrationTransfer | null }
// PublicRegistrationView += payment: PublicRegistrationPayment | null; cancelReason: RegistrationCancelReasonName | null
// PublicRegistrationSubEvent += feeVnd: number;   PublicRegistrationContext.event += paymentDeadlineHours: number
// online-registration-admin-contract.ts
export interface AdminRegistrationPayment { feeVnd: number; code: string; dueAt: string; state: RegistrationPaymentState;
  paidAt: string | null; paidBy: string | null; receipt: { uploadedAt: string } | null; refundedAt: string | null; refundedBy: string | null }
// AdminRegistrationRow += payment: AdminRegistrationPayment | null; cancelReason: RegistrationCancelReasonName | null
export const registrationPaymentActionBody = z.object({ note: decisionNoteSchema.optional() });
// OnlineRegistrationAdminErrorCode += 'PAYMENT_NOT_CONFIRMED' | 'PAYMENT_NOT_REQUIRED' | 'REFUND_NOT_NEEDED' | 'RECEIPT_NOT_FOUND'
// public-account-contract.ts: PUBLIC_ACCOUNT_ROUTES.receipt = (id) => `registrations/${id}/receipt`
// PublicAccountErrorCode += 'PAYMENT_UNAVAILABLE' (409) | 'PAYMENT_NOT_AWAITING' (409) | 'RECEIPT_INVALID' (415) | 'RECEIPT_TOO_LARGE' (413) | 'RECEIPT_UPLOAD_UNAVAILABLE' (503)
// media: PRIVATE_PREFIX = 'private/'; receiptKeyFor(registrationId, uuid); hasPrivateStorage(env) = STORAGE_DRIVER === 'local' || !!S3_INCOMING_BUCKET
```
State table: fee 0 → null · PENDING, unpaid → AWAITING · PENDING/APPROVED, paid → PAID · REJECTED/CANCELLED, paid, not refunded → REFUND_NEEDED · …refunded → REFUNDED · REJECTED/CANCELLED/APPROVED, unpaid → UNPAID.
Settings: bin = `choice` (`NONE` "Chưa chọn" + the 12 banks), schema `z.enum(['NONE', …bins])`, default `NONE`; account number = `text` optional, maxLength 19, schema trim + uppercase + `/^([0-9A-Z]{6,19})?$/`, default `''`; holder = `text` optional, maxLength 50, default `''`.
Non-functional: additive migration; no behaviour change while fees are 0; files < 200 lines; no new dependency.

## Architecture
W4 data flow: submit (P23b: snapshot fee, code, due) → account card QR (P24a) → visitor transfers → optional receipt (P23b → private storage) → "Đã nhận tiền" (P23c: `paidAt`) → approve (P23c: needs `paidAt`) or reject (refund derived) → expiry sweep (P23d: PENDING + unpaid + no receipt + due passed → CANCELLED/PAYMENT_EXPIRED + mail).

## Implementation Steps
1. Schema edits; migration via `prisma migrate diff --from-schema-datasource … --to-schema-datamodel … --script`; **remove any `DROP INDEX` of the partial indexes** (`PlayerClaim_*_key`, `*_single_default`); append the CHECKs; apply to `_test` after the target check; `pnpm --filter @kamito/db build`.
2. Shared files + unit tests; contract edits; `index.ts` exports; storage prefix, `hasPrivateStorage`, S3 routing + test; `pnpm --filter @kamito/shared build`.
3. API compile-through (4 files): visitor error map entries; context `feeVnd` per sub-event (`entryFeeVnd`) + `paymentDeadlineHours`; views select the columns, `cancelReason` mapped, `payment: null` placeholders; client fixture line.
4. `registration-payment-fixtures.ts`: `configureBankAccount(prisma, overrides?) → restore()`, `setSubEventFee(prisma, subEventId, fee)`, `createAwaitingRegistration(prisma, { registrantId, subEventId, playerAId, playerBId?, feeVnd = 150_000, dueAt?, code? })`, `markPaid(prisma, id, adminId)`, `attachReceipt(prisma, storage, id, { bytes, mime })`.
5. Foundation e2e spec; checks.

## Tests (F = must fail on HEAD)
- Shared unit: **F** golden vector + CRC check value; **F** TLV lengths ≥ 10; **F** rejects bad BIN / account / amount / content; **F** every row of the state table; **F** `normalizePaymentCode` cases; **F** `formatVnd` vi/en; **F** settings schemas (`NONE` valid, "12 34" invalid, uppercase/trim) and `bankAccountFrom` null unless complete.
- S3 unit: **F** `private/x` goes to the incoming bucket; `public/x` stays.
- API e2e (real Postgres): **F** fee > 0 without code → CHECK violation; **F** `refundedAt` on PENDING → violation; **F** `cancelReason` on PENDING → violation; **F** fee −1 / deadline 0 → violation; **F** `/admin/settings` lists group `payments` with 3 keys, PUT account "12 34" → 422, "0011001234567" → 200; **F** registration context returns `feeVnd` + `paymentDeadlineHours`; free registration lists `payment: null`, `cancelReason: null`.
- Regression: `public-account-registrations`, `admin-registrations`, `admin-registrations-concurrency`, `online-registration-cross-flow`, `account-link-constraints`, `player-merge-account-links`, `app-settings-get-many`, `settings-replica-consistency`, `cache-tags-coverage`, `permission-coverage`; client `registration-form-state` unit.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm db:print-target
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/db exec prisma migrate deploy && pnpm --filter @kamito/db build && pnpm --filter @kamito/shared build
pnpm --filter @kamito/shared test && pnpm --filter @kamito/shared typecheck && pnpm --filter @kamito/shared lint
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run test/registration-payment-foundation.e2e-spec.ts test/public-account-registrations.e2e-spec.ts test/admin-registrations.e2e-spec.ts test/admin-registrations-concurrency.e2e-spec.ts test/online-registration-cross-flow.e2e-spec.ts test/account-link-constraints.e2e-spec.ts test/player-merge-account-links.e2e-spec.ts test/app-settings-get-many.e2e-spec.ts test/cache-tags-coverage.e2e-spec.ts test/permission-coverage.e2e-spec.ts
pnpm --filter @kamito/client typecheck && pnpm --filter @kamito/admin typecheck && pnpm --filter @kamito/worker typecheck
```

## Todo List
- [x] F tests red on HEAD (recorded) · [x] migration on `_test`, db + shared builds · [x] shared helpers + contracts · [x] compile-through + fixtures · [x] e2e + all typechecks

## Success Criteria
- `migrate status` clean on `_test`; the SQL holds only ADD COLUMN, CREATE TYPE/INDEX and CHECKs (no DROP).
- Golden vector passes; all 4 apps typecheck; existing registration suites green (no behaviour change).

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Migration during an event | L×H | Additive, constant defaults (metadata-only on PG ≥ 11); deploy outside match hours; rollback below |
| `migrate diff` drops partial indexes | M×H | Step 1 review; success criterion "no DROP" |
| Wrong EMVCo detail (tag 01, amount lock) | M×H | Golden vector + owner scan test with 3 bank apps before fees go live; one constant |
| Stale BIN list | L×M | Owner checks the current SBV/NAPAS list; list is data, not logic |
| Public bucket exposes receipts | L×H | `private/` → private bucket; fail closed without it |

## Security Considerations
- Payment codes are not secrets (every visitor endpoint still checks ownership); unambiguous alphabet, 30⁶ ≈ 7.3e8 space, unique index.
- The bank account is shown only to signed-in registrants; settings are ADMIN-only (`settings.update`, audited).
- No PII in codes, QR payloads or new audit fields.

## Next Steps
- Unblocks L: P23b, P23c, P23d. Docs (after K): `online-registration.md` (model, states), `architecture-data-and-media.md` (migration 24, private prefix), `deployment-guide.md` (`S3_INCOMING_BUCKET` now required for receipts; scope bucket lifecycle rules to `incoming/`).
- Rollback: revert code + `ALTER TABLE … DROP COLUMN …` ×13, `DROP TYPE "RegistrationCancelReason"` (written in the phase report).

## Unresolved questions
1. Tag 01 `12` vs `11`, and whether bank apps lock the amount: owner scan test decides.
2. BIN list freshness (2023-12-31 source).
