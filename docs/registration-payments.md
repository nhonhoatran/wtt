# Thanh toán đăng ký — Kamito

> Cập nhật: 2026-12-02 · W4 đã có trong `main` (HEAD `2bcfaf0`): P23a `f035df1`, P23b `252953d`, P23c `255acec`, P23d `268cd8e`, P24a `ba55221`, P24b `f4f9b9e`, P25a `ac05528`, P25b `ca0ab15`, P26a `61bae2c`, P26b `6e328dc`. Giao diện người xem (P24a) và admin (P24b) đã có. Đối tác đôi tự nhập và câu hỏi đăng ký có API (P25a, P26a) và giao diện (P25b, P26b). Ba migration W4 đã có trên `main`, chưa deploy. Cổng hồi quy W4 đang chạy, chưa xanh.
> Nguồn: `packages/db/prisma/schema/{online-registration,tournament-event}.prisma`, migration `20261201120000_add_registration_payments`; `packages/shared/src/{registration-payment,vietqr-payload,payment-settings}.ts`, `media/{media-contract,storage-env}.ts`; `apps/api/src/modules/public-account/registrations/`, `online-registration-admin/registrations/`, `sub-events/`; `apps/worker/src/public-mail/{registration-payment-expiry,account-notice-*}.ts`, `apps/worker/src/processors/payment-receipt-retention.ts`; giao diện: `apps/client/src/components/account/{registration-payment-panel,payment-qr,receipt-upload-form}.tsx`, `apps/admin/src/pages/event-hub/registration-*.tsx` và `online-registration-labels.ts`.
> Quan hệ: luồng duyệt ở [online-registration](./online-registration.md), route và quyền ở [auth-and-rbac](./auth-and-rbac.md#liên-kết-vđv-của-người-xem-phase-16), kho lưu trữ ở [architecture-data-and-media](./architecture-data-and-media.md#biên-lai-thanh-toán-w4).

## Contents
- [Tổng quan](#tổng-quan)
- [Mô hình dữ liệu](#mô-hình-dữ-liệu)
- [Trạng thái thanh toán](#trạng-thái-thanh-toán)
- [Gửi đăng ký có lệ phí](#gửi-đăng-ký-có-lệ-phí)
- [Mã chuyển khoản và QR VietQR](#mã-chuyển-khoản-và-qr-vietqr)
- [Biên lai](#biên-lai)
- [API người xem](#api-người-xem)
- [API admin](#api-admin)
- [Cài đặt lệ phí, hạn và tài khoản nhận](#cài-đặt-lệ-phí-hạn-và-tài-khoản-nhận)
- [Quét hết hạn](#quét-hết-hạn)
- [Thư thông báo](#thư-thông-báo)
- [Lưu giữ biên lai](#lưu-giữ-biên-lai)
- [Khóa](#khóa)
- [Giao diện người xem (P24a)](#giao-diện-người-xem-p24a)
- [Giao diện admin (P24b)](#giao-diện-admin-p24b)
- [Mã lỗi](#mã-lỗi)
- [Vận hành](#vận-hành)
- [Giới hạn đã biết](#giới-hạn-đã-biết)
- [Liên quan](#liên-quan)

## Tổng quan

Nội dung có lệ phí (`SubEvent.entryFeeVnd` > 0) thu theo chuyển khoản thủ công, không có webhook ngân hàng:

1. Người đăng ký gửi đăng ký và nhận mã chuyển khoản `KMT…` cùng thông tin tài khoản (hoặc mã QR).
2. Người đăng ký chuyển đúng số tiền, ghi đúng mã, và có thể tải ảnh biên lai.
3. BTC bấm "Đã nhận tiền" (`paidAt`), rồi mới duyệt. Duyệt khi chưa có "Đã nhận tiền" bị chặn.
4. Quá hạn `paymentDueAt` mà chưa đóng và chưa có biên lai, khi giải chưa kết thúc, hệ thống tự hủy đăng ký.

Nội dung miễn phí (`entryFeeVnd` = 0) giữ luồng cũ, không có bước thanh toán. Một cặp đôi đóng một lần cho cả cặp.

## Mô hình dữ liệu

Migration `20261201120000_add_registration_payments` thêm 11 cột vào `Registration`, 1 cột vào `SubEvent` và 1 cột vào `Event`:

| Cột | Ý nghĩa |
|---|---|
| `Registration.feeVnd` | Lệ phí chụp lúc gửi (VND, số nguyên). 0 = miễn phí. Sửa lệ phí sau đó không đổi giá trị này |
| `Registration.paymentCode` | `KMT` + 6 ký tự lấy từ `23456789ABCDEFGHJKMNPQRSTVWXYZ` (bỏ 0, 1, I, L, O, U). Unique. Chỉ có khi `feeVnd` > 0 |
| `Registration.paymentDueAt` | Hạn đóng = lúc gửi + `Event.paymentDeadlineHours`. Chỉ có khi `feeVnd` > 0 |
| `Registration.paidAt`, `paidById` | BTC ghi đã nhận tiền. Luôn có hoặc không cùng nhau |
| `Registration.receiptKey`, `receiptMime`, `receiptUploadedAt` | Biên lai, lưu riêng tư. Khóa không bao giờ có trong response nào |
| `Registration.refundedAt`, `refundedById` | BTC ghi đã hoàn tiền |
| `Registration.cancelReason` | `REGISTRANT` (người gửi tự hủy) hoặc `PAYMENT_EXPIRED` (quét hết hạn). Chỉ khi `CANCELLED` |
| `SubEvent.entryFeeVnd` | Lệ phí mỗi suất, 0 đến 50 000 000. Mặc định 0 |
| `Event.paymentDeadlineHours` | Số giờ để đóng tiền, 1 đến 336. Mặc định 48 |

Ràng buộc SQL (8 CHECK và 2 index) nằm trong migration, không có trong `*.prisma`. Danh sách tên ở [code-standards](./code-standards.md#database-và-migration).

Hoàn tiền không có cờ riêng: trạng thái `REFUNDED` suy ra từ `refundedAt`.

## Trạng thái thanh toán

Trạng thái **không lưu**. Hàm `registrationPaymentState` (`packages/shared/src/registration-payment.ts`) là nguồn duy nhất; bộ lọc admin (`PAYMENT_WHERE`) phải khớp với hàm này.

| Trạng thái | Điều kiện | Ghi chú |
|---|---|---|
| (không có, `null`) | `feeVnd` = 0 | Đăng ký miễn phí |
| `AWAITING` | `PENDING`, chưa `paidAt` | Chờ đóng tiền |
| `PAID` | `PENDING` hoặc `APPROVED`, đã `paidAt` | Đã đóng |
| `REFUND_NEEDED` | `REJECTED` hoặc `CANCELLED`, đã `paidAt`, chưa `refundedAt` | BTC cần hoàn tiền |
| `REFUNDED` | `REJECTED` hoặc `CANCELLED`, đã `paidAt`, đã `refundedAt` | Đã hoàn |
| `UNPAID` | Khác các trường hợp trên (chưa đóng, không còn `PENDING`) | Ví dụ bị quét hủy, hoặc người gửi tự hủy trước khi đóng |

## Gửi đăng ký có lệ phí

`POST /api/v1/public/account/registrations` (chi tiết và các lỗi khác ở [online-registration](./online-registration.md#api-người-xem)). Với nội dung có `entryFeeVnd` > 0, trong cùng một transaction:

1. Chưa có tài khoản nhận đầy đủ: 409 `PAYMENT_UNAVAILABLE`, không tạo dòng nào.
2. Snapshot `feeVnd`, cấp `paymentCode` (kiểm trùng trước, unique index là chốt) và `paymentDueAt = lúc gửi + paymentDeadlineHours`.
3. Chặn đóng trùng: nếu có dòng `PENDING` cùng nội dung, chứa một VĐV trong `playerIds`, và (người gửi là người đứng tên, hoặc dòng đó chứa một VĐV người gửi sở hữu), thì 409 `REGISTRATION_EXISTS`.
4. Nếu người khác đã có dòng `PENDING` chứa VĐV này: vẫn nhận, gắn cờ `DUPLICATE_PENDING`. Điều này đúng cả với nội dung có phí, trừ trường hợp ở bước 3.

Nội dung miễn phí: bước 2 bỏ qua, bước 3 chỉ tính dòng do chính người gửi đứng tên.

**Đôi có đối tác tự nhập** (P25a): cặp chỉ có một VĐV có `playerId` (người gửi), nên bước 3 chặn đúng khi người gửi đăng ký lại cặp đó. Đối tác chưa có hồ sơ không có `playerId`, nên đăng ký của đối tác từ tài khoản riêng sau này không bị bước 3 chặn. Xem [giới hạn #13](#giới-hạn-đã-biết).

### Trường `payment` trong response người xem

| Trường | Ghi chú |
|---|---|
| `feeVnd`, `code`, `dueAt`, `state`, `paidAt` | Trạng thái suy ra như trên |
| `receiptUploadedAt` | Thời điểm biên lai gần nhất. Không có khóa lưu trữ |
| `canUploadReceipt` | `true` khi `AWAITING`, còn trước `dueAt`, người xem có quyền, và nơi lưu riêng tư đã cấu hình |
| `transfer` | `{ bankName, bin, accountNumber, accountName, qrPayload }`, hoặc `null`. Chỉ hiện khi `AWAITING`, còn trước `dueAt`, và người xem là người đăng ký hoặc chủ VĐV đứng tên |

Thông tin chuyển khoản không phụ thuộc nơi lưu biên lai: thiếu nơi lưu riêng tư thì vẫn hiện số tài khoản, chỉ tắt tải biên lai.

Response cũng có `cancelReason`, để người xem biết dòng bị hủy vì lý do nào.

## Mã chuyển khoản và QR VietQR

- Payload được dựng ngay trong server (`buildVietQrPayload`, `packages/shared/src/vietqr-payload.ts`). Không gọi dịch vụ bên thứ ba, không gửi số tài khoản hay mã ra ngoài.
- Cấu trúc EMVCo: `00` phiên bản `01`; `01` loại khởi tạo `12` (động, số tiền cố định); `38` tài khoản thụ hưởng (GUID NAPAS `A000000727`, BIN và số tài khoản, dịch vụ `QRIBFTTA`); `53` tiền tệ `704`; `54` số tiền = `feeVnd`; `58` `VN`; `62/08` nội dung = `paymentCode`; `63` CRC-16/CCITT-FALSE.
- Nội dung chuyển khoản tối đa 25 ký tự ASCII chữ, số và khoảng trắng. Mã `KMT…` đáp ứng.
- **Tiền tố** lấy từ `payment.memoPrefix` (mặc định `KMT`; xem [Tiền tố mã](#tiền-tố-mã-paymentmemoprefix-v3-03b)). Mã đăng ký có dạng `{tiền tố}` + 6 ký tự. Mã hội viên dùng cùng tiền tố với chữ `HV` ở giữa, xem [membership-fees](./membership-fees.md#mã-chuyển-khoản-và-tiền-tố).
- Hằng `VIETQR_POINT_OF_INITIATION` (`12`) là một chỗ duy nhất. Nguồn tham khảo không thống nhất về hành vi của app ngân hàng. Nếu bài kiểm quét của chủ tài khoản thất bại, đổi hằng này trong code rồi build và deploy lại.
- Client vẽ QR từ `qrPayload` bằng `lean-qr` trên server, thành SVG nội tuyến (P24a). Chi tiết ở [giao diện người xem](#giao-diện-người-xem-p24a).

## Biên lai

Route: `PUT /api/v1/public/account/registrations/:id/receipt`. Body là byte ảnh thô (JSON parser bỏ qua `image/*`). Guard giống mọi route tài khoản người xem: `SsrInternalGuard` và `PublicSessionGuard`, cộng bucket `account-write`.

| Quy tắc | Giá trị |
|---|---|
| Định dạng | `Content-Type` thuộc `image/jpeg`, `image/png`, `image/webp`, và magic bytes phải khớp (JPEG `FF D8 FF`, PNG chữ ký 8 byte, WebP `RIFF….WEBP`). Khác thì từ chối |
| Dung lượng | Tối đa 1 MiB (1 048 576 byte). Kiểm cả khi có `Content-Length` (từ chối trước khi đọc) và khi body chunked (đếm byte khi stream) |
| Thời điểm | Chỉ khi `AWAITING` và trước `paymentDueAt`. Biên lai mới thay biên lai cũ; object cũ được xóa sau khi commit |
| Ai được gửi | Người đăng ký, hoặc chủ VĐV đứng tên. Người khác nhận 404 |
| Lưu ở đâu | `private/payment-receipts/<registrationId>/<uuid>` trong `S3_INCOMING_BUCKET`, hoặc trong `UPLOAD_LOCAL_DIR` với driver `local`. Không có URL công khai |
| Audit | `registration.receipt.upload` với `{ mime, size }` |
| Kết quả | 200 với `data` là view người xem. Không có khóa lưu trữ |

Nơi lưu biên lai phải là riêng tư. Thiếu thì fail closed: xem [Lưu trữ và fail closed](./architecture-data-and-media.md#biên-lai-thanh-toán-w4).

Biên lai gửi trước hạn không tự hủy dòng quét: dòng giữ `PENDING` cho đến khi BTC quyết định.

## API người xem

Các route còn lại (lookup, claims, danh sách, hủy) ở [online-registration](./online-registration.md#api-người-xem). Phần thanh toán:

| Method | Path | Bucket | Thành công | Ghi chú |
|---|---|---|---|---|
| PUT | `registrations/:id/receipt` | `account-write` | 200 | Xem [Biên lai](#biên-lai) |
| POST | `registrations/:id/cancel` | `account-write` | 200 | Dòng đã đóng tiền thành `REFUND_NEEDED`. Ghi `cancelReason` `REGISTRANT` |

- Người gửi hoặc chủ VĐV đứng tên được hủy khi dòng còn `PENDING`, dù đã đóng tiền hay chưa.
- Hủy của người xem không gửi thư.

## API admin

Mọi route: `/api/v1/admin/registrations/:id/...`, quyền `tournaments.update` (chỉ ADMIN). `RESULTS_OPERATOR` nhận 403, vì vai trò này chỉ có `tournaments.list` và `tournaments.read`.

| Method | Path | Điều kiện và kết quả | Audit |
|---|---|---|---|
| POST | `payment/confirm` | Chỉ khi `feeVnd` > 0 và `PENDING`. Đã `PAID` mà vẫn `PENDING` thì trả 200 và không ghi thêm dòng audit. Status khác `PENDING`: 409 `REGISTRATION_NOT_PENDING`. Miễn phí: 409 `PAYMENT_NOT_REQUIRED` | `registration.payment.confirm` |
| POST | `payment/unconfirm` | Hoàn tác "Đã nhận tiền" của dòng đã đóng, chưa hoàn, đang `PENDING`, `REJECTED` hoặc `CANCELLED`. Dòng chưa đóng: 200, không làm gì. `APPROVED` hoặc đã hoàn: 409 `REGISTRATION_NOT_PENDING`. Miễn phí: 409 `PAYMENT_NOT_REQUIRED` | `registration.payment.unconfirm` |
| POST | `payment/refunded` | Ghi `refundedAt` cho dòng đã đóng và `REJECTED` hoặc `CANCELLED`. Đã hoàn: trả 200, không ghi thêm. Khác: 409 `REFUND_NOT_NEEDED` | `registration.payment.refund` |
| GET | `receipt` | Trả byte ảnh. Xem bảng dưới | Không |

Mọi thao tác `payment/*` chỉ khóa dòng `Registration` và chạy lặp an toàn (idempotent).

**Không có trạng thái "miễn phí" riêng.** Khi BTC miễn lệ phí cho một người, BTC vẫn bấm "Đã nhận tiền" (`payment/confirm`). Audit ghi người bấm và thời điểm.

**Cổng duyệt.** `POST /admin/registrations/:id/approve` trả 409 `PAYMENT_NOT_CONFIRMED` khi `feeVnd` > 0 và chưa có `paidAt`. `POST …/reject` trả `data.refundNeeded`, bằng `true` khi dòng đã có `paidAt` lúc từ chối.

**Biên lai (GET `…/receipt`).** Chỉ trả khi khóa nằm đúng thư mục của dòng (`private/payment-receipts/<id>/`), mime thuộc danh sách cho phép và có `paymentCode`.

| Tình huống | Kết quả |
|---|---|
| Không có biên lai, khóa sai thư mục, mime lạ, hoặc object không tồn tại | 404 `RECEIPT_NOT_FOUND` |
| Lỗi storage khác, hoặc cấu hình sai | 500 (qua bộ lọc lỗi chung, có log) |
| Thành công | Header: `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, `Cross-Origin-Resource-Policy: same-origin`, `Content-Disposition: inline; filename="<paymentCode>.<ext>"` |

**Hộp đến (`GET /admin/registrations`).** Bộ lọc `filter[payment]` và `filter[code]` ghép với `status` bằng AND.

| Bộ lọc | Giá trị | Quy tắc |
|---|---|---|
| `payment` | `AWAITING`, `PAID`, `REFUND_NEEDED` | Cùng điều kiện với bảng trạng thái. `AWAITING` sắp theo `paymentDueAt` tăng dần; các bộ lọc khác sắp theo `createdAt` |
| `code` | Chuỗi tự do | Chuẩn hóa: bỏ khoảng trắng và `-`, viết hoa, bỏ tiền tố `KMT` nếu có. Không phải mã hợp lệ thì trang rỗng, không trả 400 |

Mỗi dòng có khối `payment` gồm `state`, `code`, `dueAt`, `paidAt`, và `cancelReason`.

## Cài đặt lệ phí, hạn và tài khoản nhận

### Tài khoản nhận (nhóm `payments`, chỉ ADMIN)

| Key | Mặc định | Quy tắc |
|---|---|---|
| `payment.bank.bin` | `NONE` (hiển thị "Chưa chọn") | Một trong 12 ngân hàng trong `VIETQR_BANKS` |
| `payment.bank.accountNumber` | trống | 6 đến 19 ký tự, chữ số hoặc chữ in hoa, không khoảng trắng. Tự chuyển thành chữ in hoa |
| `payment.bank.accountName` | trống | Tối đa 50 ký tự, không có ký tự điều khiển hay ký tự bidi |

Tài khoản được coi là **đủ** (`bankAccountFrom`) khi cả ba trường hợp lệ và không rỗng. Thiếu một trong ba thì không hiện thông tin chuyển khoản và không gửi được đăng ký có phí.

### Tiền tố mã (`payment.memoPrefix`, V3 03b)

| Key | Nhóm | Mặc định | Quy tắc |
|---|---|---|---|
| `payment.memoPrefix` | payments | `KMT` | 2 đến 6 chữ in hoa hoặc số, không có khoảng trắng, không kết thúc bằng `HV`. Tự chuyển thành chữ in hoa khi lưu |

- Đổi tiền tố chỉ áp cho mã cấp sau đó. Mã đã cấp giữ tiền tố cũ và vẫn tra được theo mã đầy đủ (trong ô tìm mã của admin và trong dòng sao kê).
- Lúc gửi đăng ký, tiền tố được đọc một lần cho mỗi yêu cầu. Danh sách đăng ký của admin trả thêm `paymentCodePrefix`.
- Đổi tiền tố trước khi thu khoản đầu tiên (xem [vận hành hội viên](./membership-fees.md#vận-hành)). Sau khi rollback code cũ, chỉ mã `KMT` còn tra được theo ô tìm kiếm; mã cấp theo tiền tố khác không còn tìm được bằng mã. Ghi chú này cũng có trong [migration V3](./architecture-data-and-media.md#migration-v3-2026-12-07).

### Lệ phí nội dung (`SubEvent.entryFeeVnd`)

- Đặt khi tạo nội dung, khi tạo hàng loạt (`defaults.entryFeeVnd`), và khi sửa nội dung.
- Lệ phí > 0 cần tài khoản đủ, trừ khi giữ nguyên giá trị cũ. Thiếu: 422 `PAYMENT_ACCOUNT_MISSING`, kèm `fields.entryFeeVnd`. Lệ phí 0 không cần tài khoản.
- Thay đổi được ghi audit `subEvent.update` với `before.entryFeeVnd` và `after`.
- Đăng ký đã gửi giữ lệ phí cũ (snapshot). Lệ phí mới chỉ áp dụng cho đăng ký gửi sau đó.
- Xóa nội dung có đăng ký đã đóng tiền (`paidAt` khác `NULL`): 409 `SUB_EVENT_HAS_PAYMENTS`. Kiểm này đứng sau `SUB_EVENT_HAS_ENTRIES`.

### Hạn đóng tiền (`Event.paymentDeadlineHours`)

- Số nguyên từ 1 đến 336, mặc định 48. Sửa qua body của giải (`PATCH /admin/events/:id`).
- Áp dụng cho đăng ký gửi sau khi đổi. Đăng ký cũ giữ `paymentDueAt` đã chụp.

## Quét hết hạn

- Job lặp `registration-payment-expiry-5min` (hằng `REGISTRATION_PAYMENT_EXPIRY_JOB`, chu kỳ 5 phút) chạy trên queue `public-mail` của worker.
- Một lần quét hủy các dòng thỏa **đủ** điều kiện:
  - `PENDING`, `feeVnd` > 0, chưa `paidAt`, chưa có `receiptUploadedAt`;
  - `paymentDueAt` đã qua;
  - giải chưa kết thúc: `endDate` không trước ngày hôm nay (UTC).
- Tối đa 100 dòng mỗi lần, theo `paymentDueAt` tăng dần. Phần còn lại chờ lần sau.
- `UPDATE` lặp lại đủ điều kiện dưới khóa dòng. Nếu BTC đã xác nhận, người gửi đã hủy, hoặc vừa có biên lai, dòng đó bị bỏ qua.
- Mỗi dòng bị hủy: `status` `CANCELLED`, `cancelReason` `PAYMENT_EXPIRED`, `cancelledAt`, cùng audit SYSTEM `registration.expire` trong cùng transaction.
- Sau commit, mỗi dòng xếp một thư id-only (`{ kind: REGISTRATION, id }`). Lỗi xếp hàng chỉ được đếm và ghi log theo id. Job redrive gửi bù (xem [Thư thông báo](#thư-thông-báo)).
- Biên lai gửi trước hạn: dòng giữ `PENDING`, BTC quyết định.
- Đăng ký đã bị quét hủy không mở lại. Duyệt và xác nhận chỉ áp dụng cho `PENDING`, và không có route nào đặt lại `PENDING`.
- Khi giải đã kết thúc, dòng không còn trong phạm vi quét, kể cả khi chưa đóng tiền.

## Thư thông báo

| Thư | Khi nào | Nội dung đặc biệt |
|---|---|---|
| Hết hạn (`EXPIRED`) | Quét hủy vì `PAYMENT_EXPIRED` | Tiêu đề "Đăng ký thi đấu đã hủy vì hết hạn chuyển khoản". Có câu "Nếu bạn đã chuyển khoản, hãy liên hệ ban tổ chức." (vi và en) |
| Từ chối (`REJECTED`) | BTC từ chối | Thêm dòng hoàn tiền khi lúc gửi thư dòng đã có `paidAt` và chưa `refundedAt`. Không có số tiền và số tài khoản |
| Duyệt, từ chối khác | Như [online-registration](./online-registration.md#thư-thông-báo) | Không đổi |

- **Không gửi thư**: người gửi tự hủy (`REGISTRANT`), và BTC xác nhận đã nhận tiền.
- Redrive (job `account-notice-redrive`, mỗi 15 phút) cũng nhặt dòng `CANCELLED` có `PAYMENT_EXPIRED` và `notifiedAt` còn trống, trong khoảng 10 phút đến 7 ngày sau `cancelledAt`.

## Lưu giữ biên lai

Job dọn media (`cleanup-expired-intents`, chạy theo `MEDIA_CLEANUP_INTERVAL_MINUTES`, mặc định 15 phút) cũng dọn biên lai (`cleanupExpiredReceipts`):

- Chọn dòng có `receiptKey` và giải có `endDate` trước ngày (hôm nay UTC − 30 ngày). Tức là xóa từ 00:00 UTC ngày thứ 31 sau ngày kết thúc. Không phụ thuộc trạng thái dòng.
- Xóa object trước, rồi xóa `receiptKey`, `receiptMime`, `receiptUploadedAt` với điều kiện `receiptKey` vẫn đúng. Nếu tiến trình dừng giữa chừng, lần sau xóa lại; xóa object là idempotent.
- Chỉ xóa khóa bắt đầu bằng `private/payment-receipts/`. Khóa khác bị bỏ qua và ghi cảnh báo.
- Tối đa 200 dòng mỗi lần.
- Dòng đã đóng tiền vẫn giữ `paidAt`, `paidById` và các trường tiền. Chỉ mất biên lai.
- **Quét biên lai mồ côi** (`sweepOrphanReceipts`, cùng job): liệt kê `private/payment-receipts/`, theo thư mục `<id đăng ký>/`. Với mỗi thư mục có id hợp lệ: xóa mọi object không phải `receiptKey` hiện tại của dòng, hoặc xóa hết nếu dòng đã mất (xóa cascade, crash sau khi tải lên). Với dòng còn: object khác `receiptKey` và già hơn 1 giờ bị xóa (lượt tải có thể sắp commit). Với dòng đã mất (xóa cascade, restore DB, nhầm database): cả thư mục chỉ bị xóa sau **7 ngày** kể từ object mới nhất của nó, vì biên lai là bằng chứng chuyển khoản. Cầu dao: nếu một lần quét thấy hơn 20 thư mục không có dòng, hoặc hơn một nửa số thư mục đã xét không có dòng, thì không xóa thư mục nào thuộc loại này, ghi log mức error và báo error tracking (dấu hiệu database sai hoặc vừa restore). Object không có thời gian sửa đổi không bao giờ bị đụng. Dấu `/` cuối prefix là ranh giới: id `abc` không bao giờ xóa `abc1/`; thư mục không có dạng UUID bị bỏ qua. Mỗi lần đọc 500 khóa và nhớ con trỏ trong tiến trình, nên prefix lớn được quét dần. Chỉ đọc DB, không bao giờ đổi trạng thái đăng ký; lỗi lưu trữ chỉ được đếm và thử lại lần sau. Xóa object vẫn tách khỏi hủy đăng ký.
- Tải lên có ngân sách lưu trữ 3,5 giây (nằm trong `API_FETCH_TIMEOUT_MS` 5 giây của client; ngân sách không gồm bước kiểm tra trước và giao dịch DB, nên hiếm khi client có thể hết hạn trong lúc server vẫn ghi xong: gửi lại sẽ thay biên lai). Client S3 có timeout kết nối 5 giây và timeout request 30 giây. Vượt ngân sách: 503 `SERVICE_UNAVAILABLE`, chưa ghi `receiptKey`; object đến muộn bị xóa ngay khi ghi xong, quét mồ côi là lưới an toàn.
- **Chưa làm (chờ quyết định):** dọn dữ liệu cá nhân của đăng ký `PENDING` không bao giờ được quyết định và của VĐV mới (`NEW_PROFILE`) của đối tác/người nhận (ngày sinh, giới tính). Chủ sở hữu chưa chọn số ngày và mốc thời gian (ngày tạo, ngày kết thúc giải hay mốc khác); không có job, không migration.
- Lỗi lưu trữ (ví dụ worker thiếu `S3_INCOMING_BUCKET`) được đếm là lỗi, không làm sập job. Mỗi lần có lỗi ghi một cảnh báo. Log chỉ có id và số đếm; khóa biên lai được che.

## Khóa

- Thứ tự khóa chung: [online-registration](./online-registration.md#khóa-và-đồng-thời).
- Xác nhận, unconfirm, hoàn tiền, người xem tải biên lai, và người gửi hủy đều khóa dòng `Registration` (`lockRegistrationForUpdate`) và ghi audit trong cùng transaction. Admin đọc biên lai (`GET …/receipt`) không khóa.
- Quét hết hạn chỉ `UPDATE` dòng `Registration` và ghi audit SYSTEM trong cùng transaction. Không khóa `SubEvent` hay `Player`.
- **Deadlock hiếm với gộp VĐV.** Gộp khóa dòng `Registration` theo thứ tự id tăng dần. Quét `UPDATE` nhiều dòng không sắp thứ tự id, nên hai bên có thể chờ nhau. Postgres hủy một bên với `40P01`:
  - bên gộp nhận 409 `CONCURRENT_UPDATE_RETRY` (bộ ánh xạ lỗi DB) và thử lại;
  - lượt quét đó lỗi và được ghi log; lượt 5 phút sau xử lý phần còn lại.
  - Đây là kết luận của review P23d (M5), chưa tái hiện được trong test.

## Giao diện người xem (P24a)

Thẻ thanh toán nằm trong thẻ mỗi đăng ký có lệ phí ở `/account`. Mọi chi tiết giao diện (trạng thái, nội dung, sao chép, QR, biên lai, hộp hủy) ở [public-site](./public-site-account-viewer.md#thanh-toán-đăng-ký-w4-p24a). Phần do API quyết định:

- Số tài khoản, chủ tài khoản, nội dung chuyển khoản và QR chỉ có khi `payment.transfer` khác `null` (đang `AWAITING`, còn trước `paymentDueAt`, người xem là người đăng ký hoặc chủ VĐV).
- Ảnh biên lai gửi từ trình duyệt đã thu nhỏ (cạnh dài tối đa 1600 px, JPEG, dưới 900 000 byte), nên luôn dưới giới hạn 1 MiB của API. Trình duyệt không giải mã được ảnh (ví dụ HEIC) thì không gửi.
- Form đăng ký hiện dòng "Lệ phí: … / VĐV" (hoặc "/ cặp") và "chuyển khoản trong … giờ" khi nội dung đã chọn có phí.

## Giao diện admin (P24b)

Tab "Đăng ký trực tuyến" trong hub giải. Chỉ có cột, bộ lọc và ô tìm mã khi giải có nội dung có phí, hoặc khi đã có dòng mang thanh toán. Giải miễn phí vẫn như trước.

| Phần | Hành vi |
|---|---|
| Cột "Thanh toán" | Số tiền; mã `KMT…` (bấm để sao chép); nhãn trạng thái; "Hạn …", hoặc "Hết hạn …" (cảnh báo) khi `AWAITING` đã qua hạn; "Có ảnh chuyển khoản" khi có biên lai |
| Nút trên dòng | Thứ tự: **Duyệt** → **Đã nhận tiền** / **Hủy xác nhận** / **Đã hoàn tiền** → **Từ chối** (nút đỏ, cuối cùng). Mọi nút hỏi xác nhận và nhắc số tiền, mã |
| Duyệt bị khóa | Khi chưa "Đã nhận tiền": nút vô hiệu, tooltip "Chưa xác nhận đã nhận tiền" |
| Hủy xác nhận | Có cả ở dòng "Cần hoàn tiền", để sửa khi bấm nhầm. Quá hạn và không có biên lai: hộp xác nhận cảnh báo đăng ký sẽ tự hủy trong vài phút |
| Lỗi khi ghi | 409, quá thời gian hoặc mất mạng: bảng được làm mới |
| Từ chối dòng đã đóng | Hộp cảnh báo dòng sẽ thành "Cần hoàn tiền" |
| Bộ lọc "Thanh toán" | Chờ chuyển khoản / Đã thanh toán / Cần hoàn tiền. Kết hợp với "Trạng thái" bằng AND. Chọn "Cần hoàn tiền" thì bỏ bộ lọc trạng thái. Đổi bộ lọc về trang 1 |
| Tìm theo mã | Ô trên hàng nội dung. Tìm toàn giải, không phụ thuộc trạng thái dòng. Dán cả dòng sao kê thì lấy **mã `KMT…` đầu tiên** trong dòng; dòng có nhiều mã chỉ tìm mã đầu. Không tìm thấy: "Không có đăng ký nào có mã {mã}." |
| Hộp quyết định | Tóm tắt: lệ phí, mã (sao chép được), hạn, ảnh biên lai xem trước hoặc "—". Khối đối tác tự nhập và "Câu trả lời" nằm trong cùng hộp, xem [online-registration](./online-registration.md#giao-diện-đối-tác-và-quyết-định-p25b) |
| Lệ phí và hạn | Ô "Lệ phí" trong sửa nội dung, danh sách ("Lệ phí: …" ở dòng "Nội dung") và tạo hàng loạt ("Lệ phí mặc định", mặc định 0). Nhập có nhóm chữ số; dán "150.000,50" hoặc "150,000.00" đều thành 150000; xóa ô thì gửi 0. "Hạn chuyển khoản" (giờ) trong cửa sổ đăng ký của giải, mặc định 48 khi tạo giải |
| Cài đặt | Nhóm "Thanh toán": số tài khoản, chủ tài khoản, ngân hàng (xem [bảng cài đặt](#tài-khoản-nhận-nhóm-payments-chỉ-admin)) |
| Nhật ký | Nhãn: "Gửi ảnh chuyển khoản", "Xác nhận đã nhận lệ phí", "Hủy xác nhận lệ phí", "Ghi nhận đã hoàn lệ phí", "Hủy đăng ký vì hết hạn chuyển khoản", "Xuất Excel đăng ký trực tuyến" (`registration.export`) |

- File Excel dùng cùng nhãn thanh toán với màn admin; thêm "Chưa thanh toán" cho dòng từ chối hoặc tự hủy khi chưa trả (xem [online-registration](./online-registration.md#câu-hỏi-đăng-ký-và-xuất-excel-p26a)).
- Không có trạng thái "miễn phí" riêng, như đã nói ở [API admin](#api-admin).

## Mã lỗi

### Người xem (`PublicAccountErrorCode`)

| Mã | HTTP | Khi nào |
|---|---|---|
| `PAYMENT_UNAVAILABLE` | 409 | Nội dung có phí nhưng tài khoản nhận chưa đủ. Không tạo đăng ký |
| `PAYMENT_NOT_AWAITING` | 409 | Đăng ký không còn `AWAITING`, hoặc đã qua hạn (khi gửi biên lai) |
| `RECEIPT_INVALID` | 415 | Content-Type không thuộc danh sách, không khớp magic bytes, hoặc body rỗng |
| `RECEIPT_TOO_LARGE` | 413 | Quá 1 MiB, khai báo hoặc đếm khi nhận |
| `RECEIPT_UPLOAD_UNAVAILABLE` | 503 | Không có nơi lưu riêng tư (fail closed) |
| `REGISTRATION_EXISTS` | 409 | Cặp đã có đăng ký `PENDING` của người gửi, xem [Gửi đăng ký](#gửi-đăng-ký-có-lệ-phí) |

### Admin (mã trả về trong body)

| Mã | HTTP | Khi nào |
|---|---|---|
| `PAYMENT_NOT_CONFIRMED` | 409 | Duyệt khi nội dung có phí và chưa "Đã nhận tiền" |
| `PAYMENT_NOT_REQUIRED` | 409 | Thao tác thanh toán trên đăng ký miễn phí |
| `REFUND_NOT_NEEDED` | 409 | Ghi hoàn tiền cho dòng chưa đóng, hoặc còn `PENDING`/`APPROVED` |
| `REGISTRATION_NOT_PENDING` | 409 | Xác nhận, unconfirm hoặc các thao tác khác trên dòng không ở trạng thái cho phép |
| `RECEIPT_NOT_FOUND` | 404 | Không có biên lai hợp lệ để xem |
| `PAYMENT_ACCOUNT_MISSING` | 422 | Đặt lệ phí > 0 khi tài khoản nhận chưa đủ (`fields.entryFeeVnd`) |
| `SUB_EVENT_HAS_PAYMENTS` | 409 | Xóa nội dung có đăng ký đã đóng tiền |

## Vận hành

### Trước sự kiện có lệ phí đầu tiên (chủ sở hữu)

- [ ] Nhập `payment.bank.bin`, `payment.bank.accountNumber`, `payment.bank.accountName` trên `/settings` (ADMIN).
- [ ] Quét mã QR bằng **ba** ứng dụng ngân hàng trên staging. Số tiền, nội dung `KMT…` và tên người nhận phải hiện đúng. Nếu không quét được, xem [Mã chuyển khoản và QR](#mã-chuyển-khoản-và-qr-vietqr).
- [ ] Đối chiếu **12 BIN** trong `VIETQR_BANKS` (`packages/shared/src/payment-settings.ts`) với danh sách NAPAS hiện hành. Code ghi nguồn là danh sách SBV ngày 2023-12-31. Danh sách là dữ liệu, không phải logic, nên sửa được trong code.
- [ ] Cấu hình `S3_INCOMING_BUCKET` là bucket riêng tư, khác `S3_BUCKET`, cho cả api và worker. Xem [deployment-guide](./deployment-env-reference.md#bucket-công-khai).
- [ ] Thử trên staging: gửi đăng ký có phí, tải biên lai, BTC xác nhận, duyệt; và để một đăng ký quá hạn để kiểm quét hủy và thư.

### Migration

- Chỉ thêm cột và CHECK, không đổi dữ liệu có sẵn. Mọi dòng cũ có `feeVnd` = 0 và mọi cột thanh toán `NULL`.
- Chạy ngoài giờ thi đấu. Migration giữ khóa ngắn trên `Event`, `Registration` và `SubEvent`.
- Thứ tự: migration trước, rồi api và worker (code mới đọc các cột này).
- W4 có ba migration, cả ba đã có trên `main` và deploy cùng lúc sau cổng W4:
  1. `20261201120000_add_registration_payments` (P23a, phần thanh toán);
  2. `20261201130000_add_registration_proposed_partner` (P25a, bốn cột đối tác tự nhập và CHECK `Registration_partner_shape_check`);
  3. `20261201140000_add_registration_questions` (P26a, `Event.registrationQuestions`, `Registration.answers` và hai CHECK mảng).
- Migration 3 đặt CHECK dạng `CHECK (...)` không `NOT VALID`, nên mỗi CHECK quét bảng dưới khóa `ACCESS EXCLUSIVE` trên `Event` hoặc `Registration`. Chạy lúc vắng, không trong giờ thi đấu.

### Rollback

Chỉ dùng khi chưa có đăng ký nào đóng tiền, gửi biên lai, nhập đối tác tự nhập hoặc trả lời câu hỏi. Rollback xóa dữ liệu của các cột này. Chạy theo thứ tự ngược lại: P26a, P25a, rồi P23a.

```sql
-- P26a: 20261201140000_add_registration_questions (xóa mọi đáp án đã lưu)
ALTER TABLE "Registration" DROP CONSTRAINT "Registration_answers_array_check";
ALTER TABLE "Event" DROP CONSTRAINT "Event_registrationQuestions_array_check";
ALTER TABLE "Registration" DROP COLUMN "answers";
ALTER TABLE "Event" DROP COLUMN "registrationQuestions";

-- P25a: 20261201130000_add_registration_proposed_partner (xóa tên đối tác tự nhập đã lưu)
ALTER TABLE "Registration" DROP CONSTRAINT "Registration_partner_shape_check";
ALTER TABLE "Registration" DROP COLUMN "partnerBirthDate", DROP COLUMN "partnerClub", DROP COLUMN "partnerFullName", DROP COLUMN "partnerGender";

-- P23a: 20261201120000_add_registration_payments
ALTER TABLE "Registration" DROP CONSTRAINT "Registration_cancel_reason_check", DROP CONSTRAINT "Registration_receipt_check",
  DROP CONSTRAINT "Registration_refund_check", DROP CONSTRAINT "Registration_paid_by_check",
  DROP CONSTRAINT "Registration_payment_shape_check", DROP CONSTRAINT "Registration_fee_check";
ALTER TABLE "SubEvent" DROP CONSTRAINT "SubEvent_entry_fee_check";
ALTER TABLE "Event" DROP CONSTRAINT "Event_payment_deadline_check";
DROP INDEX "Registration_status_paymentDueAt_idx"; DROP INDEX "Registration_paymentCode_key";
ALTER TABLE "Registration" DROP COLUMN "cancelReason", DROP COLUMN "feeVnd", DROP COLUMN "paidAt", DROP COLUMN "paidById",
  DROP COLUMN "paymentCode", DROP COLUMN "paymentDueAt", DROP COLUMN "receiptKey", DROP COLUMN "receiptMime",
  DROP COLUMN "receiptUploadedAt", DROP COLUMN "refundedAt", DROP COLUMN "refundedById";
ALTER TABLE "SubEvent" DROP COLUMN "entryFeeVnd";
ALTER TABLE "Event" DROP COLUMN "paymentDeadlineHours";
DROP TYPE "RegistrationCancelReason";
```

- SQL P23a lấy từ báo cáo `reports/fullstack-developer-261201-p23a-payment-foundation.md`. SQL P25a và P26a lấy từ báo cáo `fullstack-developer-261201-p25a-proposed-partner-backend.md` và `fullstack-developer-261201-p26a-registration-questions-backend.md`.
- Báo cáo ghi các migration đã áp vào DB `_test`. SQL rollback chưa được chạy trên DB thật.
- Sau SQL: `pnpm --filter @kamito/db exec prisma migrate resolve --rolled-back <tên migration>` cho từng migration đã rollback, rồi deploy bản build trước W4.
- Biên lai đã nằm trong `S3_INCOMING_BUCKET` không bị SQL này xóa. Xóa tay theo prefix `private/payment-receipts/` nếu cần.

### Lưu trữ và proxy

- Bucket riêng tư: xem [Lưu trữ và fail closed](./architecture-data-and-media.md#biên-lai-thanh-toán-w4). Lifecycle rule chỉ áp cho `incoming/`. Không đặt rule nào cho `private/payment-receipts/`, vì xóa biên lai là việc của ứng dụng.
- Proxy phía trước: route `PUT …/registrations/:id/receipt` nhận body tối đa 1 MiB. Mọi lớp proxy trước API phải cho phép tối thiểu 1 MiB cho route này. Repo không có cấu hình proxy cho `/api/v1/public/`: `docker/admin-nginx.conf` chỉ chuyển route admin, auth và media công khai. Giới hạn JSON của API (`JSON_BODY_LIMIT`) không áp dụng cho body ảnh.
- Client gửi biên lai bằng `fetch` với body là byte ảnh. `fetch` tự đặt `Content-Length` theo buffer (`public-auth-api.ts`). Đường đi thật qua proxy chưa kiểm trên staging.

## Giới hạn đã biết

| # | Giới hạn | Trạng thái |
|---|---|---|
| 1 | Giao diện thanh toán (P24a, P24b). Giao diện đối tác tự nhập và câu hỏi đăng ký đã có (P25b, P26b) | Đã có trên `main` |
| 2 | Không có webhook ngân hàng. Đối soát bằng tay | Chủ đích (quyết định Session 3) |
| 3 | Crash giữa lúc ghi storage và commit để lại object mồ côi, và không có job dọn object không có dòng DB. Commit không rõ kết quả về lý thuyết cũng có thể để lại object | W8 |
| 4 | BTC vẫn xác nhận được sau hạn, cho đến khi quét chạy (tối đa khoảng 5 phút) | Chủ đích |
| 5 | Quét 100 dòng mỗi 5 phút. Nếu tồn đọng lớn, phải chờ nhiều lượt | Chấp nhận |
| 6 | Mã QR chưa được kiểm trên ứng dụng ngân hàng thật | Chờ bài kiểm của chủ tài khoản |
| 7 | Danh sách BIN lấy theo nguồn ghi trong code, chưa đối chiếu lại | Việc vận hành |
| 8 | Hoàn tiền chỉ là ghi nhận (`refundedAt`). Ứng dụng không chuyển tiền | Chủ đích |
| 9 | Rollback SQL của cả ba migration W4 chưa chạy trên DB thật | Chưa kiểm |
| 10 | Lỗi xếp hàng thư chỉ được đếm. Redrive gửi bù trong 7 ngày | Chấp nhận |
| 11 | Biên lai bị xóa sau 30 ngày kể từ khi giải kết thúc, không khôi phục được | Chủ đích |
| 12 | Giải đã kết thúc mà đăng ký vẫn `PENDING`, chưa đóng: quét không chạm tới, BTC phải từ chối bằng tay | Chủ đích |
| 13 | Đôi có đối tác tự nhập, sau đó đối tác có tài khoản và đăng ký cùng cặp từ tài khoản của mình trên nội dung có phí. Bước 3 không chặn vì đơn đầu không có `playerId` của đối tác, nên hai đơn cùng đóng tiền. Hai bên không thấy đơn của nhau, BTC thấy cả hai và hoàn một bằng tay | Đã biết, chưa xử lý |

## Liên quan

- [online-registration.md](./online-registration.md): luồng đăng ký, duyệt, API và lỗi chung
- [membership-fees.md](./membership-fees.md): hội viên năm, mã và QR hội phí, điều kiện đăng ký (V3)
- [public-site.md](./public-site-account-viewer.md#thanh-toán-đăng-ký-w4-p24a): thẻ thanh toán và form biên lai trên `/account`
- [auth-and-rbac.md](./auth-and-rbac.md#liên-kết-vđv-của-người-xem-phase-16): route, bucket, quyền và audit
- [architecture-data-and-media.md](./architecture-data-and-media.md#biên-lai-thanh-toán-w4): prefix biên lai, fail closed, lưu giữ
- [deployment-guide.md](./deployment-migration-runbooks.md#migration-w4-2026-12-01): biến môi trường, migration và thứ tự deploy
- [code-standards.md](./code-standards.md#database-và-migration): ràng buộc SQL
