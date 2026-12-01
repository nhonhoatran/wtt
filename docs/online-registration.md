# Liên kết VĐV và đăng ký trực tuyến — Kamito

> Bổ sung 2026-12-01 (W3, P20): endpoint `GET matches` (lịch thi đấu của tôi) và trường `profileSlug` của yêu cầu. Chi tiết: [mục API người xem](#api-người-xem) và [public-site](./public-site.md#tài-khoản-trận-của-tôi-và-báo-đổi-lịch-w3-p20).
> Bổ sung 2026-12-01 (W4, P23a–P23d): đăng ký có lệ phí (mã `KMT`, trạng thái thanh toán, biên lai, quét hết hạn). Chi tiết: [registration-payments](./registration-payments.md). Thanh toán không còn ngoài phạm vi.
> Cập nhật: 2026-11-29 · Phase 01–13 của plan `261129-1018-player-claim-and-online-registration`. Code có trong working tree, **chưa commit, chưa áp migration, chưa deploy**. Trang đăng ký và section tài khoản đã gắn vào client (2026-11-29). Kiểm chứng: xem [project-changelog](./project-changelog.md).
> Nguồn: `packages/db/prisma/schema/online-registration.prisma`, migration `20261129110000_*`, `20261129110100_*`, `20261129120000_*`; `packages/shared/src/{public-account-contract,public-account-views,online-registration-admin-contract,registration-window,account-notice-job}.ts`; `apps/api/src/modules/{public-account,online-registration-admin,account-notices}/`.

## Contents
- [Tổng quan](#tổng-quan)
- [Mô hình dữ liệu](#mô-hình-dữ-liệu)
- [Luồng](#luồng)
- [Hồ sơ mới tự khai](#hồ-sơ-mới-tự-khai)
- [Cửa sổ đăng ký theo múi giờ giải](#cửa-sổ-đăng-ký-theo-múi-giờ-giải)
- [API người xem](#api-người-xem)
- [API admin](#api-admin)
- [Mã lỗi](#mã-lỗi)
- [Thư thông báo](#thư-thông-báo)
- [Gộp VĐV](#gộp-vđv)
- [Khóa và đồng thời](#khóa-và-đồng-thời)
- [Quyền riêng tư](#quyền-riêng-tư)
- [Giới hạn đã biết](#giới-hạn-đã-biết)
- [Liên quan](#liên-quan)

## Tổng quan

Người xem đã đăng nhập (tài khoản `PublicUser`, xem [auth-and-rbac](./auth-and-rbac.md#tài-khoản-người-xem-public)) làm được ba việc:

1. **Xin nhận hồ sơ VĐV đã có** (`CLAIM_EXISTING`): một tài khoản nhiều VĐV, một VĐV tối đa một tài khoản.
2. **Gửi hồ sơ VĐV mới** (`NEW_PROFILE`): BTC duyệt, có thể liên kết với VĐV đã có hoặc tạo VĐV riêng tư.
3. **Đăng ký thi đấu trực tuyến** theo nội dung của một giải, trong cửa sổ đăng ký của giải. Nội dung có lệ phí thêm bước chuyển khoản theo mã và BTC xác nhận đã nhận tiền trước khi duyệt: xem [registration-payments](./registration-payments.md).

BTC (admin có quyền) duyệt mọi yêu cầu. Chỉ khi BTC duyệt, hệ thống mới tạo `Player` (hồ sơ mới) hoặc `Entry`, qua đường tạo có sẵn (`PlayerCreationService`, `EntryCreationService`). Yêu cầu chờ duyệt không tạo dữ liệu thi đấu.

Ngoài phạm vi: danh sách chờ, đồng ý của đồng đội, người xem tự hủy yêu cầu nhận hồ sơ, ghi chú tự do của người xem. Thanh toán đã nằm trong phạm vi W4, xem [registration-payments](./registration-payments.md).

## Mô hình dữ liệu

### `PlayerClaim`

Một bảng cho cả hai loại yêu cầu. Schema: `packages/db/prisma/schema/online-registration.prisma`.

| Cột | Ý nghĩa |
|---|---|
| `publicUserId` | Người gửi (`PublicUser`, xóa theo cascade) |
| `kind` | `CLAIM_EXISTING` hoặc `NEW_PROFILE` |
| `playerId` | Có với `CLAIM_EXISTING`. Với `NEW_PROFILE` là `NULL` khi đang chờ hoặc bị từ chối, gán khi duyệt |
| `proposedFullName`, `proposedClub` | Chỉ với `NEW_PROFILE` |
| `proposedGender`, `proposedBirthDate` | Chỉ với `NEW_PROFILE` khi đang chờ. **Xóa (`NULL`) khi có quyết định** |
| `status` | `PENDING`, `APPROVED`, `REJECTED`, `REVOKED`, `CANCELLED` (hệ thống hủy khi gộp VĐV) |
| `locale` | `vi` hoặc `en`, ngôn ngữ thư quyết định |
| `decisionNote`, `reviewedById`, `reviewedAt`, `notifiedAt` | Quyết định của BTC và trạng thái gửi thư |

Ràng buộc SQL (không biểu diễn được trong Prisma, nằm trong migration `20261129110100_add_account_link_constraints`):

| Tên | Loại | Quy tắc |
|---|---|---|
| `PlayerClaim_player_approved_key` | Unique từng phần | Một VĐV chỉ có một claim `APPROVED` |
| `PlayerClaim_user_player_active_key` | Unique từng phần | Một tài khoản không có hai claim `PENDING`/`APPROVED` cho cùng một VĐV |
| `PlayerClaim_kind_shape_check` | CHECK | `CLAIM_EXISTING` phải có `playerId` và không có trường `proposed*`. `NEW_PROFILE` phải có `proposedFullName` |
| `PlayerClaim_new_profile_state_check` | CHECK | `NEW_PROFILE` `PENDING` có đủ giới tính và ngày sinh, `playerId` `NULL`. `REJECTED` không có `playerId` và không có giới tính, ngày sinh. `APPROVED`, `REVOKED`, `CANCELLED` có `playerId` và không có giới tính, ngày sinh |

Index từng phần và `NULL`: các dòng `playerId IS NULL` không va chạm nhau, vì NULL không bằng nhau trong unique index.

> **Cảnh báo khi viết migration mới:** `prisma migrate dev` có thể đề xuất `DROP INDEX` cho hai index từng phần, vì Prisma không biết `WHERE`. Nó cũng không biết các CHECK. Xem [code-standards](./code-standards.md#database-và-migration).

### `Registration`

| Cột | Ý nghĩa |
|---|---|
| `registrantId`, `subEventId` | Người đăng ký và nội dung |
| `playerAId`, `playerBId` | VĐV A bắt buộc, B có với đôi. Quy ước `playerAId < playerBId` (CHECK `Registration_pair_order_check`) |
| `status` | `PENDING`, `APPROVED`, `REJECTED`, `CANCELLED` |
| `flags` | JSON `[{ code, playerId? }]`, **chỉ mã**, không có thông báo (tên, tuổi) |
| `entryId` | `Entry` đã tạo khi duyệt. Không unique (migration `20261129120000_registration_entry_non_unique`) |
| `locale`, `decisionNote`, `reviewedById`, `reviewedAt`, `cancelledAt`, `notifiedAt` | Như trên |
| Thanh toán: `feeVnd`, `paymentCode`, `paymentDueAt`, `paidAt`/`paidById`, `receiptKey` và cột biên lai, `refundedAt`/`refundedById`, `cancelReason` | Có từ migration `20261201120000_add_registration_payments`. Chi tiết: [registration-payments](./registration-payments.md#mô-hình-dữ-liệu) |

Vì sao `entryId` không unique: khi BTC rút một `Entry` đã duyệt, rồi người đăng ký gửi lại, duyệt sẽ xác nhận lại đúng `Entry` đó. Hai `Registration` cùng trỏ tới một `Entry` là hợp lệ.

### Cửa sổ đăng ký trên `Event`

| Cột | Ý nghĩa |
|---|---|
| `registrationOpensAt`, `registrationClosesAt` | Thời điểm UTC. Cả hai `NULL` (tắt) hoặc cả hai có giá trị. CHECK `Event_registration_window_check`: mở trước đóng |
| `paymentDeadlineHours` | Số giờ đóng tiền của đăng ký có lệ phí, 1–336, mặc định 48. Chi tiết: [registration-payments](./registration-payments.md#hạn-đóng-tiền-eventpaymentdeadlinehours) |

## Luồng

### Xin nhận hồ sơ VĐV (`CLAIM_EXISTING`)

```mermaid
flowchart LR
  V[Người xem] -->|tìm VĐV công khai| L[GET players/lookup]
  V -->|POST claims| C[(PlayerClaim PENDING)]
  C -->|BTC kiểm tra ngoài app| D{Admin}
  D -->|approve| A[(APPROVED, liên kết)]
  D -->|reject| R[(REJECTED)]
  D -->|revoke| X[(REVOKED)]
  A & R & X -->|id-only job| M[worker: thư quyết định]
```

1. Người xem tìm VĐV (`lookup`, xem [Quyền riêng tư](#quyền-riêng-tư)). Chỉ VĐV đang hiện công khai hoặc có trong giải đã công bố.
2. `POST claims` với `playerId`. Lỗi nếu VĐV không hiện (`PLAYER_NOT_FOUND`), nếu đã có claim `PENDING`/`APPROVED` của chính người này (`CLAIM_EXISTS`), hoặc đã đủ 5 yêu cầu chờ (`CLAIM_LIMIT`).
3. BTC xác minh danh tính ngoài ứng dụng (liên hệ trực tiếp, không có tài liệu trong app). Sau đó duyệt hoặc từ chối. Đây là bước kiểm tra người, không có tự động.
4. Duyệt: `POST /admin/player-claims/:id/approve` đặt `APPROVED`, ghi `playerId` đã có sẵn. Nếu VĐV đã có claim `APPROVED` của người khác: 409 `PLAYER_ALREADY_CLAIMED`.
5. `revoke` (admin, lý do ≥ 3 ký tự) đưa claim `APPROVED` về `REVOKED`. **Không gửi thư** khi thu hồi. Thư thất lạc chỉ có cảnh báo cho admin.

### Hồ sơ VĐV mới tự khai (`NEW_PROFILE`)

```mermaid
flowchart LR
  V[Người xem] -->|POST claims/new-profile| N[(NEW_PROFILE PENDING)]
  N --> R{Admin xem xét}
  R -->|link: gắn VĐV có sẵn| L[(APPROVED, playerId = VĐV có sẵn)]
  R -->|create-player: tạo VĐV riêng tư| P[PlayerCreationService.createInTx] --> L2[(APPROVED, playerId = VĐV mới)]
  R -->|reject| J[(REJECTED, không có Player)]
```

- Admin xem `GET /admin/player-claims/:id/review`: hồ sơ đề xuất (kể cả ngày sinh, chỉ khi còn `PENDING`) và tối đa 10 **ứng viên trùng**. Ứng viên: VĐV đang hoạt động, không gộp, cùng giới tính, và (trùng tên chuẩn hóa, hoặc cùng năm sinh và tên kết thúc bằng tên gọi). Trùng đúng tên xếp trước.
- `link` (`playerId` + ghi chú): gán claim `APPROVED` với VĐV có sẵn. Không tạo `Player`.
- `create-player` (quyền `players.create`): tạo `Player` **riêng tư, `noindex`** qua `PlayerCreationService.createInTx`, từ giá trị admin đã sửa, rồi gán `APPROVED` trong cùng một transaction. Audit `player.create` ghi ngày sinh và giới tính, giống admin tạo tay (xem [giới hạn](#giới-hạn-đã-biết)). Tag cache `player.create` (xem [cache-revalidation](./cache-revalidation.md#bảng-phủ-route)).
- `reject` (ghi chú): giữ dòng với `REJECTED`, **không có `Player`**. Giới tính và ngày sinh bị xóa ở đúng lúc quyết định.

### Đăng ký thi đấu trực tuyến

Trạng thái: `PENDING` → `APPROVED` (tạo `Entry`), `REJECTED`, hoặc `CANCELLED` (người gửi hủy, hoặc quét hết hạn đóng tiền; lý do ở `cancelReason`).

Khi gửi (`registration-submit.service.ts`), trong một transaction:
1. Nội dung và cửa sổ: nội dung phải thuộc giải đã công bố, cửa sổ `OPEN`, và chưa có bốc thăm công bố (`REGISTRATION_CLOSED`, `SUB_EVENT_NOT_FOUND`).
2. Mỗi VĐV phải thuộc người gửi (`PLAYER_NOT_OWNED`) hoặc hiện công khai (`PLAYER_NOT_FOUND`). Đã gộp hoặc không hoạt động: `PLAYER_UNAVAILABLE`.
3. Trùng: cùng người gửi đang `PENDING` cho cùng nội dung và VĐV, thì `REGISTRATION_EXISTS`. Đã có `Entry` cho VĐV: `ALREADY_ENTERED`. Người khác đã có đăng ký chờ có VĐV này: vẫn nhận, gắn cờ `DUPLICATE_PENDING` (không hiện cho người xem). **Nội dung có lệ phí:** cặp chỉ đóng một lần. Một đăng ký `PENDING` cùng nội dung, chứa VĐV trong yêu cầu, và do chính người gửi đứng tên hoặc chứa VĐV người gửi sở hữu, cũng trả `REGISTRATION_EXISTS`. Chi tiết: [registration-payments](./registration-payments.md#gửi-đăng-ký-có-lệ-phí).
4. Tối đa 20 đăng ký `PENDING` mỗi người (`REGISTRATION_LIMIT`).
5. Đánh giá đủ điều kiện (cùng `EntryEligibilityService` của nhập tay). Kết quả **chỉ lưu mã cờ**. Gửi vẫn thành công: người xem không bị từ chối vì tuổi, giới tính.

Duyệt (`POST /admin/registrations/:id/approve`, quyền `tournaments.update`, body `{ note, overrideReason? }`):
- Nội dung có bất kỳ `Draw` không ở `DRAFT`: 409 `SUB_EVENT_DRAW_LOCKED`. Nội dung chỉ có nháp được duyệt, giao diện admin cảnh báo phải bốc thăm lại.
- Nội dung có lệ phí mà chưa "Đã nhận tiền": 409 `PAYMENT_NOT_CONFIRMED`, không tạo `Entry`.
- Gọi `EntryCreationService.createInTx`: kiểm đủ điều kiện như nhập tay. `overrideReason` (≥ 5 ký tự) chỉ bỏ qua issue `overridable`. Nếu đã có `Entry` `WITHDRAWN` cho cùng VĐV và nội dung, thì xác nhận lại.
- Gắn `entryId`, `APPROVED`, ghi audit `registration.approve`, và cache tag `entry.create`.

Người đăng ký hủy được đăng ký còn `PENDING` (`POST registrations/:id/cancel`). Đã duyệt hoặc đã từ chối: 409 `REGISTRATION_NOT_PENDING`. Đăng ký đã đóng tiền khi bị hủy thì thành `REFUND_NEEDED` (xem [registration-payments](./registration-payments.md#trạng-thái-thanh-toán)).

## Hồ sơ mới tự khai

| Trường | Quy tắc | Nguồn |
|---|---|---|
| `fullName` | 2–120 ký tự, cắt khoảng trắng | `PUBLIC_NEW_PROFILE_NAME_MIN/MAX` |
| `gender` | `MALE` hoặc `FEMALE` | `newProfileClaimBody` |
| `birthDate` | **Đủ ngày, tháng, năm** (`YYYY-MM-DD`). Là ngày thật, từ `1900-01-01` tới hôm nay (UTC) | `personBirthDateSchema` |
| `club` | Không bắt buộc, tối đa `PLAYER_CLUB_MAX_LENGTH` | `optionalClub` |
| `locale` | `vi` hoặc `en` | |

- **Vì sao cần đủ ngày sinh:** nhóm tuổi có thể tính theo `EVENT_START_DATE`. Chỉ năm sinh có thể xếp sai nhóm ở ranh giới năm.
- Tối đa 5 yêu cầu `NEW_PROFILE` chờ mỗi người (`PUBLIC_NEW_PROFILE_PENDING_MAX`, cùng mã `CLAIM_LIMIT`). Đếm riêng với claim `CLAIM_EXISTING`.
- Trùng: cùng người gửi đang có `NEW_PROFILE` `PENDING` cho cùng tên và ngày sinh, thì `CLAIM_EXISTS`.
- **Ai xem được giá trị đề xuất:** người gửi (trên trang tài khoản, qua `claims`) và ADMIN. Ngoài ra không ai khác. Không đưa vào lookup, Redis, thư, log.
- **Xóa khi quyết định:** giới tính và ngày sinh bị đặt `NULL` ở `approve`, `link`, `create-player`, `reject`. Tên và CLB đề xuất còn lại (xem [giới hạn](#giới-hạn-đã-biết)).

## Cửa sổ đăng ký theo múi giờ giải

- BTC nhập giờ mở và giờ đóng theo **giờ treo tường của `Event.timezone`** (`registrationWindow` trong `PATCH /admin/events/:id`): `opensDate`, `opensTime`, `closesDate`, `closesTime`. Gửi `null` để tắt.
- Server đổi sang UTC bằng `zonedTimeToInstant` (`apps/api/src/modules/events/event-registration-window.ts`, cùng cách với giờ session), kiểm giờ đóng phải sau giờ mở, rồi lưu `registrationOpensAt` và `registrationClosesAt`.
- **Đổi múi giờ giải:** giữ nguyên giờ treo tường đã nhập. Thời điểm UTC đổi theo múi giờ mới. Cùng quy tắc với session.
- Trạng thái (`registrationWindowState`, `packages/shared/src/registration-window.ts`): `DISABLED`, `NOT_YET_OPEN`, `OPEN`, `CLOSED`. Trang giải tính trạng thái từ payload đã cache, không gọi API theo phiên.

## API người xem

Tiền tố `/api/v1/public/account`. Guard `SsrInternalGuard` và `PublicSessionGuard`. Trình duyệt không gọi trực tiếp, chỉ server của client gọi. Chi tiết bucket và setting: [auth-and-rbac](./auth-and-rbac.md#liên-kết-vđv-của-người-xem-phase-16).

| Method | Path | Thành công | Lỗi chính |
|---|---|---|---|
| GET | `players/lookup?q=&purpose=claim\|partner[&subEventId=]` | 200 `{ data: [{ id, name, club }] }` | 422 `VALIDATION_FAILED`, 404 `SUB_EVENT_NOT_FOUND`, 429 |
| GET | `claims` | 200, danh sách yêu cầu của tôi | 401 |
| POST | `claims` body `{ playerId, locale }` | 201 | 404 `PLAYER_NOT_FOUND`, 409 `CLAIM_EXISTS`, `CLAIM_LIMIT`, 429 |
| POST | `claims/new-profile` body `{ fullName, gender, birthDate, club?, locale }` | 201 | 422, 409 `CLAIM_EXISTS`, `CLAIM_LIMIT`, 429 |
| GET | `events/:slug/registration` | 200, nội dung và trạng thái cửa sổ | 404 `EVENT_NOT_FOUND` |
| GET | `registrations` | 200, đăng ký của tôi | 401 |
| POST | `registrations` body `{ subEventId, playerIds[1–2], locale }` | 201 | 409 `REGISTRATION_CLOSED`, `PAYMENT_UNAVAILABLE`, `REGISTRATION_EXISTS`, `ALREADY_ENTERED`, `REGISTRATION_LIMIT`, `PLAYER_UNAVAILABLE`; 403 `PLAYER_NOT_OWNED`; 404 `SUB_EVENT_NOT_FOUND` |
| POST | `registrations/:id/cancel` | 200 | 404 `REGISTRATION_NOT_FOUND`, 409 `REGISTRATION_NOT_PENDING` |
| PUT | `registrations/:id/receipt` | body là byte ảnh (`image/jpeg`, `image/png`, `image/webp`, tối đa 1 MiB) | 200 | 404 `REGISTRATION_NOT_FOUND`, 409 `PAYMENT_NOT_AWAITING`, 413 `RECEIPT_TOO_LARGE`, 415 `RECEIPT_INVALID`, 503 `RECEIPT_UPLOAD_UNAVAILABLE`, 429 |
| GET | `matches` | 200 `{ data: { items } }`, mỗi mục có `forPlayerIds` | 401. `Cache-Control: no-store` |

- Visitor không bao giờ nhận thông báo về tư cách. Phản hồi đăng ký và danh sách chỉ có `needsReview` (boolean). `needsReview` là `true` khi có cờ không gắn VĐV, hoặc gắn VĐV mà người gửi sở hữu. Cờ `DUPLICATE_PENDING` không tính.
- Danh sách trả tối đa 100 dòng (`PUBLIC_ACCOUNT_LIST_MAX`). Không có route người xem tự hủy claim.
- `claims[].profileSlug` là `p-<UUID>` (`publicPlayerSlug()`) hoặc `null`. Chỉ có khi claim `APPROVED` và VĐV đang `isActive`, `isPublicProfile`, chưa `mergedIntoId`. Các trường khác của VĐV vẫn theo whitelist `PUBLIC_CLAIM_SELECT`.
- `GET matches` chỉ lấy claim `APPROVED` của người gọi (lấy từ phiên, không từ tham số). VĐV ẩn hồ sơ vẫn xuất hiện, vì chỉ người claim mới gọi được route này. Phạm vi trận giống trang công khai (không void, không BYE, `publicScope`). Thứ tự và số lượng: tối đa 10 trận LIVE/SCHEDULED rồi tối đa 5 trận OFFICIAL trong 7 ngày gần nhất. Trận `SCHEDULED` cần entry `CONFIRMED` của VĐV và giải có `endDate` không trước hôm qua (UTC). Nguồn: `apps/api/src/modules/public-account/matches/account-matches.service.ts`.
- `GET matches` không có tham số. Không có phân trang: danh sách luôn cố định ở tối đa 15 mục.

## API admin

Quyền: `players.update` cho claim (kể cả đọc, vì danh sách có email người gửi, chỉ ADMIN), `players.create` cho `create-player`, `tournaments.update` cho đăng ký. Controller: `admin-player-claims.controller.ts`, `admin-registrations.controller.ts`.

| Method | Path | Body | Ghi chú |
|---|---|---|---|
| GET | `/admin/player-claims` | filter, phân trang | Danh sách |
| GET | `/admin/player-claims/:id/review` | — | Đề xuất và ứng viên trùng |
| POST | `/admin/player-claims/:id/approve` | `{ note? }` | Claim `CLAIM_EXISTING` |
| POST | `/admin/player-claims/:id/reject` | `{ note? }` | |
| POST | `/admin/player-claims/:id/revoke` | `{ reason }` (≥ 3 ký tự) | Không gửi thư |
| POST | `/admin/player-claims/:id/link` | `{ playerId, note? }` | `NEW_PROFILE` gắn VĐV có sẵn |
| POST | `/admin/player-claims/:id/create-player` | `{ fullName, gender, birthDate, club?, note? }` | Quyền `players.create` |
| GET | `/admin/registrations` | filter (`payment`, `code`) | Danh sách kèm đủ mã cờ, gồm cờ gắn VĐV đối tác (người xem không thấy các cờ này) |
| GET | `/admin/events/:eventId/registration-counts` | — | Đếm theo trạng thái |
| POST | `/admin/registrations/:id/approve` | `{ note?, overrideReason? }` | Tạo `Entry`. Nội dung có phí: cần đã nhận tiền (409 `PAYMENT_NOT_CONFIRMED`) |
| POST | `/admin/registrations/:id/reject` | `{ note? }` | Kết quả có `refundNeeded` |
| POST | `/admin/registrations/:id/payment/confirm` | — | "Đã nhận tiền" khi còn `PENDING` |
| POST | `/admin/registrations/:id/payment/unconfirm` | — | Hoàn tác "Đã nhận tiền" nhầm, khi chưa duyệt và chưa hoàn |
| POST | `/admin/registrations/:id/payment/refunded` | — | Ghi đã hoàn tiền cho đăng ký `REJECTED` hoặc `CANCELLED` đã đóng |
| GET | `/admin/registrations/:id/receipt` | — | Biên lai, `Cache-Control: private, no-store` |

- Ghi chú (`note`): tối đa 500 ký tự, bỏ ký tự điều khiển trừ xuống dòng.
- Các route admin chưa kiểm định dạng UUID bằng `ParseUUIDPipe` (xem [giới hạn](#giới-hạn-đã-biết)). Id không tồn tại trả 404.

## Mã lỗi

Mã lỗi người xem (`PublicAccountErrorCode`, `visitor-errors.ts`):

| Mã | HTTP | Khi nào |
|---|---|---|
| `SUB_EVENT_NOT_FOUND` | 404 | Nội dung không tồn tại, hoặc giải chưa công bố / đã hủy |
| `PLAYER_NOT_FOUND` | 404 | VĐV không hiện cho người xem |
| `PLAYER_NOT_OWNED` | 403 | Đăng ký dùng VĐV không thuộc người gửi và không công khai |
| `REGISTRATION_NOT_FOUND` | 404 | Không có đăng ký này của người gửi |
| `EVENT_NOT_FOUND` | 404 | Giải không tồn tại |
| `PLAYER_UNAVAILABLE` | 409 | VĐV đã gộp hoặc không hoạt động |
| `CLAIM_EXISTS` | 409 | Đã có yêu cầu chờ hoặc đã duyệt cho cùng VĐV hoặc cùng hồ sơ mới |
| `CLAIM_LIMIT` | 409 | Đủ 5 yêu cầu chờ cùng loại |
| `REGISTRATION_CLOSED` | 409 | Cửa sổ không mở, hoặc nội dung đã có bốc thăm công bố |
| `ALREADY_ENTERED` | 409 | VĐV đã có `Entry` trong nội dung |
| `REGISTRATION_EXISTS` | 409 | Cùng người gửi đang có đăng ký chờ cho nội dung và VĐV này. Nội dung có phí: cặp chỉ đóng một lần, xem [registration-payments](./registration-payments.md#gửi-đăng-ký-có-lệ-phí) |
| `REGISTRATION_LIMIT` | 409 | Đủ 20 đăng ký chờ |
| `REGISTRATION_NOT_PENDING` | 409 | Hủy đăng ký đã duyệt hoặc đã từ chối |
| `ENTRY_INELIGIBLE` | 422 | Lỗi từ đường kiểm đủ điều kiện của admin, được bọc lại chỉ còn mã (không có tên, tuổi). Gửi đăng ký không trả mã này, chỉ lưu cờ |
| `VALIDATION_FAILED` | 422 | Body hoặc query sai |
| `UNAUTHORIZED` | 401 | Không có phiên hợp lệ |
| `RATE_LIMITED` | 429 | Vượt `Retry-After` |
| `SERVICE_UNAVAILABLE` | 503 | Redis hoặc DB lỗi (giới hạn người dùng fail closed) |

Mã thanh toán của người xem (`PAYMENT_UNAVAILABLE`, `PAYMENT_NOT_AWAITING`, `RECEIPT_*`) và của admin (`PAYMENT_NOT_CONFIRMED`, `REFUND_NOT_NEEDED`, `RECEIPT_NOT_FOUND`, `PAYMENT_ACCOUNT_MISSING`, `SUB_EVENT_HAS_PAYMENTS`): xem [registration-payments](./registration-payments.md#mã-lỗi).

Mã lỗi admin (`OnlineRegistrationAdminErrorCode`): `CLAIM_NOT_FOUND`, `CLAIM_NOT_PENDING`, `CLAIM_NOT_APPROVED`, `CLAIM_KIND_MISMATCH`, `ALREADY_LINKED`, `PLAYER_ALREADY_CLAIMED`, `PLAYER_UNAVAILABLE`, `REGISTRATION_NOT_FOUND`, `REGISTRATION_NOT_PENDING`, `SUB_EVENT_DRAW_LOCKED` (409), `REGISTRANT_NOT_OWNER` (409, người gửi đã mất quyền sở hữu VĐV lúc duyệt), `CLAIMED_BY_DIFFERENT_USERS` (merge), `PENDING_REGISTRATION_CONFLICT` (merge). Thêm `ACCOUNT_NOTICE_DELAYED` là cảnh báo (không chặn), xem [thư thông báo](#thư-thông-báo).

Cờ đủ điều kiện (mã, không phải thông báo): `AGE_ABOVE`, `AGE_BELOW`, `AGE_UNKNOWN`, `GENDER`, `MIXED_PAIR`, `PLAYER_COUNT`, `SAME_PLAYER`, cộng `DUPLICATE_PENDING`. Admin thấy mã thô. Chưa có nhãn tiếng Việt cho `DUPLICATE_PENDING`.

## Thư thông báo

- Sau khi commit quyết định (duyệt, từ chối, và `revoke` không gửi), API đưa job `send-account-notice` vào queue `public-mail` với payload chỉ có `{ kind, id }` (`packages/shared/src/account-notice-job.ts`). `jobId` cố định `pnotice-claim-{id}` hoặc `pnotice-registration-{id}`, tối đa 5 lần thử, backoff 10 giây.
- Worker (`apps/worker/src/public-mail/account-notice-processor.ts`) đọc lại dòng từ DB, gửi thư theo `locale`, rồi đặt `notifiedAt`. Không đọc tên, ngày sinh, email từ job.
- Nội dung: lời chào chung, câu quyết định theo loại và trạng thái (`CLAIM`/`REGISTRATION` × `APPROVED`/`REJECTED`), tên giải và nội dung (nếu có), và **ghi chú BTC** (đã escape HTML). Không có ngày sinh, giới tính, tên đề xuất.
- Người nhận chưa xác minh email: processor bỏ qua, và job redrive kiểm lại mỗi lần.
- **Job lặp `account-notice-redrive`** (mỗi 15 phút, queue `public-mail`): chọn tối đa 100 dòng `APPROVED`/`REJECTED` có `notifiedAt IS NULL` và `reviewedAt` trong khoảng 10 phút đến 7 ngày trước. Xóa job lỗi cũ có cùng `jobId` rồi xếp lại. Chỉ gửi id.
- Lỗi xếp job: API vẫn lưu quyết định và trả cảnh báo `ACCOUNT_NOTICE_DELAYED`. Worker tắt: thư chờ trong queue, redrive bù khi worker chạy lại.
- Thư của thanh toán (hết hạn đóng tiền; dòng hoàn tiền khi từ chối đăng ký đã đóng): xem [registration-payments](./registration-payments.md#thư-thông-báo).

## Gộp VĐV

Gộp VĐV (xem [system-architecture](./architecture-players-and-imports.md#gộp-vđv)) xử lý liên kết tài khoản trong `player-merge-account-links.ts`:

| Tình huống | Kết quả |
|---|---|
| Claim (đang `PENDING`/`APPROVED`) trên nguồn, người đó chưa có claim trên đích | Chuyển sang đích |
| Cùng một tài khoản có claim trên cả hai VĐV | Claim của nguồn thành `CANCELLED` (hệ thống). Ngoại lệ: nguồn `APPROVED` và đích `PENDING` thì claim đích thành `CANCELLED`, claim nguồn chuyển sang đích |
| Nguồn và đích đều `APPROVED`, thuộc hai tài khoản khác nhau | Chặn: 409 `CLAIMED_BY_DIFFERENT_USERS` |
| Đăng ký `PENDING` trên nguồn | Chuyển sang đích, trừ khi gây xung đột |
| Xung đột đăng ký `PENDING` | Chặn: 409 `PENDING_REGISTRATION_CONFLICT` |
| Đăng ký `APPROVED`/`REJECTED` trên nguồn | **Không chuyển**, vẫn trỏ tới VĐV đã gộp |
| Claim `NEW_PROFILE` chờ | Không có `playerId`, không bị ảnh hưởng |

Khóa: claim của hai VĐV, rồi đăng ký, đều khóa `FOR UPDATE` theo id tăng dần trước khi phân tích và chuyển, nên duyệt đồng thời không chen giữa.

## Khóa và đồng thời

Thứ tự khóa bổ sung cho [draws-and-groups](./draws-and-groups.md#khóa-và-đồng-thời):

| Bước | Khóa | Hàm (`packages/db/src/domain/account-link-locks.ts`) |
|---|---|---|
| 1 | `PublicUser` `FOR NO KEY UPDATE` (chỉ tạo yêu cầu người xem; giới hạn đúng số lượng chờ) | `lockPublicUserForUpdate` |
| 2 | `SubEvent` (duyệt đăng ký) | `lockSubEvent` |
| 3 | `Player` `FOR SHARE` | `lockPlayersForShare` |
| 4 | Claim `APPROVED` của người đăng ký `FOR SHARE` (duyệt đăng ký) | `lockApprovedClaimsForShare` |
| 5 | `PlayerClaim` và `Registration` `FOR UPDATE` | `lockPlayerClaimForUpdate`, `lockRegistrationForUpdate` |

- Duyệt đăng ký: 409 `REGISTRANT_NOT_OWNER` nếu người đăng ký không còn claim `APPROVED` tới VĐV sau khi chờ khóa.
- Quét hết hạn thanh toán (P23d) chỉ `UPDATE` dòng `Registration`, không khóa `SubEvent` hay `Player`. Gộp VĐV khóa dòng `Registration` theo id tăng dần, nên hai bên có thể deadlock hiếm. Postgres hủy một bên bằng `40P01`; bên gộp nhận 409 `CONCURRENT_UPDATE_RETRY` và thử lại. Chi tiết: [registration-payments](./registration-payments.md#khóa).

## Quyền riêng tư

- **Tìm VĐV (`lookup`):** chỉ VĐV đang hoạt động, không gộp, và (đang công khai, hoặc có `Entry` `CONFIRMED` trong giải đã công bố, hoặc là một phần của đôi như vậy). Khớp chuỗi trên tên công khai chuẩn hóa (`normalizedPublicName`), tối thiểu 3 ký tự. Trả `{ id, name, club }`, sắp theo tên, tối đa 10 dòng. Không trả giới tính, năm sinh, email, ngày sinh.
- **Tìm đối tác đôi:** lọc thêm theo giới tính của nội dung (`genderRule`) ở server. Giới tính không hiện ra ngoài.
- **Không đưa dữ liệu đề xuất vào:** lookup, cache Redis, thư, log, audit của claim (`claimAuditAfter` không có trường proposed). Ngoại lệ: `player.create` khi tạo VĐV (xem dưới).
- **Audit:** `player.create` ghi ngày sinh và giới tính như admin tạo tay. Đây là quyết định có chủ đích, không phải lỗi.

## Giới hạn đã biết

| # | Giới hạn | Trạng thái |
|---|---|---|
| 1 | Hai người mới không liên quan không thể ghép đôi trực tuyến. Đối tác phải công khai hoặc thuộc người gửi, nên cần BTC nhập một người vào giải đã công bố hoặc bật công khai | Chấp nhận, chờ quyết định sản phẩm |
| 2 | Hồ sơ mới đã quyết định vẫn giữ `proposedFullName` và `proposedClub` (giới tính và ngày sinh đã xóa). Chưa có job dọn (ví dụ từ chối > 180 ngày) | Chưa làm. Có thể thêm vào job sweep hiện có |
| 3 | Lookup dùng `contains` trên `normalizedPublicName` (`LIKE '%x%'`), btree không dùng được, cộng ba subquery `EXISTS` mỗi dòng | Chấp nhận ở quy mô hiện tại. Cân nhắc `pg_trgm` khi Player vượt khoảng 50 000 |
| 4 | `player.create` (từ hồ sơ mới) ghi ngày sinh và giới tính vào audit, giống admin tạo tay. Audit của claim thì không có giá trị đề xuất | Chấp nhận, có chủ đích |
| 5 | Merge chỉ chuyển đăng ký `PENDING`. Đăng ký `APPROVED`/`REJECTED` còn trên nguồn đã gộp, lịch sử của chủ đích mất trong `registration-query` | Chấp nhận (thông tin) |
| 6 | Thu hồi (`revoke`) không gửi thư | Chủ đích. Thư thất lạc: chỉ cảnh báo admin |
| 7 | Dashboard admin: thẻ "yêu cầu trực tuyến" liên kết tới `/events`, không có danh sách đăng ký liên giải | Chưa làm |
| 8 | Thanh toán có schema, API, quét hết hạn và thư (P23a–P23d). Chưa có giao diện người xem và admin | P24a, P24b (nhóm M). Chi tiết: [registration-payments](./registration-payments.md#giới-hạn-đã-biết) |
| 9 | Route admin id không qua `ParseUUIDPipe` (`admin-registrations.controller.ts`, `admin-player-claims.controller.ts`). Id sai trả 404, không gây lỗi | Chấp nhận. Visitor cancel có kiểm |
| 10 | Playwright của luồng liên kết VĐV và đăng ký chưa chạy trên CI. Kiểm trình duyệt hiện chỉ chạy trên máy dev | Còn mở. P15 cục bộ (`E2E_NEXT_MODE=start`): 148 đạt, 22 bỏ qua, 0 lỗi; online-registration 14/14 |

## Liên quan

- [registration-payments.md](./registration-payments.md): lệ phí, mã chuyển khoản, biên lai, quét hết hạn, vận hành thanh toán
- [auth-and-rbac.md](./auth-and-rbac.md#liên-kết-vđv-của-người-xem-phase-16): route, bucket, quyền, audit actor
- [public-site.md](./public-site.md#liên-kết-vđv-và-đăng-ký-phase-16): thành phần client, CTA, proxy
- [draws-and-groups.md](./draws-and-groups.md#khóa-và-đồng-thời): thứ tự khóa chung
- [cache-revalidation.md](./cache-revalidation.md#bảng-phủ-route): tag của duyệt đăng ký và `create-player`
- [code-standards.md](./code-standards.md#database-và-migration): ràng buộc SQL và cảnh báo `migrate dev`
- [deployment-guide.md](./deployment-guide.md#cổng-liên-kết-vđv-và-đăng-ký-trực-tuyến-phase-16): cổng ra, thứ tự migration
