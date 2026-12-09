# Đăng nhập, phân quyền và API quản trị — Kamito

> Cập nhật: 2026-11-14 · Phạm vi: phase 03 (đã commit, chưa deploy staging), cộng thay đổi phase 07 (step-up khi mở lại tỷ số, quyền theo màn lịch và kết quả, AuthGate của admin).
> Nguồn đối chiếu: `apps/api/src/modules/{auth,access-control,users,settings,audit-logs,queue}`, `apps/api/src/cli/`, `packages/shared/src/{permissions,auth-settings,list-settings,app-setting-registry,tournament-settings,public-site-settings,ranking-settings,public-auth-settings}.ts`, `packages/db/prisma/schema/auth.prisma`, `apps/admin/src/components/auth-gate.tsx`, `apps/admin/src/providers/auth-provider.ts`.
> Bổ sung 2026-11-28 (phase 09): tài khoản người xem (public-account MVP) là hệ xác thực thứ hai, tách hoàn toàn khỏi admin. Mục mới [Tài khoản người xem (public)](#tài-khoản-người-xem-public); admin không đổi. Nguồn: `apps/api/src/modules/public-auth/`, `packages/shared/src/public-auth-{contract,settings}.ts`.
> Kiến trúc tổng thể xem [system-architecture.md](./system-architecture.md). Triển khai và tạo admin đầu tiên xem [deployment-guide.md](./deployment-guide.md#tạo-admin-đầu-tiên).

## Contents
- [Tổng quan](#tổng-quan)
- [Đăng nhập và phiên](#đăng-nhập-và-phiên)
- [Chuỗi guard](#chuỗi-guard)
- [Decorator](#decorator)
- [Ma trận quyền](#ma-trận-quyền)
- [Trọng tài và tổng trọng tài (W6)](#trọng-tài-và-tổng-trọng-tài-w6)
- [Chống dò mật khẩu](#chống-dò-mật-khẩu)
- [Mật khẩu tạm, đổi mật khẩu, step-up](#mật-khẩu-tạm-đổi-mật-khẩu-step-up)
- [Cài đặt vận hành (/settings)](#cài-đặt-vận-hành-settings)
- [API quản trị](#api-quản-trị)
- [Hàng đợi (bull-board)](#hàng-đợi-bull-board)
- [Tài khoản người xem (public)](#tài-khoản-người-xem-public)
- [Liên kết VĐV của người xem (phase 16)](#liên-kết-vđv-của-người-xem-phase-16)
- [Giới hạn đã biết](#giới-hạn-đã-biết)

## Tổng quan

- Đăng nhập bằng email và mật khẩu qua **Better Auth 1.7.21**. Không dùng plugin admin. Đăng ký tự do bị tắt (`disableSignUp: true`).
- Bốn vai trò: `ADMIN`, `RESULTS_OPERATOR`, `UMPIRE` ("Trọng tài"), `CHIEF_REFEREE` ("Tổng trọng tài") (enum `UserRole` trong `packages/db/prisma/schema/auth.prisma`; hai vai trò sau thêm ở W6, xem [Trọng tài và tổng trọng tài](#trọng-tài-và-tổng-trọng-tài-w6)).
- Phân quyền **deny-by-default** ở NestJS. Admin UI chỉ ẩn những gì API sẽ từ chối.
- Mọi ngưỡng đăng nhập, khóa, phiên, và mật khẩu nằm trong bảng `AppSetting`, sửa được ở `/settings`.

## Đăng nhập và phiên

### Hai route do Better Auth xử lý trực tiếp

`apps/api/src/modules/auth/auth-raw-handler.ts` gắn Better Auth lên Express **trước** `app.init()`, để handler đọc body thô trước parser JSON của Nest. Allowlist là so khớp chính xác method và path:

| Method | Path (sau `/api/v1/auth`) | Ghi chú |
|---|---|---|
| POST | `/sign-in/email` | Có giới hạn theo IP (xem [Chống dò mật khẩu](#chống-dò-mật-khẩu)) |
| POST | `/sign-out` | |

Mọi route khác dưới `/api/v1/auth/*` (kể cả `/sign-in/email/`, hoa thường, `%2F`) không vào Better Auth, rơi về Nest hoặc 404.

### Route Nest

| Method | Path | Quyền | Response (`data`) |
|---|---|---|---|
| GET | `/api/v1/auth/me` | đăng nhập (`@RequireSession`), dùng được khi có mật khẩu tạm | `{ id, email, name, role, mustChangePassword, permissions[], listDefaultPageSize }` |
| POST | `/api/v1/auth/change-password` | đăng nhập, dùng được khi có mật khẩu tạm | `{ ok: true }` |
| POST | `/api/v1/auth/step-up` | đăng nhập | `{ stepUpExpiresAt }` |

`permissions` là danh sách dạng `resource.action`, ví dụ `users.list`. Admin UI dùng danh sách này để ẩn menu và nút.

### Phiên

| Thuộc tính | Nơi thực thi | Giá trị |
|---|---|---|
| Cookie | `auth-instance.ts` | `httpOnly`, `secure`, `sameSite: lax` |
| Thời hạn tuyệt đối | `session-resolver.service.ts`, mỗi request | `auth.session.maxAgeHours`, mặc định 12 giờ (1–72) |
| Hết hạn do không thao tác | `session-resolver.service.ts` | `auth.session.idleMinutes`, mặc định 60 phút (5–720) |
| Ghi `lastSeenAt` | `session-resolver.service.ts` | Tối đa một lần mỗi 60 giây |
| Request nền của admin (GET/HEAD, header `x-kamito-background: 1`) | `auth-guards.ts`, `background-request.ts` | Vẫn kiểm phiên và idle, nhưng không ghi `lastSeenAt`. Polling nền không kéo dài phiên. Quá idle thì trả 401 `SESSION_IDLE_TIMEOUT` |
| Trần của Better Auth | `session.expiresIn` | 72 giờ. Hạn thực tế do setting quyết định |

- Vai trò, `isActive`, `mustChangePassword` đọc từ bảng `User` ở **mỗi request**. Đổi vai trò hoặc khóa tài khoản có hiệu lực ngay.
- Tài khoản bị vô hiệu → xóa mọi phiên, trả `ACCOUNT_DISABLED`.
- Mã lỗi phiên (401): `UNAUTHORIZED`, `SESSION_EXPIRED`, `SESSION_IDLE_TIMEOUT`, `ACCOUNT_DISABLED`.
- Polling của bull-board không làm mới `lastSeenAt` (xem [Hàng đợi](#hàng-đợi-bull-board)).
- Token phiên lưu thô trong bảng `Session` (mặc định của Better Auth). Lộ dump DB = lộ phiên còn hạn. Đã ghi nhận ở [Giới hạn đã biết](#giới-hạn-đã-biết).

### Admin: khi `/auth/me` lỗi

Nguồn: `apps/admin/src/components/auth-gate.tsx`, `apps/admin/src/providers/auth-provider.ts`.

| Kết quả của `/auth/me` | Hành vi admin |
|---|---|
| 200 | Vào trang |
| 401 | Xóa thông tin người dùng đã nhớ, về `/login`, ghi lý do (`SESSION_EXPIRED`, `SESSION_IDLE_TIMEOUT`, ...) |
| 5xx, mất mạng, lỗi khác | Không đăng xuất. Hiện màn hình "Không kết nối được máy chủ" với nút "Thử lại" |

Chỉ 401 đưa người dùng về trang đăng nhập. Trước đây mọi lỗi đều bị coi là hết phiên, nên một lần máy chủ trả 5xx làm người vận hành mất trang đang nhập dở.

### Admin: hết phiên giữa lúc làm việc

Nguồn: `apps/admin/src/components/re-login-modal.tsx`, `apps/admin/src/api/relogin-request.ts`, `apps/admin/src/api/use-api-mutation.ts`.

| 401 từ một request đang chạy | Hành vi admin |
|---|---|
| `SESSION_IDLE_TIMEOUT`, `SESSION_EXPIRED`, `UNAUTHORIZED` khi còn người dùng đã nhớ | Mở modal "Đăng nhập lại để tiếp tục". Trang và form đang nhập được giữ. Đăng nhập đúng tài khoản thì thao tác được thử lại một lần |
| Cùng các mã trên nhưng không còn người dùng đã nhớ | Về `/login` kèm lý do |
| `ACCOUNT_DISABLED` | Về `/login` kèm lý do "Tài khoản đã bị khóa" |

- Trước khi mở modal, admin gọi `/auth/me` với header nền một lần: một 401 đến muộn (request gửi trước lúc đăng nhập) không làm phiền người dùng.
- Modal: "Đăng xuất" thoát về `/login`. Đăng nhập ra một tài khoản khác thì về `/`, không giữ nháp của người trước.
- Request nền không làm mới phiên (xem [Phiên](#phiên)). Vì vậy một tab để mở không giữ phiên sống mãi.

**Trang `/login` giữ lý do đăng xuất.** Trang đọc lý do bằng `peekSignedOutReason()` lúc khởi tạo, rồi xóa bằng effect sau khi render. Render bị gián đoạn không làm mất thông báo. Trước đây `takeSignedOutReason()` xóa ngay nên thông báo "Tài khoản đã bị khóa" có thể không hiện.

### Kiểm Origin

- Better Auth kiểm Origin với `trustedOrigins = origin của ADMIN_PUBLIC_URL` (`disableOriginCheck: false`).
- `TrustedOriginMiddleware` (`common/security/trusted-origin.ts`) áp dụng cho mọi request **ghi** dưới `admin/*` và `auth/*` (route Nest). Sai Origin → 403 `ORIGIN_MISMATCH`.
- Bull-board cũng kiểm Origin cho request ghi.

## Chuỗi guard

Bốn guard toàn cục đăng ký bằng `APP_GUARD` trong `auth.module.ts`, theo đúng thứ tự:

| # | Guard | Việc làm | Lỗi khi từ chối |
|---|---|---|---|
| 1 | `SessionGuard` | Route `@Public` bỏ qua. Còn lại: resolve phiên, gắn `AuthContext` vào request | 401 (xem mã phiên ở trên) |
| 2 | `MustChangePasswordGuard` | Nếu `mustChangePassword`, chỉ cho route `@AllowPendingPasswordChange` | 403 `PASSWORD_CHANGE_REQUIRED` |
| 3 | `PermissionGuard` | Route `@Public` → cho qua. Không có `AuthContext` → 403. Có `@RequirePermission` → kiểm ma trận. Chỉ có `@RequireSession` → cho qua. Không có gì → 403 | 403 `FORBIDDEN` |
| 4 | `StepUpGuard` | Route `@RequireStepUp`: `session.stepUpAt` còn trong `auth.stepUp.ttlMinutes` | 403 `STEP_UP_REQUIRED` |

Lỗi validate dữ liệu trả 422 `VALIDATION_FAILED` kèm `fields` (xem [code-standards.md](./code-standards.md#quy-ước-api)).

## Decorator

Khai báo ở `modules/access-control/access-decorators.ts` và `modules/auth/auth-decorators.ts`:

| Decorator | Ý nghĩa | Dùng ở |
|---|---|---|
| `@Public()` | Không cần phiên | Health endpoint, site công khai sau này |
| `@RequireSession()` | Cần đăng nhập, không cần quyền riêng | `GET /auth/me` (qua `AuthController`) |
| `@RequirePermission(resource, action)` | Cần quyền trong ma trận | Mọi route admin |
| `@AllowPendingPasswordChange()` | Dùng được khi đang có mật khẩu tạm | `/auth/me`, `/auth/change-password` |
| `@RequireStepUp()` | Cần nhập lại mật khẩu gần đây | `POST /admin/matches/:id/reopen` (phase 07), `POST /admin/players/merge` (phase 05), `POST /admin/ranking-points...` và `POST /admin/ranking-snapshots/:id/publish` (phase 09). Chưa gắn cho `PUT /admin/settings/:key` và `POST /admin/users/:id/reset-password` (quyết định của chủ repo, xem [Giới hạn đã biết](#giới-hạn-đã-biết)) |

Route Nest không có decorator nào → bị từ chối (deny-by-default).

## Ma trận quyền

Nguồn duy nhất: `packages/shared/src/permissions.ts` (`PERMISSION_MATRIX`). API guard và admin UI dùng chung hàm `can(role, resource, action)`.

**Resource:** `tournaments`, `matches`, `players`, `rankings`, `content`, `sponsors`, `media`, `settings`, `users`, `audit-logs`, `queues`, `officials` (W6).

**Action:** `list`, `read`, `create`, `update`, `delete`, `confirm`, `amend`, `reopen`, `publish`, `manage`.

| Resource | ADMIN | RESULTS_OPERATOR | UMPIRE | CHIEF_REFEREE |
|---|---|---|---|---|
| `tournaments` | tất cả | `list`, `read` | `list`, `read` | `list`, `read` |
| `players` | tất cả | `list`, `read` | không | `list`, `read` |
| `matches` | tất cả | `list`, `read`, `update`, `confirm`, `amend` | `list`, `read`, `update`, `confirm`, chỉ trận được phân | `list`, `read`, `update`, `confirm`, `amend`, `reopen` |
| `officials` | tất cả | `list`, `read` | không | `list`, `read`, `update` |
| `settings`, `users`, `audit-logs`, `queues` | tất cả | không | không | không |
| `rankings`, `content`, `sponsors`, `media` | tất cả | không | không | không |

- `reopen` có ở ADMIN và CHIEF_REFEREE. `publish` chỉ có ở ADMIN. Cưỡng chế mở lại (`force`) không nằm trong ma trận: `canForceReopen` chỉ trả true cho ADMIN.
- Phase 05: VĐV, cặp đôi và gộp VĐV dùng `players` (gộp cần `manage` và step-up). Đăng ký, import và export dùng `tournaments`. `RESULTS_OPERATOR` xem được đăng ký và lịch sử import, nhưng không tạo lượt import, không đăng ký, không gộp.
- `players.update` quyết định có thấy SĐT, email và ngày sinh của VĐV không (xem [system-architecture](./architecture-players-and-imports.md#quyền-xem-dữ-liệu-cá-nhân)).
- `players.viewIdentity` (V3): chỉ ADMIN, qua quyền `'all'`. Xem số CCCD đầy đủ cần step-up. Các vai trò khác không thấy cả dạng che. Xem [mục quyền V3](#quyền-hồ-sơ-vđv-cccd-hội-viên-và-import-hồ-sơ-v3).
- Đơn vị thi đấu (V2 nhóm A): danh mục đơn vị dùng `tournaments`. Lịch sử đơn vị của VĐV đọc cần `players.read`, ghi cần `players.update`. Điền đơn vị cho đăng ký cần `tournaments.update`. Chi tiết: [đơn vị thi đấu](./architecture-players-and-imports.md#đơn-vị-thi-đấu-v2-nhóm-a-02a).
- Phase 07, nhập và sửa tỷ số: `matches.list`, `read`, `update`, `confirm`, `amend`. `RESULTS_OPERATOR` có đủ, trừ `reopen`. `UMPIRE` và `CHIEF_REFEREE`: xem [Trọng tài và tổng trọng tài](#trọng-tài-và-tổng-trọng-tài-w6).
- Phase 07, lịch: session và xếp lịch dùng `tournaments.*`. `RESULTS_OPERATOR` không xếp được lịch (`PATCH /admin/matches/:id/schedule` yêu cầu `tournaments.update`). Xuất lịch và kết quả cần `tournaments.list`. Phiếu trận cần `matches.list`.
- Phase 07, làm mới trang công khai (`POST /admin/events/:id/revalidate`): `tournaments.update`.
- V4 (04a–04c-2): link trực tiếp (`PUT /admin/matches/:id/stream`) cần `matches.amend`, trọng tài không có. Đánh dấu xong, chấm điểm và `GET live` dùng `matches.update` / `matches.read`, kèm phạm vi trận của trọng tài. Thời lượng riêng (`PUT duration`) cần `tournaments.update`. Bàn trễ (`PUT delay`) cần `matches.amend`. Buổi nhanh (`GET /admin/session-presets`) cần `tournaments.list`. Chế độ `liveScoringMode` sửa ở form giải, cần `tournaments.update`.
- Thêm resource: thêm vào `PERMISSION_RESOURCES`. Thêm vai trò chỉ khi quyền thật sự khác (W6 làm vậy với `UMPIRE` và `CHIEF_REFEREE`).

**Ánh xạ action của Refine** (`apps/admin/src/providers/access-control-provider.ts`): `list`→`list`, `show`→`read`, `create`→`create`, `edit`→`update`, `delete`→`delete`.

## Trọng tài và tổng trọng tài (W6)

**Vì sao có vai trò riêng.** Ghi chú cũ trong `permissions.ts` nói không thêm vai trò khi chỉ khác quyền. W6 cố ý đi ngược lại: trọng tài chỉ được ghi trận mình được phân, và không có xử thắng, truất quyền, sửa tỷ số, mở lại hay điểm danh. Một ma trận theo vai trò không diễn tả được phạm vi theo từng trận, nên cần vai trò riêng. Ghi chú trong `permissions.ts` đã được sửa theo lý do này.

### Phạm vi ghi theo trận

`MATCH_SCOPE` (`packages/shared/src/permissions.ts`): `UMPIRE` là `assigned`, các vai trò còn lại là `all`.

Trận thuộc về trọng tài nào (gọi là trọng tài hiệu lực, `effective-umpire.ts`):
1. Trọng tài riêng của trận (`Match.umpireUserId`), nếu có.
2. Nếu không: trọng tài của bàn trong buổi (`EventSessionTable.umpireUserId`), khi trận chưa `OFFICIAL`.
3. Trận đã chốt chỉ giữ trọng tài đã đóng băng lúc chốt, không kế thừa bàn.

Kiểm phạm vi chạy **trong khóa ghi** (`assertMayWrite`). Trận vừa được đổi người khác thì thao tác bị 403 `MATCH_NOT_ASSIGNED`, không ghi gì.

- `GET /admin/matches/:id` không lọc theo phạm vi. Trả thêm `canEnter`, nên giao diện biết trận nào không nhập được.
- Danh sách trận của giải (`GET /admin/events/:eventId/matches`): với trọng tài, điều kiện "trận của tôi" luôn được AND thêm, kể cả khi có `filter[umpireId]`. Vai trò khác có thể lọc theo `filter[umpireId]`.

### Trọng tài được làm gì

| Thao tác | Trọng tài | Ghi chú |
|---|---|---|
| Bắt đầu trận (`start`) | Có, trận của mình | `SCHEDULED` → `LIVE` |
| Hủy bắt đầu (`un-start`) | Có, trận của mình | Xóa ván đã lưu |
| Lưu tạm ván (`save-progress`) | Có, trận của mình | Ván đầu tiên cũng tự bắt đầu trận |
| Chốt `NORMAL` (`confirm`) | Có, trận của mình | Cần tỷ số hợp lệ và trận đủ hai bên. Code không đòi trận `LIVE` |
| Chốt `RETIRED` (`confirm`) | Có, trận của mình | Chỉ khi trận `LIVE` và đã có ít nhất một điểm (`RETIRED_NEEDS_PLAY`) |
| Chốt `WALKOVER`, `DISQUALIFIED` | Không | `RESULT_TYPE_NOT_ALLOWED` |
| Sửa tỷ số (`amend-scores`) | Không | Thiếu `matches.amend`: 403 `FORBIDDEN` từ guard |
| Mở lại, xem trước mở lại | Không | Thiếu `matches.reopen`: 403 `FORBIDDEN` từ guard |
| Đánh dấu xong bàn (`finish`, `DELETE finish`) (V4) | Có, trận của mình | Chỉ trận `LIVE`. Trận không phải của mình: 403 `MATCH_NOT_ASSIGNED` |
| Chấm từng điểm (`POST points`) và xem trạng thái điểm (`GET live`) (V4) | Có, trận của mình | Chỉ khi giải ở `POINT`. Giải `GAME`: 409 `LIVE_SCORING_OFF` |
| Link trực tiếp (`PUT stream`) (V4) | Không | Thiếu `matches.amend`: 403 `FORBIDDEN` |
| Điểm danh (`check-in`) | Không | 403 `CHECK_IN_NOT_ALLOWED` |
| Phân trọng tài (bàn, trận) | Không | Thiếu `officials.update` |
| Xem danh sách người được chọn | Không | Thiếu `officials.list` |

Trọng tài chỉ được `start`, `un-start`, `save-progress`, chấm điểm từng quả (V4) và đánh dấu xong (V4) trận của mình. Mọi thao tác ghi trên trận khác đều bị từ chối.

### Quyền của tổng trọng tài

- Làm được mọi thứ của Nhập kết quả (`RESULTS_OPERATOR`), kể cả xử thắng và truất quyền.
- Mở lại **không cưỡng chế** (`matches.reopen`, có step-up). Chặn bởi trận phía sau thì vẫn 409 `REOPEN_BLOCKED` như mọi vai trò.
- Phân trọng tài theo bàn và theo trận (`officials.update`).
- **Không** cưỡng chế mở lại: `force` từ vai trò khác ADMIN trả 403 `FORCE_REOPEN_ADMIN_ONLY`. Quyết định này dùng chung `canForceReopen`.
- Không quản lý tài khoản, cài đặt hay giải.

### Danh sách người được chọn

`GET /api/v1/admin/officials` (quyền `officials.list`): trả `{data: [{id, name, role}]}`. Chỉ người đang hoạt động, không có e-mail, tối đa 500. Thứ tự: `UMPIRE`, `CHIEF_REFEREE`, `RESULTS_OPERATOR`, `ADMIN`, trong mỗi nhóm theo tên. `RESULTS_OPERATOR` chỉ đọc được danh sách này. `UMPIRE` không có `officials.list`.

### Phân trọng tài

| Method và đường dẫn | Quyền | Body | Ghi chú |
|---|---|---|---|
| `PUT /api/v1/admin/events/:eventId/sessions/:sessionId/tables/:tableId/umpire` | `officials.update` | `{userId}` hoặc `{userId: null}` | Trọng tài của bàn trong buổi. Chi tiết: [scheduling](./scheduling.md#trọng-tài-theo-bàn) |
| `PUT /api/v1/admin/matches/:id/umpire` | `officials.update` | `{userId}` hoặc `{userId: null}` | Trọng tài riêng của trận. `null` trả về trọng tài của bàn. Chi tiết: [match-results](./match-results.md#trọng-tài-w6) |

### Mã lỗi W6

| Code | HTTP | Khi nào | Thông điệp hiển thị |
|---|---|---|---|
| `MATCH_NOT_ASSIGNED` | 403 | Trọng tài ghi trận không được phân cho mình | Trận này không được phân cho bạn |
| `RESULT_TYPE_NOT_ALLOWED` | 403 | Trọng tài chốt `WALKOVER` hoặc `DISQUALIFIED` | Xử thắng và truất quyền do tổng trọng tài hoặc bàn điều hành quyết định |
| `RETIRED_NEEDS_PLAY` | 422 | Trọng tài chốt `RETIRED` khi trận chưa `LIVE` hoặc chưa có điểm | Chỉ ghi bỏ cuộc khi trận đã đấu. Trận chưa đấu do tổng trọng tài hoặc bàn điều hành xử. |
| `CHECK_IN_NOT_ALLOWED` | 403 | Trọng tài điểm danh VĐV | Trọng tài không điểm danh được. Liên hệ bàn điều hành |
| `FORCE_REOPEN_ADMIN_ONLY` | 403 | Cưỡng chế mở lại từ vai trò không phải ADMIN | Chỉ quản trị viên được cưỡng chế mở lại |
| `OFFICIAL_INACTIVE` | 422 | Chọn người không tồn tại, đã khóa, hoặc `userId` sai định dạng | Người dùng không tồn tại hoặc đã bị khóa |
| `UMPIRE_ALREADY_AT_TABLE` | 409 | Người này đã làm trọng tài bàn khác trong cùng buổi | `{Tên}` đang làm trọng tài `{bàn}` trong buổi này |

`MATCH_NOT_ASSIGNED`, `RESULT_TYPE_NOT_ALLOWED` và `RETIRED_NEEDS_PLAY` nằm trong `match-result-errors.ts`. `CHECK_IN_NOT_ALLOWED` nằm trong `match-result-errors.ts` nhưng được gọi từ `admin-event-players.controller.ts`. `OFFICIAL_INACTIVE` và `UMPIRE_ALREADY_AT_TABLE` nằm trong `umpire-assignment.service.ts`.

### Nhật ký thao tác (W6)

| Action | Entity | Nhãn trong admin | Ghi khi |
|---|---|---|---|
| `session.umpire.set` | `EventSession` (nhãn "Buổi thi đấu") | Phân trọng tài theo bàn | Đổi trọng tài của một bàn trong buổi. `before` và `after` có `tableId`, `umpireUserId` |
| `match.umpire.set` | `Match` | Phân trọng tài trận | Đổi trọng tài riêng của trận. `null` là trả về bàn |

Đổi trọng tài không đổi `Match.version`, nên không làm người đang nhập tỷ số bị báo xung đột.

### Tài khoản trọng tài

- Tạo tài khoản ở `/users` như các vai trò khác. Mật khẩu tạm có hạn 24 giờ (`auth.tempPassword.ttlHours`). Quá hạn thì phải cấp lại.
- Vai trò trong danh sách là tag màu (`ROLE_COLORS`): `ADMIN` red, `RESULTS_OPERATOR` blue, `UMPIRE` cyan, `CHIEF_REFEREE` geekblue.
- Form tạo tài khoản hiện một câu trợ giúp cho vai trò đang chọn (`ROLE_DESCRIPTIONS`):
  - `UMPIRE`: "Trọng tài: nhập và chốt tỷ số các trận được phân; xem giải."
  - `CHIEF_REFEREE`: "Tổng trọng tài: như Nhập kết quả, thêm mở lại tỷ số và phân trọng tài."
- Đổi vai trò hay khóa tài khoản thu hồi mọi phiên của tài khoản đó, như trước W6.

### Vì sao không tách thêm quyền

Vai trò `UMPIRE` không có quyền `players`, `officials` và `reopen`. Không cần quyền mới cho trọng tài: phạm vi theo trận nằm ở code (`assertMayWrite`), không ở ma trận.

## Chống dò mật khẩu

Ba lớp, cấu hình được ở `/settings`:

| Lớp | Cơ chế | Setting (mặc định, khoảng) | Nơi thực thi |
|---|---|---|---|
| Theo IP | Đếm cố định theo cửa sổ, khóa `req.ip`. Vượt ngưỡng → 429 `TOO_MANY_REQUESTS` kèm `Retry-After` | `auth.login.ipMaxAttempts` (5, 3–1000); `auth.login.ipWindowSeconds` (60, 10–3600) | `login-ip-rate-limiter.service.ts`, `auth-raw-handler.ts` |
| Theo tài khoản | Đếm lỗi theo email (băm SHA-256), từ mọi IP. Đủ ngưỡng → khóa tạm. Thời gian khóa nhân đôi mỗi lần, trần `maxSeconds`. Mức khóa nhớ 24 giờ | `auth.lockout.maxFailures` (5, 3–50); `auth.lockout.baseSeconds` (60, 10–3600); `auth.lockout.maxSeconds` (1800, 60–86400) | `account-lockout.service.ts` (Lua, atomic cho bước ghi lỗi) |
| Thời gian phản hồi | Tài khoản không có, bị khóa, bị vô hiệu, hoặc mật khẩu tạm hết hạn đều trả `INVALID_EMAIL_OR_PASSWORD` và băm scrypt giả để cân thời gian | — | `auth-instance.ts` (`burnPasswordCheck`) |

Ghi chú:
- Redis lỗi → hai lớp theo IP và theo tài khoản **fail-open** (cho qua, ghi log lỗi). Đây là chủ đích để không khóa toàn bộ người vận hành trong ngày thi đấu.
- Khóa Redis có tiền tố `QUEUE_PREFIX`, email được băm, không lưu PII.
- Đăng nhập thành công: xóa bộ đếm lỗi và khóa của tài khoản, cập nhật `lastLoginAt`.
- **`TRUST_PROXY_HOPS` phải khớp số proxy thật.** Thiếu hop → IP thấy được là IP proxy → mọi người dùng chung một bucket IP, một người sai nhiều lần có thể khóa đăng nhập cả hệ thống. Thừa hop → client giả được `X-Forwarded-For`. Raw handler ghi đè `X-Forwarded-For` bằng `req.ip` trước khi Better Auth đọc, để IP lưu trong phiên không bị giả mạo.

## Mật khẩu tạm, đổi mật khẩu, step-up

**Mật khẩu tạm** (tạo khi cấp tài khoản hoặc reset):
- Sinh ngẫu nhiên bằng `randomInt`, bảng chữ không có ký tự dễ nhầm (`0/O`, `1/l/I`), dài tối thiểu 14 và không ngắn hơn `auth.password.minLength`.
- Hạn dùng theo `auth.tempPassword.ttlHours` (mặc định 24 giờ). Quá hạn mà chưa đổi → đăng nhập bị từ chối như sai mật khẩu. Quản trị phải reset lại.

**`POST /api/v1/auth/change-password`** — body `{ currentPassword, newPassword }`:
- `newPassword`: tối thiểu `auth.password.minLength` (mặc định 10, 8–64), tối đa 128, phải khác mật khẩu cũ.
- Tài khoản đang khóa → 422 `currentPassword`.
- Sai mật khẩu hiện tại → 422, ghi lỗi vào bộ đếm khóa, audit `auth.password.change.failed`.
- Thành công: thu hồi các phiên khác (`revokeOtherSessions`), xóa cờ `mustChangePassword`, audit `auth.password.change`, trả cookie phiên mới.

**`POST /api/v1/auth/step-up`** — body `{ password }`:
- Đúng → ghi `stepUpAt` vào phiên, trả `stepUpExpiresAt`. Hiệu lực `auth.stepUp.ttlMinutes` (mặc định 5).
- Sai → 422 `STEP_UP_FAILED`, ghi bộ đếm khóa, audit `auth.step-up.failed`.
- Đang khóa → 422 `STEP_UP_FAILED`, không ghi thêm lỗi (thông báo hiện vẫn là "Mật khẩu không đúng", xem giới hạn).

## Cài đặt vận hành (/settings)

Hai API:

| Method | Path | Quyền | Hành vi |
|---|---|---|---|
| GET | `/api/v1/admin/settings` | `settings.read` | Trả `data` (mỗi key: `key`, `group`, `label`, `value`, `defaultValue`, `isDefault`, `updatedAt`, `editor`) và `groups` |
| PUT | `/api/v1/admin/settings/:key` | `settings.update` | Body `{ value }`, validate bằng zod của key. Lưu `AppSetting`, audit `setting.update` |
| DELETE | `/api/v1/admin/settings/:key` | `settings.update` | Xóa dòng DB, quay về mặc định. Audit `setting.reset` |

- Key không có hoặc không cho sửa → 404 `SETTING_NOT_FOUND`.
- `AppSettingsService.get()` đọc DB mỗi lần, không còn cache RAM 10 giây riêng từng replica (bổ sung 2026-11-15). Hai instance service đã kiểm cùng thấy thay đổi mà không cần chờ TTL.

**Danh sách key sửa được** (nguồn: `packages/shared/src/auth-settings.ts`, `list-settings.ts`, `tournament-settings.ts`, `public-site-settings.ts`, `public-site-display-settings.ts`, `dashboard-settings.ts`, `ranking-settings.ts`, `player-settings.ts`, `import-operational-settings.ts`). Cột "Nhóm" là tên nhóm trong code:

| Key | Nhóm | Mặc định | Khoảng | Đơn vị |
|---|---|---|---|---|
| `auth.login.ipMaxAttempts` | auth | 5 | 3–1000 | lần |
| `auth.login.ipWindowSeconds` | auth | 60 | 10–3600 | giây |
| `auth.lockout.maxFailures` | auth | 5 | 3–50 | lần |
| `auth.lockout.baseSeconds` | auth | 60 | 10–3600 | giây |
| `auth.lockout.maxSeconds` | auth | 1800 | 60–86400 | giây |
| `auth.session.maxAgeHours` | auth | 12 | 1–72 | giờ |
| `auth.session.idleMinutes` | auth | 60 | 5–720 | phút |
| `auth.tempPassword.ttlHours` | auth | 24 | 1–168 | giờ |
| `auth.stepUp.ttlMinutes` | auth | 5 | 1–60 | phút |
| `auth.password.minLength` | auth | 10 | 8–64 | ký tự |
| `list.defaultPageSize` | list | 20 | 5–100 | dòng |
| `event.defaultTimezone` | event | `Asia/Ho_Chi_Minh` | múi giờ IANA hợp lệ | điền sẵn khi tạo giải; cũng là múi giờ site công khai tính "hôm nay" (`site.display.timezone`) |
| `event.defaultDurationDays` | event | 2 | 0–30 | ngày |
| `venue.tablePrefix` | event | `T` | 1–8 ký tự: chữ, số, gạch ngang | — |
| `header.resultsStrip.enabled` | display | false | bật/tắt | — |
| `home.featuredEventId` | display | trống | UUID của giải, hoặc trống (trang chủ tự chọn) | — |
| `media.maxImageMegabytes` | media | 5 | 1–50 | MB (không vượt `UPLOAD_MAX_IMAGE_BYTES`) |
| `media.intentTtlMinutes` | media | 15 | 1–240 | phút |
| `media.processingTimeoutMinutes` | media | 10 | 1–240 | phút |
| `player.codePrefix` | players | `KMT` | 1–8 ký tự: chữ, số, gạch ngang | — |
| `player.codeDigits` | players | 5 | 1–10 | chữ số |
| `player.defaultCountryCode` | players | `VIE` | 3 chữ in hoa (ISO alpha-3) | — |
| `player.showAge` | players | tắt | bật/tắt. Chưa có nơi đọc (phase 08, 10) | — |
| `entry.maxBulkItems` | players | 200 | 1–1000 | entry mỗi lần thao tác hàng loạt |
| `category.ageCalculation` | players | `BIRTH_YEAR` | `BIRTH_YEAR` (theo năm sinh) hoặc `EVENT_START_DATE` (tuổi tròn tại ngày khai mạc) | — |
| `import.maxFileMegabytes` | imports | 5 | 1–100 | MB (kẹp theo `IMPORT_MAX_FILE_BYTES`) |
| `import.maxRows` | imports | 5000 | 1–100000 | dòng (kẹp theo `IMPORT_MAX_ROWS`) |
| `import.retentionDays` | imports | 30 | 1–365 | ngày. Hết hạn thì xóa file, giữ lịch sử |
| `import.uploadTtlHours` | imports | 24 | 1–168 | giờ. Lượt chưa tải file quá hạn thì thành `FAILED` |
| `schedule.minRestMinutes` | event | 20 | 0–240 | phút. Nghỉ tối thiểu giữa hai trận của một VĐV, ngắn hơn thì cảnh báo trùng lịch (chỉ cảnh báo) |
| `schedule.sessionMatchCap` | event | 500 | 50–2000 | trận. Số trận tối đa một session |
| `teams.accentInsensitiveNames` | event | tắt | bật/tắt | tên đội công khai xếp và tìm không phân biệt dấu; tìm đội theo tên trong admin cũng vậy (38d). Xem [public-site](./public-site.md#đội-và-trận-đồng-đội-w7-p34b) |
| `exports.umpireColumn` | event | tắt | bật/tắt | thêm cột cuối "Trọng tài" vào file Excel lịch và kết quả (38c). Xem [scheduling](./scheduling.md#phiếu-trận-và-xuất-file) |
| `header.resultsStrip.limit` | display | 10 | 1–30 | trận trên dải kết quả |
| `public.listPageSize` | display | 24 | 6–48 | mục mỗi trang danh sách công khai |
| `public.rateLimit.windowSeconds` | publicAccess | 60 | 10–3600 | giây. Cửa sổ đếm của rate limit công khai |
| `public.rateLimit.maxRequests` | publicAccess | 600 | 30–100 000 | trang mỗi IP trong cửa sổ |
| `public.rateLimit.searchMaxRequests` | publicAccess | 60 | 5–10 000 | lần tìm kiếm mỗi IP trong cửa sổ |
| `public.rateLimit.maxTrackedIps` | publicAccess | 100 000 | 1 000–1 000 000 | IP được theo dõi trong bộ nhớ |
| `draw.defaultSeedPercent` | draw | 25 | 5–50 | % VĐV được gieo hạt khi sinh nhánh |
| `draw.defaultGroupSize` | draw | 4 | 3–20 | VĐV mỗi bảng. Trần 20 khớp `MAX_GROUP_SIZE` của engine ([draws-and-groups](./draws-and-groups.md#vòng-bảng)) |
| `draw.defaultAdvancePerGroup` | draw | 2 | 1–4 | VĐV đi tiếp mỗi bảng (1 = nhất bảng, 4 = nhất đến hạng 4). Chỉ là giá trị khởi đầu, server kẹp theo bảng nhỏ nhất ([draws-and-groups](./draws-and-groups.md#đi-tiếp-và-suất-tốt-nhất)) |
| `draw.defaultQualifierCount` | draw | 4 | 1–64 | suất vòng loại |
| `ranking.defaultValidityDays` | ranking | 365 | 1–3650 | ngày. Điểm hết hạn sau số ngày này kể từ ngày kết thúc giải (phase 09) |
| `ranking.pointsGuidePageSlug` | ranking | trống (ẩn link) | trống hoặc slug trang tĩnh (`[A-Za-z0-9_-]`, tối đa 128) | trang tồn tại và đã công bố thì trang xếp hạng hiện link "Cách tính điểm"; `/public/site` trả `null` khi trống |
| `ranking.awardPointsOnWalkoverLoss` | ranking | tắt | bật/tắt | Tắt thì VĐV thua walkover ở trận thật đầu tiên không được điểm vòng đó (phase 09) |
| `ranking.dirtySweepAgeMinutes` | ranking | 5 | 1–1440 | phút. Nội dung có dấu cần tính lại cũ hơn mức này thì được xếp lại vào hàng đợi (phase 09) |
| `dashboard.liveEventLimit` | dashboard | 5 | 1–20 | giải. Số giải đang diễn ra tối đa ở khối "Giải đang diễn ra" của Tổng quan |
| `dashboard.recentActivityLimit` | dashboard | 6 | 0–20 | dòng. Số dòng ở khối "Hoạt động gần đây" của Tổng quan, 0 thì ẩn khối |
| `site.name` | display | `{vi: "Giải bóng bàn Kamito", en: "Kamito Table Tennis"}` | mỗi ngôn ngữ 1–120 ký tự, bắt buộc đủ hai | — |
| `site.nav.items` | display | news, videos, players, events, rankings | ít nhất 1 mục, mỗi mục chỉ một lần, nhãn VI/EN tùy chọn tối đa 60 ký tự | — |
| `site.socialLinks` | display | trống | tối đa 8 liên kết, chỉ `https` | — |
| `site.tagline` | display | `null` (ẩn) | `null`, hoặc đủ cả tiếng Việt lẫn tiếng Anh (mỗi bản không rỗng, tối đa 300 ký tự) | — |
| `site.registrationUrl` | display | trống (ẩn nút) | trống hoặc đường dẫn `https`, tối đa 2048 ký tự | — |
| `public.matchRelatedLimit` | display | 4 | 1–12 | trận. Số trận cùng bảng hoặc cùng vòng ở cột bên của trang chi tiết trận |
| `public.match.showSummary` | display | tắt | bật/tắt | dòng "Tóm tắt" dưới bảng điểm trang trận. Mặc định tắt là ngoại lệ có chủ đích (quyết định D1), nên sau deploy V1 dòng này ẩn. Xem [public-site](./public-site.md#thương-hiệu-vttf-v1-p01b) |
| `public.match.showPath` | display | bật | bật/tắt | mục "Đường đến trận này" ở trang trận |
| `public.entries.showTeamRoster` | display | tắt | bật/tắt | dòng thành viên dưới tên mỗi đội ở tab đăng ký công khai của nội dung đồng đội (38d). Xem [public-site](./public-site.md#đội-và-trận-đồng-đội-w7-p34b) |
| `site.logoStyle` | display | `WORDMARK` | `WORDMARK` (logo chữ VTTF), `TEXT` (tên site dạng chữ) | chỉ dùng khi chưa có ảnh logo. Mặc định `WORDMARK` là ngoại lệ có chủ đích (quyết định D5): header đổi sang logo chữ sau deploy nếu chưa đặt `TEXT` |
| `site.logoMediaId` | display | trống (`null`) | id ảnh đã xử lý xong (mục đích `site-logo`), hoặc trống | ảnh logo đầu trang. Có ảnh thì bỏ qua `site.logoStyle` |
| `admin.englishEnabled` | adminUi | tắt | bật/tắt | cho chọn tiếng Anh ở trang quản trị. Bật thì menu tài khoản có mục "English", mỗi người tự chọn và trình duyệt nhớ lựa chọn. Tắt thì mọi người về tiếng Việt ở lần tải trang kế tiếp. `GET /auth/me` trả `adminEnglishEnabled`. Mới dịch khung admin, Tổng quan và danh sách Giải đấu; màn khác, nhãn từng setting và thông báo lỗi của API vẫn tiếng Việt |
| `publicAccounts.enabled` | publicAccounts | bật | bật/tắt | công tắc tổng tài khoản người xem. Tắt thì API trả 403 `PUBLIC_ACCOUNTS_CLOSED` (trừ đăng xuất), phiên cũ giữ nguyên. Xem [public-site](./public-site-account-viewer.md#công-tắc-tổng-publicaccountsenabled) |
| `publicAuth.rateLimit.windowSeconds` | publicAccounts | 900 | 60–86400 | giây. Cửa sổ dùng chung cho mọi giới hạn tài khoản người xem |
| `publicAuth.signIn.ipMaxRequests` | publicAccounts | 20 | 3–1000 | lần mỗi IP. Đăng nhập, xác minh, đặt lại mật khẩu |
| `publicAuth.signUp.ipMaxRequests` | publicAccounts | 5 | 1–1000 | lần mỗi IP. Đăng ký |
| `publicAuth.mail.ipMaxRequests` | publicAccounts | 10 | 1–1000 | lần mỗi IP. Gửi lại xác minh và quên mật khẩu |
| `publicAuth.mail.emailMaxRequests` | publicAccounts | 3 | 1–50 | thư mỗi địa chỉ, cộng dồn mọi loại thư. Vượt thì thư bị bỏ âm thầm |
| `payment.bank.bin` | payments | `NONE` (Chưa chọn) | một trong 12 BIN của `VIETQR_BANKS`, hoặc `NONE` | ngân hàng nhận lệ phí. Chưa chọn thì không hiện thông tin chuyển khoản và không gửi được đăng ký có phí (xem [registration-payments](./registration-payments.md#cài-đặt-lệ-phí-hạn-và-tài-khoản-nhận)) |
| `payment.bank.accountNumber` | payments | trống | 6–19 chữ số hoặc chữ in hoa, không khoảng trắng | số tài khoản nhận tiền. Tự chuyển thành chữ in hoa |
| `payment.bank.accountName` | payments | trống | tối đa 50 ký tự, không ký tự điều khiển hay bidi | tên chủ tài khoản hiển thị cho người đăng ký |
| `payment.memoPrefix` | payments | `KMT` | 2 đến 6 chữ in hoa hoặc số, không kết thúc bằng `HV` | tiền tố nội dung chuyển khoản của lệ phí và hội phí. Mã đã cấp giữ nguyên, vẫn tra được |
| `membership.feeVnd` | membership | `0` | 0 đến 50.000.000 | đồng. Bằng 0 thì người xem không thấy mã và QR hội phí |
| `membership.requiredForEntry` | membership | tắt | bật/tắt | Bật thì đăng ký cần hội viên PAID hoặc WAIVED của năm giải. Xem [membership-fees](./membership-fees.md#điều-kiện-hội-viên-khi-đăng-ký-03c) |

**Kiểu editor trên trang `/settings`.** Trường `editor` của mỗi key quyết định ô nhập. Zod của key vẫn là nguồn sự thật, editor chỉ chặn sớm ở giao diện:

| `editor.kind` | Dùng cho | Ghi chú |
|---|---|---|
| `number`, `boolean`, `timezone`, `choice`, `event` | Số, bật/tắt, múi giờ, lựa chọn, chọn giải | Như trước |
| `text` | Chuỗi ngắn | `optional: true` cho phép để trống (ví dụ `site.registrationUrl`: trống thì ẩn nút) |
| `bilingual-text` | Cặp tiếng Việt và tiếng Anh (`site.name`, `site.tagline`) | `nullable: true` thì xóa cả hai ô sẽ lưu `null` (ẩn). Có điền thì phải đủ cả hai ngôn ngữ, cả zod lẫn editor đều kiểm. `site.name` không còn là JSON thô |
| `nav-items` | Danh sách mục menu (`site.nav.items`) | Chọn, sắp thứ tự, đặt nhãn VI/EN tùy chọn |
| `social-links` | Danh sách `{platform, url}` (`site.socialLinks`) | URL phải `https` |
| `json` | Giá trị còn lại | Ô JSON thô |

Mã VĐV mới = `player.codePrefix` + số thứ tự từ sequence, đệm `player.codeDigits` chữ số. Đổi tiền tố không đổi mã đã cấp.

Khoảng min/max là rào an toàn để validate, không phải giá trị nghiệp vụ. Ví dụ: không cho đặt ngưỡng khóa làm khóa tất cả mọi người.

## API quản trị

Tất cả trả lỗi theo dạng `{ error: { code, message, fields? } }`. Mọi route đều qua bốn guard ở trên.

### Người dùng `/api/v1/admin/users`

| Method | Path | Quyền | Ghi chú |
|---|---|---|---|
| GET | `/` | `users.list` | Query: `page`, `pageSize`, `sort` (`createdAt`, `name`, `email`, `role`, `lastLoginAt`; `:asc` hoặc `:desc`), `q` (tìm theo tên và email, không phân biệt hoa thường), `filter[role]` (nhiều giá trị ngăn bởi dấu phẩy), `filter[isActive]` (`true`/`false`). Mặc định sắp `createdAt` giảm dần |
| GET | `/:id` | `users.read` | 404 `USER_NOT_FOUND` |
| POST | `/` | `users.create` | Body `{ email, name, role? }` (`role` là một trong `ADMIN`, `RESULTS_OPERATOR`, `UMPIRE`, `CHIEF_REFEREE`; mặc định `RESULTS_OPERATOR`). Trả `{ user, tempPassword, tempPasswordExpiresAt }`. Email trùng → 422 |
| PATCH | `/:id` | `users.update` | Body một phần `{ name, role, isActive }`. Không đổi trường không thay đổi. Đổi vai trò hoặc khóa → thu hồi mọi phiên của user đó |
| POST | `/:id/reset-password` | `users.update` | Sinh mật khẩu tạm mới, thu hồi phiên, xóa khóa. Trả `{ tempPassword, tempPasswordExpiresAt }` |
| POST | `/:id/revoke-sessions` | `users.update` | Trả `{ revoked }` (số phiên đã xóa) |

Ràng buộc:
- Không tự đổi vai trò hoặc tự khóa chính mình → 422 `CANNOT_MODIFY_SELF`. Không tự reset mật khẩu chính mình (dùng đổi mật khẩu) → 422 `CANNOT_MODIFY_SELF`.
- Luôn phải còn ít nhất một `ADMIN` đang hoạt động → 409 `LAST_ACTIVE_ADMIN`. Kiểm trong transaction `Serializable`. Hai thao tác đồng thời bị từ chối → 409 `CONCURRENT_UPDATE`.
- Trả về không bao giờ có hash mật khẩu hay token (`USER_VIEW_SELECT`).
- Mở khóa (`isActive: true`) xóa bộ đếm khóa của tài khoản.

**Audit action** ghi từ luồng này: `user.create`, `user.lock`, `user.unlock`, `user.role.change`, `user.update`, `user.password.reset`, `user.sessions.revoke`.

### Nhật ký thao tác `/api/v1/admin/audit-logs`

- `GET /` cần `audit-logs.list`. Chỉ đọc. Không có route ghi, sửa, hay xóa.
- Trang và tổng đếm đọc trong một `$transaction` REPEATABLE READ tại `audit-logs/audit-log-query.service.ts` (phase 40b, đã merge vào `main`). Tên người thực hiện tra thêm sau transaction, nên có thể `null` khi tài khoản đã xóa.
- Query: `page`, `pageSize`, `sort=createdAt:asc|desc` (mặc định `desc`), `filter[actorId]`, `filter[entity]`, `filter[action]` (so khớp tiền tố, ví dụ `user.` hoặc `setting.`), `filter[from]` và `filter[to]` (ngày ISO, lọc trên `createdAt`).
- Response: `{ data, total, page, pageSize }`. Mỗi dòng có thêm `actorName` (lấy từ `User.name`, `null` nếu actor là `SYSTEM`).
- Ngày không đọc được → 400 `INVALID_QUERY`.

**Audit action** khác (không thuộc users/settings): `auth.password.change`, `auth.password.change.failed`, `auth.step-up.failed`, `setting.update`, `setting.reset`, `user.admin.create.cli`, `user.admin.restore.cli` (từ CLI, actor `SYSTEM`). Dữ liệu `before` và `after` đi qua `maskPii` trước khi ghi.

### Phân trang và tìm kiếm

Áp dụng chung cho mọi danh sách (`parsePaginationQuery`, xem [code-standards.md](./code-standards.md#quy-ước-api)):
- `pageSize` mặc định lấy từ `list.defaultPageSize`. Trần cứng là `PAGINATION_MAX_PAGE_SIZE` (env, mặc định 100). Admin UI đọc `listDefaultPageSize` từ `/auth/me`.
- `page` tối đa 10 000.
- `q` tối đa `QUERY_MAX_LENGTH` ký tự (env, mặc định 100).

### Nghiệp vụ giải đấu

Các route nghiệp vụ không liệt kê ở đây. Quyền của từng route nằm trong ma trận ở trên, và danh sách route nằm ở tài liệu tương ứng:
- Bốc thăm, nhánh, bảng: [draws-and-groups](./draws-and-groups.md#api).
- Nhập, sửa, mở lại tỷ số: [match-results](./match-results.md#api).
- Session, xếp lịch, phiếu trận, xuất lịch và kết quả: [scheduling](./scheduling.md#api).
- Làm mới trang công khai và tag cache: [cache-revalidation](./cache-revalidation.md).

## Hàng đợi (bull-board)

- Đường dẫn: `/api/v1/admin/queues`. Mount bằng Express trước Nest (`queue/bull-board-mount.ts`). Nginx admin chuyển tiếp `/api/v1/admin/*` nên đường này truy cập được từ domain admin.
- Bull-board nằm ngoài guard Nest, nên tự lặp lại các kiểm tra theo thứ tự:
  1. Resolve phiên. Không có → 401 `UNAUTHORIZED`.
  2. `mustChangePassword` → 403 `PASSWORD_CHANGE_REQUIRED`.
  3. `GET`/`HEAD` cần `queues.read`. Ghi cần `queues.manage`. Sai → 403 `FORBIDDEN`.
  4. Ghi phải có Origin đúng → 403 `ORIGIN_MISMATCH`.
- Chỉ ADMIN có quyền `queues`.
- Request polling của UI (đường dẫn `/api/*` bên trong bull-board) **không** làm mới `lastSeenAt`. Chỉ thao tác của người dùng mới gia hạn phiên.
- Bull-board dùng cùng factory producer với API (`createProducerQueue`, fail fast).
- Khi Redis không sẵn sàng (từ lúc khởi động hoặc rớt sau đó), request `/api/*` của bull-board chờ tối đa 2 giây rồi nhận `503 QUEUES_UNAVAILABLE`, không có thông điệp của driver. Trang HTML và tài nguyên tĩnh không đổi. Kiểm phiên chạy trước, nên người chưa đăng nhập vẫn nhận 401 và không biết trạng thái Redis. Sẵn sàng được đọc từ trạng thái client ioredis của từng queue (`bull-board-readiness.ts`, phase 40a, đã merge vào `main` ở `27edbef`).
- Một `Queue` BullMQ cho mỗi giá trị trong `QueueName` (`packages/shared/src/queue-names.ts`). Có processor cho `media`, `import`, `revalidate` và `public-mail` (email tài khoản người xem, xem [mục trên](#tài-khoản-người-xem-public)). `maintenance` chưa có processor.

## Tài khoản người xem (public)

```mermaid
flowchart LR
  B[Trình duyệt] -->|Server Action| C[client]
  C -->|x-internal-secret, IP đã xác minh| A[api /public-auth]
  A --> BA[Better Auth người xem] --> T[(bảng Public)]
  BA -->|PublicAuthMail + job| Q[(queue public-mail)]
  Q --> W[worker] -->|SMTP| M[Mail server]
```

Token gửi thư chỉ nằm trong `PublicAuthMail` đến khi worker gửi xong. Queue chỉ mang `{ mailId }`, nên token không vào Redis, bull-board hay log.

Tài khoản của khách truy cập site công khai (`apps/client`): email, mật khẩu và tên hiển thị. Không có vai trò, không có quyền admin. Liên kết với VĐV (yêu cầu nhận hồ sơ, hồ sơ mới, đăng ký thi đấu) nằm ở [Liên kết VĐV của người xem](#liên-kết-vđv-của-người-xem-phase-16), tách khỏi bảng `PublicUser`.

Phạm vi MVP: đăng ký, bắt buộc xác minh email, đăng nhập và đăng xuất, gửi lại xác minh, quên và đặt lại mật khẩu, trang `/account` (xem email, sửa tên). Chưa có liên kết VĐV, OAuth, CAPTCHA, xóa tài khoản. Xem [giới hạn](#giới-hạn-tài-khoản-người-xem).

### Tách khỏi tài khoản admin

Hai hệ xác thực độc lập. Phần admin không đổi.

| Thuộc tính | Admin | Người xem |
|---|---|---|
| Better Auth instance | `auth-instance.ts` | `public-auth-instance.ts` (`createPublicAuth`), `appName: kamito-public` |
| Secret | `AUTH_SECRET` | `PUBLIC_AUTH_SECRET`, khác bốn secret còn lại (api kiểm trong `env-schema.ts`) |
| Cookie | `better-auth.*` | `__Secure-kamito-public.session_token` (`PUBLIC_SESSION_COOKIE`), httpOnly, secure, `sameSite: lax`, host-only |
| Bảng | `User`, `Session`, `Account`, `Verification` | `PublicUser`, `PublicSession`, `PublicAccount`, `PublicVerification`, và outbox `PublicAuthMail`. Migration `20261128130000_add_public_auth` |
| Đường vào HTTP | Raw handler (2 route) và Nest | Chỉ 9 route Nest dưới `/api/v1/public-auth`. Không mount Better Auth lên Express |
| Guard | Chuỗi bốn guard | `SsrInternalGuard` (mọi route) và `PublicSessionGuard` (`/me`). Không dùng `SessionGuard`, `PermissionGuard` |

- Email có thể trùng giữa hai hệ. Không có khóa ngoại tới `User`.
- Cookie admin không xác thực được route người xem, và ngược lại. `PublicSessionGuard` chỉ đọc cookie riêng.
- Trình duyệt không gọi API này trực tiếp. Chỉ server của client gọi, kèm header `x-internal-secret` (`SSR_SECRET_HEADER`) và IP đã xác minh (`x-verified-client-ip`).
- Cookie trả về trình duyệt qua `relay-set-cookie.ts` luôn bị ép `HttpOnly`, `Secure`, `SameSite=Lax`, không có `Domain` (host-only). Thuộc tính upstream cho các mục này bị bỏ qua.

### Route

Tiền tố `/api/v1/public-auth`. Path không liệt kê trả 404. Danh sách route là hằng `PUBLIC_AUTH_ROUTES` (`packages/shared/src/public-auth-contract.ts`), controller `public-auth.controller.ts`.

| Method | Path | Guard thêm | Thành công | Lỗi chính |
|---|---|---|---|---|
| POST | `/sign-up` | — | 202 `{ data: { accepted: true } }`, không cookie | 422 `VALIDATION_FAILED`, 429, 503 |
| POST | `/sign-in` | — | 200 `{ data: user }` + Set-Cookie | 401 `INVALID_EMAIL_OR_PASSWORD`, 403 `EMAIL_NOT_VERIFIED`, 429 |
| POST | `/sign-out` | — | 200 `{ data: { ok: true } }`, xóa cookie | — |
| POST | `/verify-email` | — | 200 `{ data: user }` + Set-Cookie (tự đăng nhập) | 400 `INVALID_TOKEN`, 429 |
| POST | `/resend-verification` | — | 202 | 429, 503 |
| POST | `/forgot-password` | — | 202 | 429, 503 |
| POST | `/reset-password` | — | 200 `{ data: { ok: true } }` | 400 `INVALID_TOKEN`, 429 |
| GET | `/me` | `PublicSessionGuard` | 200 `{ data: user }` | 401 `UNAUTHORIZED` |
| PATCH | `/me` | `PublicSessionGuard` | 200 `{ data: user }`, body `{ name }` | 401, 422 |

- Body: sign-up `{ name, email, password, locale, acceptPrivacy: true, website? }`; sign-in `{ email, password, locale }`; verify-email `{ token }`; reset-password `{ token, newPassword }`; resend và forgot `{ email, locale, website? }`.
- `website` là honeypot. Có giá trị thì trả 202 như thường và không làm gì.
- `user` = `{ id, email, name, emailVerified, createdAt }`. Không bao giờ trả hash hay token.
- 422 `CLIENT_IP_REQUIRED` khi thiếu IP đã xác minh ở các route ghi (trừ sign-out và `/me`).
- 429 trả `{ error: { code: 'RATE_LIMITED' } }` kèm `Retry-After` (giây).
- 503 `SERVICE_UNAVAILABLE` khi Redis lỗi ở route fail-closed, khi Better Auth trả 5xx, hoặc khi `PublicSessionGuard` không tra được phiên (DB lỗi). Lỗi tra cứu không phải là "chưa đăng nhập" nên không trả 401. 401 chỉ khi không có phiên hợp lệ hoặc email chưa xác minh.

### Phiên và mật khẩu

| Thuộc tính | Giá trị | Nơi |
|---|---|---|
| Thời hạn | 30 ngày tuyệt đối kể từ lúc đăng nhập (`PUBLIC_SESSION_SECONDS` = 2 592 000). Không gia hạn khi dùng (`disableSessionRefresh`) | `public-auth-instance.ts` |
| Mật khẩu | 8–128 ký tự (`PUBLIC_PASSWORD_MIN`, `PUBLIC_PASSWORD_MAX`). Hằng số trong code, không có trong `/settings` | `public-auth-contract.ts` |
| Đổi mật khẩu | Thu hồi mọi phiên của tài khoản (`revokeSessionsOnPasswordReset`) | `public-auth-instance.ts` |
| Phiên hợp lệ | Tài khoản phải đã xác minh email. Chưa xác minh thì `/me` trả 401 | `public-session.guard.ts` |
| Khóa theo tài khoản | Không có. Chống dò dựa vào giới hạn theo IP và hạn mức mail | — |

### Chống liệt kê email

| Route | Hành vi |
|---|---|
| sign-up | Email đã tồn tại: vẫn 202 cùng body, không gửi mail, không đăng nhập. Mật khẩu vẫn được băm một lần như đăng ký mới (test e2e đo thời gian) |
| resend-verification, forgot-password | Luôn 202 cùng body, dù email có tồn tại. Kết quả của Better Auth bị bỏ qua |
| sign-in | Sai email hoặc sai mật khẩu đều trả `INVALID_EMAIL_OR_PASSWORD` |

### Giới hạn tốc độ

Cửa sổ cố định, đếm trong Redis dùng chung giữa các replica (`public-auth-rate-limiter.service.ts`). Khóa Redis có dạng `{QUEUE_PREFIX}:public-auth:{bucket}:{sha256(IP_HASH_SALT:đối tượng)}:{cửa sổ}`, không chứa IP hay email thô.

| Bucket | Route | Đếm theo | Setting (mặc định) | Khi Redis lỗi |
|---|---|---|---|---|
| `sign-in` | sign-in, verify-email, reset-password | IP | `publicAuth.signIn.ipMaxRequests` (20) | Fail open: cho qua, ghi log |
| `sign-up` | sign-up | IP | `publicAuth.signUp.ipMaxRequests` (5) | 503 `SERVICE_UNAVAILABLE` |
| `mail` | resend-verification, forgot-password | IP | `publicAuth.mail.ipMaxRequests` (10) | 503 `SERVICE_UNAVAILABLE` |
| `mail-email` | Mọi thư gửi tới một địa chỉ (xác minh, gửi lại, đặt lại) | Địa chỉ email | `publicAuth.mail.emailMaxRequests` (3) | Thư bị bỏ (fail closed riêng cho mail). Đăng nhập không bị chặn |

- Khóa IP: IPv4 giữ nguyên, IPv6 gom theo `/64` (một người dùng không đếm thành nhiều IP). Hàm `rateLimitKey` nằm ở subpath `@kamito/shared/rate-limit-key` (dùng `node:net` nên không có trong barrel browser-safe). API limiter và giới hạn ở client (proxy, form liên hệ) dùng cùng hàm.
- Cửa sổ dùng chung: `publicAuth.rateLimit.windowSeconds` (mặc định 900 giây). Vượt ngưỡng ở bucket IP thì 429 `RATE_LIMITED` kèm `Retry-After`.
- `mail-email` là một ngân sách cho cả ba loại thư. Vượt ngưỡng thì thư bị bỏ âm thầm. API không đổi phản hồi, nên người dùng không biết thư bị bỏ.
- Client (`apps/client/src/proxy.ts`) có thêm bucket `auth`: tối đa 30 POST mỗi IP trong 60 giây tới các trang tài khoản (`PUBLIC_AUTH_PAGE_POST_LIMIT`, hằng số, không phải setting). Redis lỗi thì dùng bộ đếm cục bộ. Chi tiết ở [public-site](./public-site-account-viewer.md#tài-khoản-người-xem).

### Thư xác minh và đặt lại mật khẩu

| Loại thư | Gửi khi | Hạn | Sau khi dùng |
|---|---|---|---|
| Xác minh (`VERIFY_EMAIL`) | Đăng ký, đăng nhập khi chưa xác minh, gửi lại | 24 giờ | Tự đăng nhập (`autoSignInAfterVerification`) |
| Đặt lại (`RESET_PASSWORD`) | Quên mật khẩu | 1 giờ | Thu hồi mọi phiên |

- Token không đi qua Redis, bull-board hay log. API ghi token vào `PublicAuthMail` rồi đưa job `{ mailId }` vào queue `public-mail`. Worker nạp lại dòng, gửi, rồi xóa dòng. Luồng đầy đủ ở [system-architecture](./system-architecture.md#tài-khoản-người-xem-public).
- Worker không gửi và xóa dòng khi dòng đã hết hạn, hoặc thư xác minh mà tài khoản đã xác minh. Sau 5 lần lỗi, dòng bị xóa và người dùng gửi lại được.
- Thư không chứa tên hiển thị: chỉ có lời chào chung (`Xin chào,` / `Hello,`). Tên do người dùng nhập không được đưa vào nội dung thư gửi từ domain của site.
- Lỗi SMTP được bọc thành `public mail send failed (<mã>)`, chỉ mang mã lỗi đã lọc. Địa chỉ người nhận và text của máy chủ không vào `failedReason` của BullMQ hay bull-board.
- Job `public-auth-retention` (`PUBLIC_AUTH_RETENTION_JOB`) chạy mỗi giờ trên queue `publishing`, do `publishing-worker.ts` lập lịch và gọi `public-auth-expiry-sweep.ts`. Xóa mọi dòng đã hết hạn của `PublicAuthMail`, `PublicSession`, `PublicVerification`. Có index `expiresAt` (migration `20261128140000_public_auth_expiry_indexes`). Chỉ chạy khi worker đang chạy; worker tắt thì dòng hết hạn còn nằm trong DB.
- Link trong thư: `{PUBLIC_SITE_URL}/{locale}/verify-email#token=…` hoặc `…/reset-password#token=…`. Token nằm ở fragment nên không đi tới server qua URL. Trang đọc fragment, xóa khỏi thanh địa chỉ, rồi chờ người dùng bấm nút. Không tự gửi, để trình quét thư mở link không xác minh thay người dùng.

### Đồng ý quyền riêng tư (Nghị định 13/2023)

- Form đăng ký có checkbox bắt buộc, dẫn tới `/{locale}/pages/chinh-sach-bao-mat`. Body phải có `acceptPrivacy: true` (zod literal), thiếu thì 422.
- `PublicUser.privacyAcceptedAt` do `databaseHooks.user.create.before` gán `new Date()` ở server. Client không gửi được giá trị này (`input: false`).
- Trước khi mở đăng ký ra công chúng, BTC phải tạo và công bố trang tĩnh slug `chinh-sach-bao-mat` bằng cả hai ngôn ngữ. Thiếu trang thì link ở form đăng ký trả 404. Checklist: [deployment-guide](./deployment-guide.md#cổng-tài-khoản-người-xem).

### Giới hạn tài khoản người xem

| Mục | Trạng thái |
|---|---|
| SMTP production và SPF/DKIM/DMARC cho `MAIL_FROM` | Còn mở. Chặn phát hành, không chặn code |
| Tài khoản chưa xác minh tích lũy. Job dọn chỉ xóa phiên, verification và outbox đã hết hạn, không xóa user | Còn mở. Cần quyết định tuổi tối thiểu trước khi dọn |
| Chưa có CAPTCHA. Có honeypot `website` và giới hạn tốc độ | Còn mở |
| Chưa có xóa tài khoản | Còn mở |
| CI chưa chạy Playwright `public-account.spec.ts` của client. Hiện chỉ chạy trên máy dev | Còn mở |
| Không có OAuth. Liên kết VĐV và đăng ký giải đã có (phase 16), xem [mục sau](#liên-kết-vđv-của-người-xem-phase-16) | Ngoài phạm vi: danh sách chờ, đồng ý của đồng đội. Thanh toán là W4, xem [registration-payments](./registration-payments.md) |
| Redis lỗi: đăng nhập, xác minh, đặt lại fail open; đăng ký, gửi lại, quên mật khẩu trả 503; thư bị bỏ | Chủ đích |
| Không khóa theo tài khoản | Chủ đích. Chống dò phụ thuộc giới hạn theo IP, nên kẻ dò phân tán qua nhiều IP chưa bị chặn riêng theo tài khoản |
| Giới hạn POST ở proxy chỉ áp cho path trang tài khoản. Server action gửi tới path khác (header `Next-Action`) đi vào ngân sách trang chung | Còn mở. API limiter là kiểm soát thật |
| Thời gian phản hồi sign-up email mới và email trùng khác nhau nhỏ, đo được qua nhiều mẫu. Chưa có sàn thời gian cố định | Còn mở |
| Chưa có `import 'server-only'` ở `public-auth-api.ts`, `auth-action-runner.ts`, `public-session.ts` vì package chưa là dependency. Secret không có tiền tố `NEXT_PUBLIC_` nên không bị nhúng vào bundle | Còn mở. Thiếu lớp chặn import nhầm |
| Kẻ tấn công đăng ký trước email của người khác bằng mật khẩu của mình (dòng chưa xác minh). Nạn nhân bấm xác minh sẽ tự đăng nhập vào tài khoản đó; mật khẩu của kẻ tấn công vẫn dùng được tới khi nạn nhân đặt lại | Còn mở. Ảnh hưởng thấp (chỉ dữ liệu người xem) |

## Liên kết VĐV của người xem (phase 16)

Người xem đã đăng nhập tìm VĐV công khai, xin nhận hồ sơ VĐV hoặc gửi hồ sơ mới, rồi đăng ký thi đấu trực tuyến. BTC duyệt mọi yêu cầu. Luồng, mô hình dữ liệu, lỗi và quy tắc riêng tư ở [online-registration](./online-registration.md).

### Route người xem

Tiền tố `/api/v1/public/account` (`PUBLIC_ACCOUNT_SEGMENT`, hằng `PUBLIC_ACCOUNT_ROUTES` trong `packages/shared/src/public-account-contract.ts`). Controller `public-claims.controller.ts`, `public-registrations.controller.ts`, `public-registration-receipts.controller.ts` (biên lai, W4) và `public-account-matches.controller.ts` (W3 P20, trận của các VĐV đã duyệt nhận; xem [online-registration.md](online-registration.md)). Guard: `SsrInternalGuard` và `PublicSessionGuard` (decorator `PublicAccountRoute`). Chỉ server của client gọi, như các route `/public-auth`. Public-auth vẫn là 9 route.

| Method | Path | Bucket | Thành công |
|---|---|---|---|
| GET | `players/lookup?q=&purpose=claim\|partner[&subEventId=]` | `account-lookup` | 200 |
| GET | `claims` | — | 200 |
| POST | `claims` | `account-write` | 201 |
| POST | `claims/new-profile` | `account-write` | 201 |
| GET | `events/:slug/registration` | — | 200 |
| GET | `registrations` | — | 200 |
| POST | `registrations` | `account-write` | 201 |
| POST | `registrations/:id/cancel` | `account-write` | 200 |
| PUT | `registrations/:id/receipt` | `account-write` | 200 |
| GET | `matches` | — | 200 (`no-store`) |

- Tiền tố ở trên cộng với path, ví dụ `POST /api/v1/public/account/claims/new-profile`.
- Không có route người xem tự hủy yêu cầu nhận hồ sơ. Admin có `revoke` (xem bảng dưới).
- `q` 3–80 ký tự, tối đa 10 kết quả. `partner` bắt buộc `subEventId`.

### Giới hạn theo người dùng

Đếm theo `publicUserId` trong cùng cơ chế cửa sổ cố định của `PublicAuthRateLimiter` (Redis, khóa băm). Vượt ngưỡng: 429 `RATE_LIMITED` kèm `Retry-After`. Redis lỗi: 503 `SERVICE_UNAVAILABLE`. Khác với sign-in, bucket này fail closed.

| Bucket | Setting (mặc định, min–max) | Route |
|---|---|---|
| `account-lookup` | `publicAccount.lookup.userMaxRequests` (60, 10–1000) | GET `players/lookup` |
| `account-write` | `publicAccount.write.userMaxRequests` (20, 5–500) | POST `claims`, POST `claims/new-profile`, POST `registrations`, POST `.../cancel`, PUT `.../receipt` |

Cửa sổ dùng chung `publicAuth.rateLimit.windowSeconds`. Hai setting nằm trong `public-auth-settings.ts`.

### Quyền và audit

- Người xem không có vai trò admin. Phân quyền admin dùng lại quyền có sẵn: `players.update` (xem danh sách, duyệt, liên kết), `players.create` (`create-player`), `tournaments.update` (duyệt đăng ký). Duyệt với `partner: { create }` cần thêm `players.create`. Danh sách yêu cầu chỉ ADMIN xem được.
- Thao tác của người xem ghi audit với `actorType` `PUBLIC_USER` (`AuditService`, `actorPublicUserId`): `playerClaim.create`, `registration.create`, `registration.cancel`, `registration.receipt.upload`.
- Thao tác admin: `playerClaim.approve`, `playerClaim.reject`, `playerClaim.revoke`, `registration.approve`, `registration.reject`, `registration.payment.confirm`, `registration.payment.unconfirm`, `registration.payment.refund`, `registration.export` (nhãn nhật ký "Xuất Excel đăng ký trực tuyến", entity `Event`, chỉ ghi số dòng), `player.create` (tạo VĐV từ hồ sơ mới hoặc đối tác tự nhập), `player.merge`, `subEvent.update` (đổi lệ phí ghi `before`/`after`).
- Quét hết hạn thanh toán ghi audit `registration.expire` với `actorType` `SYSTEM`.

### Quyền thanh toán đăng ký (W4)

| Method | Path | Quyền | Ghi chú |
|---|---|---|---|
| POST | `/api/v1/admin/registrations/:id/payment/confirm` | `tournaments.update` | "Đã nhận tiền" |
| POST | `/api/v1/admin/registrations/:id/payment/unconfirm` | `tournaments.update` | Hoàn tác khi nhầm |
| POST | `/api/v1/admin/registrations/:id/payment/refunded` | `tournaments.update` | Ghi đã hoàn tiền |
| GET | `/api/v1/admin/registrations/:id/receipt` | `tournaments.update` | Biên lai, `no-store` |

- `RESULTS_OPERATOR` nhận 403 cho cả bốn route, vì vai trò này chỉ có `tournaments.list` và `tournaments.read` (xem [ma trận quyền](#ma-trận-quyền)).
- Cài đặt `payment.bank.*` (nhóm `payments`) chỉ ADMIN sửa được.
- Luồng và quy tắc: [registration-payments](./registration-payments.md#api-admin).
- `player.create` do hồ sơ mới tạo ghi cả ngày sinh và giới tính, giống admin tạo tay. Đây là hành vi có chủ đích, xem [giới hạn](./online-registration.md#giới-hạn-đã-biết).

### Đối tác tự nhập, câu hỏi và xuất Excel (W4, P25a, P26a)

| Method | Path | Quyền | Ghi chú |
|---|---|---|---|
| GET | `/api/v1/admin/registrations/:id/partner-review` | `tournaments.update` | Hồ sơ đối tác tự nhập và ứng viên trùng. Id sai định dạng: 400 |
| POST | `/api/v1/admin/registrations/:id/approve` | `tournaments.update`, và `players.create` khi body có `partner.create` | Quyết định đối tác: body `partner: { playerId }` hoặc `partner: { create }` |
| GET | `/api/v1/admin/exports/registrations` | `tournaments.update` | Xlsx đăng ký, `no-store`. Ghi `registration.export` |

- Quyền `tournaments.update` là quyền của cả ba route; `RESULTS_OPERATOR` nhận 403 (chỉ có `tournaments.list` và `tournaments.read`).
- Giao diện admin (P25b, P26b) gọi ba route này. Nút "Tạo hồ sơ & duyệt" tắt khi không có `players.create`. Nút "Xuất Excel" dùng `tournaments.update`.
- Chi tiết: [online-registration](./online-registration.md#đối-tác-đôi-tự-nhập-p25a) và [câu hỏi đăng ký](./online-registration.md#câu-hỏi-đăng-ký-và-xuất-excel-p26a).

## Quyền: hồ sơ VĐV (CCCD), hội viên và import hồ sơ (V3)

| Method | Path | Quyền | Ghi chú |
|---|---|---|---|
| PUT | `/api/v1/admin/players/:id/identity` | `players.update` | Ghi hoặc xóa CCCD (`{ cccd: string \| null }`) |
| POST | `/api/v1/admin/players/:id/identity/reveal` | `players.viewIdentity` + step-up | Chỉ ADMIN. `no-store`. Audit không kèm số |
| GET | `/api/v1/admin/memberships` | `tournaments.update` | Danh sách hội viên theo năm |
| POST | `/api/v1/admin/memberships/{paid,waive,undo,cancel-code,bulk}` | `tournaments.update` | RESULTS_OPERATOR nhận 403 |
| GET, POST | `/api/v1/public/account/memberships`, `…/:playerId/payment-code` | Phiên người xem, VĐV đã liên kết | `no-store`, giới hạn theo tài khoản. Không sở hữu: 404 |
| POST | `/api/v1/admin/imports` (`kind: PLAYERS`) và các route import | `players.create` để tạo, tải, kiểm, nhập, chọn dòng, tải mẫu; `players.read` để xem | Thiếu quyền ghi: 403. Thiếu quyền đọc: 404 và danh sách rỗng |

- **Step-up khi xem CCCD:** `reveal` có `@RequireStepUp()`. Thiếu bước xác nhận mật khẩu trong `auth.stepUp.ttlMinutes` (mặc định 5 phút) thì trả 403 `STEP_UP_REQUIRED`. Thiếu `players.viewIdentity` thì trả 403 trước.
- **Import PLAYERS** không cần giải. Người có `players.create` nhưng không có `players.read` tạo được lượt nhưng không xem được dòng. Vai trò không có `players` (UMPIRE) không thấy lượt nào.
- **Audit:**

| Action | Ghi gì (không có số CCCD hay giá trị khóa) |
|---|---|
| `player.identity.set` | `identity: 'set' \| 'cleared'` |
| `player.identity.reveal` | Không có giá trị |
| `membership.paid`, `membership.waive`, `membership.undo`, `membership.codeCancel` | Ảnh chụp trước và sau: trạng thái, ngày đóng, mã, số tiền, ghi chú, người xác nhận |
| `membership.code.create` | `actorType` `PUBLIC_USER`, mã và số tiền |
| `player.merge` | Có thêm phần hội viên và CCCD chuyển, bỏ hoặc xung đột (năm, trạng thái, mã, bên nào). Không có số CCCD |

## Giới hạn đã biết

Danh sách lấy từ review phase 03 (`plans/reports/code-reviewer-261112-phase-03-auth-rbac.md`). Trạng thái ghi theo **code hiện tại** đã kiểm ngày 2026-11-12.

| Mã review | Vấn đề | Trạng thái |
|---|---|---|
| H1 | `change-password` dò được mật khẩu không giới hạn | Đã sửa (có khóa và audit) |
| M1 | Polling bull-board giữ phiên sống mãi | Đã sửa (`touch: false` cho `/api/*`) |
| M2 | Lệch thời gian phản hồi khi tài khoản bị khóa | Đã sửa (`burnPasswordCheck`) |
| M3 | Burst song song từ nhiều IP vượt ngưỡng khóa trước khi khóa được đặt (check-then-act) | Một phần: ghi lỗi + đặt khóa nguyên tử bằng Lua (không nhảy cấp, không đếm khi đang khóa); vẫn còn khe giữa bước kiểm (before-hook) và bước ghi (after-hook) cho request song song, bị chặn thêm bởi rate limit theo IP |
| M4 | Phân trang fix cứng ở admin và env | Đã sửa (`list.defaultPageSize` trong `/settings`) |
| L1 | Step-up khi đang khóa vẫn báo "Mật khẩu không đúng" | Một phần (không đếm thêm lỗi, chưa có mã riêng) |
| L2 | Đổi mật khẩu không nguyên tử với cờ `mustChangePassword` | **Còn mở** |
| L3 | Cửa sổ đếm lỗi đang dùng `maxSeconds` | **Còn mở** |
| L4 | `LOCK_LEVEL_MEMORY_SECONDS` = 24 giờ, fix cứng | **Còn mở** |
| L5 | Redis lỗi → fail-open không có cảnh báo vận hành | **Còn mở** |
| L6 | Chặn `\` trong redirect sau đăng nhập | Đã sửa (`auth-provider.ts`) |
| L7 | Lỗi cập nhật `lastLoginAt` làm sign-in trả 500 dù phiên đã tạo | **Còn mở** |
| L8 | Sign-in raw không đi qua `TrustedOriginMiddleware` (Better Auth vẫn kiểm Origin) | **Còn mở** |
| L9 | CLI `create-admin` không xóa khóa Redis của tài khoản | **Còn mở** |
| L10 | Diff khi cập nhật user đọc ngoài transaction | **Còn mở** |
| L11 | Token phiên lưu thô trong DB | Ghi nhận (mặc định Better Auth) |
| — | `@RequireStepUp` chưa gắn cho `PUT/DELETE /admin/settings/:key` và `POST /admin/users/:id/reset-password`. Đã gắn cho gộp VĐV, mở lại tỷ số, và điểm/chụp xếp hạng | **Còn mở** (quyết định của chủ repo) |
| — | E2E (`apps/api/test/*.e2e-spec.ts`, 13 file) | Đã chạy 2026-11-12 trên Postgres + Redis dev local: API 18 file / 87 test pass |
| — | CLI `create-admin` chết ở câu hỏi thứ hai khi stdin là pipe | Đã sửa (một line reader dùng chung, có test) |
| — | Polling còn lại của admin chưa gắn header nền (`background`), nên vẫn gia hạn phiên. Danh sách nhập tỷ số và lưới session hôm nay đã gắn (nhóm D, 2026-11-30) | **Còn mở** (W8) |
| — | Bull-board vẫn chờ khi Redis không sẵn sàng từ lúc API khởi động | **Đã làm** (40a, đã merge vào `main`): 503 `QUEUES_UNAVAILABLE` sau tối đa 2 giây, kể cả khi Redis rớt sau khi khởi động |
| W6 | Dashboard "trận chờ xử lý" (`GET /admin/dashboard/pending-matches`, quyền `matches.list`) không lọc theo trọng tài | **Đã làm** (38c, đã merge vào `main` ở `ef9ff45`): trọng tài chỉ thấy trận mình được nhập. Thẻ đếm tổng hợp vẫn tính cả giải |
| W6 | Chưa có gợi ý trọng tài (xoay vòng, xung đột câu lạc bộ). Cột trọng tài trong xuất lịch và kết quả đã có, sau switch `exports.umpireColumn` (38c) | **Còn mở** (gợi ý, W8 theo plan W6) |
| W6 | Chi tiết trận không lọc theo phạm vi: trọng tài đọc được trận của người khác, với `canEnter` = false | Cố ý |
| W6 | Trọng tài chốt `NORMAL` không đòi trận đang `LIVE`, chỉ đòi tỷ số hợp lệ. Yêu cầu ban đầu của phase 30c chỉ đòi `LIVE` cho `RETIRED` | Ghi nhận, theo code |

Ghi chú rủi ro vận hành:
- Khi `auth.lockout.maxSeconds` nhỏ hơn `auth.lockout.baseSeconds`, code dùng `max(maxSeconds, baseSeconds)` làm trần (`account-lockout.service.ts`). Cửa sổ đếm lỗi cũng lấy giá trị này (mục L3).
- Redis `noeviction` là yêu cầu chung của queue. Khóa đăng nhập cũng nằm trên cùng Redis theo `QUEUE_PREFIX`.

## Liên quan

- [registration-payments.md](./registration-payments.md): quyền và audit của thanh toán đăng ký
- [system-architecture.md](./system-architecture.md): thành phần, luồng khởi động, quyết định kiến trúc.
- [code-standards.md](./code-standards.md): quy ước API, audit, PII.
- [deployment-guide.md](./deployment-guide.md): biến môi trường, tạo admin đầu tiên, kiểm tra sau deploy.
