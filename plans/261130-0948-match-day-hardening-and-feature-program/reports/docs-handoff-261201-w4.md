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

## P23d expiry sweep, notices, receipt retention (group L)
- `docs/online-registration.md`:
  - **Expiry sweep.** A repeatable job, `registration-payment-expiry-5min`, runs on the `public-mail` queue.
    - It cancels registrations that are PENDING, have a fee, are unpaid, have no receipt and are past their due time, as long as the event has not ended (`endDate >= today UTC`).
    - Each one becomes CANCELLED with `cancelReason PAYMENT_EXPIRED`, gets a SYSTEM audit `registration.expire`, and gets the expiry mail.
    - A receipt sent before the sweep keeps the row PENDING until BTC decides (Validation Session 3, Q1 A).
  - **Mail.** The expiry template (vi/en) includes "Nếu bạn đã chuyển khoản, hãy liên hệ ban tổ chức." A rejection mail adds a refund line when the row was paid and not yet refunded. A visitor's own cancel is never mailed. The redrive covers expired rows.
  - **Lock section.** The sweep takes only the Registration row lock. A rare deadlock with a player merge resolves itself: one side aborts with 40P01 (P23d review M5).
- `docs/architecture-data-and-media.md` / `deployment-guide.md`:
  - **Receipt retention.** The media cleanup job deletes receipts, only keys under `private/payment-receipts/`, 30 days after the event's end date (00:00 UTC on day 31), whatever the registration status.
  - **Storage config.** The worker needs the same `S3_INCOMING_BUCKET` as the API. Without it, retention fails and logs one warning per run.

## P23b visitor payment API, receipt upload (group L)
- `docs/online-registration.md`:
  - **Submit to a fee sub-event.**
    - Snapshots `feeVnd`, a `KMT` code and `paymentDueAt = submit + event.paymentDeadlineHours`.
    - With no bank account configured: 409 `PAYMENT_UNAVAILABLE`, and no row is created.
    - A pair pays once: a PENDING row in the same sub-event that names a player the caller owns blocks a second submit with 409 `REGISTRATION_EXISTS`. This changes rule 3 for fee sub-events only; free sub-events still accept the duplicate and flag it `DUPLICATE_PENDING`.
  - **Visitor views.** They carry `payment` and `cancelReason`. The transfer details and VietQR payload are shown only while AWAITING, before `paymentDueAt`, and only to the registrant or owner.
  - **Visitor cancel.** Records `cancelReason REGISTRANT`. A paid row becomes REFUND_NEEDED (Q3 A).
  - **Receipt upload** (`PUT /public/account/registrations/:id/receipt`):
    - JPEG, PNG or WEBP, checked by magic bytes; at most 1 MiB, whether the length is declared or the body is chunked.
    - Allowed only while AWAITING and before `paymentDueAt`. A new receipt replaces the old one.
    - Audit `registration.receipt.upload` with `{mime, size}`. The storage key is never returned.
    - Errors: 503 `RECEIPT_UPLOAD_UNAVAILABLE` without private storage, 415 `RECEIPT_INVALID` (also for an empty body), 413 `RECEIPT_TOO_LARGE`, 409 `PAYMENT_NOT_AWAITING`.
  - **Known limits.** A crash between the storage write and the commit can orphan an object (W8). An ambiguous commit is theoretical and is only documented.
- `docs/auth-and-rbac.md`: the new public/account route, with both guards like the other account routes.
- `docs/deployment-guide.md`: the front proxy body limit must allow a 1 MiB receipt. The client sends it with `Content-Length`.

## P23c organizer payment API, fee settings (group L)
- `docs/online-registration.md` (admin API):
  - **Payment actions.** `POST /admin/registrations/:id/payment/{confirm|unconfirm|refunded}` require `tournaments.update` (ADMIN). Each takes the row lock only, is idempotent and is audited.
    - Confirm: PENDING only. A repeat on a decided paid row gets 409.
    - Unconfirm: for paid, unrefunded rows that are PENDING, REJECTED or CANCELLED, so a mistaken confirm can be undone. 409 for APPROVED or refunded rows.
    - Refunded: for paid REJECTED or CANCELLED rows.
  - **Approve gate.** 409 `PAYMENT_NOT_CONFIRMED` while a fee row is unpaid. Reject returns `refundNeeded`.
  - **Receipt.** `GET …/receipt` is admin-only and `no-store`. It is bound to the registration's own key prefix and an allowed mime. Storage errors other than not-found return 500.
  - **Inbox filters.**
    - `payment` (AWAITING | PAID | REFUND_NEEDED) mirrors the derived states and ANDs with `status`.
    - `code` normalizes the input; long or garbage input gives an empty page.
    - AWAITING rows are sorted by due time.
  - **Waived fee.** BTC presses "Đã nhận tiền"; the audit records who and when.
  - **Fee and deadline settings.**
    - `SubEvent.entryFeeVnd` can be set on create, bulk and patch.
    - A fee needs a bank account: 422 `PAYMENT_ACCOUNT_MISSING`, unless the fee is unchanged. The change is audited with before and after.
    - `Event.paymentDeadlineHours` takes 1..336.
  - **Delete guard.** A sub-event with paid registrations cannot be deleted: 409 `SUB_EVENT_HAS_PAYMENTS`.
