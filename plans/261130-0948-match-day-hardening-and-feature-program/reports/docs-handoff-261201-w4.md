# Docs hand-off — W4 registration (P23a–P26b)

Collected by the lead from implementer and reviewer reports, for the docs-manager pass after each group. Do not describe behaviour beyond this list, and verify every item against the code on main.

## P23a payment schema, contracts, VietQR (group K)
- `docs/online-registration.md`:
  - **Model.** Registration gains:
    - `feeVnd` (snapshot at submit; 0 = free);
    - `paymentCode` (`KMT` + 6 characters from `23456789ABCDEFGHJKMNPQRSTVWXYZ`, unique);
    - `paymentDueAt`;
    - `paidAt`/`paidById`;
    - `receiptKey`/`receiptMime`/`receiptUploadedAt` (private, never in any response);
    - `refundedAt`/`refundedById`;
    - `cancelReason` (`REGISTRANT` | `PAYMENT_EXPIRED`).
  - **Other models.** `SubEvent.entryFeeVnd` (0..50 000 000) and `Event.paymentDeadlineHours` (1..336, default 48).
  - **Derived payment states:**
    - fee 0 → none;
    - PENDING unpaid → AWAITING;
    - PENDING/APPROVED paid → PAID;
    - REJECTED/CANCELLED paid and not refunded → REFUND_NEEDED;
    - same with a refund → REFUNDED;
    - otherwise UNPAID.
  - **Refund** is derived, not stored as a flag.
- `docs/code-standards.md` (Database list): the 8 new CHECKs are `Registration_fee_check`, `Registration_payment_shape_check`, `Registration_paid_by_check`, `Registration_refund_check`, `Registration_receipt_check`, `Registration_cancel_reason_check`, `SubEvent_entry_fee_check` and `Event_payment_deadline_check`.
- `docs/architecture-data-and-media.md`:
  - **Migration list:** add migration `20261201120000_add_registration_payments`.
  - **Storage prefix:** receipts are stored under `private/payment-receipts/<registrationId>/<uuid>`, and the S3 driver sends that prefix (and `incoming/`) to `S3_INCOMING_BUCKET`.
  - **Fail closed:** without a private bucket (driver not `local`, or the same name as `S3_BUCKET`), receipt upload is refused.
  - **Imports:** workbooks stay at `private/imports/` in `S3_BUCKET` (unchanged; W8 item).
- `docs/deployment-guide.md`:
  - **Private bucket:** `S3_INCOMING_BUCKET` must be a private bucket different from `S3_BUCKET` before the first paid event.
  - **Lifecycle rules:** limit them to `incoming/`, never the receipt prefix.
  - **Migration:** additive; deploy outside match hours; it briefly locks Event, Registration and SubEvent.
  - **Rollback:** drop the 13 columns and the type (SQL in reports/fullstack-developer-261201-p23a-payment-foundation.md).
- Settings:
  - **Group:** a new settings group "Thanh toán" (`payments`) with the keys `payment.bank.bin` (12 banks, or "Chưa chọn"), `payment.bank.accountNumber` (6–19 A–Z/0–9) and `payment.bank.accountName` (≤ 50 characters, no control or bidi characters).
  - **Access:** ADMIN only.
- VietQR:
  - **Payload:** EMVCo, built in code (no third-party call), with NAPAS GUID `A000000727`, service `QRIBFTTA`, point of initiation `12`, and CRC-16/CCITT-FALSE.
  - **Owner check:** scan with 3 bank apps before fees go live.
