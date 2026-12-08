# Deployment: biến môi trường, database và giới hạn

> Tách từ [Deployment Guide](./deployment-guide.md) ngày 2026-12-07 (nội dung giữ nguyên). Đây là tài liệu tham chiếu biến môi trường theo service, cấu hình pool database, bucket lưu trữ và giới hạn upload/import.

## Biến môi trường theo service

Quy tắc:
- Tên cố định. Giá trị lấy từ Dokploy (prod) hoặc `.env` (dev).
- Dokploy ghi biến của UI vào `.env` cạnh compose nhưng **không tự inject** vào container. Vì vậy compose liệt kê từng biến bằng `${VAR:?}` (bắt buộc) hoặc `${VAR:-default}` (tùy chọn).
- Không đưa giá trị kết nối vào code hay compose.
- Không bao giờ lấy giá trị từ dòng đã comment trong `.env`.

**Dùng chung (tất cả service):** `APP_ENV` (bắt buộc; `staging` hoặc `production` trong Dokploy), `TZ` (mặc định `UTC`), `LOG_LEVEL` (mặc định `info`). `NODE_ENV` cố định `production` trong compose.

| Biến | Service | Bắt buộc | Ghi chú |
|---|---|---|---|
| `DATABASE_URL` | api, worker | có | Role runtime. Trong `migrate` được gán từ `DATABASE_MIGRATE_URL` |
| `DATABASE_MIGRATE_URL` | migrate | có | Role migrate. Không có role riêng thì bằng `DATABASE_URL` |
| `MIGRATE_CONFIRM_TARGET` | migrate | có | Phải đúng `host:port/database` in ra. Khác nhau giữa staging và prod |
| `PLAYER_IDENTITY_ENC_KEYS` | api, worker | không (xem [khóa CCCD](#khóa-mã-hóa-cccd-v3-03a)) | `1:<base64 32 byte>[,2:…]`. Khóa mã hóa CCCD. Bản cao nhất mã hóa, mọi bản giải mã được |
| `PLAYER_IDENTITY_HMAC_KEY` | api, worker | không (xem [khóa CCCD](#khóa-mã-hóa-cccd-v3-03a)) | Base64 32 byte. Khóa HMAC kiểm trùng CCCD, khác khóa mã hóa |
| `VIDEO_EMBED_HOSTS` | api, client | không | Mặc định `youtube.com,m.youtube.com,youtu.be,facebook.com,fb.watch`. Host được nhúng video và link trực tiếp của trận. Client dùng để đặt `frame-src` của CSP; api dùng để nhận link trận. Gỡ host thì link đã lưu thành link mở ngoài, không nhúng |
| `REDIS_URL` | api, worker | có | Redis riêng cho BullMQ, `noeviction` |
| `QUEUE_PREFIX` | api, worker | có | Dạng `kamito-tt:<APP_ENV>` |
| `REDIS_EVICTION_CHECK_OVERRIDE` | api, worker | không | Mặc định trống. Chỉ đặt khi policy không đọc được và đã xác nhận thủ công |
| `STORAGE_DRIVER` | api, worker | không | `s3` (mặc định) hoặc `local` (dev). Xem [Upload ảnh](./architecture-data-and-media.md#upload-ảnh-phase-04) |
| `UPLOAD_LOCAL_DIR` | api, worker | không | Chỉ khi `STORAGE_DRIVER=local`. Mặc định `apps/api/uploads`, tính từ thư mục chứa `pnpm-workspace.yaml`. Không dùng trong compose |
| `S3_ENDPOINT` | api, worker | có khi `STORAGE_DRIVER=s3` | URL S3 API. Compose để trống mặc định; code báo lỗi lúc boot nếu thiếu |
| `S3_REGION` | api, worker | có khi `STORAGE_DRIVER=s3` | |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | api, worker | có khi `STORAGE_DRIVER=s3` | Service account chỉ có quyền trên bucket mục tiêu (và trên `S3_INCOMING_BUCKET` nếu khai). Trên `S3_INCOMING_BUCKET` cần cả `s3:ListBucket`: quét biên lai mồ côi dùng nó, thiếu thì worker ghi cảnh báo mỗi lần chạy |
| `S3_BUCKET` | api, worker | có khi `STORAGE_DRIVER=s3` | Bucket chứa ảnh đã xử lý (`public/`) |
| `S3_INCOMING_BUCKET` | api, worker | có trước sự kiện có lệ phí đầu tiên | Bucket **riêng tư**, khác `S3_BUCKET`, cho cả api và worker. Chứa `incoming/` và biên lai `private/payment-receipts/`. Trống: `incoming/` nằm chung `S3_BUCKET` và biên lai bị từ chối (fail closed). Xem [Bucket công khai](#bucket-công-khai) |
| `S3_IMPORTS_PRIVATE` | api, worker | không | Mặc định `false`. `true`: file import (`private/imports/`) nằm ở `S3_INCOMING_BUCKET` thay vì `S3_BUCKET`. Chỉ bật sau khi chạy [runbook chuyển file import](#chuyển-file-import-sang-bucket-riêng). Bật mà thiếu `S3_INCOMING_BUCKET` (hoặc trùng `S3_BUCKET`) thì api và worker không khởi động |
| `S3_FORCE_PATH_STYLE` | api, worker | không | Mặc định `true` |
| `S3_PRESIGN_ENDPOINT`, `S3_PUBLIC_BASE_URL` | api | không | Không dùng: thiết kế upload (b) đã chọn (2026-11-12). Còn trong compose và `.env.example`; gỡ ở lần dọn env |
| `AUTH_SECRET` | api | có | ≥ 32 ký tự, riêng từng môi trường |
| `REVALIDATE_SECRET` | api, client, worker | có | Khác `AUTH_SECRET`. Worker gửi trong header `x-revalidate-secret` khi gọi `/api/revalidate` của client |
| `SSR_INTERNAL_SECRET` | api, client | có | Client gửi trong header `x-internal-secret` khi đọc `/api/v1/public/*`. API kiểm bằng `SsrInternalGuard`. Phải khác các secret còn lại (api kiểm trong `env-schema.ts`) |
| `IP_HASH_SALT` | api | có | Hash IP của form liên hệ (phase 11) và khóa giới hạn tốc độ của tài khoản người xem |
| `PUBLIC_AUTH_SECRET` | api | có | ≥ 32 ký tự, khác bốn secret còn lại (api kiểm trong `env-schema.ts`). Ký cookie và token của tài khoản người xem. Thiếu hoặc trùng thì api không khởi động |
| `CLIENT_INTERNAL_URL` | api, worker | có | Origin nội bộ của client, ví dụ `http://client:3000`. Compose đặt mặc định này khi không khai biến; code không có mặc định. Path con được giữ: `http://host/app` gọi `http://host/app/api/revalidate` (worker, `revalidateUrl()`; sửa 2026-11-14). Api chỉ kiểm định dạng, chưa dùng |
| `REVALIDATE_TIMEOUT_MS` | worker | không | Mặc định 5000 (ms). Timeout mỗi lần gọi `/api/revalidate`. Compose truyền biến này (mặc định như code) |
| `REVALIDATE_WORKER_CONCURRENCY` | worker | không | Mặc định 2. Số job revalidate chạy song song. Compose truyền biến này |
| `SMTP_HOST`, `SMTP_PORT` | worker | có | Máy chủ và cổng SMTP. Dev: `127.0.0.1` và `1025` (Mailpit). Compose bắt buộc khai (`:?`) |
| `SMTP_SECURE` | worker | không | `true` = TLS ngầm (cổng 465). `false` (mặc định) = plain hoặc STARTTLS. Compose truyền biến này |
| `SMTP_USER`, `SMTP_PASSWORD` | worker | không | Đặt cả hai hoặc không đặt cả hai (worker kiểm khi boot). Mailpit dev không cần |
| `MAIL_FROM` | worker | có | Địa chỉ người gửi, ví dụ `Kamito <no-reply@<domain>>`. Domain phải có SPF, DKIM, DMARC trước khi phát hành |
| `PUBLIC_MAIL_WORKER_CONCURRENCY` | worker | không | Mặc định 2. Số thư chạy song song. Compose truyền biến này |
| `DEV_SMTP_PORT`, `DEV_MAILPIT_UI_PORT` | compose dev | không | Mặc định 1025 và 8025. Cổng Mailpit bind trên `127.0.0.1` |
| `MAILPIT_API_URL` | test | không | Chỉ dùng trong test (worker mail, Playwright). Mẫu `http://127.0.0.1:8025` |
| `PUBLIC_SITE_URL` | api, client, admin, worker | có | Client: `metadataBase` (canonical, hreflang, Open Graph), sitemap, robots. API: kiểm `Origin` và origin của Better Auth người xem. Worker: dựng link trong thư |
| `ADMIN_PUBLIC_URL` | api, admin | có | |
| `TRUST_PROXY_HOPS` | api | có (compose) | Mã mặc định trong code là `0`. Số proxy tin cậy trước api. Phải khớp đúng số hop thật, xem [auth-and-rbac.md](./auth-and-rbac.md#chống-dò-mật-khẩu) |
| `PAGINATION_MAX_PAGE_SIZE` | api | không | Mặc định 100. Trần cứng của `pageSize`. Page size mặc định sửa ở `/settings` |
| `QUERY_MAX_LENGTH` | api | không | Mặc định 100. Độ dài tối đa của tham số `q` |
| `API_PORT` | api | cố định | `3000` |
| `UPLOAD_MAX_IMAGE_BYTES` | api, worker, admin | có | Trần cứng của setting `media.maxImageMegabytes` (API từ chối giá trị cao hơn). Container admin ghi `client_max_body_size` của route tải ảnh từ biến này lúc start, và thoát nếu thiếu hoặc không phải số nguyên dương. Xem [Giới hạn upload ảnh](#giới-hạn-upload-ảnh) |
| `UPLOAD_ALLOWED_IMAGE_TYPES`, `MEDIA_IMAGE_VARIANT_WIDTHS` | api, worker | có | Danh sách loại ảnh (ví dụ `image/jpeg,image/png,image/webp`) và bề rộng biến thể WebP (ví dụ `320,640,1280`). Compose bắt buộc khai (`:?`). Giữ env theo [quyết định phase 04](./code-standards.md#settings-hay-env-hằng-số-giữ-trong-code-có-chủ-đích) |
| `MEDIA_PUBLIC_BASE_URL` | api | không | URL của prefix `public/` (ví dụ `https://<host>/<bucket>/public`). Trống (dev) thì API phục vụ `/api/v1/media/public/*` |
| `MEDIA_WORKER_CONCURRENCY` | worker | không | Mặc định 2. Số job ảnh chạy song song |
| `MEDIA_CLEANUP_INTERVAL_MINUTES` | worker | không | Mặc định 15. Chu kỳ job dọn intent hết hạn và ảnh kẹt |
| `IMPORT_WORKER_CONCURRENCY`, `IMPORT_CLEANUP_INTERVAL_MINUTES` | worker | không | Mặc định 1 và 60. Số job import song song; chu kỳ dọn file import quá hạn |
| `WORKER_MAX_OLD_SPACE_MB`, `WORKER_MEM_LIMIT` | compose | không | Mặc định 384 và 512m. Trần heap Node và giới hạn RAM container worker (import đọc cả file vào bộ nhớ) |
| `IMPORT_MAX_FILE_BYTES`, `IMPORT_MAX_UNZIPPED_BYTES`, `IMPORT_MAX_ROWS` | api, worker | có | Trần import (phase 05). Thời hạn giữ file (`import.retentionDays`) và hạn chờ tải file (`import.uploadTtlHours`) chỉnh ở `/settings` |
| `WORKER_HEALTH_PORT` | worker | cố định | `3010` |
| `API_INTERNAL_URL` | client | có | Code không có mặc định (`lib/server-env.ts`). Compose mặc định `http://api:3000` |
| `REDIS_URL`, `QUEUE_PREFIX` | client | có khi dùng cache/hạn mức chung | Redis response cache và Lua rate limit giữa replica. Compose đã truyền; giữ namespace tách môi trường. Redis lỗi đọc API trực tiếp, invalidation 503 để worker thử lại |
| `SSR_INTERNAL_SECRET` | client | có | Gửi trong header `x-internal-secret` khi đọc API công khai. Code không có mặc định |
| `PUBLIC_REVALIDATE_SECONDS`, `MATCHDAY_REVALIDATE_SECONDS` | client | có | TTL dự phòng của cache công khai (số nguyên dương). Client đọc theo request. Làm mới chính là revalidate theo tag. Compose bắt buộc khai (`:?`) |
| `REVALIDATE_ALLOWED_HOSTS` | client | có (compose mặc định `client:3000`) | Danh sách Host (`host:port`, cách nhau bằng dấu phẩy) được gọi `/api/revalidate`. Phải bằng `host:port` của `CLIENT_INTERNAL_URL` của worker. Sai thì mọi lần revalidate nhận 404 và job failed. Domain công khai không đưa vào danh sách |
| `API_FETCH_TIMEOUT_MS` | client | có (compose mặc định 5000) | Timeout khi client gọi API công khai, đơn vị ms, số nguyên dương. Giữ ở env vì cần trước request bootstrap API/settings và phải giới hạn chính request đó (quyết định rà 2026-11-15). Hết giờ thì trang báo lỗi và không cache |
| `API_BASE_PATH` | admin | không | Mặc định `/api/v1`. Ghi vào `/config.json` |

`MEDIA_INTENT_TTL_MINUTES` đã bỏ (2026-11-12): thời gian chờ tải ảnh là setting `media.intentTtlMinutes`, thời gian tối đa xử lý ảnh là `media.processingTimeoutMinutes`, số ngày kết thúc mặc định của giải là `event.defaultDurationDays`, đều sửa ở `/settings`.

### Khóa mã hóa CCCD (V3 03a)

Hai khóa nằm trong biến môi trường (hoặc secret store). Không lưu trong `AppSetting`, không ghi log, không đưa vào file trong repo.

**Trạng thái khi thiếu khóa:**

| Có | Hành vi |
|---|---|
| Cả hai khóa | Tính năng CCCD bật |
| Không có khóa nào | Tính năng tắt: xem và ghi CCCD trả 503 `IDENTITY_NOT_CONFIGURED`, import có ô CCCD thành ERROR. Xóa CCCD vẫn được. Các chức năng khác không đổi |
| Chỉ một trong hai | Máy chủ không khởi động, để không lưu một nửa cấu hình. Giá trị sai định dạng cũng không khởi động |

Lúc khởi động, máy chủ chỉ ghi dấu vân tay của khóa (8 ký tự hex đầu của SHA-256 khóa), không ghi giá trị.

**Tạo khóa** bằng bộ sinh số ngẫu nhiên an toàn (CSPRNG) của Node, mỗi lệnh cho một khóa 32 byte:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Đặt `PLAYER_IDENTITY_ENC_KEYS=1:<khóa>` và `PLAYER_IDENTITY_HMAC_KEY=<khóa khác>`. Nên dùng hai khóa khác nhau.

**Quy tắc vận hành:**

- **Trước khi lưu CCCD đầu tiên:** cất hai bản sao khóa mã hóa ở hai nơi ngoài máy chủ (ví dụ hai két hoặc hai trình quản lý mật khẩu khác nhau). Mất khóa mã hóa thì CCCD đã lưu không đọc được nữa.
- **Đổi khóa mã hóa:** thêm phiên bản mới (`2:<khóa>`). Bản cao nhất mã hóa, các bản cũ vẫn giải mã. Không xóa bản cũ khi còn CCCD mã hóa bằng bản đó. Chưa có công cụ tự động chuyển CCCD sang bản mới.
- **Không đổi khóa HMAC** nếu chưa tính lại `cccdHash` cho mọi VĐV. Đổi khóa làm kiểm trùng CCCD bỏ sót các trường hợp trùng. Chưa có công cụ tính lại.
- **Gộp VĐV** có CCCD cần đủ khóa: thiếu khóa thì gộp bị chặn với 409 `IDENTITY_KEYS_MISSING`.
- **Compose:** `docker-compose.yml` truyền hai biến cho service `api` và `worker` theo mẫu `${VAR:-}` (tùy chọn, commit `48365d9`), và `.env.example` có sẵn hai dòng trống. Để trống thì tính năng CCCD tắt. Đặt giá trị trong Dokploy rồi redeploy `api` và `worker`, vì container chỉ nhận biến khi khởi động.

### Kết nối database (API và worker)

Pool và timeout nằm trong `packages/shared/src/db-pool-env.ts`. Biến rỗng hoặc không khai thì dùng mặc định. Timeout phía Postgres bằng `0` nghĩa là tắt, và tham số đó không được gửi tới Postgres.

Compose đọc `API_DB_*` và `WORKER_DB_*` rồi truyền vào container với tên `DB_*`. Chạy ngoài compose (`pnpm dev`, CLI) thì đọc thẳng `DB_*`. Giới hạn: `POOL_MAX` từ 1 đến 100, `CONNECT_TIMEOUT_MS` tối thiểu 100, các timeout khác tối thiểu 0.

| Biến (compose) | Service | Mặc định | Ý nghĩa |
|---|---|---|---|
| `API_DB_POOL_MAX` | api | 10 | Số kết nối tối đa của một replica API |
| `API_DB_POOL_CONNECT_TIMEOUT_MS` | api | 2000 | Chờ lấy hoặc mở kết nối quá lâu thì trả 503 `DB_BUSY_RETRY` |
| `API_DB_POOL_IDLE_TIMEOUT_MS` | api | 10000 | Đóng kết nối rỗi sau thời gian này |
| `API_DB_LOCK_TIMEOUT_MS` | api | 10000 | Tham số khởi động `lock_timeout`. Chờ khóa quá lâu thì 409 `CONCURRENT_UPDATE_RETRY` |
| `API_DB_IDLE_IN_TX_TIMEOUT_MS` | api | 60000 | Tham số `idle_in_transaction_session_timeout`. Giao dịch treo quá lâu bị Postgres ngắt |
| `API_DB_STATEMENT_TIMEOUT_MS` | api | 15 000 (W3, P16) | Tham số `statement_timeout`. Truy vấn quá ngưỡng thành 503 `DB_BUSY_RETRY` kèm `Retry-After: 2`. `0` tắt hẳn. Worker mặc định vẫn là 0 |
| `WORKER_DB_POOL_MAX` | worker | 8 | Một client cho mọi job. Phải ≥ tổng concurrency của job dùng DB: media + import + ranking + publishing (2) + public-mail |
| `WORKER_DB_POOL_CONNECT_TIMEOUT_MS` | worker | 120000 | Worker không có người chờ trực tiếp nên để rộng |
| `WORKER_DB_POOL_IDLE_TIMEOUT_MS` | worker | 10000 | Như API |
| `WORKER_DB_LOCK_TIMEOUT_MS` | worker | 0 (tắt) | Job tự giới hạn transaction của nó |
| `WORKER_DB_IDLE_IN_TX_TIMEOUT_MS` | worker | 0 (tắt) | Như trên |
| `WORKER_DB_STATEMENT_TIMEOUT_MS` | worker | 0 (tắt) | Như trên |

Ràng buộc:
- **Ngân sách kết nối:** replica API × `API_DB_POOL_MAX` + `WORKER_DB_POOL_MAX` + kết nối của migrate phải nhỏ hơn `max_connections` của Postgres.
- **Sau PgBouncer:** các tham số khởi động (`lock_timeout`, `idle_in_transaction_session_timeout`, `statement_timeout`) bị PgBouncer từ chối ở mọi chế độ pool. Nếu `ignore_startup_parameters` liệt kê chúng, PgBouncer bỏ qua âm thầm và timeout không có hiệu lực. Làm theo [checklist](./deployment-guide.md#checklist-kết-nối-database).

### Theo dõi lỗi và cảnh báo job (tùy chọn)

Tắt mặc định. Không đặt DSN thì SDK không khởi động và không gửi gì. Nhà cung cấp (sentry.io hoặc GlitchTip tự host) và giá trị DSN là quyết định của chủ sở hữu; mã không đổi.

| Biến | Service | Ghi chú |
|---|---|---|
| `ERROR_TRACKING_DSN` | api, worker, client (server) | DSN phía server. Trống = tắt |
| `ERROR_TRACKING_BROWSER_DSN` | client (trình duyệt, và `connect-src` của CSP), admin | DSN công khai, không phải bí mật. Admin nhận qua `/config.json` khi container khởi động, đổi giá trị cần restart |
| `APP_ENV` | api, worker, client (bắt buộc trong compose); admin (tùy chọn) | Tên môi trường trong sự kiện: `development`, `test`, `staging`, `production` |
| `JOB_ALERT_WINDOW_MINUTES`, `JOB_ALERT_FAILED_THRESHOLD`, `JOB_ALERT_REVALIDATE_BACKLOG` | api | Mặc định 15, 10, 500. Xem [cảnh báo](./deployment-guide.md#theo-dõi-lỗi-và-cảnh-báo-job) |
| `WORKER_HEARTBEAT_STALE_SECONDS`, `WORKER_HEARTBEAT_INTERVAL_SECONDS`, `WORKER_SHUTDOWN_DEADLINE_MS` | api, worker | Mặc định 60, 10, 20000. Chi tiết và ràng buộc trong `.env.example` |

### Bucket công khai

Ảnh gốc vừa tải lên nằm ở prefix `incoming/` cho tới khi worker xử lý xong rồi xóa (vài giây; tối đa bằng `media.processingTimeoutMinutes` nếu worker gặp sự cố). Nếu **cả bucket** cho đọc công khai (policy public-read trên toàn bucket), file gốc chưa xử lý đọc được qua URL trong khoảng đó. Chọn một trong hai:

- Đặt `S3_INCOMING_BUCKET` trỏ tới một bucket riêng tư. Driver S3 tự chuyển mọi key `incoming/` sang bucket này (tạo, đọc, xóa); `public/` vẫn ở `S3_BUCKET`. Service account cần quyền trên cả hai bucket. Đây là cách nên dùng.
- Giữ một bucket, tắt quyền `ListBucket` ẩn danh và chấp nhận cửa sổ phơi bày ngắn nói trên (chỉ lộ nếu đoán được key chứa UUID ngẫu nhiên).

Biên lai thanh toán (`private/payment-receipts/`) luôn nằm ở `S3_INCOMING_BUCKET`, không ở bucket công khai:

- Bucket riêng tư, khác `S3_BUCKET`, và api và worker dùng cùng biến. Thiếu biến thì người đăng ký không tải được biên lai (503), còn worker ghi một cảnh báo mỗi lần dọn biên lai.
- Lifecycle rule (nếu bật) chỉ áp cho prefix `incoming/`. Không đặt rule cho `private/payment-receipts/`: ứng dụng tự xóa biên lai 30 ngày sau ngày kết thúc giải.
- Import Excel mặc định vẫn ở `private/imports/` trong `S3_BUCKET` (không phải ranh giới riêng tư). Để chuyển sang bucket riêng: [Chuyển file import sang bucket riêng](#chuyển-file-import-sang-bucket-riêng).
- Worker còn quét biên lai mồ côi mỗi lần chạy job dọn media: xem [registration-payments.md](./registration-payments.md#lưu-giữ-biên-lai).

### Tự đóng hồ sơ chờ quá hạn

Tắt mặc định. Việc làm: đóng (không xóa dòng) đăng ký miễn phí chưa ai duyệt của giải đã kết thúc quá số ngày đã chọn, và hồ sơ VĐV mới chưa duyệt quá số ngày kể từ lúc gửi; ngày sinh và giới tính bị xóa cùng lúc, không gửi email. Đăng ký có lệ phí (đã đóng tiền, đã gửi biên lai, hoặc biên lai đã được dọn) không bị đụng tới; những đăng ký này còn ở trạng thái chờ cho tới khi BTC duyệt hoặc hủy, và ngày sinh, giới tính của người đồng đội gõ tay vẫn được giữ cho tới lúc đó. Cách xử lý các đăng ký có lệ phí quá hạn là câu hỏi còn để ngỏ cho BTC quyết định. Job `pending-registration-retention` của worker public-mail chạy mỗi 6 giờ.

1. Trang Cài đặt, nhóm Tài khoản công khai: đặt **Số ngày giữ hồ sơ chờ** (30 đến 3650, mặc định 365 chỉ là giá trị tạm; BTC chọn).
2. Đặt **Tự đóng đăng ký và hồ sơ chờ quá hạn** thành **Chạy thử**. Sau tối đa 6 giờ, xem kết quả trong Bull Board hoặc log worker (`pending retention dry run`): tổng số đăng ký và hồ sơ đủ điều kiện (đếm toàn bộ, không chỉ một lô) và tối đa 50 mã mẫu. Chạy thử không sửa gì.
3. Hài lòng thì đặt **Bật**. Mỗi lần đóng tối đa 200 đăng ký và 200 hồ sơ; phần còn lại ở lần sau. Mỗi dòng được ghi nhật ký hệ thống (`registration.retentionClose`, `playerClaim.retentionClose`).
4. Dừng: đặt **Tắt** (có hiệu lực ngay, không cần triển khai lại).

Không hoàn tác được: dòng đã đóng không mở lại, ngày sinh và giới tính đã xóa không khôi phục. Đăng ký bị đóng hiện là "Đã hủy" không kèm lý do.

### Chuyển file import sang bucket riêng

Chỉ cần khi `STORAGE_DRIVER=s3`, `S3_BUCKET` cho đọc công khai và `S3_INCOMING_BUCKET` đã có. Khóa không đổi (`private/imports/<id>.xlsx`); bucket suy ra từ cấu hình, nên "con trỏ" là cờ `S3_IMPORTS_PRIVATE`, không có cột DB nào cần sửa.

Công cụ: `node scripts/move-private-imports.mjs` (cần build `packages/shared`, cùng biến `S3_*` với api, và `S3_IMPORTS_PRIVATE` đúng giá trị hiện hành của api). Mặc định chỉ liệt kê. `--apply` sao chép và kiểm kích thước và SHA-256. `--remove-source` (kèm `--apply`) xóa khóa cũ sau khi bản sao khớp và bucket đích từ chối đọc ẩn danh (chỉ 401 hoặc 403 được chấp nhận; 404 hoặc mã khác là dừng). Trước khi xóa, công cụ ghi một file canary qua bucket riêng và dừng nếu bucket chính đọc được nó (hai bên thực chất là một). `--rollback` đảo chiều. Công cụ **từ chối** `--remove-source` xuôi chiều khi `S3_IMPORTS_PRIVATE` chưa là `true`, và `--rollback --remove-source` khi nó chưa là `false`. Lỗi từng file được ghi và lệnh thoát mã 2; chạy lại là tiếp tục, vì trạng thái nằm ở hai bucket.

1. **Chuẩn bị (không ảnh hưởng người dùng).** Xác nhận `S3_INCOMING_BUCKET` riêng tư (không policy public-read) và service account có `s3:GetObject`, `PutObject`, `DeleteObject` và **`s3:ListBucket`** trên cả hai bucket. Kiểm tra bucket chính có bật **versioning** không: nếu có, xóa khóa chỉ thêm delete marker và các phiên bản cũ vẫn có thể đọc công khai, nên phải xóa phiên bản non-current (lifecycle hoặc xóa tay) sau bước 6. Kiểm tra CDN hoặc domain tùy chỉnh phía trước bucket: kiểm tra ẩn danh của công cụ không thấy được đường đó, hãy thử tay. Chạy dry-run và ghi lại số file: `node scripts/move-private-imports.mjs`
2. **Sao chép trước (vẫn chạy bình thường).** `node scripts/move-private-imports.mjs --apply`. Khóa cũ còn nguyên. Kiểm `failed: 0`.
3. **Drain.** Báo admin ngừng tải import. Chờ không còn job `AWAITING_UPLOAD`, `VALIDATING`, `COMMITTING` (trang Import, hoặc đếm trong bảng `ImportJob`).
4. **Sao chép lần nữa.** `--apply` (vẫn chưa xóa gì) để lấy các file mới tới sau bước 2.
5. **Bật cờ.** Đặt `S3_IMPORTS_PRIVATE=true` cho api và worker, khởi động lại **cả hai cùng lúc**. Cho tới lúc này api và worker còn đọc ở bucket chính nên mọi job (kể cả `VALIDATED`) vẫn dùng được; từ đây chúng đọc ở bucket riêng, nơi bản sao đã có đủ. Kiểm: tải một file import thử, xác thực, rồi xóa; khóa nằm trong `S3_INCOMING_BUCKET` và URL ẩn danh trả 403.
6. **Xóa bản cũ.** Với `S3_IMPORTS_PRIVATE=true` trong môi trường chạy công cụ: `--apply --remove-source`, rồi dry-run: phải báo `found: 0` ở bucket chính. Nếu không, chạy lại (file tới trong lúc khởi động lại). Xử lý versioning như ở bước 1.
7. **Rollback (đối xứng).** `--rollback --apply` (chép về bucket chính, chưa xóa gì), rồi đặt `S3_IMPORTS_PRIVATE=false` và khởi động lại api và worker, rồi `--rollback --apply --remove-source` (chạy với `S3_IMPORTS_PRIVATE=false`). Dừng trước bước 6 thì chỉ cần đặt lại cờ `false`; bản cũ còn nguyên.

Hạn chế: chưa thử với S3 thật (đã diễn tập trên storage local bằng `moveObjects`, xem `move-objects.test.ts`). Chạy trên staging trước. Không xóa bucket cũ hay đổi policy khi chưa xong bước 6. Khi bật cờ, `cleanupImportFiles` chỉ xóa ở bucket riêng: file còn sót ở bucket chính không bao giờ bị dọn, vì vậy bước 6 phải sạch.

### Giới hạn upload ảnh

| Lớp | Giá trị | Nơi áp dụng |
|---|---|---|
| Trần cứng | `UPLOAD_MAX_IMAGE_BYTES` | api, worker, `client_max_body_size` của nginx admin ở route `/api/v1/admin/media/<id>/content` |
| Tham số admin | `media.maxImageMegabytes` (mặc định 5 MB, khoảng 1–50) | Sửa ở `/settings`. Không vượt trần cứng |

- Đổi trần: đổi `UPLOAD_MAX_IMAGE_BYTES` cho cả api, worker và admin, rồi restart. Không cần build lại admin.
- Nginx admin giới hạn body JSON thường ở `2m`, lớn hơn `JSON_BODY_LIMIT` của api (khoảng 1,2 MB). Đừng hạ thấp mức này.

### Giới hạn import Excel

| Lớp | Giá trị (mặc định trong `.env.example`) | Nơi áp dụng |
|---|---|---|
| Trần env | `IMPORT_MAX_FILE_BYTES` (5242880), `IMPORT_MAX_UNZIPPED_BYTES` (52428800), `IMPORT_MAX_ROWS` (5000) | api và worker. Compose bắt buộc khai (`:?`). Đổi thì restart api và worker |
| Tham số admin | `import.maxFileMegabytes` (5 MB, 1–100), `import.maxRows` (5000, 1–100000) | Sửa ở `/settings`. Không vượt trần env |
| Bộ nhớ worker | `WORKER_MAX_OLD_SPACE_MB` (384), `WORKER_MEM_LIMIT` (512m) | compose, service `worker` |
| Nginx admin | `client_max_body_size 2m` cho cả server | `docker/admin-nginx.conf` |

`IMPORT_MAX_UNZIPPED_BYTES` chỉ có ở env (chốt an toàn chống zip bomb), không có trên `/settings`.

**Đã sửa 2026-11-12:** `docker/admin-nginx.conf` có `location` riêng cho `^/api/v1/admin/imports/[^/]+/file$`, `client_max_body_size` lấy từ `IMPORT_MAX_FILE_BYTES` (ghi ra `/tmp/admin-config/import-limit.conf` lúc container admin khởi động, `docker/admin-entrypoint.sh`). Container admin giờ bắt buộc có `IMPORT_MAX_FILE_BYTES` (đã thêm trong `docker-compose.yml`); test ở `apps/admin/test/admin-entrypoint.test.mjs`.