- `docs/auth-and-rbac.md`: the 4 new admin routes, all `tournaments.update`. RESULTS_OPERATOR gets 403.

## P25a doubles partner without a profile (group M)
- `docs/online-registration.md`:
  - **Known limit #1 resolved.** A doubles registrant whose partner has no findable profile can type that partner: full name, gender, full birth date, optional club, and a consent tick. Submit stores the partner fields with `playerBId` NULL, admin-only flag `PROPOSED_PARTNER`, and eligibility flags computed from the typed partner (GENDER/AGE/MIXED_PAIR, stored without a `playerId`). `needsReview` ignores `PROPOSED_PARTNER`. A typed pair pays once on fee sub-events.
  - **Admin.** A partner-review route lists duplicate candidates, reusing the NEW_PROFILE candidate logic and excluding the registrant's own player and the other gender. Approve requires a decision:
    - `{ playerId }` links an existing profile;
    - `{ create }` creates a private profile through the single admin create path, which also requires `players.create`.
    - A body with both is rejected with 422.
  - **Approve errors.** Without a decision, approve returns 409; a decision without a proposal returns 422. The payment gate still applies.
  - **Erasure.** Partner gender and birth date are erased on approve, reject, visitor cancel and payment expiry. A CHECK (`Registration_partner_shape_check`) refuses a decided row that keeps them.
  - **Views.** The typed partner is shown only while PENDING, in both the visitor and admin views.
  - **Known limit #2** now also covers the partner name and club, which are kept after a decision.
  - **New known limit.** A never-decided PENDING row keeps the partner's birth date and gender, as NEW_PROFILE does; W8 adds closure after the event.
  - **Partner review** returns 400 on a malformed id.
  - **Safe text.** Free-text names and clubs reject control and bidi characters (shared `isSafeText`), including NEW_PROFILE fields and the payment account holder.
- `docs/cache-revalidation.md`: approve also enqueues `player.create`.
- `docs/architecture-data-and-media.md`: add migration `20261201130000_add_registration_proposed_partner` (4 nullable columns + CHECK). Rollback: drop the CHECK and the 4 columns (SQL in the P25a implementer report).
- `docs/auth-and-rbac.md`: the partner-review route uses `tournaments.update`. Approve with `create` also needs `players.create`.

## P24a account payment card (group M)
- `docs/public-site.md`, /account section:
  - **Payment block.** Each fee registration card shows:
    - "Lệ phí: {amount}" with a state pill;
    - "Chuyển khoản trước {time}";
    - the bank details as a `<dl>`: bank, account number, holder and transfer content;
    - copy buttons for the account number and the code. The visible "Đã sao chép" uses an `execCommand` fallback, then a visible alert;
    - a server-rendered SVG VietQR (lean-qr, server only, no third party). Below 768 px a hint says to take a screenshot and open it in the bank app.
  - **Receipt.** The visitor picks an optional receipt photo. The browser downscales it to under 1 MiB, honouring orientation, and sends it once with `Content-Length`. A new photo replaces the last one. The form resets after a successful send.
  - **Other states:**
    - overdue: "Đã hết hạn chuyển khoản.", or with a receipt sent before the deadline, "Đã gửi ảnh lúc {time}. BTC sẽ đối chiếu và xác nhận.";
    - paid: "Đã thanh toán lúc {time}";
    - refund: "BTC sẽ hoàn lại {amount}." / "BTC đã hoàn tiền.";
    - expired: "Đã hủy vì hết hạn chuyển khoản.";
    - no bank configured: "Chưa có thông tin chuyển khoản. Hãy liên hệ ban tổ chức."
  - **Cancel confirm.** A paid row warns that BTC will refund. An awaiting row with a receipt tells the visitor to contact BTC for a refund.
  - **Registration form.** It shows "Lệ phí: {amount} / VĐV|cặp · chuyển khoản trong {hours} giờ" before submit.
  - **Claim card.** It writes its submitted values as `<dl>`.
