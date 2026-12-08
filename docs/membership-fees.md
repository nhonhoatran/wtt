# Hội viên năm và phí hội viên — Kamito

> Cập nhật: 2026-12-07 · Phase 03b (hội viên và QR phí) và 03c (điều kiện vào giải), plan `261204-1108-vttf-boss-feedback-priorities`. Nhánh tích hợp `v34/int`, chưa gộp vào `main`.
> Liên quan: [registration-payments](./registration-payments.md) (cùng cách thu tay, không có webhook), [online-registration](./online-registration.md), [architecture-players-and-imports](./architecture-players-and-imports.md#điều-kiện-hội-viên-khi-đăng-ký-03c).

## Contents
- [Tổng quan](#tổng-quan)
- [Mô hình dữ liệu](#mô-hình-dữ-liệu)
- [Mã chuyển khoản và tiền tố](#mã-chuyển-khoản-và-tiền-tố)
- [Cài đặt](#cài-đặt)
- [Admin: /memberships](#admin-memberships)
- [Người xem: mục Hội viên](#người-xem-mục-hội-viên)
- [Gộp VĐV](#gộp-vđv)
- [Điều kiện hội viên khi đăng ký (03c)](#điều-kiện-hội-viên-khi-đăng-ký-03c)
- [Vận hành](#vận-hành)
- [Giới hạn đã biết](#giới-hạn-đã-biết)

## Tổng quan

Mỗi VĐV có tối đa một dòng hội viên cho mỗi năm dương lịch. Trạng thái:

| Trạng thái | Hiển thị (admin) | Hiển thị (người xem) | Ý nghĩa |
|---|---|---|---|
| `NONE` | Chưa đóng | Chưa đóng | Chưa có dòng |
| `PENDING` | Chờ đóng | Chưa đóng (không có mã) hoặc Chờ xác nhận (có mã) | Chưa ghi nhận tiền |
| `PAID` | Đã đóng | Đã đóng hội phí ngày {ngày} | BTC đã nhận tiền |
| `WAIVED` | Miễn | Được miễn | BTC miễn, bắt buộc có lý do |

Không có webhook ngân hàng. BTC đối chiếu sao kê và đánh dấu bằng tay, giống thanh toán đăng ký. Không có vai trò thủ quỹ riêng: thao tác dùng quyền `tournaments.update`, là quyền xác nhận lệ phí giải.

## Mô hình dữ liệu

Bảng `Membership`, migration `20261207130100_add_memberships` (xem [architecture-data-and-media](./architecture-data-and-media.md#migration-v3-2026-12-07)).

| Cột | Ghi chú |
|---|---|
| `playerId`, `year` | Duy nhất theo cặp. `year` từ 2000 đến 2100 |
| `status` | `PENDING`, `PAID`, `WAIVED` (enum `MembershipStatus`). Dòng không có thì coi là `NONE` |
| `amountVnd` | Ảnh chụp lúc tạo mã (0 đến 50.000.000 đồng). Đổi phí sau đó không đổi số tiền của mã đã cấp |
| `paidAt` | Ngày đóng, lưu 12:00 UTC của ngày nhập (xem [đánh dấu đã đóng](#đánh-dấu-đã-đóng-và-ngày-đóng)) |
| `paymentCode` | Mã chuyển khoản, duy nhất trên toàn hệ thống |
| `note`, `confirmedById` | Lý do miễn, và người xác nhận |

CHECK trong SQL (không khai báo trong Prisma): `PAID` khi và chỉ khi có `paidAt`; không `PENDING` mà thiếu `confirmedById`; `WAIVED` phải có `note` từ 3 ký tự (điều kiện viết `coalesce` để `note` rỗng không lọt qua).

## Mã chuyển khoản và tiền tố

| Loại | Dạng | Ví dụ (tiền tố `KMT`) |
|---|---|---|
| Đăng ký có lệ phí | `{prefix}` + 6 ký tự | `KMT7F3K9Q` (9 ký tự) |
| Hội viên | `{prefix}HV` + 6 ký tự | `KMTHV7F3K9Q` (11 ký tự) |

- Hai loại dùng chung bảng ký tự (`PAYMENT_CODE_ALPHABET`, không có ký tự dễ nhầm).
- Tiền tố lấy từ `payment.memoPrefix`, xem [Cài đặt](#cài-đặt). Đổi tiền tố không đổi mã đã cấp: mã cũ giữ tiền tố đã lưu và vẫn tìm được theo mã đầy đủ. Mã mới dùng tiền tố mới.
- Tìm mã trong dòng sao kê (`paymentCodeInText`, `membershipCodeInText`): mã phải có ranh giới, không dính chữ hoặc số ngay sau. Dòng sao kê thường có khoảng trắng hoặc dấu chấm trước và sau mã. Mã dính liền chữ phía sau không được nhận; khi đó admin cắt dòng rồi dán lại.
- Tiền tố không được kết thúc bằng `HV`. Nếu không, mã đăng ký có thể trông giống mã hội viên.

## Cài đặt

| Key | Nhóm | Mặc định | Quy tắc |
|---|---|---|---|
| `membership.feeVnd` | membership ("Hội viên") | `0` | 0 đến 50.000.000 đồng. Bằng 0 thì người xem không thấy mã và QR, nhưng BTC vẫn ghi nhận tay được |
| `membership.requiredForEntry` | membership | tắt | Bật thì áp điều kiện hội viên khi đăng ký, xem [03c](#điều-kiện-hội-viên-khi-đăng-ký-03c) |
| `payment.memoPrefix` | payments | `KMT` | 2 đến 6 chữ in hoa hoặc số, không có khoảng trắng, không kết thúc bằng `HV`. Tự chuyển thành chữ in hoa khi lưu |

Nhóm `membership` nằm trước `payments` trong trang `/settings`. Chi tiết chung về cài đặt: [auth-and-rbac](./auth-and-rbac.md#cài-đặt-vận-hành-settings).

## Admin: /memberships

Route `/memberships` nằm trong mục "Hội viên" của nhóm VĐV. Quyền: `tournaments.update` cho mọi route (người không có quyền nhận 403).

| Method | Path | Body | Ghi chú |
|---|---|---|---|
| GET | `/api/v1/admin/memberships` | Query `year`, `filter[status]` (`PAID`, `WAIVED`, `PENDING`, `NONE`), `q`, `filter[code]` | Tìm theo mã thì bỏ qua lọc năm và trả năm của dòng tìm được |
| POST | `/api/v1/admin/memberships/paid` | `{ playerId, year, paidAt?, note? }` | `paidAt` dạng `YYYY-MM-DD`, không sau hôm nay (giờ Việt Nam) |
| POST | `/api/v1/admin/memberships/waive` | `{ playerId, year, note }` | `note` từ 3 đến 500 ký tự, bắt buộc |
| POST | `/api/v1/admin/memberships/undo` | `{ playerId, year }` | Đưa về `PENDING`. Mã đã cấp (nếu có) giữ nguyên |
| POST | `/api/v1/admin/memberships/cancel-code` | `{ playerId, year }` | Hủy mã, xem dưới |
| POST | `/api/v1/admin/memberships/bulk` | `{ year, playerIds (tối đa 200), action: PAID \| WAIVED, note? }` | Một transaction. `note` bắt buộc khi `WAIVED` |

Mã lỗi:

| Code | HTTP | Khi nào |
|---|---|---|
| `PLAYER_NOT_FOUND` | 404 | VĐV không tồn tại (kể cả trong bulk: không ghi gì) |
| `PLAYER_MERGED` | 409 | VĐV đã gộp |
| `MEMBERSHIP_DECIDED` | 409 | Đổi từ `PAID` sang `WAIVED` (hoặc ngược lại) mà chưa hoàn tác; hoặc hủy mã của dòng đã đóng; hoặc đánh dấu `PAID` lần hai với ngày khác |
| `MERGE_CONFLICT` | 409 | Gộp bị chặn, xem [Gộp VĐV](#gộp-vđv) |

Quy tắc:
- **Idempotent:** đặt đúng trạng thái đang có thì trả 200 và không ghi audit.
- **Không đổi thẳng giữa đã đóng và miễn:** hoàn tác trước.
- **Hàng loạt:** dòng đã `PAID` hoặc `WAIVED` bị bỏ qua và báo `skipped`. Hàng loạt đánh dấu theo ngày hôm nay. Khi đang tìm theo mã thì thanh hàng loạt bị ẩn.
- **Audit:** `membership.paid`, `membership.waive`, `membership.undo`, `membership.codeCancel`. Trước và sau là ảnh chụp đầy đủ (trạng thái, ngày đóng, mã, số tiền, ghi chú, người xác nhận), nên hoàn tác được từ nhật ký.

### Đánh dấu đã đóng và ngày đóng

- Nút "Đã nhận tiền" mở hộp chọn ngày. Mặc định là hôm nay (giờ ứng dụng, đọc khi hộp mở). Không chọn ngày sau hôm nay. Giao diện không cho chọn trước 1/10 của năm trước năm hội viên, để bắt lỗi gõ nhầm năm. Máy chủ chỉ từ chối ngày sau hôm nay (422).
- Ngày lưu là 12:00 UTC của ngày đã chọn, nên hiển thị đúng ngày ở mọi múi giờ từ UTC-11 đến UTC+11.
- Đánh dấu lại `PAID` với ngày khác: 409 `MEMBERSHIP_DECIDED`. Muốn sửa ngày thì hoàn tác rồi đánh dấu lại. Lặp lại đúng cùng ngày thì không đổi gì.

### Hủy mã

"Hủy mã" chỉ áp dụng cho dòng `PENDING` có mã: xóa mã, dòng vẫn `PENDING`, và VĐV có thể xin mã mới. Dùng khi mã đã cấp nhưng chưa nhận được tiền. Dòng không có mã: 200, không ghi audit. Dòng đã `PAID` hoặc `WAIVED`: 409 `MEMBERSHIP_DECIDED`. Audit `membership.codeCancel` ghi mã và số tiền cũ, nên không mất dấu vết.

## Người xem: mục Hội viên

Trang `/account`, mục "Hội viên" đặt sau "VĐV của tôi". Chỉ hiện cho VĐV có liên kết đã duyệt (`APPROVED`).

| Method | Path | Ghi chú |
|---|---|---|
| GET | `/api/v1/public/account/memberships` | Danh sách theo VĐV và năm. `no-store` |
| POST | `/api/v1/public/account/memberships/:playerId/payment-code` | Body tùy chọn `{ year }`. Giới hạn tần suất theo tài khoản |

- **Năm hiện:** năm hiện tại; năm khai mạc của các giải đã công bố, chưa hủy và đang mở đăng ký (so sánh theo cửa sổ đăng ký); và mọi dòng đã có từ năm hiện tại trở đi. Dòng đã có (mã, QR, đã đóng) không biến mất khỏi trang khi giải đóng cửa hay bị hủy. Chỉ năm có `canRequestCode` mới nhận yêu cầu mã mới. Năm khác trả 422 `VALIDATION_FAILED`.
- **Mã:** một mã cho mỗi cặp (VĐV, năm). Gọi lại trả đúng mã cũ. Số tiền là phí tại lúc cấp mã.
- **QR:** dựng trên máy chủ từ `buildVietQrPayload` với tài khoản nhận lấy từ `payment.bank.*`. Nội dung chuyển khoản là mã `...HV...`.
- **Lỗi:**

| Code | HTTP | Khi nào |
|---|---|---|
| `PAYMENT_NOT_REQUIRED` | 409 | `membership.feeVnd` bằng 0, hoặc dòng năm đó đã `PAID` hoặc `WAIVED` |
| `PAYMENT_UNAVAILABLE` | 409 | Chưa đủ tài khoản nhận (`payment.bank.*`). Thông báo riêng cho hội viên |
| `VALIDATION_FAILED` | 422 | Năm không nằm trong danh sách được phép |

- Người xem chỉ thấy tên và CLB của VĐV thuộc tài khoản mình. Không có ngày sinh, số CCCD hay thông tin liên hệ.
- Mục ẩn khi phí bằng 0 và chưa có dòng nào. Khi tải lỗi, mục cũng bị ẩn và trang ghi log, nên một lần tải lỗi có thể làm người xem không thấy mã đang chờ.

## Gộp VĐV

Khi hai hồ sơ cùng có dòng hội viên một năm, dòng được xử lý theo bảng dưới. Xem trước (`GET /admin/players/merge/preview`) và thực hiện gộp dùng chung một kế hoạch, nên kết quả khớp nhau.

| Tình huống (cùng năm) | Kết quả |
|---|---|
| Chỉ một hồ sơ có dòng | Dòng chuyển sang hồ sơ giữ lại |
| Một bên đã `PAID` hoặc `WAIVED`, bên kia `PENDING` không có mã | Giữ dòng đã đóng, bỏ dòng `PENDING` |
| Hai bên `PENDING`, chỉ một bên có mã | Giữ dòng có mã, bỏ dòng kia |
| Hai bên `PENDING`, không bên nào có mã | Giữ dòng của hồ sơ giữ lại |
| Hai bên `PENDING`, cả hai có mã | 409 `MERGE_CONFLICT`, mã `MEMBERSHIP_CONFLICT` |
| Dòng `PENDING` có mã sẽ bị bỏ, đối diện dòng đã đóng hoặc miễn | 409, mã `MEMBERSHIP_CONFLICT`. Hủy mã trên dòng đó rồi gộp lại |
| Hai bên đã `PAID` hoặc `WAIVED` | 409, mã `MEMBERSHIP_CONFLICT`. Hoàn tác một bên trước |

- Gộp không bao giờ bỏ im lặng một dòng có mã. Audit gộp ghi đầy đủ dòng chuyển và dòng bỏ (năm, trạng thái, mã, ngày đóng, số tiền, ghi chú, bên nào).
- Gộp khóa dòng VĐV theo [thứ tự khóa](./architecture-players-and-imports.md#thứ-tự-khóa) như các nơi khác, rồi chuyển dòng hội viên trong cùng transaction.

## Điều kiện hội viên khi đăng ký (03c)

Công tắc `membership.requiredForEntry` (mặc định tắt). Khi tắt, không có truy vấn hội viên và kết quả giống hệt trước đây. Khi bật:

- **Năm** là năm của ngày khai mạc giải (`membershipYearOf`). Giải khai mạc 1/1/2027 dùng năm 2027.
- **Đạt** khi VĐV có dòng `PAID` hoặc `WAIVED` của năm đó. `PENDING` (kể cả có mã) không đạt.
- **Áp dụng** cho mọi VĐV trong đăng ký: đơn, cả hai VĐV của đôi, mọi thành viên đội (kể cả khi xác nhận lại đội đã rút).
- **Không ghi đè được**, kể cả ADMIN. Lý do ghi đè của ADMIN không bỏ qua được điều kiện này.
- **Đăng ký đã có không bị kiểm lại** khi bật công tắc. Dòng import cập nhật một đăng ký đã xác nhận cũng không bị kiểm lại.

| Đường | Khi thiếu hội viên |
|---|---|
| Nhập tay, duyệt đăng ký, đăng ký đơn | 422 `ENTRY_INELIGIBLE`, issue `MEMBERSHIP_REQUIRED`, không có `overridable` |
| Đội: thêm thành viên | 422 `TEAM_MEMBER_NOT_ELIGIBLE` (kể cả khi gửi `overrideReason`) |
| Đội: xác nhận lại đội đã rút | 422 `ENTRY_INELIGIBLE` |
| Import Excel | Dòng `ERROR`. Xem trước và nhập đều kiểm, và kiểm lại trong cùng transaction lô |
| Đăng ký trực tuyến | Lúc gửi chỉ kiểm VĐV thuộc người gửi: 422 `ENTRY_INELIGIBLE` kèm `issues: [{ code: "MEMBERSHIP_REQUIRED", year }]`. VĐV không thuộc người gửi và đối tác nhập tay được kiểm khi duyệt |

Thông báo cho admin:
- VĐV có hồ sơ: "{tên} chưa có hội viên năm {year} (chưa đóng phí hoặc chưa được miễn)".
- VĐV mới chưa có hồ sơ: "{tên} chưa có hồ sơ VĐV nên chưa có hội viên năm {year} — tạo hồ sơ, ghi nhận hội viên rồi đăng ký lại". Trong modal duyệt, nút "Tạo hồ sơ & duyệt" bị khóa khi bật công tắc. Cách đúng là tạo hồ sơ, ghi nhận hội viên, rồi liên kết hồ sơ đó.

Thông báo cho người xem (`MEMBERSHIP_REQUIRED`): "VĐV chưa có hội viên năm {year}. Đóng phí hội viên năm {year} ở mục Hội viên trong tài khoản, hoặc liên hệ BTC." Người xem chỉ thấy mã và năm, không thấy tên người khác.

Hạn chế đã biết của điều kiện này:
- Người gửi có thể đã đóng phí cho VĐV của mình rồi vẫn bị từ chối khi duyệt, vì đối tác (không thuộc người gửi) chưa có hội viên. Lúc gửi không kiểm đối tác đó, để người xem không dò được ai đã đóng phí.
- Không có báo cáo "VĐV trong giải chưa có hội viên" cho trường hợp bật công tắc muộn (việc để sau).

## Vận hành

Thứ tự trước khi thu khoản đầu tiên:

1. Đặt tài khoản nhận (`payment.bank.bin`, `payment.bank.accountNumber`, `payment.bank.accountName`).
2. Đặt `membership.feeVnd`.
3. Quyết định `payment.memoPrefix`: `KMT` (mặc định) hoặc `VTTF`. Phải đổi trước khi thu khoản đầu tiên, vì mã đã cấp không đổi được tiền tố.
4. Quét thử một QR bằng app ngân hàng của chủ tài khoản. Nếu app không đọc được, xem ghi chú trong [registration-payments](./registration-payments.md#mã-chuyển-khoản-và-qr-vietqr).

Trước khi bật `membership.requiredForEntry`:

1. Đánh dấu "Đã nhận tiền" hoặc "Miễn" cho các VĐV cần thiết trên `/memberships` (có thể dùng hàng loạt tối đa 200 VĐV).
2. Bật công tắc trước khi mở đăng ký. Đăng ký đã có không bị kiểm lại, nên bật muộn thì phải tự rà soát.
3. Với VĐV mới trong file đăng ký: nhập hồ sơ trước bằng [import hồ sơ VĐV](./architecture-players-and-imports.md#nhập-hồ-sơ-vđv-kind-players-v3-03a), ghi nhận hội viên, rồi nhập lại file đăng ký.

Tắt công tắc không xóa dữ liệu hội viên. Các dòng vẫn còn và tiếp tục hiển thị trên `/memberships`.

## Giới hạn đã biết

| # | Giới hạn | Ghi chú |
|---|---|---|
| 1 | Không có webhook hay đối soát sao kê tự động | Đối chiếu bằng tay, tìm mã bằng ô tìm kiếm |
| 2 | Một mức phí chung | Phí trẻ em và các mức khác để sau |
| 3 | Không có báo cáo xuất Excel theo năm | Việc để sau |
| 4 | Mã dính liền chữ phía sau không được nhận | Chủ ý, xem [mã chuyển khoản](#mã-chuyển-khoản-và-tiền-tố) |
| 5 | Hàng loạt không chọn được ngày đóng | Hàng loạt dùng ngày hôm nay; sửa ngày đóng từng người |
| 6 | Trạng thái tiếng Việt của admin và người xem khác nhau một chút | Admin: "Chờ đóng", "Miễn". Người xem: "Chờ xác nhận", "Được miễn". Dòng `PENDING` không có mã hiển thị là "Chưa đóng" cho người xem |
