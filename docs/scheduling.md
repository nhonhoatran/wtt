# Xếp lịch thi đấu (phase 07, đợt 2)

> Bổ sung 2026-12-07 (V4, 04b): thời lượng riêng từng trận, bàn trễ, buổi nhanh Sáng/Chiều/Tối và giờ dự kiến (`schedule.liveForecast`, tắt mặc định). Trên nhánh `v34/int`, chưa gộp `main`. Xem [Thời lượng, bàn trễ và buổi nhanh](#thời-lượng-bàn-trễ-và-buổi-nhanh-v4-04b).
> Bổ sung 2026-12-03 (W7): thời lượng, xung đột và phiếu của [trận đồng đội](#trận-đồng-đội-w7), fingerprint v4.
> Cập nhật: 2026-11-30 · Trạng thái: áp dụng xếp tự động một lượt ghi (`239bfa7`, mục [Xếp tự động và áp dụng](#xếp-tự-động-và-áp-dụng)); phase 07 đã commit (`4c7124b`, `a356255`, `f3c78ce`, `07f2500`, `856cac9`), chưa deploy staging. Phase 08 đã bổ sung lịch công khai (`GET /public/events/:slug/schedule`) và bản in lịch trong working tree; API tích hợp 24 test/3 spec đạt; Playwright lịch 5 đạt/1 bỏ qua có chủ đích (PDF mobile).
> Nguồn đối chiếu: `apps/api/src/modules/{sessions,scheduling,exports}/`, `apps/api/src/modules/matches/match-query.service.ts`, `packages/db/prisma/schema/sessions.prisma`, `packages/shared/src/tournament-settings.ts`, `apps/admin/src/pages/event-hub/` (tab "Lịch thi đấu").
> Hợp đồng API theo màn admin: [plans/261111-1512-kamito-table-tennis-tournament-platform/ui/phase-07-api-contract.md](../plans/261111-1512-kamito-table-tennis-tournament-platform/ui/phase-07-api-contract.md). Tài liệu này là bản mô tả hành vi thực tế; khi hai bên lệch thì code thắng.
> Nhập và mở lại tỷ số: [match-results](./match-results.md). Revalidate cache: [cache-revalidation](./cache-revalidation.md).

## Contents
- [Khái niệm](#khái-niệm)
- [Mô hình dữ liệu](#mô-hình-dữ-liệu)
- [API](#api)
- [Trọng tài theo bàn](#trọng-tài-theo-bàn)
- [Quy tắc xếp lịch](#quy-tắc-xếp-lịch)
- [Tính giờ trận](#tính-giờ-trận)
- [Thời lượng, bàn trễ và buổi nhanh (V4, 04b)](#thời-lượng-bàn-trễ-và-buổi-nhanh-v4-04b)
- [Xung đột (cảnh báo)](#xung-đột-cảnh-báo)
- [Múi giờ](#múi-giờ)
- [Khóa và đồng thời](#khóa-và-đồng-thời)
- [Xếp tự động và áp dụng](#xếp-tự-động-và-áp-dụng)
- [Giải phóng ô lịch](#giải-phóng-ô-lịch)
- [Phiếu trận và xuất file](#phiếu-trận-và-xuất-file)
- [Revalidate](#revalidate)
- [Cài đặt](#cài-đặt)
- [Mã lỗi](#mã-lỗi)
- [Màn hình admin](#màn-hình-admin)
- [Tab Bàn của hub giải](#tab-bàn-của-hub-giải)
- [Màu theo nội dung](#màu-theo-nội-dung)
- [Chưa làm và việc còn mở](#chưa-làm-và-việc-còn-mở)

## Khái niệm

| Thuật ngữ | Nghĩa |
|---|---|
| Session | Một buổi thi đấu của giải: ngày, giờ bắt đầu, giờ kết thúc (tùy chọn), địa điểm và danh sách bàn. Mã (`code`) duy nhất trong giải, ví dụ `S01` |
| Bàn (table) | Bàn vật lý của địa điểm (`VenueTable`). Một session gồm nhiều bàn, mỗi bàn có thứ tự cột (`order`) |
| Ô (slot) | Cặp (session, bàn, thứ tự trong session). Mỗi trận chiếm tối đa một ô |
| Xếp lịch | Gán trận vào ô. Server tự tính `scheduledAt` từ giờ bắt đầu session và thời lượng các trận trước đó trên cùng bàn |

Xếp mới yêu cầu nhánh đã công bố, trận không bị hủy (`isVoided`), không phải bye hoặc walkover. Code không yêu cầu trận đã đủ hai bên, nên trận vòng sau vẫn xếp trước được (`scheduling.service.ts`).

## Mô hình dữ liệu

Nguồn: `packages/db/prisma/schema/sessions.prisma`, `draws-and-matches.prisma`. Migration: `20261114064027_add_sessions_and_match_scheduling` (bảng và cột), `20261114071907_add_match_schedule_indexes` (index).

| Model | Khóa và ràng buộc | Ghi chú |
|---|---|---|
| `EventSession` | `(eventId, code)` unique. Index `(eventId, date)`, `venueId` | `date` kiểu DATE. `startTime`, `endTime` là instant UTC, chỉ có ý nghĩa giờ trong múi giờ của giải. `venueId` → Restrict. Xóa giải thì xóa session (Cascade) |
| `EventSessionTable` | Khóa `(sessionId, tableId)`. Index `tableId`. W6: unique `(sessionId, umpireUserId)`, index `umpireUserId` | `order` là thứ tự cột của bàn trong lưới. `tableId` → Restrict. W6: `umpireUserId` nullable, FK tới `User` `ON DELETE SET NULL`, là trọng tài của bàn trong buổi (xem [Trọng tài theo bàn](#trọng-tài-theo-bàn)) |
| `Match` (cột lịch) | Index `(sessionId, tableId, orderInSession)`, `tableId`, `(eventId, scheduledAt)` | `sessionId` → Restrict, `tableId` → Restrict. `orderInSession`, `scheduledAt` nullable. `scheduleVersion` Int, mặc định 0, tách khỏi `version` của kết quả |

Trận chưa xếp: `sessionId`, `tableId`, `orderInSession`, `scheduledAt` đều `NULL`.

## API

Base `/api/v1/admin`. Thành công `{data: ...}`, lỗi `{error: {code, message, fields?, dependants?, currentVersion?}}`. Quyền theo `PERMISSION_MATRIX`.

### Session

| Method và đường dẫn | Quyền | Ghi chú |
|---|---|---|
| `GET /events/:eventId/sessions` | `tournaments.list` | Trả `{data, total, page, pageSize}` |
| `POST /events/:eventId/sessions` | `tournaments.create` | 201. Body: `date` (`YYYY-MM-DD`), `code`, `name?`, `nameEn?`, `startTime` (`HH:mm`), `endTime?`, `venueId?`, `tableIds` (uuid, theo thứ tự cột) |
| `PATCH /events/:eventId/sessions/:id` | `tournaments.update` | Một phần các trường trên. Đổi giờ thì tính lại giờ các trận của session |
| `DELETE /events/:eventId/sessions/:id` | `tournaments.delete` | Trả `{data: {id}}`. Chặn khi còn trận đã xếp (`SESSION_HAS_MATCHES`) |

Quy tắc khi lưu session (`sessions.service.ts`, `session-dtos.ts`):
- `venueId` mặc định là địa điểm của giải. Không có địa điểm thì không chọn được bàn.
- Ngày phải nằm trong khoảng `startDate`–`endDate` của giải.
- `endTime`, nếu có, phải sau `startTime`.
- Bàn phải thuộc địa điểm của session, đang hoạt động, không trùng nhau.
- Bỏ bàn đang có trận đã xếp → 409 `SESSION_TABLE_IN_USE` (kèm `dependants.matches`).
- `code` viết hoa, tối đa 16 ký tự, chỉ gồm chữ, số và dấu gạch ngang. Trùng → 409 `SESSION_CODE_EXISTS` kèm `fields.code`.

Session trả về: `{id, eventId, venueId, date, code, name, nameEn, startTime, endTime, startsAt, tables: [{tableId, code, displayName, order, umpire}], matchCount}`. `umpire` (W6) là `{id, name}` hoặc `null`.

Khi `PATCH` đổi `tableIds` (`replaceSessionTables`): bàn còn lại giữ nguyên trọng tài của bàn. Bàn bị bỏ mất trọng tài cùng dòng bàn đó. Đổi giờ hay ngày không xóa trọng tài.

### Trọng tài theo bàn

Mỗi bàn của một buổi có tối đa một trọng tài. Một người chỉ làm trọng tài một bàn trong một buổi (W6, phase 30b, 30c).

| Method và đường dẫn | Quyền | Body | Ghi chú |
|---|---|---|---|
| `PUT /admin/events/:eventId/sessions/:sessionId/tables/:tableId/umpire` | `officials.update` (ADMIN, tổng trọng tài) | `{userId}` hoặc `{userId: null}` | Trả session đã đọc lại. `null` bỏ gán. Ghi audit `session.umpire.set` |

- Khóa lịch theo session (`lockScheduleScope`). Không đổi `Match.version`, không gửi tag cache.
- Trọng tài riêng của từng trận (`PUT /admin/matches/:id/umpire`) và cách tính trọng tài hiệu lực: [match-results, Trọng tài (W6)](./match-results.md#trọng-tài-w6).
- Quyền và mã lỗi của trọng tài: [auth-and-rbac](./auth-and-rbac.md#trọng-tài-và-tổng-trọng-tài-w6).

### Xếp lịch một trận

| Method và đường dẫn | Quyền | Ghi chú |
|---|---|---|
| `PATCH /admin/matches/:id/schedule` | `tournaments.update` | `RESULTS_OPERATOR` nhận 403. Nhập tỷ số không đổi được lịch |

Body:

```json
{
  "sessionId": "uuid | null",
  "tableId": "uuid (bắt buộc khi sessionId khác null)",
  "orderInSession": 3,
  "expectedScheduleVersion": 7,
  "expectedOccupantId": "uuid | null"
}
```

- `sessionId: null`: bỏ xếp. Xóa ô, `scheduledAt` về `NULL`.
- Bỏ `orderInSession`: thêm cuối bàn.
- `expectedOccupantId`: trận mà người gửi thấy đang ở ô đích (`null` = ô trống). Nếu lúc ghi ô đích có trận khác → 409 `SCHEDULE_SLOT_OCCUPIED`. Dùng để không đá trận của người khác khi hai người cùng xếp.

Response: `{data: <chi tiết trận> + {conflicts, sessionId, sessionCode, tableId, tableCode, tableName, orderInSession, scheduledAt, scheduleVersion}, swappedMatchId, warnings?}`.

### Danh sách trận của giải

`GET /admin/events/:eventId/matches` (quyền `matches.list`, cùng endpoint với màn nhập tỷ số).

| Tham số | Ý nghĩa |
|---|---|
| `filter[sessionId]` | Trả trọn session: không phân trang. Mặc định sắp theo `orderInSession` rồi `matchNo`; có `sort` thì `sort` đứng trước, hai khóa kia làm tie-break. Mỗi trận có `conflicts[]` trừ khi `include=none`. Có `truncated` khi vượt `schedule.sessionMatchCap` |
| `filter[tableId]` | Lọc theo bàn |
| `filter[unscheduled]` | `true` = chưa xếp, `false` = đã xếp |
| `filter[status]`, `filter[subEventId]`, `filter[roundId]` | Như màn nhập tỷ số |
| `q` | Tên VĐV hoặc `#matchNo` |
| `sort` | `<field>:<asc\|desc>` với `field` là `scheduledAt`, `orderInSession` hoặc `matchNo`. Áp dụng cho danh sách phân trang và cho `filter[sessionId]` (ví dụ `sort=scheduledAt:asc`) |
| `include=conflicts` | Thêm `conflicts[]` khi không lọc session. Tính trên toàn giải nên tốn hơn |
| `include=none` | Không tính `conflicts[]`, kể cả khi có `filter[sessionId]`. Màn nhập tỷ số dùng tham số này cho danh sách |

Nguồn: `matches/match-query.service.ts`, `matches/admin-matches.controller.ts`.

### Phiếu trận và xuất file

| Method và đường dẫn | Quyền | Ghi chú |
|---|---|---|
| `GET /admin/events/:eventId/match-sheets?sessionId&tableId` | `matches.list` | Phiếu của các trận đã xếp, sắp theo ngày và giờ session, thứ tự cột, rồi thứ tự trong session. `truncated` khi vượt cap |
| `GET /admin/exports/schedule?eventId` | `tournaments.list` | Stream xlsx, file `lich-thi-dau-<slug>.xlsx`, sheet "Lịch thi đấu" |
| `GET /admin/exports/results?eventId` | `tournaments.list` | Stream xlsx, file `ket-qua-<slug>.xlsx`, sheet "Kết quả" |

Hai file xuất đọc theo trang 1.000 dòng bằng cursor, nên bộ nhớ không tăng theo số trận. Cột cuối "Trọng tài" chỉ có khi bật `exports.umpireColumn` (mặc định tắt, 38c), lấy trọng tài hiệu lực của từng trận. Nguồn: `exports/schedule-export.service.ts`, `exports/results-export.service.ts`, `exports/match-export-support.ts`.

### Làm mới trang công khai

`POST /admin/events/:id/revalidate` (quyền `tournaments.update`) gửi mọi tag công khai của giải. Dùng khi nghi cache lệch. Xem [Revalidate](#revalidate).

## Thời lượng, bàn trễ và buổi nhanh (V4, 04b)

Ba việc: buổi tạo nhanh, thời lượng riêng cho từng trận, và giờ dự kiến trên bảng bàn và trang công khai. Giờ công bố (`scheduledAt`) không bao giờ đổi vì tiến độ thực tế.

| Đường dẫn | Quyền | Body | Ghi chú |
|---|---|---|---|
| `PUT /admin/matches/:id/duration` | `tournaments.update` | `{expectedScheduleVersion, minutes}` | `minutes` từ 1 đến 600, hoặc `null` để quay về thời lượng theo thể thức. Chỉ trận `SCHEDULED`. Tính lại giờ các trận sau trên bàn, tăng `scheduleVersion`, audit `match.duration.set`. Lệch phiên bản: 409 `SCHEDULE_VERSION_CONFLICT`. Trận voided hoặc nhánh chưa công bố: 409 `MATCH_NOT_SCHEDULABLE` |
| `PUT /admin/events/:eventId/sessions/:sessionId/tables/:tableId/delay` | `matches.amend` | `{delayMinutes}` | 0 đến 240 phút, sai khoảng 422 `VALIDATION_FAILED`. Chỉ dùng cho dự kiến, không đổi `scheduledAt`. Audit `session.table.delay.set` |
| `GET /admin/session-presets` | `tournaments.list` | — | Ba buổi Sáng, Chiều, Tối với giờ lấy từ `schedule.sessionPreset.*` |

Tạo nhanh 3 buổi (`POST /admin/events/:eventId/sessions` gọi một lần cho mỗi buổi được chọn): mã `D{DD}{MM}-SANG`, `-CHIEU`, `-TOI`. Bàn mặc định là mọi bàn đang hoạt động của địa điểm giải. Một buổi trùng mã (409 `SESSION_CODE_EXISTS`) không làm dừng các buổi còn lại.

### Giờ dự kiến (`forecast`)

Tính lúc đọc, theo từng bàn, theo `orderInSession`. Không ghi vào DB.

1. Trận `SCHEDULED` bắt đầu lúc `max(scheduledAt + delayMinutes, kết thúc trận trước trên bàn)`.
2. Trận `LIVE` kết thúc lúc `max(startedAt + thời lượng, bây giờ)`.
3. Trận đã đấu xong kết thúc lúc `finishedAt`, không có thì `officialAt`. Walkover và BYE không đấu thì bỏ qua.
4. Đến lượt sớm chỉ khi: trận trước đã kết thúc thật, bàn không có trận `LIVE`, và kết thúc + `schedule.minRestMinutes` vẫn trước `scheduledAt`. Khi đó dự kiến = kết thúc + nghỉ, cờ `early = true` ("có thể vào sớm").
5. Trong buổi đang diễn ra, trận chưa đấu không được dự kiến trước "bây giờ". Buổi đã kết thúc giữ đúng giờ công bố.

Phạm vi và hiển thị:
- Chỉ tính cho buổi có ngày là hôm nay theo múi giờ của giải. Ngày khác không có `forecast`.
- Tắt `schedule.liveForecast` thì không có key `forecast` ở mọi nơi (admin, trang công khai, tài khoản), payload giống hệt trước V4.
- Bật thì trả `forecast: {at, early}` ở danh sách trận của admin, lịch công khai và bảng TV, danh sách và chi tiết trận công khai, và "trận của tôi".
- Trang chỉ hiện khi lệch ít nhất 5 phút so với giờ công bố (`FORECAST_SHOW_MIN_DIFF_MINUTES`). Chữ hiển thị: "dự kiến 14:35" và "có thể vào sớm"; bản tiếng Anh: "expected 14:35" và "may start early".
- Thẻ trận công khai đã cache: giờ dự kiến là giá trị lúc render, đến khi có tag mới hoặc hết TTL. Đây là rủi ro đã ghi nhận trong phase 04b.
- Giới hạn: buổi qua nửa đêm mất dự kiến lúc 00:00 theo múi giờ giải. Chưa xử lý vì giải tại Việt Nam không chạy qua nửa đêm.

## Quy tắc xếp lịch

Xếp, dời và bỏ xếp đều đi qua `SchedulingService.schedule` (`scheduling.service.ts`).

1. Chỉ trận `SCHEDULED` được xếp, dời hoặc bỏ xếp. Trận `LIVE` và `OFFICIAL` không đổi được ô (`MATCH_NOT_SCHEDULABLE`).
2. Xếp mới (không phải bỏ xếp) yêu cầu nhánh `PUBLISHED`, trận không `isVoided`, không phải `BYE`, không phải `WALKOVER`. Vi phạm → `MATCH_NOT_SCHEDULABLE`.
3. Bàn phải thuộc session (`TABLE_NOT_IN_SESSION`). Session phải thuộc đúng giải (`SESSION_NOT_FOUND`).
4. Ô đích đã có trận:
   - Nếu trận đang xếp đã có ô và trận ở ô đích đang `SCHEDULED` → **đổi chỗ**. Trận ở ô đích được chuyển sang ô cũ của trận đang kéo. Response có `swappedMatchId`.
   - Nếu trận đang xếp chưa có ô → 409 `SCHEDULE_SLOT_OCCUPIED`.
   - Nếu trận ở ô đích đã `LIVE` hoặc `OFFICIAL` → 409 `SCHEDULE_SLOT_OCCUPIED`.
5. Thứ tự vượt `schedule.sessionMatchCap` → 422 (`fields.orderInSession`). Session đã đủ số trận cap và trận đang xếp chưa thuộc session đó → 409 `SESSION_FULL`. Đổi chỗ không bị chặn bởi cap, vì số trận không đổi.
6. `scheduleVersion` là khóa lạc quan của lịch. Lệch `expectedScheduleVersion` (hoặc trận đã đổi session từ lúc đọc) → 409 `SCHEDULE_VERSION_CONFLICT` kèm `currentVersion`.
7. Mỗi thao tác tăng `scheduleVersion` của trận được đổi và của trận bị đổi chỗ, ghi audit `match.schedule` (hai dòng khi đổi chỗ).

Lịch không tự đẩy trận sang session khác. Người xếp chọn session và bàn.

## Tính giờ trận

Hàm `recomputeSessionTimes` (`scheduling/session-timeline.ts`) tính `scheduledAt` của mọi trận chưa hủy trong session, bằng một câu UPDATE theo tập giá trị:

- Mỗi bàn là một hàng đợi bắt đầu từ `startTime` của session.
- Thời lượng một trận = `estimatedMinutesOverride` của trận nếu có (V4), không thì `estimatedMinutes` của thể thức đang áp dụng. Thứ tự ưu tiên thể thức: vòng (`round`), nhánh (`draw`), nội dung (`subEvent`) (`match-duration.ts`). Cùng một hàm này dùng cho dòng thời gian, xếp tự động và xung đột, nên ba chỗ luôn khớp nhau.
- Trận `WALKOVER` và `BYE` có thời lượng 0.
- Trận `SCHEDULED` nhận giờ theo con trỏ của bàn. Trận `LIVE` và `OFFICIAL` giữ `scheduledAt` thực tế, nhưng vẫn chiếm chỗ trong dãy: con trỏ đi tiếp từ `max(con trỏ, scheduledAt + thời lượng)`.
- Hàm trả về số trận có giờ đổi, dùng để gửi tag.

Hệ quả: một trận bị bỏ xếp hoặc chuyển đi làm các trận sau trên cùng bàn đẩy giờ lên. Trận đã đấu không bị đổi giờ.

## Xung đột (cảnh báo)

Hàm thuần `computeScheduleConflicts` (`scheduling/schedule-conflict.ts`). Chỉ là cảnh báo, không chặn xếp lịch.

| `kind` | Điều kiện | Trường chính |
|---|---|---|
| `PLAYER_OVERLAP` | Hai trận có cùng VĐV (kể cả qua cặp đôi) và khoảng cách nhỏ hơn `schedule.minRestMinutes` | `withMatchId`, `withMatchNo`, `playerId`, `playerName`, `gapMinutes` (âm = chồng giờ, dương = sát giờ) |
| `TABLE_OVERLAP` | Hai trận cùng bàn và chồng giờ thật | `withMatchId`, `withMatchNo`, `tableId` |

Đôi khi cùng VĐV vẫn phải đá hai trận sát nhau (ví dụ giải nhỏ). Vì vậy admin tự quyết định, hệ thống chỉ hiện cảnh báo.

## Múi giờ

- `EventSession.startTime` và `endTime` lưu instant UTC, đọc theo múi giờ của giải (`session-time.ts`, `session-timezone.ts`).
- Admin nhập và xem theo giờ treo tường (HH:mm) của giải. Quy đổi có tính DST (test múi giờ New York và Asia/Ho_Chi_Minh có trong `sessions/session-time.test.ts`).
- Khi đổi `timezone` của giải (`PATCH /admin/events/:id`) mà giải đã có session, `reconvertSessionsTimezone` chạy trong cùng transaction: giữ nguyên giờ treo tường (08:00 vẫn là 08:00 ở múi giờ mới), quy đổi lại instant, rồi tính lại giờ các trận.
- Điều này áp dụng cho mọi nơi ghi lịch: giờ hiển thị luôn đúng múi giờ hiện hành của giải.

## Khóa và đồng thời

Thứ tự khóa chung của mọi thao tác lịch, và cũng khớp với thao tác nhập kết quả và sửa nhánh (`scheduling/schedule-locks.ts`):

| Thứ tự | Khóa | Ghi chú |
|---|---|---|
| 1 | Dòng `SubEvent` có trận trong các session bị tác động, theo `id` tăng dần | Thao tác nhập kết quả luôn bắt đầu bằng khóa `SubEvent` |
| 2 | Dòng `Draw` của trận đang xếp | `lockDraw` |
| 3 | Dòng `EventSession` theo `id` tăng dần, `FOR UPDATE` | `lockSessionsInOrder` |
| 4 | Dòng `Match` của trận đang xếp, rồi của trận ở ô đích | `FOR UPDATE` |

- Sau khi khóa, hệ thống tính lại tập `SubEvent`. Nếu tập đã lớn lên (một trận mới vào session từ lúc đọc), trả 409 `CONCURRENT_UPDATE_RETRY`. Người dùng thử lại.
- Transaction xếp lịch và sửa session dùng `SCHEDULE_TX_TIMEOUT_MS` = 30 giây, vì phải khóa nhiều dòng và tính lại giờ cả session. Timeout mặc định 5 giây của Prisma không đủ trong ngày thi đấu.
- Lỗi tranh chấp của Postgres (`40P01` deadlock, `40001` serialization) và Prisma `P2034` được filter chung đổi thành 409 `CONCURRENT_UPDATE_RETRY` (xem [code-standards](./code-standards.md#quy-ước-api)).
- `scheduleVersion` và `Match.version` là hai khóa tách nhau. Nhập tỷ số không làm lệch khóa lịch, và ngược lại.

## Xếp tự động và áp dụng

Xếp tự động gồm hai bước: `preview` tính gợi ý, `apply` ghi đúng gợi ý đó. Cả hai cần quyền `tournaments.update`. Nguồn: `scheduling/admin-auto-scheduling.controller.ts`, `auto-schedule.service.ts`, `auto-schedule-apply.ts`, `auto-schedule-data.ts`.

| Method và đường dẫn | Body | Response |
|---|---|---|
| `POST /admin/events/:eventId/auto-schedule/preview` | `{sessionIds}`: 1 đến 32 UUID, không trùng | `{data: <kế hoạch>, fingerprint, timeZone, minRestMinutes}` |
| `POST /admin/events/:eventId/auto-schedule/apply` | `{sessionIds, expectedFingerprint}`: chuỗi hex 64 ký tự | `{data: <kế hoạch đã ghi>, warnings?}` |

`apply` chạy trong một transaction (`SCHEDULE_TX_TIMEOUT_MS`, 30 giây) theo thứ tự sau:

1. Lấy ứng viên của giải: trận chưa xếp, `SCHEDULED`, không void, thuộc nhánh `PUBLISHED`.
2. Khóa `SubEvent` theo `id` tăng dần, rồi `EventSession` theo `id` (`lockScheduleScope`). Trận ứng viên không khóa riêng; dòng của chúng được khóa bởi UPDATE ở bước 5.
3. Đọc snapshot và tính lại fingerprint. Khác `expectedFingerprint`: STALE.
4. Xếp bằng engine (`planAutoSchedule`).
5. Một `UPDATE "Match" ... FROM (VALUES ...)` cho mọi gán, có guard `sessionId IS NULL AND status = 'SCHEDULED'`. Số dòng trả về khác số gán: STALE.
6. Một lệnh ghi audit `match.schedule` cho mọi gán.

Sau commit gửi tag `schedule.update`. Các gán ghi `scheduleVersion + 1` và `updatedAt` theo giờ lúc ghi.

**Mức cô lập: READ COMMITTED, khóa trước.** Không dùng SERIALIZABLE: snapshot của SERIALIZABLE được chụp trước khi chờ khóa, nên một thay đổi đã commit trong lúc chờ sẽ không được thấy. Sau khi đã khóa, mọi thay đổi đã commit của các thao tác cùng giữ khóa (xếp lịch, bắt đầu, chốt, mở nhánh) được snapshot thấy. Thay đổi nào chưa commit thì phải chờ, và apply chỉ đọc sau khi chúng xong.

**Fingerprint v3** (`algorithm: 3`, từ W5 P29c) băm dữ liệu quyết định kế hoạch: trạng thái, `startedAt`, `officialAt`, người thắng, các bên và nguồn (kể cả nguồn `LOSER_OF` và `loserNextMatchId`), lịch hiện tại (`scheduleVersion`, session, bàn, thứ tự, giờ), trạng thái và `version` của nhánh, thời lượng thể thức, cài đặt nghỉ và sức chứa session, múi giờ. Không băm `Match.version` (kết quả từng ván). Vì vậy lưu ván không làm bản gợi ý thành cũ.

Bản gợi ý tạo trước khi deploy v3 (`algorithm: 2`) nên bị 409 `AUTO_SCHEDULE_STALE` đúng một lần. BTC chạy lại preview rồi apply. Không có ghi dở dang.

**Fingerprint v4** (`algorithm: 4`, từ W7 P32b) băm thêm danh sách thành viên các đội và thời lượng trận đồng đội. Bản gợi ý tạo trước deploy W7 bị STALE một lần như trên. Danh sách đội được đọc bằng một lệnh riêng, không cùng snapshot với trận; ghi danh sách đội không lấy khóa lịch, nhưng fingerprint bắt được thay đổi khi apply.

Trường hợp trả 409 `AUTO_SCHEDULE_STALE`. Không ghi gì, transaction rollback:

| Trường hợp | Ví dụ |
|---|---|
| Fingerprint lệch | Trận bị dời, bắt đầu, chốt hoặc đổi nhánh; session đổi giờ hoặc bàn; nhánh bỏ công bố |
| Guard hoặc số dòng UPDATE lệch | Ứng viên đã được xếp, hoặc đổi trạng thái lúc chờ khóa |
| Lỗi giao dịch `40P01` hoặc `40001` | Deadlock hoặc tranh chấp ghi |
| Nạp snapshot gặp 404 hoặc 422 | Session bị xóa lúc chờ khóa |

Một cuộc đua hiếm trả 409 `CONCURRENT_UPDATE_RETRY`, không phải STALE: sub-event mới vào session đích lúc đang chờ khóa. Lúc đó `lockScheduleScope` thấy tập sub-event đã đổi. Admin xem lại gợi ý và áp dụng lại.

Số lệnh SQL không tăng theo số gán: 30 trận giảm từ 93 xuống 34 lệnh (commit `239bfa7`). Test: `apps/api/test/auto-schedule-apply-batch.e2e-spec.ts` (số lệnh, fingerprint) và `apps/api/test/auto-schedule-apply-race.e2e-spec.ts` (writer đổi dữ liệu lúc chờ khóa phải ra 409).

### Trận tranh hạng Ba trong xếp tự động (W5)

Nguồn: `scheduling/auto-schedule-data.ts` (`autoRound`), `auto-schedule-engine.ts`.

- Trận 3P (vòng mã `3P`) được sắp sau hai bán kết và trước chung kết khi xếp thứ tự. Vòng 3P có số sắp xếp bằng số vòng − 1,5. Số này chỉ là khóa sắp xếp, không hiện ra.
- Chung kết không bắt đầu sớm hơn lúc kết thúc trận 3P khi trận 3P đã được xếp trong cùng kế hoạch. Đây là quy tắc mềm. Nếu 3P chưa xếp được (ví dụ cả hai người thua bán kết đã rút), 3P không chặn chung kết. Khi cả hai người thua đã rút, trận 3P được giải phóng khỏi lịch (xem [Giải phóng ô lịch](#giải-phóng-ô-lịch)).

### Trận đồng đội (W7)

Nguồn: `scheduling/match-duration.ts`, `auto-schedule-data.ts`, `schedule-conflict.service.ts`, `match-sheets.service.ts`.

- Thời lượng một trận đồng đội = `estimatedMinutes` của thể thức trận × số trận con của thể thức đồng đội (trường hợp xấu nhất, mọi trận con đều đấu). BTC chỉnh ước lượng ở thể thức trận. Một trận đồng đội chiếm một bàn.
- Bên là đội tính cả danh sách thành viên là VĐV của trận: nghỉ tối thiểu, xung đột VĐV, cảnh báo bận.
- Phiếu trận của trận đồng đội có `rubbers: [{number, label}]` (nhãn `A – X`, `BC – YZ`, `Đôi`), không có lưới ván; trận đơn và đôi có `rubbers: null`. Trang in admin (`match-sheets-print-page.tsx`) hiển thị phần này thành bảng: một dòng mỗi trận con, cột `Ván 1` đến `Ván n` theo số ván của thể thức (để trống), cột "Thắng" để trống, và dòng "Thứ tự thi đấu" với ô trống để BTC ghi thứ tự từng đội.
- Nhập kết quả trận đồng đội: [match-results](./match-results.md#trận-đồng-đội-w7).

## Giải phóng ô lịch

Trận không còn đấu được thì bỏ ô và tính lại giờ session (`scheduling/release-schedule-slots.ts`). Năm đường gọi:

| Thao tác | Trận được giải phóng | Nơi gọi |
|---|---|---|
| Rút VĐV làm trận bị hủy (void) | Các trận `voidedMatchIds` của nhánh | `group-withdrawal.service.ts` |
| Bỏ công bố nhánh (`unpublish`) | Mọi trận của nhánh | `draw-post-publish.service.ts` |
| Xóa cấu trúc nhánh khi sinh lại (`clearStructure`) | Mọi trận của nhánh | `draw-persistence.service.ts` |
| Xếp người đi tiếp làm suất trống thành BYE (W5, 28b) | Trận vòng đầu có `resultType` BYE của nhánh | `draws/group-qualifier.service.ts` |
| Cả hai người thua bán kết đã rút (W5, 29b) | Chỉ trận 3P đó. Ghi audit `match.schedule.release` với `reason` `THIRD_PLACE_NO_ELIGIBLE_PLAYER`, chỉ khi trận có ô lịch | `draws/third-place-pending-release.ts`, gọi từ `knockout-walkover.ts` |

Trận bị giải phóng có `sessionId`, `tableId`, `orderInSession`, `scheduledAt` về `NULL` và `scheduleVersion + 1`. Đổi múi giờ không giải phóng ô, chỉ quy đổi lại giờ.

## Phiếu trận và xuất file

Phiếu trận dùng cho in cho trọng tài và bàn. Dữ liệu lấy từ `GET /admin/events/:eventId/match-sheets`:

- Mỗi phiếu: `matchId`, `matchNo`, mã session và ngày, mã và tên bàn, `orderInSession`, `scheduledAt`, mã và tên nội dung, mã vòng, mã bảng, thể thức (`bestOf`, `pointsPerGame`, `winBy`), tên và câu lạc bộ hai bên.
- Thứ tự in: ngày và giờ session, thứ tự cột của session (không phải thứ tự cột của địa điểm), thứ tự trong session.
- Mỗi phiếu có `umpireName` (W6): tên trọng tài hiệu lực của trận (trận riêng, hoặc của bàn trong buổi). Phiếu in dòng "Trọng tài" chỉ khi có tên. Quy tắc hiệu lực: [match-results, Trọng tài (W6)](./match-results.md#trọng-tài-w6).
- Trang in ở admin: `/events/:id/print/match-sheets` (quyền `tournaments.read`), CSS riêng `match-sheets-print.module.css`, chỉ áp dụng cho trang này.
- Mã QR (80 px, góc trên phải) mở trận trong màn nhập tỷ số: `<origin>/results?event=&match=`, lấy từ `window.location.origin` lúc in (W3, P21). In từ URL quản trị công khai. In từ `localhost` hoặc IP LAN thì mã đó không mở được trên máy khác.

## Revalidate

Mọi thao tác lịch gửi tag sau commit, qua `CACHE_TAGS` (`revalidation/cache-tags.ts`):

| Mutation | Thời điểm | Tag |
|---|---|---|
| `schedule.update` | Xếp, dời, bỏ xếp, đổi chỗ | Giải, lịch của giải, nhánh và bảng của các nội dung bị tác động, trận bị tác động |
| `session.create`, `session.update`, `session.delete` | Lưu session | Như trên, theo các trận bị tính lại giờ |
| `event.refresh` | Nút "Làm mới trang công khai" | Mọi tag của giải |

Tag bị tác động được lấy từ `loadScheduleTagContext`, gồm mã nội dung và số trận có giờ hoặc ô đổi. Lỗi gửi tag không làm hỏng thao tác đã commit (xem [cache-revalidation](./cache-revalidation.md)).

## Cài đặt

Nhóm `event`, sửa được ở `/settings` (`tournament-settings.ts`):

| Key | Mặc định | Khoảng | Ý nghĩa |
|---|---|---|---|
| `schedule.minRestMinutes` | 20 phút | 0–240 | Khoảng nghỉ tối thiểu giữa hai trận của một VĐV. Ngắn hơn thì có cảnh báo `PLAYER_OVERLAP`. Chỉ cảnh báo |
| `schedule.sessionMatchCap` | 500 trận | 50–2000 | Số trận tối đa một session. Vượt thì từ chối xếp thêm (`SESSION_FULL`, hoặc 422 nếu vượt thứ tự). Cũng là trần số trận tải trọn session và phiếu trận |
| `schedule.liveForecast` | tắt | bật/tắt | (V4, 04b) Bật thì API và trang công khai trả thêm `forecast` (giờ dự kiến). Tắt thì payload giống hệt trước V4 |
| `schedule.sessionPreset.morning`, `.afternoon`, `.evening` | `07:30`, `13:30`, `18:00` | `HH:mm` | (V4, 04b) Giờ bắt đầu gợi ý của nút "Sáng / Chiều / Tối". Chỉ điền sẵn, không ràng buộc |

Bốn khóa V4 nằm trong `schedule-settings.ts` (`@kamito/shared`), nhóm `event`, không nằm trong `tournament-settings.ts`.

Hằng số trong code: `MAX_TABLES` = 200 bàn mỗi session (trần kỹ thuật của DTO). Trần `orderInSession` trong DTO là 1.000.000 (kiểu cột). Cap thực tế lấy từ setting.

## Mã lỗi

| Code | HTTP | Khi nào |
|---|---|---|
| `SESSION_NOT_FOUND` | 404 | Session không có trong giải |
| `MATCH_NOT_FOUND` | 404 | Trận không tồn tại |
| `SESSION_CODE_EXISTS` | 409 | Mã session trùng trong giải (`fields.code`) |
| `SESSION_HAS_MATCHES` | 409 | Xóa session còn trận đã xếp (`dependants.matches`) |
| `SESSION_TABLE_IN_USE` | 409 | Bỏ bàn đang có trận đã xếp (`dependants.matches`) |
| `SCHEDULE_VERSION_CONFLICT` | 409 | `expectedScheduleVersion` cũ (`currentVersion`) |
| `MATCH_NOT_SCHEDULABLE` | 409 | Trận không `SCHEDULED`, không có nhánh công bố, void, BYE, walkover |
| `SCHEDULE_SLOT_OCCUPIED` | 409 | Ô đích có trận không đổi chỗ được, hoặc `expectedOccupantId` lệch |
| `SESSION_FULL` | 409 | Session đã đủ `schedule.sessionMatchCap` |
| `CONCURRENT_UPDATE_RETRY` | 409 | Tranh chấp khóa (deadlock, serialization) hoặc tập `SubEvent` đổi lúc khóa |
| `SESSION_NOT_FOUND` | 404 | Phân trọng tài: buổi không thuộc giải (W6) |
| `SESSION_TABLE_NOT_FOUND` | 404 | Phân trọng tài: bàn không thuộc buổi (W6) |
| `UMPIRE_ALREADY_AT_TABLE` | 409 | Người này đã làm trọng tài bàn khác trong buổi. Thông điệp: "{Tên} đang làm trọng tài {bàn} trong buổi này" (W6) |
| `OFFICIAL_INACTIVE` | 422 | Người được chọn không tồn tại hoặc đã bị khóa (W6) |
| `AUTO_SCHEDULE_STALE` | 409 | Áp dụng xếp tự động khi gợi ý không còn khớp dữ liệu. Không ghi gì. Xem [Xếp tự động và áp dụng](#xếp-tự-động-và-áp-dụng) |
| `TABLE_NOT_IN_SESSION` | 422 | Bàn không thuộc session (`fields.tableId`) |
| `VALIDATION_FAILED` | 422 | Sai schema hoặc sai quy tắc session (ngày ngoài giải, giờ kết thúc không sau giờ bắt đầu, bàn không thuộc địa điểm, bàn ngừng hoạt động, trùng bàn). Lỗi nằm ở `fields` |

## Màn hình admin

Tab **Lịch thi đấu** trong hub giải (`pages/event-hub/schedule-tab.tsx`). Ngày và session được giữ trong query `?day=` và `?session=`.

- **Session**: nút thêm, sửa, xóa ở hàng tiêu đề. Form `session-form-modal.tsx` dùng `SortableListField` để sắp thứ tự bàn.
- **Lưới** (`session-grid.tsx`, `session-grid-cell.tsx`): một cột cho mỗi bàn, mỗi ô là một thứ tự. Trận có nút bỏ xếp và cảnh báo trùng lịch. Bấm trận rồi bấm ô trống là xếp (hai cú bấm). Có thể kéo thả bằng chuột (`@dnd-kit`, `PointerSensor`). Đổi chỗ: bấm hoặc kéo trận vào ô đã có trận.
- **Panel chưa xếp** (`unscheduled-panel.tsx`): danh sách trận chưa xếp, có lọc nội dung, vòng và tìm tên. Bấm một trận từ panel rồi bấm ô trống để xếp.
- **Làm mới**: lưới của session hôm nay (khi người dùng chưa chọn session khác) đọc lại mỗi 15 giây và khi quay lại tab, bằng yêu cầu nền (`x-kamito-background`, không gia hạn phiên). Gặp 401 do hết phiên thì dừng làm mới và yêu cầu đăng nhập lại. Lỗi tải sau lần đọc đầu thành công không xóa lưới đang hiện (`use-session-grid-matches.ts`).
- **Báo cắt bớt**: khi session vượt cap, lưới hiện cảnh báo, không tải đủ.
- **In phiếu trận** và **xuất lịch, kết quả** nằm trên thanh công cụ của tab. Nút "Làm mới trang công khai" gọi `POST /admin/events/:id/revalidate`.

Thông báo cảnh báo `warnings` được hiện qua `apps/admin/src/api/write-warnings.ts` (xem [code-standards](./code-standards.md#cảnh-báo-ghi-warnings)).

### Tab Bàn của hub giải

Tab **Bàn** (`pages/event-hub/table-board-tab.tsx`, mô hình ở `table-board-model.ts`, thẻ ở `table-board-card.tsx`) là tab mặc định của hub khi giải `ONGOING` và người dùng có `matches.list`. Mỗi bàn của session là một thẻ (W3, P17):

| Thành phần | Nội dung |
|---|---|
| Đang đấu | Mọi trận `LIVE` của bàn, kèm "Đang đấu từ HH:mm". Có thể có hai trận khi bắt đầu trên bàn bận (cảnh báo không chặn, xem [match-results](./match-results.md#cảnh-báo-bận-khi-bắt-đầu-trận)) |
| Kế tiếp, sau đó | Hai trận `SCHEDULED` tiếp theo theo thứ tự lượt |
| Nhãn | "VĐV X đang đấu ở bàn Y" khi VĐV của trận kế tiếp đang `LIVE` ở bàn khác. "Chậm ~N phút" khi giờ xếp của trận kế đã qua ít nhất 1 phút (chỉ session hôm nay). "Bàn trống" khi không có trận `LIVE` |
| Đã xong | Bàn có trận trong session nhưng không còn trận chờ |
| Trọng tài (W6) | "Trọng tài: {tên}" hoặc "Chưa phân trọng tài". Nút "Phân trọng tài" chỉ hiện với `officials.update` (ADMIN, tổng trọng tài) |

- Session mở mặc định là session đang đấu, hoặc session kế tiếp trong ngày.
- Bảng đọc lại mỗi 15 giây khi hôm nay nằm trong khoảng ngày của giải (`table-board-tab.tsx`), không chỉ khi session là hôm nay. Nhờ vậy trọng tài gán từ máy khác hiện ra. Số phút "Chậm" tính lại mỗi lần đọc, kể cả khi dữ liệu không đổi.
- Modal "Phân trọng tài" (`table-umpire-modal.tsx`) chọn một người cho bàn. Ghi chú trong modal: áp dụng cho các trận chưa chốt của bàn trong buổi, kể cả trận xếp vào sau; trận đã đổi trọng tài riêng giữ nguyên. Trùng người đang làm bàn khác: hiện lỗi `UMPIRE_ALREADY_AT_TABLE`.
- Thẻ có liên kết mở trận tại `/results` để nhập tỷ số.

## Màu theo nội dung

Từ 2026-11-27, danh mục **Nội dung chuẩn** cho tạo/sửa màu lịch `Discipline.colorHex`. Giá trị là `#RRGGBB`, chuẩn hóa viết hoa; bỏ trống hoặc xóa màu lưu `NULL`. Migration `20261127090000_add_discipline_color` chỉ thêm cột TEXT nullable, không gán màu mặc định cho dữ liệu cũ. Quyền ghi và audit theo CRUD danh mục hiện có.

Danh sách và chi tiết trận admin trả thêm `discipline: {id, code, name, colorHex}` từ danh mục hiện hành. Lưới lịch và panel chưa xếp dùng màu làm viền trang trí; không có màu thì dùng viền trung tính của theme. Chú giải đầu lưới gộp theo nội dung, luôn giữ mã/tên; màu không thay thế chữ hoặc viền/cảnh báo trùng lịch. Phản hồi cũ thiếu metadata vẫn render được với fallback trung tính.

Kiểm local: 5 ca API thật xác nhận migration/persistence/quyền/metadata trận, 6 ca DTO, 2 ca helper và 2 ca browser component thật ở 390/1440 px đạt. HTTP của browser fixture được mock; phần này không tự thay cho nghiệm thu toàn luồng. [Báo cáo](../plans/reports/tester-261127-import-colors-runner.md).

## Chưa làm và việc còn mở

| Hạng mục | Trạng thái | Ghi chú |
|---|---|---|
| Kiểm tích hợp lịch công khai theo session/bàn | Đã triển khai và kiểm local (2026-11-15) | Endpoint `GET /public/events/:slug/schedule?session&table`, trang `/:locale/events/:slug/info`, bản in theo lịch đang lọc. Chỉ dùng mã công khai, không nhận ID nội bộ. Xem [public-site](./public-site-cache-seo-security.md#in-ấn) |
| Nhãn session ở màn nhập tỷ số thiếu ngày | Đã sửa (đối chiếu code 2026-11-26) | Bộ lọc dùng `sessionDatedLabel` (`apps/admin/src/pages/results/results-filters.tsx:31`). Nguồn: `ui-verifier-261114-phase-07`, mục F |
| Panel chưa xếp: thông báo khi lọc không ra kết quả | Đã sửa (đối chiếu code 2026-11-26) | Đang lọc hiện "Không có trận nào", không lọc mới hiện "Đã xếp hết trận" (`unscheduled-panel.tsx:132`). Mục D |
| Kéo thả chỉ có `PointerSensor` | Đã sửa 2026-11-25 | Space nhấc, mũi tên chuyển ô, Space/Enter thả, Esc hủy (`schedule-keyboard-drag.ts`); đã kiểm trên Chromium, Firefox, WebKit ([báo cáo](../plans/reports/tester-261125-a8-browser-gates.md)). Mục C |
| Tooltip cảnh báo trùng không focus được | Đã sửa (đối chiếu code 2026-11-26) | Dòng cảnh báo có `tabIndex={0}`, `role="note"` và `aria-label` đầy đủ (`session-grid-cell.tsx:131`). Mục C |
| Trang in: lỗi tải session không có nút thử lại | Đã sửa (đối chiếu code 2026-11-26) | Cả lỗi tải phiếu và lỗi tải danh sách buổi đều có nút "Thử lại" (`match-sheets-print-page.tsx:125`, `:161`). Mục E |
| Xếp tự động: tail sau commit của `apply` còn viết tay; màn xếp tự động chưa có nhánh riêng cho `AUTO_SCHEDULE_STALE` và `CONCURRENT_UPDATE_RETRY` | Chờ W8 (P35) | Chuyển tail sang `CommittedWriteRunner`. Hiện `auto-schedule-modal.tsx` không có chuỗi riêng nào cho hai mã này. Xem [code-standards](./code-standards.md#ghi-sau-commit-và-committedwriterunner-nhóm-c) |
| Chưa render: cỡ lưới thật, khổ A4, focus, tương phản | Chưa kiểm | `ui-verifier-261114-phase-07` chỉ đọc code, không chạy trình duyệt |

Nguồn báo cáo: `plans/reports/reviewer-261114-phase07-scheduling.md` (review trước các sửa, đã đối chiếu lại một phần trong code ngày 2026-11-14), `plans/reports/ui-verifier-261114-phase-07.md`.

## Liên quan

- [match-results](./match-results.md): nhập, chốt, sửa và mở lại tỷ số. Trận đã đấu không đổi lịch.
- [cache-revalidation](./cache-revalidation.md): tag và route cần đăng ký.
- [draws-and-groups](./draws-and-groups.md): nhánh, walkover, rút VĐV (nguồn của giải phóng ô).
- [system-architecture](./architecture-players-and-imports.md#thứ-tự-khóa): thứ tự khóa chung của toàn hệ thống.