- Client dependency: `lean-qr` (exact pin, MIT, zero deps).

## P24b admin payment inbox and fee settings (group M)
- Admin user guide / `docs/registration-payments.md` (admin section), "Đăng ký trực tuyến" tab:
  - **"Thanh toán" column:** amount, copyable code, state tag, "Hạn …" or a warning "Hết hạn …", and "Có ảnh chuyển khoản" when a receipt is attached.
  - **Row buttons:** Duyệt → "Đã nhận tiền" / "Hủy xác nhận" / "Đã hoàn tiền" → Từ chối (the danger button stays last). Every action asks for confirmation.
    - "Hủy xác nhận" also works on "Cần hoàn tiền" rows, to undo a mistaken confirm.
    - When the row is past due and has no receipt, the undo dialog warns that the registration will auto-cancel within minutes.
    - A refused write (409, timeout, offline) refreshes the table.
  - **Approve gate:** "Duyệt" is disabled with "Chưa xác nhận đã nhận tiền" until payment is confirmed. A stale 409 in the decision modal refreshes the table behind it.
  - **Filters:** a payment filter (Chờ chuyển khoản / Đã thanh toán / Cần hoàn tiền) combined with status. Changing a filter returns to page 1.
  - **Transfer-code search:** above the sub-event pills.
    - Event-wide; it finds the row whatever its status. A pasted bank-statement line is reduced to its first `KMT…` code; a line with several codes searches the first one.
    - It shows a loading state and "Không có đăng ký nào có mã {code}." on a miss.
  - **Decision modal:** a payment summary ("Thanh toán", copyable code, deadline, receipt preview or "—"). Rejecting a paid row warns that it becomes "Cần hoàn tiền".
  - **Free events:** no payment column, filter or search, unless a row still carries a payment.
  - **Waived fee:** press "Đã nhận tiền".
- Event and sub-event forms:
  - **"Lệ phí"** in the sub-event edit modal, the list ("Lệ phí: …" on the "Nội dung" line) and bulk create ("Lệ phí mặc định", which starts at 0).
    - It is typed with digit grouping; pasting "150.000,50" or "150,000.00" gives 150000.
    - Clearing it sends 0. Without a bank account the API refuses a fee above 0.
  - **"Hạn chuyển khoản"** (hours, default 48 on create) sits inside the online registration window.
  - **Settings** tab "Thanh toán": bank, account number and holder.
- Audit log labels for the 5 payment actions.

## P26a registration questions backend (group N)
- `docs/online-registration.md`:
  - **Questions:** `Event.registrationQuestions`, at most 10 per event. Types: TEXT, PARAGRAPH, CHOICE, YES_NO, PHONE. Each has a required flag and optional `labelEn`. CHOICE takes its options.
    - Ids are issued by the API. A client id is kept only when it is already stored for the event or has answers.
    - Stored questions are read item by item; a bad item is dropped, with a warning carrying the event id.
    - Edited through the admin event PATCH (`tournaments.update`). The audit diff compares JSON by value.
  - **Answers:** `Registration.answers`, validated at submit.
    - NFC; the phone is normalized and at most 15 characters.
    - YES_NO required means it must be ticked. Unknown ids are dropped.
    - Errors are 422 `VALIDATION_FAILED` with `fields['answers.<id>']` set to one of `required`/`too_long`/`invalid`. The value is never echoed.
    - Stored with a label snapshot (vi, and en when set).
  - **Who sees answers:** the registrant (`byMe`) and BTC (admin row) only. Never public, never in mail. The audit records `answerCount` only.
  - **Export:** `GET /admin/exports/registrations?eventId&subEventId?` (`tournaments.update`, `no-store`, attachment).
    - One xlsx sheet per sub-event, in admin order.
    - Columns: Mã chuyển khoản, Trạng thái, Thanh toán, VĐV (the typed partner shows as "(chưa có hồ sơ)"), Người đăng ký, Email, Ngày gửi, then the current questions, then removed questions as "(đã xóa)".
    - Each download writes one `registration.export` audit row with counts only.
  - **Safe text:** it also rejects lone surrogates and U+FFFE/U+FFFF.
