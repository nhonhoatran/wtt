# Kiến trúc: vận động viên, đăng ký và import

> Bổ sung 2026-12-03 (W7, P31b `56a1c1e`, P33a `e144604`): [Nội dung đồng đội](#nội-dung-đồng-đội-w7), gồm API đội, danh sách thành viên và màn admin.
> Cập nhật: 2026-11-30 · Nguồn đối chiếu: nội dung tách nguyên văn từ [system-architecture](./system-architecture.md) tại `206ec6b`; chỉ đổi đường dẫn liên kết.
> Mục đích: mô hình VĐV và đăng ký, module API, kiểm tra đăng ký, import Excel, thứ tự khóa, gộp VĐV và quyền xem dữ liệu cá nhân (phase 05).
> Xem tổng quan: [system-architecture.md](./system-architecture.md)

## Vận động viên và đăng ký (phase 05)

Phạm vi: hồ sơ VĐV, cặp đôi, đăng ký vào nội dung thi đấu (`Entry`), import và export Excel, gộp hồ sơ trùng. Bốc thăm ở phase 06, lõi xếp hạng ở phase 09, hồ sơ công khai ở phase 10.

### Mô hình dữ liệu

Nguồn: `packages/db/prisma/schema/players-and-entries.prisma`, `imports.prisma`.

| Model | Vai trò | Ràng buộc chính |
|---|---|---|
| `Player` | Hồ sơ VĐV. `code` = tiền tố + sequence `player_code_seq`; `slug`; `normalizedName` dùng khớp/tìm | `code`, `slug` unique; `mergedIntoId` trỏ hồ sơ giữ lại. `phone`, `email`, `birthDate` riêng tư. Consent 2026-11-27: source default hồ sơ mới ẩn; migration chỉ ALTER DEFAULT, không backfill row cũ; rollout kiểm riêng |
| `Pair` | Cặp đôi gồm hai VĐV khác nhau | CHECK `playerAId < playerBId`; unique `(playerAId, playerBId)` |
| `Competitor` | Đơn vị được đăng ký, `PLAYER`, `PAIR` hoặc `TEAM` (W7, cột `teamId`, xem [Nội dung đồng đội](#nội-dung-đồng-đội-w7)). Entry và sau này là trận đấu trỏ vào đây, không trỏ thẳng vào Player/Pair | CHECK: đúng cột khớp `type` được điền. `displayName` làm mới trong cùng transaction khi đổi tên hoặc gộp |
| `Entry` | Đăng ký của một competitor vào một nội dung | unique `(subEventId, competitorId)`; unique `(subEventId, stage, seed)` (nhiều NULL không xung đột). `status` CONFIRMED/WITHDRAWN; `stage` MAIN/QUALIFYING; `quotaType` DIRECT/WILDCARD/QUALIFIER; `eligibilityOverrideReason` |
| `ImportJob` | Một lượt import file Excel của một giải | `fileSha256`, `status`, bộ đếm dòng, `attemptNo`, `overrideReason`, `fileDeletedAt` |
| `ImportRow` | Một dòng của lượt import | khóa `(importJobId, rowNo)`; `status` VALID/ERROR/NEEDS_CONFIRM/COMMITTED; `decisions` (JSON, chọn VĐV cho từng slot: `{"1": "<playerId>" \| "NEW"}`) |

### Module API

Tất cả route nằm dưới `/api/v1`. Quyền lấy từ ma trận `PERMISSION_MATRIX` (xem [auth-and-rbac.md](./auth-and-rbac.md#ma-trận-quyền)).

| Module (`apps/api/src/modules/`) | Route | Quyền |
|---|---|---|
| `players` | `GET /admin/players`, `GET /admin/players/lookup`, `GET /admin/players/:id`, `POST /admin/players`, `PATCH /admin/players/:id` | `players.list`, `read`, `create`, `update` |
| `players` (gộp) | `GET /admin/players/merge/preview`, `POST /admin/players/merge` | `players.manage`. POST thêm `@RequireStepUp()` |
| `pairs` | `GET /admin/pairs` (chỉ đọc; cặp được tạo khi đăng ký đôi) | `players.list` |
| `entries` | `GET /admin/events/:eventId/entry-counts`, `GET` và `POST /admin/sub-events/:id/entries`, `PATCH /admin/entries/:id`, `POST /admin/entries/bulk` | `tournaments.list`, `create`, `update` |
| `imports` | `GET /admin/imports/template`, `GET` và `POST /admin/imports`, `GET /admin/imports/:id`, `PUT /admin/imports/:id/file`, `POST /admin/imports/:id/uploaded`, `POST /admin/imports/:id/validate`, `POST /admin/imports/:id/commit`, `GET /admin/imports/:id/rows`, `PATCH /admin/imports/:id/rows/:rowNo` | `tournaments.*` |
| `exports` | `GET /admin/exports/entries?eventId&subEventId` (stream xlsx, đồng bộ) | `tournaments.list` |

Nghiệp vụ không có module riêng: `competitors.ts` và `player-identity.ts` nằm ở `@kamito/db` (`src/domain/`), `eligibility` nằm ở `packages/shared/src/entry-eligibility.ts` và `apps/api/src/modules/entries/entry-eligibility.service.ts`. Dịch vụ trong module: `EntriesService`, `EntryEligibilityService`, `EntryBulkActionsService`, `PlayerMergeService`, `ImportsService`, `ImportRowsService`, `ImportTemplateService`, `ImportQueue`.

### Kiểm tra đăng ký (eligibility)

Nguồn: `packages/shared/src/entry-eligibility.ts` (hàm `checkEntryEligibility`), `apps/api/src/modules/entries/entry-eligibility.service.ts`.

| Mã issue | Ý nghĩa | Ghi đè được |
|---|---|---|
| `PLAYER_COUNT`, `SAME_PLAYER` | Cặp sai số người, hoặc hai VĐV trùng nhau | Không |
| `MIXED_PAIR` | Nội dung đôi nam nữ nhưng cặp không đủ một nam và một nữ | Có |
| `GENDER` | Giới tính VĐV không khớp nội dung | Có |
| `AGE_UNKNOWN` | Thiếu dữ liệu để tính tuổi theo nhóm | Có |
| `AGE_ABOVE`, `AGE_BELOW` | Vượt hoặc chưa đủ tuổi của nhóm | Có |
| `CAPACITY` | Nội dung đã đủ `maxEntries` | Có |

- Tuổi tính theo setting `category.ageCalculation`: `BIRTH_YEAR` là năm giải − năm sinh; `EVENT_START_DATE` là tuổi tròn tại ngày khai mạc, thiếu ngày sinh đầy đủ thì quay về cách năm sinh (`packages/shared/src/age-on-event.ts`).
- Lỗi hợp lệ trả **422 `ENTRY_INELIGIBLE`** với `issues` (xem [envelope lỗi](./code-standards.md#quy-ước-api)). Người có `ADMIN` gửi `overrideReason` thì bỏ qua các issue `overridable`. Người khác gửi lý do ghi đè trả 403 `OVERRIDE_FORBIDDEN`.
- Đã đăng ký rồi (VĐV hoặc cặp đã có entry CONFIRMED trong nội dung) trả 409 `ALREADY_ENTERED`. Hạt giống trùng trả 409 `SEED_TAKEN`, kèm `fields.seed`.

### Import Excel

Trạng thái (`ImportStatus`):

```
AWAITING_UPLOAD --PUT file, POST uploaded--> VALIDATING --worker--> VALIDATED | FAILED
VALIDATED | FAILED --POST validate--> VALIDATING          (kiểm lại; xóa fileSha256 và totalRows)
VALIDATED | FAILED --POST commit--> COMMITTING --worker--> DONE | FAILED
AWAITING_UPLOAD quá import.uploadTtlHours --worker dọn--> FAILED ("Hết hạn tải file")
```

Enum còn `UPLOADED`. API không đặt trạng thái này, nhưng worker vẫn xử lý nếu gặp.

1. **Tạo lượt.** `POST /admin/imports` nhận `eventId`, `fileName`, `fileSize`. Từ chối nếu vượt `import.maxFileMegabytes` (đã kẹp theo `IMPORT_MAX_FILE_BYTES`). Trả thêm `maxBytes`.
2. **Tải file.** `PUT /admin/imports/:id/file` nhận body nhị phân. `Content-Type` phải là MIME xlsx, nếu không trả 415. Body được stream vào storage khóa `private/imports/<id>.xlsx`, dừng khi vượt trần (413 `PAYLOAD_TOO_LARGE`). Rỗng trả 422 `EMPTY_UPLOAD`.
3. **Xác nhận và xếp hàng.** `POST .../uploaded` kiểm file đã có trong storage, chuyển sang `VALIDATING` và đưa job `validate-import` vào queue.
4. **Kiểm tra (worker).** `validate-import`:
   - Kiểm kích thước, kiểm chữ ký zip và giải nén thử (xem [Giới hạn và bảo vệ file](#giới-hạn-và-bảo-vệ-file-import)).
   - Tính SHA-256 lưu vào `fileSha256`.
   - Đọc sheet đầu tiên (theo tên `xl/worksheets/sheetN.xml`; file mẫu đặt sheet đăng ký ở vị trí này). Header phải khớp `ENTRY_IMPORT_COLUMNS`. Dòng trống bị bỏ qua. Vượt `import.maxRows` thì lượt lỗi cả file.
   - Với mỗi dòng: tra VĐV và nội dung, kiểm eligibility, gán `status` và `plannedAction`. Ghi theo lô 500 dòng trong transaction, cập nhật bộ đếm.
   - Lỗi cấp file (sai header, sai định dạng, quá giới hạn) đặt `FAILED` kèm `failureReason`.
5. **Xử lý dòng cần xác nhận.** Dòng `NEEDS_CONFIRM` được chọn tại chỗ: `PATCH .../rows/:rowNo` nhận `decisions` (`playerId` hoặc `NEW`). Dòng được kiểm lại ngay, không chờ validate mới.
6. **Nhập.** `POST .../commit` kiểm `fileSha256` vẫn khớp, chuyển `COMMITTING`, đưa job `commit-import` vào queue với `attemptNo`. `overrideReason` chỉ ADMIN được gửi; cho phép nhập dòng `ERROR` có `overridable` và cho phép vào nội dung đã có draw không ở DRAFT (hook phase 06, hiện chưa chặn gì).
7. **Ghi (worker).** `commit-import` đọc lại file và kiểm hash. Mỗi lô (200 dòng) là một transaction: khóa theo [thứ tự khóa](#thứ-tự-khóa), đọc lại dòng (dòng `COMMITTED` không xử lý lại), kiểm lại trùng và sức chứa, tạo hoặc liên kết VĐV, tạo entry, ghi audit. Kết thúc `DONE`. Job có `attemptNo` cũ hơn lượt hiện tại bị bỏ qua.
8. **Thử lại.** Lượt `FAILED` đã có dòng và `fileSha256` thì "Thử lại" được. Dòng đã `COMMITTED` không bị nhập lại. Revalidate không chạy được khi đã có dòng `COMMITTED`.

Khớp VĐV (`apps/worker/src/import/player-matcher.ts`):

| Điều kiện dòng | Kết quả |
|---|---|
| Có mã VĐV, không có hồ sơ | `ERROR`. Nếu mã thuộc hồ sơ đã gộp, thông báo nêu mã đích |
| Có mã, khác họ tên, giới tính hoặc năm sinh | `ERROR` ("Khác dữ liệu VĐV mã …") |
| Có mã, khớp | Liên kết VĐV đó |
| Không mã, tên chuẩn hóa chưa có ai trùng | Tạo VĐV mới (cần giới tính) |
| Trùng tên, đúng giới và năm sinh, chỉ một người | Liên kết VĐV đó |
| Trùng tên nhưng không xác định được | `NEEDS_CONFIRM` với danh sách ứng viên |

Ghi chú: dòng đôi có hai VĐV, nên `decisions` có hai slot.

### Giới hạn và bảo vệ file import

| Lớp | Cơ chế | Nơi thực hiện |
|---|---|---|
| Dung lượng | `import.maxFileMegabytes` (kẹp theo `IMPORT_MAX_FILE_BYTES`), kiểm ở lúc tạo lượt, lúc nhận body, và lúc validate | `imports.service.ts`, `import-upload-stream.ts`, `import-validate-processor.ts` |
| Định dạng | API so khớp `Content-Type`. Worker kiểm chữ ký zip (`PK\x03\x04`) trước khi đọc | `import-upload-stream.ts`, `xlsx-zip-guard.ts` |
| Zip bomb | `assertSafeXlsx` giải nén thử theo từng khối và đếm byte thật. Số entry phải khớp central directory. `worksheetsLast` cộng dồn kích thước khai báo của mọi entry trong central directory, nên entry chồng lấn không lọt qua. Trần chung: `IMPORT_MAX_UNZIPPED_BYTES` (chỉ env, không có trên `/settings`) | `xlsx-zip-guard.ts`, `xlsx-row-reader.ts` |
| Số dòng | `import.maxRows` (kẹp theo `IMPORT_MAX_ROWS`) | `xlsx-row-reader.ts` |
| Bộ nhớ | Sheet được đọc theo stream của exceljs từ file tạm trong thư mục tạm của hệ điều hành (`node:os` `tmpdir`, thư mục `kamito-import-*`), xóa trong `finally`. Các bước giải nén vẫn giữ dữ liệu trong bộ nhớ, nên RAM của worker được chặn bằng `WORKER_MAX_OLD_SPACE_MB` và `WORKER_MEM_LIMIT` | `xlsx-row-reader.ts`, [deployment-guide](./deployment-guide.md#giới-hạn-import-excel) |
| Lưu giữ | File bị xóa sau `import.retentionDays`. Lượt chưa tải file hết hạn sau `import.uploadTtlHours`. Lịch sử và kết quả import vẫn giữ | `import-file-cleanup-processor.ts` |

Thư viện: `exceljs` 4.4.0 (đọc và ghi xlsx, cả api lẫn worker), `fflate` 0.8.3 (giải nén thử và dựng lại zip tạm).

### Queue `import`

Tên queue khai trong `packages/shared/src/queue-names.ts` (`QueueName.Import = 'import'`). Đăng ký processor ở `apps/worker/src/import-worker.ts`.

| Job | Payload | `jobId` | Thử lại |
|---|---|---|---|
| `validate-import` | `{ importJobId }` | `imp-<id>-validate-<attemptNo>` | 2 lần, cách 10 giây |
| `commit-import` | `{ importJobId, attemptNo }` | `imp-<id>-commit-<attemptNo>` | 1 lần |
| `cleanup-import-files` | — (scheduler `import-file-cleanup`) | — | theo lịch |

- Số job song song: `IMPORT_WORKER_CONCURRENCY` (mặc định 1). Chu kỳ dọn: `IMPORT_CLEANUP_INTERVAL_MINUTES` (mặc định 60).
- Nếu `queue.add` lỗi hoặc quá 2 giây (`PRODUCER_ENQUEUE_TIMEOUT_MS`), API trả status về trạng thái cũ (chỉ khi lượt còn đúng trạng thái và `attemptNo` của request đó) và trả 503 `QUEUE_UNAVAILABLE`. Producer không có offline queue, nên request không treo khi Redis tắt (phase 06).

### Thứ tự khóa

Mọi nơi ghi entry và gộp VĐV lấy khóa theo cùng thứ tự, nên không có vòng chờ:

| Thứ tự | Khóa | Ai lấy |
|---|---|---|
| 1 | Advisory transaction lock `import-event-<eventId>` | Commit import, mỗi lô |
| 2 | Dòng `SubEvent` theo id tăng dần, `FOR UPDATE` | Commit import; ghi entry (`lockSubEvent`); gộp VĐV (tập nội dung đã dự kiến) |
| 3 | Dòng `Player` theo id tăng dần: `FOR SHARE` khi ghi entry và commit import; `FOR UPDATE` khi gộp | Mọi nơi ghi entry, commit import, gộp VĐV |

Gộp VĐV sau khi khóa đọc lại tập nội dung bị ảnh hưởng. Nếu tập đã đổi, trả 409 `MERGE_RETRY`.

W7: ghi danh sách đội lấy dòng `SubEvent`, rồi dòng `Entry` của đội (`FOR UPDATE`), rồi các trận của đội theo id tăng dần. Thứ tự chung là sub-event → entry → match. Xem [thứ tự khóa W7](./architecture-data-and-media.md#thứ-tự-khóa-w7).

Phase 06 chèn `Draw` và `Group` sau `SubEvent`, trước `Player`. Xem [Bốc thăm và vòng bảng](./architecture-competition-and-public.md#bốc-thăm-và-vòng-bảng-phase-06). Phase 07 thêm `EventSession` và `Match` sau `Group`, xem [Nhập tỷ số, lịch và revalidate](./architecture-competition-and-public.md#nhập-lịch-và-revalidate-phase-07).

### Gộp VĐV

1. **Xem trước.** `GET /admin/players/merge/preview?targetId&sourceId` (`players.manage`). Trả phân tích xung đột.
2. **Xác nhận.** `POST /admin/players/merge` nhận `{ targetId, sourceId, reason }`, `reason` từ 5 đến 500 ký tự. Route yêu cầu step-up (nhập lại mật khẩu, xem [auth-and-rbac.md](./auth-and-rbac.md#mật-khẩu-tạm-đổi-mật-khẩu-step-up)).
3. **Thực hiện** trong một transaction (có thứ tự khóa ở trên):
   - Hai hồ sơ cùng một nội dung (đăng ký đơn hoặc cặp) gây `MERGE_CONFLICT` 409 kèm `issues`.
   - Entry đơn và cặp của hồ sơ nguồn chuyển sang đích. Cặp được tạo lại với đích nếu cần.
   - Làm mới `displayName` của Competitor đích.
   - Hồ sơ nguồn: `mergedIntoId`, `mergedAt`, `isActive = false`.
   - Ghi audit `player.merge` kèm lý do.
4. **Sau gộp.** Sửa hồ sơ đã gộp trả 409 `PLAYER_MERGED`. Đăng ký bằng mã đã gộp cũng trả `PLAYER_MERGED`. Phase 10 chuyển hướng HTTP GET/HEAD từ slug cũ/đã gộp bằng 301 tới URL `p-<UUID>` khi đích công khai; đích ẩn trả trang 404.

### Export

`GET /admin/exports/entries` stream file xlsx trực tiếp trong request (không qua queue). Cột giống file mẫu import, cộng cột "Trạng thái" (Đã xác nhận / Đã rút). Có thể sửa rồi import lại. Phân trang theo cursor, 1.000 dòng mỗi trang. Nguồn: `apps/api/src/modules/exports/entries-export.service.ts`.

### Quyền xem dữ liệu cá nhân

- SĐT, email và ngày sinh chỉ trả khi người xem có `players.update` (`canSeePlayerPii` trong `player-views.ts`). `RESULTS_OPERATOR` chỉ có `players.list` và `read`, nên không thấy các trường này.
- Năm sinh, CLB và mã VĐV vẫn hiện cho cả hai vai trò.
- Dữ liệu dòng import và file export không chứa ngày sinh, SĐT hay email.
- `GET /public/*` có từ phase 08. Phase 10 đọc `player.showAge` trong query hồ sơ; chỉ xuất tuổi khi bật, không xuất ngày/năm sinh. Xem [hồ sơ công khai](./architecture-competition-and-public.md#xếp-hạng-và-hồ-sơ-công-khai-phase-10).

## Console VĐV trong giải và điểm danh (W3, P21)

Nguồn: `apps/api/src/modules/event-players/` (`admin-event-players.controller.ts`, `event-player-search.query.ts`, `event-player-overview.query.ts`, `event-check-in.service.ts`), `apps/admin/src/pages/event-hub/` (`player-in-event-drawer.tsx`, `use-player-in-event.ts`, `player-check-in-tag.tsx`), `packages/db/prisma/migrations/20261201100000_add_event_check_ins/`.

Hành động "VĐV trong giải" trong hub giải mở một drawer để tra cứu VĐV ngay tại bàn đón. Quyền: `matches.list` để xem, `matches.update` để điểm danh.

| Thành phần | Quy định |
|---|---|
| Tìm kiếm | `GET /admin/events/:eventId/players?q=`. `q` tối thiểu 2 ký tự, tối đa 100. Tối đa 20 VĐV mỗi lần. Gồm VĐV có đăng ký (đã xác nhận hoặc đã rút). Nhãn lấy từ `playerOptionLabel` và có nhãn "Đã có mặt" |
| Chi tiết | `GET /admin/events/:eventId/players/:playerId`: mọi đăng ký, suất trong nhánh và bảng, trận đang mở. Trận đang mở chỉ lấy từ nhánh đã công bố, không gồm trận đã hủy hoặc trận BYE |
| Thao tác | Rút đăng ký và các thao tác khác dùng lại hộp thoại có sẵn của từng màn |
| Điểm danh | `POST /admin/events/:eventId/players/:playerId/check-in` với body `{ present: boolean }`. Mỗi VĐV một trạng thái có mặt trong giải |

- Bảng `EventCheckIn` có khóa chính `(eventId, playerId)`, cột `checkedInAt` và `checkedInById`. Mỗi lần đổi ghi audit `event.checkIn` (nhãn "Điểm danh VĐV"); `present: false` xóa thời điểm điểm danh.
- Điểm danh không đổi trận, nhánh hay lịch, và không gửi tag cache công khai (route có nhãn `none` trong bảng phủ route).
- Migration `20261201100000_add_event_check_ins`: tạo bảng mới, hai khóa ngoại tới `Event` và `Player`. Khóa ngoại giữ khóa ngắn trên hai bảng này; chạy ngoài giờ thi đấu. Rollback: `DROP TABLE "EventCheckIn"`.

## Nội dung đồng đội (W7)

Nguồn: `apps/api/src/modules/teams/` (`admin-teams.controller.ts`, `team-entry.service.ts`, `team-roster.service.ts`, `team-slug.ts`, `team-tie-rows-cleanup.ts`, `team-view.ts`), `apps/api/src/modules/sub-events/sub-event-team-rules.ts`, `apps/admin/src/pages/event-hub/` (`add-team-entry-form.tsx`, `team-roster-modal.tsx`, `team-roster-rows.tsx`, `team-member-add-row.tsx`, `team-rename-form.tsx`, `use-team-roster.ts`). Bảng và migration: [Migration W7](./architecture-data-and-media.md#migration-w7-2026-12-03). Nhập kết quả: [match-results](./match-results.md#trận-đồng-đội-w7).

Môn có `competitorKind = TEAM` ("Đồng đội") tạo nội dung đồng đội. Mỗi đội là một `Team`, một `Competitor` loại `TEAM` và đúng một `Entry`, tạo cùng lúc. BTC thêm đội và thành viên từ hồ sơ VĐV. Không có đăng ký trực tuyến và không có import Excel cho nội dung đồng đội.

### Quy tắc của nội dung

| Quy tắc | Lỗi (422, `fields` theo trường) |
|---|---|
| Môn đồng đội cần `teamFormat` | `TEAM_FORMAT_REQUIRED` |
| Môn đơn hoặc đôi không nhận `teamFormat` | `TEAM_FORMAT_NOT_ALLOWED` |
| Không gắn bảng xếp hạng (không có điểm xếp hạng) | `TEAM_RANKING_NOT_SUPPORTED` |
| Không có vòng loại | `TEAM_QUALIFYING_NOT_SUPPORTED` |
| Không có suất tốt nhất giữa các bảng (tham số bốc thăm) | `TEAM_BEST_PLACED_NOT_SUPPORTED` |

- Kiểm khi tạo, tạo hàng loạt (lỗi ở `defaults.*`) và sửa (giá trị sau PATCH). `teamFormat` khóa cùng các luật khác khi nội dung đã có nhánh.
- Gợi ý hạt giống trả "không có" cho nội dung đồng đội.
- Đổi `competitorKind` của môn đang có nội dung dùng: 409 `DISCIPLINE_IN_USE`.
- Thêm VĐV lẻ vào nội dung đồng đội (`POST /admin/sub-events/:id/entries`, duyệt đăng ký): 422 `USE_TEAM_ENTRY`. Đăng ký trực tuyến ẩn nội dung đồng đội; gửi thẳng trả 422 `TEAM_REGISTRATION_UNSUPPORTED` (client hiện thông báo riêng cho mã này, chỉ mã này, 38a). Dòng import vào nội dung đồng đội bị từ chối (`TEAM_IMPORT_UNSUPPORTED`), và file mẫu import không liệt kê nội dung đồng đội.

### API đội

Cả năm route cần `tournaments.update`.

| Route | Body | Ghi chú | Tag cache |
|---|---|---|---|
| `POST /admin/sub-events/:subEventId/team-entries` | `{name, nameEn?, club?}` | Tạo đội, competitor và entry. Áp `maxEntries` như mọi entry (422 `ENTRY_INELIGIBLE`, issue `CAPACITY`, không ghi đè). Nội dung không phải đồng đội: 422 `NOT_A_TEAM_ENTRY`. Audit `entry.create` | `entry.create` |
| `PATCH /admin/entries/:entryId/team` | `{name?, nameEn?, club?}` | Đổi tên và CLB. **Slug không đổi**, nên link công khai giữ nguyên. Không đổi gì thì không ghi audit. Audit `team.update` | `team.update` |
| `POST /admin/entries/:entryId/team-members` | `{playerId, overrideReason?}` | Thêm thành viên. Lỗi xem dưới. Audit `team.member.add` (kèm lý do và issue) | `entry.update` |
| `DELETE /admin/entries/:entryId/team-members/:playerId` | — | Bỏ thành viên, bỏ luôn vai đội trưởng. Xóa ô của người đó trong đội hình trận chưa đấu. Audit `team.member.remove` | `entry.update` |
| `PUT /admin/entries/:entryId/team-captain` | `{playerId \| null}` | Đội trưởng phải là thành viên (422 `VALIDATION_FAILED`, `fields.playerId`). Audit `team.captain.set` | `entry.update` |

Lỗi khi thêm hoặc bỏ thành viên:

| Code | HTTP | Khi nào |
|---|---|---|
| `TEAM_FULL` | 409 | Đội đã đủ số VĐV tối đa của thể thức |
| `TEAM_MEMBER_TAKEN` | 409 | VĐV đã ở đội khác của cùng nội dung (kể cả đội đã rút), hoặc đã ở đội này. Một đội mỗi VĐV mỗi nội dung |
| `TEAM_MEMBER_NOT_ELIGIBLE` | 422 | Giới tính hoặc tuổi không hợp với nội dung (kiểm như đăng ký đơn cho từng người). `issues` không có cờ `overridable`; ADMIN gửi lại kèm `overrideReason` (3–500 ký tự). Lý do chỉ nằm trong audit |
| `TEAM_MEMBER_HAS_PLAYED` | 409 | VĐV có tên trong đội hình của một trận đồng đội đã có trận con bắt đầu |
| `OVERRIDE_FORBIDDEN` | 403 | Người không phải ADMIN gửi `overrideReason` (như đăng ký thường) |
| `TEAM_MEMBER_NOT_FOUND` | 404 | VĐV không có trong đội (danh sách cũ) |
| `TEAM_FORMAT_REQUIRED` | 422 | Nội dung chưa chọn thể thức đồng đội |
| `VALIDATION_FAILED` | 422 | `playerId` sai hoặc VĐV đã gộp, `fields.playerId` |

- Số VĐV tối đa lấy từ thể thức (bảng thể thức ở [Migration W7](./architecture-data-and-media.md#migration-w7-2026-12-03)). Số tối thiểu chỉ là gợi ý trên màn admin, API không chặn.
- Slug đội: `slugifyVietnamese(name)`, chỉ `[a-z0-9-]`, duy nhất toàn hệ thống, thêm `-2`, `-3` khi trùng; tên không có chữ hoặc số thì dùng `team`. Hai lần tạo đồng thời trùng slug ở hai nội dung khác nhau thì transaction chạy lại (tối đa 3 lần).
- Rút đội rồi xác nhận lại (`PATCH /admin/entries/:id {status: CONFIRMED}`): không kiểm số người; kiểm thành viên không nằm ở đội khác của nội dung, rồi kiểm sức chứa.
- Rút, thay entry trong nhánh và bỏ thành viên xóa đội hình của các trận chưa có trận con nào bắt đầu, và tăng `version` của các trận đó. Thay entry chỉ dọn các trận nó viết lại; trận đã bắt đầu thì từ chối bằng `POSITION_ALREADY_PLAYED`.
- `EntryView` có `team` (`TeamView`: slug, tên, CLB, đội trưởng, thành viên với `isCaptain`, `hasPlayed`); `players` của entry đội là danh sách thành viên. Xuất Excel ghi tên đội, CLB và thành viên. Tìm VĐV trong giải và điểm danh tính cả thành viên đội.
- Gộp VĐV: thành viên và đội trưởng chuyển sang hồ sơ đích; đội có cả hai chỉ giữ một dòng. Hai hồ sơ ở hai đội của cùng nội dung: `SAME_SUB_EVENT`. Hai hồ sơ cùng có tên trong đội hình một trận đồng đội: `SAME_TIE_LINEUP` ("Cả hai hồ sơ đều có trong đội hình một trận đồng đội"). Tên competitor của đội không đổi khi gộp.

### Màn admin (P33a)

- **Danh mục môn:** loại có thêm "Đồng đội". Bảng xếp hạng và quy tắc điểm chỉ nhận đơn và đôi.
- **Form nội dung:** với môn đồng đội có ô bắt buộc "Thể thức đồng đội" (bốn thể thức, sau "Thể thức trận"); "Thể thức trận" ghi "Áp dụng cho từng trận trong trận đồng đội."; ẩn bảng xếp hạng và vòng loại. Ghi chú nội dung hiện tóm tắt thể thức. Modal tạo hàng loạt chỉ nhận môn đồng đội riêng: chọn lẫn đơn hoặc đôi thì nút OK tắt và có dòng giải thích.
- **Tab đăng ký của nội dung đồng đội:** nút trên thanh công cụ là "Thêm đội". Panel thêm có "Tên đội", "CLB (không bắt buộc)" và nút "Thêm đội"; thêm xong thì mở ngay hộp thành viên của đội mới. Mỗi hàng là một đội, dòng phụ "{n} VĐV · Đội trưởng {tên}", không có cột điểm. Hàng nào cũng có nút "Thành viên".
- **Hộp "Thành viên · {tên đội}":** dòng "Cần {min}–{max} VĐV theo thể thức."; danh sách đánh số (tên, mã · năm sinh, thẻ "Đội trưởng"); "Đặt làm đội trưởng"; nút bỏ (tắt kèm tooltip khi VĐV đã thi đấu); ô tìm VĐV (lọc theo giới tính của môn, tạo VĐV mới được) với nút "Thêm vào đội"; khi đủ thì "Đã đủ {max} VĐV". Mỗi thao tác là một lần ghi riêng. Lỗi hiện dưới ô tìm; với ADMIN, lỗi không hợp lệ có "Vẫn thêm (cần lý do)". Danh sách cũ (404, 409 đã thi đấu, đội trưởng không còn là thành viên) được đồng bộ lại, và bảng phía sau được làm mới.
- **Đổi tên:** link "Đổi tên đội" trong hộp mở hai ô tên và CLB, "Lưu" tắt khi không đổi gì, lỗi hiện ngay dưới ô. Esc khi đang đổi tên chỉ hủy đổi tên (hộp vẫn mở); Esc lần hai đóng hộp. Hủy và Esc bị tắt khi lưu đang chạy (38b).
- **Bỏ đội trưởng (38b):** nút "Bỏ đội trưởng" trên dòng đội trưởng, ghi `playerId: null`. Sau thao tác đội trưởng, focus chuyển sang nút đối ứng của dòng đó; yêu cầu bị từ chối thì focus giữ ở nút đã bấm.
- **Chỉ đọc:** người không có `tournaments.update` (ví dụ `RESULTS_OPERATOR`, `CHIEF_REFEREE`) vẫn mở được hộp "Thành viên" để xem danh sách, nhưng không có đổi tên, đội trưởng, bỏ hay thêm.
- **Nhật ký thao tác:** nhãn "Sửa thông tin đội", "Thêm VĐV vào đội", "Bỏ VĐV khỏi đội", "Đổi đội trưởng", "Lưu thứ tự thi đấu", "Lưu tỷ số trận con", "Chốt trận con"; thực thể "Đội".
- **Drawer trận đồng đội trong màn nhập tỷ số (P33b):** `TieDrawerBody` (trận có `tie`) gồm thứ tự thi đấu, bảng trận con và panel của một trận con. Hành vi chi tiết ở [Drawer trận đồng đội](./match-results.md#drawer-trận-đồng-đội-admin-p33b). Card bảng đồng đội có cột "Trận con"; phiếu in có bảng trận con.

Đã làm ở W8 (phase 38b, 38d): tiêu đề cột "Số VĐV/cặp/đội" khi giải có nội dung đồng đội, bỏ đội trưởng, Esc khi đang đổi tên. Dòng thành viên trên tab đăng ký công khai có switch `public.entries.showTeamRoster` (mặc định tắt, xem [public-site](./public-site.md#đội-và-trận-đồng-đội-w7-p34b)).
