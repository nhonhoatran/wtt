# Kiến trúc: vận động viên, đăng ký và import

> Bổ sung 2026-12-07 (V3, 03a–03c, đã gộp `main` `e7870f5`, 2026-12-08): [CCCD](#cccd-của-vđv-v3-03a) và [import hồ sơ VĐV](#nhập-hồ-sơ-vđv-kind-players-v3-03a), [điều kiện hội viên khi đăng ký](#điều-kiện-hội-viên-khi-đăng-ký-03c). Hội viên và phí QR: [membership-fees](./membership-fees.md).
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
| `ImportJob` | Một lượt import file Excel của một giải (`kind` ENTRIES) hoặc chỉ hồ sơ VĐV (`kind` PLAYERS, không có giải) | `fileSha256`, `status`, bộ đếm dòng, `attemptNo`, `overrideReason`, `fileDeletedAt`. `eventId` NULL chỉ với PLAYERS (CHECK `ImportJob_kind_event_check`) |
| `PlayerIdentity` | CCCD của VĐV, 1:1 với `Player` (V3, 03a). Bảng riêng để không lọt vào các truy vấn `include: player` | `cccdCiphertext` (AES-256-GCM), `cccdKeyVersion`, `cccdHash` (HMAC-SHA256, unique), `cccdLast4`. Xem [CCCD](#cccd-của-vđv-v3-03a) |
| `ImportRow` | Một dòng của lượt import | khóa `(importJobId, rowNo)`; `status` VALID/ERROR/NEEDS_CONFIRM/COMMITTED; `decisions` (JSON, chọn VĐV cho từng slot: `{"1": "<playerId>" \| "NEW"}`) |

### Module API

Tất cả route nằm dưới `/api/v1`. Quyền lấy từ ma trận `PERMISSION_MATRIX` (xem [auth-and-rbac.md](./auth-and-rbac.md#ma-trận-quyền)).

| Module (`apps/api/src/modules/`) | Route | Quyền |
|---|---|---|
| `players` | `GET /admin/players`, `GET /admin/players/lookup`, `GET /admin/players/:id`, `POST /admin/players`, `PATCH /admin/players/:id` | `players.list`, `read`, `create`, `update` |
| `players` (CCCD) | `PUT /admin/players/:id/identity` (body `{ cccd: string \| null }`), `POST /admin/players/:id/identity/reveal` | `players.update`; reveal cần `players.viewIdentity` và step-up |
| `players` (gộp) | `GET /admin/players/merge/preview`, `POST /admin/players/merge` | `players.manage`. POST thêm `@RequireStepUp()` |
| `pairs` | `GET /admin/pairs` (chỉ đọc; cặp được tạo khi đăng ký đôi) | `players.list` |
| `entries` | `GET /admin/events/:eventId/entry-counts`, `GET` và `POST /admin/sub-events/:id/entries`, `PATCH /admin/entries/:id`, `POST /admin/entries/bulk` | `tournaments.list`, `create`, `update` |
| `imports` | `GET /admin/imports/template?kind=ENTRIES\|PLAYERS`, `GET` và `POST /admin/imports` (body có `kind`, mặc định ENTRIES), `GET /admin/imports/:id`, `PUT /admin/imports/:id/file`, `POST /admin/imports/:id/uploaded`, `POST /admin/imports/:id/validate`, `POST /admin/imports/:id/commit`, `GET /admin/imports/:id/rows`, `PATCH /admin/imports/:id/rows/:rowNo` | `tournaments.*` |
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
| `MEMBERSHIP_REQUIRED` | VĐV chưa có hội viên PAID hoặc WAIVED của năm giải, khi bật `membership.requiredForEntry` (03c) | Không, kể cả ADMIN |

- Tuổi tính theo setting `category.ageCalculation`: `BIRTH_YEAR` là năm giải − năm sinh; `EVENT_START_DATE` là tuổi tròn tại ngày khai mạc, thiếu ngày sinh đầy đủ thì quay về cách năm sinh (`packages/shared/src/age-on-event.ts`).
- Lỗi hợp lệ trả **422 `ENTRY_INELIGIBLE`** với `issues` (xem [envelope lỗi](./code-standards.md#quy-ước-api)). Người có `ADMIN` gửi `overrideReason` thì bỏ qua các issue `overridable`. Người khác gửi lý do ghi đè trả 403 `OVERRIDE_FORBIDDEN`.
- Đã đăng ký rồi (VĐV hoặc cặp đã có entry CONFIRMED trong nội dung) trả 409 `ALREADY_ENTERED`. Hạt giống trùng trả 409 `SEED_TAKEN`, kèm `fields.seed`.

### Điều kiện hội viên khi đăng ký (03c)

Khi bật `membership.requiredForEntry`, mọi VĐV trong đăng ký (đơn, hai VĐV đôi, mọi thành viên đội) phải có hội viên `PAID` hoặc `WAIVED` của năm ngày khai mạc giải. Quy tắc, năm, và cách xử lý từng đường nhập: [membership-fees](./membership-fees.md#điều-kiện-hội-viên-khi-đăng-ký-03c).

- Một quy tắc chung trong `packages/shared` (`membershipIssues`), dùng cho API và worker, nên cùng một thông báo.
- Gate nằm trước kiểm tra ghi đè, nên `overrideReason` của ADMIN không bỏ qua được.
- Hàm chạy cả khi tạo lại entry đã rút (`CONFIRMED` lại), khi thêm đội viên, và trong worker cả lúc kiểm lẫn lúc nhập (trong transaction của lô).
- Import: dòng `UPDATE` của entry đã `CONFIRMED` không bị kiểm lại (cả lúc xem trước, lúc nhập, lúc chọn quyết định). Dòng mới và entry chưa xác nhận vẫn bị kiểm.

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

Cột đơn vị (V2 nhóm A, 02a): cột 16 `Mã đơn vị` là cột tùy chọn cuối file (`packages/shared/src/import-columns.ts`). Ô trống thì đăng ký lấy đơn vị mặc định của VĐV. Mã phải có trong danh mục và đang dùng; nếu không, dòng lỗi "Mã đơn vị … không có trong danh mục" hoặc "… đã ngừng sử dụng". File 15 cột, và file export cũ có "Trạng thái" ở cột 16, vẫn nhập được: cột đơn vị coi như trống.

### Nhập hồ sơ VĐV (kind PLAYERS, V3 03a)

Lượt `kind = PLAYERS` tạo và cập nhật hồ sơ VĐV không cần giải (`eventId` để trống). Dùng để nạp danh sách VĐV trước khi mở đăng ký. Các trạng thái và bước giống import đăng ký, trừ các điểm dưới.

- **Quyền:** tạo lượt, tải file, kiểm, nhập, chọn dòng và tải mẫu (`GET /admin/imports/template?kind=PLAYERS`) cần `players.create`; không có thì 403. Xem, danh sách và dòng cần `players.read`; không có thì 404 và danh sách rỗng. Mẫu không chứa dữ liệu cá nhân.
- **Cột** (`packages/shared/src/player-import-columns.ts`, sheet đầu tiên, đúng header): `Mã VĐV` (tùy chọn), `Họ tên`, `Giới tính`, `Ngày sinh` (dd/mm/yyyy hoặc ngày kiểu Excel; bắt buộc), `Số CCCD` (tùy chọn), `Mã đơn vị` (tùy chọn), `Điện thoại` (tùy chọn), `Email` (tùy chọn). Cột tùy chọn có thể vắng hẳn khỏi header.
- **CCCD trong dòng:** đúng 12 chữ số sau khi bỏ khoảng trắng, dấu chấm và gạch. CMND 9 số bị từ chối. Số bắt đầu bằng `000` hoặc toàn một chữ số bị từ chối. Ô trống thì không xử lý CCCD. Máy chủ chưa có khóa mã hóa thì ô có CCCD thành ERROR "Chưa cấu hình mã hóa CCCD trên máy chủ".
- **Khớp hồ sơ, theo thứ tự cho mỗi dòng:**

| Bước | Điều kiện | Kết quả |
|---|---|---|
| 1 | HMAC của CCCD trùng một hồ sơ (không giải mã) | Dùng hồ sơ đó. Họ tên phải khớp chuẩn hóa, nếu không thì ERROR "CCCD …1234 đã thuộc VĐV mã X" |
| 2 | Có mã VĐV | Khớp như import đăng ký (`matchPlayer`) |
| 3 | Không có mã | Khớp họ tên, giới tính và năm sinh: tạo mới, liên kết hoặc `NEEDS_CONFIRM` |

- Hồ sơ cùng họ tên nhưng đã có CCCD khác: nếu dòng có CCCD riêng, thì coi là người khác (tránh một lần nhập lại bị đưa thành `NEEDS_CONFIRM`).
- Một CCCD xuất hiện hai lần trong file: dòng sau là ERROR. Hồ sơ liên kết đang có CCCD khác: ERROR.
- **Hai dòng cùng tạo một người mới** (cùng họ tên, giới tính, năm sinh, không CCCD): dòng sau là ERROR "Trùng dòng N trong file". Quy tắc này cho cùng kết quả ở mọi cỡ lô, kể cả khi người dùng chọn `NEW` ở dòng `NEEDS_CONFIRM`.
- **Cập nhật hồ sơ đã khớp:** chỉ điền chỗ trống (ngày sinh, điện thoại, email, CCCD, đơn vị). Ngày sinh khác hồ sơ thì ERROR. Điện thoại và email khác thì giữ giá trị hệ thống, không báo lỗi.
- **Hồ sơ mới:** không công khai (`isPublicProfile = false`, `noindex`). Dòng lịch sử đơn vị (nếu có) bắt đầu từ hôm nay theo `event.defaultTimezone`.
- **Xem trước bằng nhập:** kiểm toàn file một lần. Khi nhập, hồ sơ do chính lượt này tạo ở lô trước bị loại khỏi danh sách khớp, nên kết quả không phụ thuộc ranh giới lô (200 dòng). Nhập đọc lại file, so SHA-256, kiểm lại từng dòng trong advisory lock `import-players`, và mỗi dòng có một SAVEPOINT. Trùng CCCD lúc ghi (do lượt khác) thành ERROR của dòng, không dừng cả lô.
- **Dữ liệu dòng (`ImportRow.data`):** chỉ giữ `cccdLast4` và `cccdHash`. Không có số đầy đủ, ngày sinh, SĐT hay email trong data. Thông báo của dòng không có chữ số CCCD. Khi lượt kết thúc `DONE` hoặc `FAILED`, hai trường CCCD bị xóa khỏi mọi dòng trong cùng transaction. Quét lưu giữ (`fileDeletedAt`) cũng xóa chúng. Xem [dữ liệu và media](./architecture-data-and-media.md#migration-v3-2026-12-07).
- **Log và thông báo lỗi** không ghi số CCCD hay giá trị khóa. Logger redact `*.cccd` và `*.cccdCiphertext`. Lúc khởi động chỉ ghi dấu vân tay của khóa.

### Giới hạn và bảo vệ file import

| Lớp | Cơ chế | Nơi thực hiện |
|---|---|---|
| Dung lượng | `import.maxFileMegabytes` (kẹp theo `IMPORT_MAX_FILE_BYTES`), kiểm ở lúc tạo lượt, lúc nhận body, và lúc validate | `imports.service.ts`, `import-upload-stream.ts`, `import-validate-processor.ts` |
| Định dạng | API so khớp `Content-Type`. Worker kiểm chữ ký zip (`PK\x03\x04`) trước khi đọc | `import-upload-stream.ts`, `xlsx-zip-guard.ts` |
| Zip bomb | `assertSafeXlsx` giải nén thử theo từng khối và đếm byte thật. Số entry phải khớp central directory. `worksheetsLast` cộng dồn kích thước khai báo của mọi entry trong central directory, nên entry chồng lấn không lọt qua. Trần chung: `IMPORT_MAX_UNZIPPED_BYTES` (chỉ env, không có trên `/settings`) | `xlsx-zip-guard.ts`, `xlsx-row-reader.ts` |
| Số dòng | `import.maxRows` (kẹp theo `IMPORT_MAX_ROWS`) | `xlsx-row-reader.ts` |
| Bộ nhớ | Sheet được đọc theo stream của exceljs từ file tạm trong thư mục tạm của hệ điều hành (`node:os` `tmpdir`, thư mục `kamito-import-*`), xóa trong `finally`. Các bước giải nén vẫn giữ dữ liệu trong bộ nhớ, nên RAM của worker được chặn bằng `WORKER_MAX_OLD_SPACE_MB` và `WORKER_MEM_LIMIT` | `xlsx-row-reader.ts`, [deployment-guide](./deployment-env-reference.md#giới-hạn-import-excel) |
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
   - Lịch sử đơn vị: dòng không chồng ngày được chuyển sang hồ sơ đích; dòng chồng ngày ở lại hồ sơ nguồn và kết quả gộp có cảnh báo.
   - Hồ sơ nguồn: `mergedIntoId`, `mergedAt`, `isActive = false`.
   - Ghi audit `player.merge` kèm lý do.
4. **Sau gộp.** Sửa hồ sơ đã gộp trả 409 `PLAYER_MERGED`. Đăng ký bằng mã đã gộp cũng trả `PLAYER_MERGED`. Phase 10 chuyển hướng HTTP GET/HEAD từ slug cũ/đã gộp bằng 301 tới URL `p-<UUID>` khi đích công khai; đích ẩn trả trang 404.

### Export

`GET /admin/exports/entries` stream file xlsx trực tiếp trong request (không qua queue). Cột giống file mẫu import (cột 16 là "Mã đơn vị"), cộng cột "Trạng thái" (Đã xác nhận / Đã rút) ở cột 17. File export trước V2, có "Trạng thái" ở cột 16, vẫn nhập lại được. Có thể sửa rồi import lại. Phân trang theo cursor, 1.000 dòng mỗi trang. Nguồn: `apps/api/src/modules/exports/entries-export.service.ts`.

### Quyền xem dữ liệu cá nhân

- SĐT, email và ngày sinh chỉ trả khi người xem có `players.update` (`canSeePlayerPii` trong `player-views.ts`). `RESULTS_OPERATOR` chỉ có `players.list` và `read`, nên không thấy các trường này.
- Năm sinh, CLB và mã VĐV vẫn hiện cho cả hai vai trò.
- Dữ liệu dòng import và file export không chứa ngày sinh, SĐT hay email.
- `GET /public/*` có từ phase 08. Phase 10 đọc `player.showAge` trong query hồ sơ; chỉ xuất tuổi khi bật, không xuất ngày/năm sinh. Xem [hồ sơ công khai](./architecture-competition-and-public.md#xếp-hạng-và-hồ-sơ-công-khai-phase-10).

### CCCD của VĐV (V3 03a)

Số định danh 12 số (CCCD) được lưu mã hóa, theo Nghị định 13/2023: mục đích hẹp, quyền tối thiểu, ghi nhật ký mỗi lần xem.

| Việc | Cơ chế |
|---|---|
| Lưu | AES-256-GCM, IV 12 byte ngẫu nhiên, AAD = `playerId` (ciphertext không dùng được cho hồ sơ khác). Lưu `iv \| tag \| ciphertext` và `cccdKeyVersion`. Khóa: `PLAYER_IDENTITY_ENC_KEYS` (xem [deployment-env-reference](./deployment-env-reference.md#khóa-mã-hóa-cccd-v3-03a)) |
| Trùng | HMAC-SHA256 của số đã chuẩn hóa, với khóa riêng `PLAYER_IDENTITY_HMAC_KEY`, lưu `cccdHash` (unique). Kiểm trùng không cần giải mã |
| Hiển thị | Chỉ `••••••••1234` (8 dấu chấm tròn và 4 số cuối). Danh sách và chi tiết chỉ có khối `identity` khi người xem có `canSeePlayerPii` |
| Xem đầy đủ | `POST /admin/players/:id/identity/reveal`: cần `players.viewIdentity` (chỉ ADMIN, qua quyền `'all'`) và step-up. Thiếu quyền 403, thiếu step-up 403 `STEP_UP_REQUIRED`. Trả `Cache-Control: private, no-store`. Giao diện hiện 30 giây rồi che lại |
| Ghi | `PUT /admin/players/:id/identity` với `players.update`. Số không hợp lệ 422 `CCCD_INVALID`; số đã thuộc hồ sơ khác 409 `IDENTITY_DUPLICATE` |
| Xóa | `PUT` với `cccd: null` luôn được phép, kể cả khi thiếu khóa, vì xóa dữ liệu cá nhân không được bị chặn |
| Khóa chưa cấu hình | Ghi và xem trả 503 `IDENTITY_NOT_CONFIGURED`. Nhập CCCD trong import thành ERROR. Các chức năng khác không đổi |
| Gộp | Hai hồ sơ cùng có CCCD: 409 `MERGE_CONFLICT`, `issues[0].code = IDENTITY_CONFLICT`. Chỉ nguồn có CCCD thì chuyển sang đích (giải mã bằng AAD nguồn, mã hóa lại bằng AAD đích). Thiếu khóa để chuyển: 409 `IDENTITY_KEYS_MISSING` |
| Nhật ký | `player.identity.set` ghi `identity: 'set' \| 'cleared'`, không ghi số. `player.identity.reveal` không ghi giá trị. Xem [auth-and-rbac](./auth-and-rbac.md#quyền-hồ-sơ-vđv-cccd-hội-viên-và-import-hồ-sơ-v3) |
| Không bao giờ có trong | API công khai, file export, log, thông báo lỗi, `ImportRow.data`, payload danh sách admin (ngoài khối `identity` đã che) |

- Bảng `PlayerIdentity` là bảng riêng, không `include` từ hồ sơ. Chỉ dịch vụ CCCD, bộ ghi import và mô-đun mã hóa đọc `cccdCiphertext`. Danh sách và chi tiết hồ sơ chỉ đọc `cccdLast4`.
- Khóa HMAC không được đổi nếu chưa tính lại toàn bộ `cccdHash`. Đổi khóa làm kiểm trùng bỏ sót. Chưa có công cụ xoay khóa (để sau).

## Đơn vị thi đấu (V2 nhóm A, 02a)

Đơn vị là Đoàn/tỉnh, ngành hoặc CLB do liên đoàn quản lý, lưu trong danh mục `Unit`. Đơn vị tách khỏi `Player.club` (chữ tự do): `club` vẫn nhập và hiển thị khi VĐV chưa có đơn vị. Đăng ký (`Entry.unitId`) và đội (`Team.unitId`) chốt đơn vị lúc đăng ký. Chưa có bước nào trong nhóm này bốc thăm theo đơn vị; việc đó thuộc phase 02b và 02c.

Nguồn: `apps/api/src/modules/units/` (`units.service.ts`, `player-unit-history.service.ts`, `entry-unit-default.ts`, `unit-stint-rules.ts`), `apps/api/src/modules/entries/entry-unit-fill.ts`, `packages/shared/src/unit-contract.ts`, `scripts/backfill-units-from-club.mjs`.

### Danh mục đơn vị

Admin: mục "Đơn vị (Đoàn/CLB)" trong danh mục, quyền `tournaments`.

| Trường | Ghi chú |
|---|---|
| `code` | Mã duy nhất. Trùng báo lỗi ở ô mã (422 `DUPLICATE`) |
| `name`, `nameEn` | Tên tiếng Việt và tên tiếng Anh (không bắt buộc). Bản tiếng Anh dùng `nameEn` khi có |
| `kind` | `PROVINCE` Tỉnh/Thành phố, `SECTOR` Ngành, `CLUB` Câu lạc bộ |
| `isActive` | Tắt thì không chọn được cho đăng ký mới (422 `UNIT_INACTIVE`) |

Xóa đơn vị đang được đăng ký, đội hoặc lịch sử VĐV dùng: 409 `IN_USE`.

### Lịch sử đơn vị của VĐV

Admin: mục "Đơn vị thi đấu" trong hồ sơ VĐV. Đọc cần `players.read`, ghi cần `players.update`. API `admin/players/:id/units`.

- Mỗi dòng: đơn vị, từ ngày, đến ngày (trống = đang thuộc), ghi chú (chỉ admin thấy). Đơn vị hiện tại là dòng chưa có đến ngày; DB chỉ cho một dòng như vậy mỗi VĐV.
- **Chuyển đơn vị** (`POST`): dòng đang mở đóng vào ngày trước ngày chuyển. Ngày chuyển phải sau dòng đang mở và không chồng các dòng đã đóng (422 `UNIT_STINT_OVERLAP`). Chuyển sang đơn vị đang thuộc: 422 ở `fields.unitId`.
- **Không ngày tương lai:** ngày bắt đầu và ngày kết thúc không sau hôm nay theo giờ Việt Nam (422 ở trường đó). Ngày kết thúc không trước ngày bắt đầu.
- **Sửa hoặc xóa** một dòng để sửa nhầm (`PATCH`, `DELETE`). Mọi thay đổi ghi audit `player.unit.*`.
- Hồ sơ đã gộp không sửa được (409 `PLAYER_MERGED`).
- Gộp VĐV: xem [Gộp VĐV](#gộp-vđv).

### Đơn vị của đăng ký

- **Mặc định khi tạo** (thủ công, duyệt đăng ký trực tuyến, import, đội):
  - Đơn: đơn vị hiện tại của VĐV.
  - Cặp: nếu cùng đơn vị, hoặc một bên có đơn vị, lấy đơn vị đó. Hai đơn vị khác nhau: để trống và có cảnh báo `ENTRY_UNIT_AMBIGUOUS` ("Cặp VĐV thuộc hai đơn vị khác nhau: hãy chọn đơn vị đăng ký cho cặp này").
  - Đội: `Team.unitId`.
  - Không từ chối đăng ký vì thiếu đơn vị. Import không hiện cảnh báo này: cặp khác đơn vị để trống, điền sau bằng nút bên dưới.
- **Sửa:** ô "Đơn vị" trong danh sách đăng ký (`PATCH`), hoặc trong form thêm đăng ký.
- **Điền đơn vị từ hồ sơ VĐV** (`POST admin/sub-events/:id/entries/fill-units`, quyền `tournaments.update`): điền cho đăng ký `CONFIRMED` chưa có đơn vị và có mặc định không mơ hồ. Đăng ký `WITHDRAWN` bị bỏ qua. Mỗi đăng ký được điền có một dòng audit `entry.update` (`bulk: fillUnits`), kèm dòng tổng `entry.fillUnits`.

### Backfill từ Player.club

Script `scripts/backfill-units-from-club.mjs`, các bước chạy và thứ tự ở [deployment-guide](./deployment-migration-runbooks.md#migration-v2-nhóm-a-2026-12-05).

- Không có `--apply`: chỉ chạy thử, in hoặc ghi (`--out`) CSV đề xuất: `key, proposedCode, proposedName, kind, players, variants`. Không ghi DB.
- `--apply file.csv --from-date YYYY-MM-DD`: tạo đơn vị theo mã và một dòng lịch sử mở cho mỗi VĐV chưa có lịch sử nào mà CLB khớp đơn vị. Không đổi tên đơn vị có sẵn. Một transaction, chạy lại không tạo thêm. Ghi audit `SYSTEM`.
- Ngày bắt đầu phải là ngày thật và không sau hôm nay (giờ Việt Nam).
- Ghi chỉ trên DB tên kết thúc `_test`; DB khác cần `--production`. Mọi DB không phải local `*_test` cần `--confirm-target host:port/database`.
- Đăng ký (`Entry.unitId`) không được backfill: dùng "Điền đơn vị" theo từng nội dung.

### Hiển thị công khai

- Hồ sơ công khai (chỉ VĐV bật hồ sơ công khai): dòng đơn vị dưới tên thay cho CLB khi VĐV có đơn vị. Mục "Lịch sử đơn vị" hiện `MM/YYYY – MM/YYYY` hoặc `MM/YYYY – nay`.
- Lịch sử chỉ có mã, tên và ngày. Không có ghi chú hay ID nội bộ.
- Nguồn: `apps/api/src/modules/public-players/public-player-profile.query.ts`, `apps/client/src/components/players/player-hero.tsx`, `apps/client/src/components/players/player-unit-history.tsx`.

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
| `TEAM_FULL` | 409 | Đội đã đủ số VĐV tối đa của nội dung (`teamRosterMax`) hoặc của thể thức |
| `TEAM_MEMBER_TAKEN` | 409 | VĐV đã ở đội khác của cùng nội dung (kể cả đội đã rút), hoặc đã ở đội này. Một đội mỗi VĐV mỗi nội dung |
| `TEAM_MEMBER_NOT_ELIGIBLE` | 422 | Giới tính hoặc tuổi không hợp với nội dung (kiểm như đăng ký đơn cho từng người). `issues` không có cờ `overridable`; ADMIN gửi lại kèm `overrideReason` (3–500 ký tự). Lý do chỉ nằm trong audit. Thiếu hội viên năm giải (03c, khi bật `membership.requiredForEntry`) cũng trả mã này, kể cả khi gửi `overrideReason` |
| `TEAM_MEMBER_HAS_PLAYED` | 409 | VĐV có tên trong đội hình của một trận đồng đội đã có trận con bắt đầu |
| `OVERRIDE_FORBIDDEN` | 403 | Người không phải ADMIN gửi `overrideReason` (như đăng ký thường) |
| `TEAM_MEMBER_NOT_FOUND` | 404 | VĐV không có trong đội (danh sách cũ) |
| `TEAM_FORMAT_REQUIRED` | 422 | Nội dung chưa chọn thể thức đồng đội |
| `VALIDATION_FAILED` | 422 | `playerId` sai hoặc VĐV đã gộp, `fields.playerId` |

- Số VĐV tối đa lấy từ thể thức (bảng thể thức ở [Migration W7](./architecture-data-and-media.md#migration-w7-2026-12-03)). Nội dung có `teamRosterMax` (02e, từ 2 đến 8) dùng mức đó thay cho thể thức; đặt mức thấp hơn số VĐV đang có bị từ chối (409 `TEAM_ROSTER_MAX_TOO_LOW`). Chi tiết: [bên A-B-C và sức chứa đội](./match-results.md#bên-a-b-c-và-sức-chứa-đội-v2-02e). Số tối thiểu chỉ là gợi ý trên màn admin, API không chặn.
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