- `docs/architecture-data-and-media.md`: migration `20261201140000_add_registration_questions`: 2 JSON columns plus 2 array-shape CHECKs (≤ 10). It is additive; the CHECKs take a short ACCESS EXCLUSIVE lock, so deploy off-peak. Rollback SQL is in the P26a report.
- `docs/auth-and-rbac.md`: the export route (`tournaments.update`) and the new audit action `registration.export`.

## P25b partner UI (group N): notes so far
- **Known limit:** a typed partner can later get an account and register the same pair from it on a fee sub-event. Nothing blocks this: neither registrant can see the other's row, so the pair can pay twice. BTC sees both rows and refunds one.
- **Client:**
  - The disclosure "Đồng đội chưa có hồ sơ? Gửi thông tin đồng đội" appears for doubles only. It holds the partner fields in a fieldset, a privacy note and a consent tick.
  - While the registration is PENDING, the account card shows "{name} (chờ BTC tạo hồ sơ)".
- **Admin:**
  - The typed partner is shown in the inbox VĐV cell and in the modals.
  - The decision block "Đồng đội đề xuất" offers candidates (link) or create fields ("Tạo hồ sơ & duyệt", which needs `players.create`).
  - The flag "Đồng đội chưa có hồ sơ" shows only while the registration is pending.
- Final wording comes after the P25b fix round.

## P26b registration questions UI (group O, 6e328dc)
- **Admin editor** (`registration-questions-field.tsx`, in the event form's "Đăng ký trực tuyến" card):
  - It shows only while the registration window switch is on. Stored questions are kept while it is off.
  - Each row has a number, a type Select (Trả lời ngắn / Đoạn văn / Chọn một / Có / Không / Số điện thoại), the question text (placeholder "Nội dung câu hỏi"), "Bắt buộc", ↑/↓/Xóa, and for "Chọn một" an options box ("Mỗi dòng một lựa chọn").
  - "Thêm câu hỏi" is limited to 10 ("Đã đủ 10 câu hỏi.").
  - There is no English-label input. `labelEn` is kept through a save but dropped when the vi label changes.
  - The list is sent only when it differs from the loaded one, so saving other fields never overwrites a list another admin changed.
  - API errors on `registrationQuestions.N.*` show as one list "Câu hỏi {n}: …", on both edit and create.
- **Shared:** labels, `labelEn` and options are normalised to NFC before trim. A decomposed (Unikey "Unicode tổ hợp") option equals the composed answer, and NFC/NFD duplicates are refused. Also exported: `REGISTRATION_QUESTION_ID` and `questionTextLimits`.
- **Admin inbox:**
  - The decision modal shows a "Câu trả lời" table: label column 40%, "Có"/"Không", "—" when empty, line breaks kept. Removed questions keep the label they were answered under.
  - "Xuất Excel" downloads the export (current sub-event filter) at the end of the filter row.
  - Audit label: `registration.export` = "Xuất Excel đăng ký trực tuyến".
- **Client form:**
  - Question fields come after player/partner. Short text and phone are AuthFields (`type="tel"`); a paragraph is a textarea; a choice is a select; yes/no is a tick.
  - Optional questions are marked "(không bắt buộc)" / "(optional)". A required empty question only disables submit.
  - Field errors: "Hãy trả lời câu hỏi này.", "Câu trả lời quá dài.", "Câu trả lời chưa hợp lệ.", "Nhập số điện thoại hợp lệ, ví dụ 0912345678." (en: "Please answer this question.", "This answer is too long.", "This answer is not valid.", "Enter a valid phone number, for example 0912345678.").
  - Any answer the API refuses triggers one page refresh, so changed questions show.
  - Line breaks are sent as LF.
  - The form posts hidden `answerIds` / `answerYesNo`. They are visitor-editable; the API is the authority (unknown ids dropped, every current question checked).
- **Account card:** "Câu trả lời" with a `<dl>` of the answers ("Có"/"Không", line breaks kept), shown only to the registrant. A partner whose account did not register sees none.

## Ops note (lead, 2026-12-01 23:00)
The WSL VM began shutting down whenever no WSL process was running, and the wtt-debt-261127 containers (postgres, redis, s3, mailpit) went down with it. Those containers have no restart policy. The lead restarted them under a keep-alive (`wsl -e sh -c "exec sleep infinity"` in the background) for the rest of W4. Gate runs must check that 5433 and 6380 are open before starting. Optional owner action: give these containers `restart: unless-stopped`, or keep WSL alive during long test runs.
