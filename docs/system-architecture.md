# System Architecture — Kamito

> Bổ sung 2026-12-07 (V4, 04a–04c-2, đã gộp `main` `e7870f5`, 2026-12-08): chấm điểm từng quả qua nhật ký `MatchPoint`, giờ dự kiến, link trực tiếp của trận. Mục [V4](#chấm-điểm-từng-quả-lịch-và-link-trực-tiếp-v4) và [CCCD (V3)](#cccd-của-vđv-v3).
> Cập nhật: 2026-11-28 (bổ sung tài khoản người xem, phase 09). Trước đó 2026-11-19 · Trạng thái: có mã nguồn CMS phase 11 và tiếng Anh/SEO/hardening phase 12 trong working tree; kiểm API và public Playwright trên PostgreSQL/Redis local thật đã đạt trong phạm vi báo cáo. Chưa deploy staging. Trạng thái từng phase: xem [roadmap](./development-roadmap.md).
> Nguồn đối chiếu: `apps/*/src`, `packages/*/src`, `packages/db/prisma`, `docker/*`, `docker-compose*.yml`.
> Chi tiết: [bốc thăm](./draws-and-groups.md), [tiêu chuẩn code](./code-standards.md), [triển khai](./deployment-guide.md), [đăng nhập và phân quyền](./auth-and-rbac.md).

## Contents
- [Tổng quan](#tổng-quan)
- [Thành phần](#thành-phần)
- [Luồng mạng (staging và production)](#luồng-mạng-staging-và-production)
- [Luồng khởi động](#luồng-khởi-động)
- [Health endpoints](#health-endpoints)
- [Quan sát lỗi và cảnh báo job (nhóm D, E)](#quan-sát-lỗi-và-cảnh-báo-job-nhóm-d-e)
- [Kết nối database và timeout (phase 03)](#kết-nối-database-và-timeout-phase-03)
- [Queue producer và request admin (phase 04, 06)](#queue-producer-và-request-admin-phase-04-06)
- [Ghi sau commit và CommittedWriteRunner (nhóm C)](#ghi-sau-commit-và-committedwriterunner-nhóm-c)
- [Dữ liệu](./architecture-data-and-media.md#dữ-liệu)
- [Upload ảnh (phase 04)](./architecture-data-and-media.md#upload-ảnh-phase-04)
- [Vận động viên và đăng ký (phase 05)](./architecture-players-and-imports.md#vận-động-viên-và-đăng-ký-phase-05)
- [Nội dung đồng đội (W7)](./architecture-players-and-imports.md#nội-dung-đồng-đội-w7): đội, thành viên, [trận con](./match-results.md#trận-đồng-đội-w7), [Migration W7](./architecture-data-and-media.md#migration-w7-2026-12-03)
- [Bốc thăm và vòng bảng (phase 06)](./architecture-competition-and-public.md#bốc-thăm-và-vòng-bảng-phase-06)
- [Nhập, lịch và revalidate (phase 07)](./architecture-competition-and-public.md#nhập-lịch-và-revalidate-phase-07)
- [Site công khai (phase 08)](./architecture-competition-and-public.md#site-công-khai-phase-08)
- [Xếp hạng và hồ sơ công khai (phase 10)](./architecture-competition-and-public.md#xếp-hạng-và-hồ-sơ-công-khai-phase-10)
- [CMS, SEO và hardening (phase 11–12)](#cms-seo-và-hardening-phase-1112)
- [Xác thực và phân quyền (phase 03)](#xác-thực-và-phân-quyền-phase-03)
- [Tài khoản người xem (public)](#tài-khoản-người-xem-public)
- [Dịch vụ dùng chung trong api](#dịch-vụ-dùng-chung-trong-api)
- [Packages dùng chung](#packages-dùng-chung)
- [Admin: menu và module](#admin-menu-và-module)
- [Chấm điểm từng quả, lịch và link trực tiếp (V4)](#chấm-điểm-từng-quả-lịch-và-link-trực-tiếp-v4)
- [CCCD của VĐV (V3)](#cccd-của-vđv-v3)
- [Chưa xây dựng](#chưa-xây-dựng)
- [Quyết định kiến trúc](#quyết-định-kiến-trúc)

## Tổng quan

Nền tảng giải bóng bàn Kamito: site công khai (tiếng Việt và tiếng Anh), trang quản trị giải đấu, API, và worker xử lý nền. Monorepo pnpm + Turborepo gồm 4 app và 5 package.

Đường đi chính:
- Người xem: trình duyệt → client (Next.js, SSR) → api (nội bộ).
- Quản trị: trình duyệt → admin (nginx phục vụ SPA, proxy vào api) → api. Đăng nhập bằng session cookie (Better Auth), phân quyền ở api.
- Ảnh: admin tải lên qua api → worker xử lý (WebP) → `public/` trên object storage hoặc thư mục local (dev).
- Nền: api và worker dùng chung PostgreSQL, Redis (`noeviction`, dành cho queue BullMQ và khóa đăng nhập), object storage (S3 API, hoặc driver `local` khi dev). api đưa job vào queue `media`, `import`, `revalidate` và `public-mail`, và chạy bull-board; worker chạy processor cho bốn queue này.
- Cache công khai: api đưa tag vào queue `revalidate` sau khi ghi xong; worker gọi `client` `/api/revalidate` để xóa cache theo tag. Trang công khai (phase 08) đọc dữ liệu từ api qua `/api/v1/public/*`, bằng secret nội bộ.

## Thành phần

| Thành phần | Công nghệ | Cổng | Mạng | Vai trò hiện tại |
|---|---|---|---|---|
| `apps/client` | Next.js 16.4.5, React 19.3.1 | 3000 trong container, 3001 khi dev | `internal`, `dokploy-network` | Site công khai `[locale]` (vi, en): trang chủ, danh sách/lịch giải, trang giải 6 tab, trận, nhánh, BXH, VĐV và CMS; SSR đọc API nội bộ. Route `/api/revalidate`, `/api/csp-report`, `/api/health`, `/sitemap.xml`, `/sitemap/[id]`, `robots.ts`, `proxy.ts`. Tài khoản người xem (Server Action, `lib/public-auth/`). Chi tiết: [public-site.md](./public-site.md) |
| `apps/admin` | Vite 8.3.5, React 19.3.1, antd 5.29.3, `@refinedev/core` 5.0.12 + `@refinedev/antd` 6.0.3, react-router 7.18.5, TipTap 3.33.1 | 8080 trong container (nginx-unprivileged), 5173 khi dev | `internal`, `dokploy-network` | Đăng nhập, người dùng, nhật ký, `/settings`, danh mục cấu hình, địa điểm và bàn, danh sách giải, hub giải, ô tải ảnh, ô soạn rich text, VĐV, cặp đôi, tab Danh sách đăng ký, wizard import, gộp VĐV, tab Bốc thăm (wizard sinh nhánh, bảng sơ đồ, vòng bảng, thao tác sau công bố), trang Nhập tỷ số `/results`, tab Lịch thi đấu (session, lưới xếp lịch, panel chưa xếp), in phiếu trận |
| `apps/api` | NestJS 12.3.2 trên Express 5.3.0, Better Auth 1.7.21, BullMQ 6.5.1, sharp 0.35.5, sanitize-html 2.18.1 | `API_PORT` (3000) | `internal` | Health, error filter, pagination, audit, auth và RBAC, users, settings, nhật ký (đọc), bull-board, danh mục CRUD, địa điểm và bàn, giải và nội dung thi đấu, media (intent, nội dung, complete, public), CLI `create-admin`, VĐV và gộp VĐV, cặp đôi (đọc), đăng ký, import và export Excel (phase 05), bốc thăm, nhánh, vòng bảng, trận, đọc (phase 06), nhập, chốt, sửa và mở lại tỷ số, session và xếp lịch, phiếu trận, xuất lịch và kết quả, revalidation (phase 07), API công khai `/public/*` (phase 08), `/public-auth/*` (9 route tài khoản người xem, phase 09) |
| `apps/worker` | Node, ioredis, BullMQ 6.5.1, sharp 0.35.5 | `WORKER_HEALTH_PORT` (3010) | `internal` | Kiểm Redis lúc boot, health HTTP, media worker: job `process-image` và job dọn định kỳ `cleanup-expired-intents`. Import worker (queue `import`): `validate-import`, `commit-import`, dọn file import định kỳ. Revalidate worker (queue `revalidate`): job `revalidate-tags`, gọi `client` `/api/revalidate`. Public-mail worker (queue `public-mail`): job `send-public-mail`, gửi thư tài khoản người xem qua SMTP |
| `migrate` (target của `api.Dockerfile`) | Prisma CLI | — (chạy một lần) | `internal` | Xác nhận target, `prisma migrate deploy` |
| PostgreSQL | 17.11 (dev) | 5433 (dev) | ngoài compose prod | Dữ liệu nghiệp vụ, `_prisma_migrations` |
| Redis | 8.2.11, `noeviction`, AOF (dev) | 6380 (dev) | ngoài compose prod | Queue BullMQ (`media`, `import`, `revalidate`, `public-mail`, `maintenance`), khóa đăng nhập, giới hạn tài khoản người xem, bull-board |
| Object storage | S3 API; dev dùng RustFS 1.0.4, hoặc driver `local` | 9010 API, 9011 console (dev) | ngoài compose prod | Ảnh: `incoming/` (riêng tư), `public/` (đã xử lý). Xem [Upload ảnh](./architecture-data-and-media.md#upload-ảnh-phase-04) |

Packages: `@kamito/db`, `@kamito/shared`, `@kamito/ui-tokens`, `@kamito/config`, `@kamito/competition-engine` (phase 06 và 07, hàm thuần; phase 07 thêm `validateMatchScore`, `validateProgressGames`, `computeReopenImpact`). Chi tiết ở [Packages dùng chung](#packages-dùng-chung).

## Luồng mạng (staging và production)

```
Browser ─TLS─> Traefik (Dokploy) ─> client (Next.js, domain công khai)
                                      └─ SSR fetch ──> api:3000   (internal; `/api/v1/public/*`, header x-internal-secret)
Browser ─TLS─> Traefik ─> admin (nginx: SPA tĩnh + proxy)
                            ├─ /api/v1/admin/*  ──> api:3000
                            ├─ /api/v1/auth/*   ──> api:3000
                            ├─ /api/v1/media/*  ──> api:3000   (ảnh public/, không cần đăng nhập)
                            └─ /api/*  khác     ──> 404
api ──> PostgreSQL / Redis / S3 (URL ngoài, qua env)
worker ──> PostgreSQL / Redis / S3
worker ──> client:3000/api/revalidate   (phase 08, kiểm Host và secret)
```

Quy tắc:
- **API không có domain công khai.** Chỉ `client` và `admin` có domain (gắn qua tab Domains của Dokploy, compose dùng `expose`, không `ports`).
- `api` chỉ nằm trên mạng `internal`. `client` và `admin` nằm trên cả `internal` và `dokploy-network`.
- Admin nginx (`docker/admin-nginx.conf`):

  | Đường dẫn trên domain admin | Kết quả |
  |---|---|
  | `/healthz` | 200 `{"status":"ok"}` (nginx tự trả) |
  | `/api/v1/admin/*`, `/api/v1/auth/*` | proxy tới api (`docker/admin-api-proxy.conf`) |
  | `/api/v1/admin/media/<id>/content` | proxy tới api, `client_max_body_size` lấy từ `UPLOAD_MAX_IMAGE_BYTES` |
  | `/api/v1/media/*` | proxy tới api (chỉ route `media/public`) |
  | `/api/*` khác (kể cả `/api/v1/public/*`, `/api/v1/health/*`) | 404 |
  | `/config.json` | file sinh lúc start (xem dưới) |
  | `/assets/*` | `Cache-Control` 1 năm, immutable |
  | `/*` | SPA fallback về `index.html`, `no-cache` |

  Body JSON của các route khác giới hạn `client_max_body_size 2m`, phải lớn hơn `JSON_BODY_LIMIT` của api (khoảng 1,2 MB, `apps/api/src/common/http/json-body-limit.ts`).

- **Resolve tên `api` lúc request:** `resolver 127.0.0.11` + biến `$api_upstream`. Nginx khởi động được khi api chưa sẵn sàng, và theo IP mới khi api tạo lại.
- **Rủi ro đã ghi nhận:** tên DNS `api` có thể đụng service khác trên `dokploy-network` dùng chung (review H3, `plans/reports/code-reviewer-261112-0907-phase-01-foundation-review.md`). Hoãn sang Spike D: alias riêng hoặc Isolated Deployment.

### Chuỗi proxy và IP thật

- Chuỗi tin cậy: Traefik → nginx (admin) hoặc Next (client) → api.
- nginx chuyển tiếp `X-Forwarded-For` nguyên vẹn, không nối thêm hop. API đặt `trust proxy` = `TRUST_PROXY_HOPS` (dev: `0`, `.env.example`; compose prod bắt buộc khai).
- Dev không có proxy: `TRUST_PROXY_HOPS=0` (`.env.example`). Compose prod bắt buộc khai biến này.
- Chưa kiểm: Traefik có ghi đè XFF do client gửi không, và có tin `forwardedHeaders` không. Kiểm ở Spike D.

### Admin: cấu hình lúc chạy

`docker/admin-entrypoint.sh` chạy khi container start. Ghi `/tmp/admin-config/config.json` từ **allowlist** ba khóa: `API_BASE_PATH`, `ADMIN_PUBLIC_URL`, `PUBLIC_SITE_URL`. Không khóa nào khác được ghi. `apps/admin/test/admin-entrypoint.test.mjs` kiểm việc này bằng biến chứa chuỗi `must-not-leak`.

Cùng lúc đó, entrypoint đọc `UPLOAD_MAX_IMAGE_BYTES` (bắt buộc, số nguyên dương; thiếu hoặc sai thì container thoát lỗi) và ghi `client_max_body_size` vào `/tmp/admin-config/upload-limit.conf`, nginx include file này ở route tải ảnh. Vì vậy đổi URL và trần upload không cần build lại admin image. File `/config.json` có `Cache-Control: no-store`.

## Luồng khởi động

**API** (`apps/api/src/main.ts`):
1. `loadApiEnv()` parse env bằng zod. Lỗi → in tên biến, thoát.
2. `createApiApp()` (`bootstrap-app.ts`): Nest + pino, `trust proxy`, prefix `api/v1`, `HttpExceptionFilter`, shutdown hooks, `useBodyParser('json', { limit: JSON_BODY_LIMIT })`. Trước `app.init()` gắn trên Express: handler raw của Better Auth (`/api/v1/auth/sign-in/email`, `/sign-out`) và bull-board (`/api/v1/admin/queues`). Các guard toàn cục (session, mật khẩu tạm, quyền, step-up) đăng ký trong `AuthModule`. Chi tiết xem [auth-and-rbac.md](./auth-and-rbac.md#chuỗi-guard).
3. `RedisEvictionPolicyCheck` kiểm `maxmemory-policy` lúc bootstrap, cache kết quả cho `/health/ready`.
4. `findPendingMigrations(prisma)`: nếu còn migration đi kèm image chưa áp dụng → log và `exit(1)`.
5. `listen(API_PORT, '0.0.0.0')`.

**Worker** (`apps/worker/src/main.ts`):
1. `loadWorkerEnv()` parse env. Kiểm `QUEUE_PREFIX` đúng dạng `kamito-tt:<APP_ENV>`. Kiểm storage: `STORAGE_DRIVER=s3` thì bắt buộc đủ `S3_*`.
2. `checkRedisEvictionPolicy(env)`:
   - Không kết nối được Redis → `fatal` → thoát `1`. Policy khác `noeviction`: `production` → `fatal` → thoát `1`; môi trường khác → `degraded` (log lỗi, health báo `degraded`).
   - Không đọc được policy: nếu `REDIS_EVICTION_CHECK_OVERRIDE` có giá trị → `overridden` (log cảnh báo, vẫn chạy). Nếu không → như trên.
3. Mở health server trên `WORKER_HEALTH_PORT`. Tạo một Prisma client dùng chung cho mọi worker (`createPrismaClient`, pool `WORKER_DB_POOL_MAX`, xem [Kết nối database](#kết-nối-database-và-timeout-phase-03)). Gọi `startMediaWorker` (`media-worker.ts`) với client đó, rồi upsert job scheduler `media-intent-cleanup` (chu kỳ `MEDIA_CLEANUP_INTERVAL_MINUTES`), tạo `Worker` cho queue `media` với `concurrency` = `MEDIA_WORKER_CONCURRENCY`.
4. `startImportWorker` (queue `import`) và `startRevalidateWorker` (`revalidate-worker.ts`, queue `revalidate`, concurrency `REVALIDATE_WORKER_CONCURRENCY`), và `startPublicMailWorker` (`public-mail-worker.ts`, queue `public-mail`, concurrency `PUBLIC_MAIL_WORKER_CONCURRENCY`).
5. `SIGTERM` / `SIGINT`: đóng health server, đóng media, import và revalidate worker, dừng mọi worker, `$disconnect` một lần, `redis.quit()`, thoát `0`.

**Worker không kiểm migration lúc boot** (khác với api). Prisma client được mở khi media worker khởi động, nhưng `findPendingMigrations` không được gọi. Đây là khoảng trống đã ghi nhận ở phase 01; cần xem lại trước khi triển khai worker có thêm queue.

**Migrate** (`docker/migrate-entrypoint.sh`):
1. `node scripts/print-db-target.mjs --confirm`: in `host:port/database` (ẩn mật khẩu). Nếu `MIGRATE_CONFIRM_TARGET` không khớp đúng `host:port/database` → thoát `3`.
2. `prisma migrate status` (chỉ để xem; lỗi bị bỏ qua có chủ ý).
3. `prisma migrate deploy`.

`DATABASE_URL` thiếu → `print-db-target.mjs` thoát `2`.

**Admin:** entrypoint ghi `config.json` và `upload-limit.conf` → nginx chạy.

**Client:** Next standalone (`node apps/client/server.js`).

Thứ tự triển khai: `migrate` hoàn tất → api và worker khởi động (compose `depends_on: service_completed_successfully`). Nếu Dokploy không tôn trọng điều kiện này, api vẫn tự dừng khi thiếu migration.

## Health endpoints

| Service | Endpoint | Nội dung | Mã HTTP |
|---|---|---|---|
| api | `GET /api/v1/health/live` | `{"status":"ok"}`, không gọi dependency. Dùng cho healthcheck container | 200 |
| api | `GET /api/v1/health/jobs` | Cảnh báo cho uptime monitor trên mạng `internal`: `{"status":"ok"}` hoặc `{"status":"alert","reasons":[...]}`. Không có số đếm | 200 khi ok; 503 khi alert |
| api | `GET /api/v1/health/ready` | Kiểm 4 mục: `database`, `migrations`, `redis`, `storage`, và `worker` (chỉ báo `degraded`). Mỗi kiểm tra có timeout 3 giây | 200 khi `ready` hoặc `degraded`; 503 khi `not_ready` |
| worker | `GET /health` (cổng `WORKER_HEALTH_PORT`) | `{"status":"ok"}` hoặc `{"status":"degraded","detail":...}`; `down` khi Redis chưa sẵn sàng quá 30 giây. Kèm `redis`, `heartbeatAt`, `queues`, `revalidateWaiting` | 200 khi ok hoặc degraded; 503 khi down; path khác 404 |
| client | `GET /api/health` | `{"status":"ok"}` | 200 |
| admin | `GET /healthz` (nginx) | `{"status":"ok"}` | 200 |

Chi tiết `/health/ready`:
- `database`: `SELECT 1`.
- `migrations`: `down` nếu còn migration chờ (`pending: ...`).
- `redis`: `PING`, rồi xem verdict eviction. `fatal` → `down`; `degraded` → `degraded`.
- `storage`: `ping()` của driver đang chọn. S3: `HeadBucket` trên `S3_BUCKET`. Local: tạo thư mục gốc nếu thiếu.
- Tổng hợp: có `down` → `not_ready`; có `degraded` → `degraded`; còn lại `ready`.

Health không được ghi log (`autoLogging.ignore`). Admin và client không chuyển tiếp `/health/*` ra ngoài; nginx admin trả 404.

## Quan sát lỗi và cảnh báo job (nhóm D, E)

Ba đường tách nhau: lỗi gửi tới collector (chỉ khi có DSN), cảnh báo job đọc từ Redis cho monitor và dashboard, và sao lưu chạy tay ngoài container. Vận hành: [deployment-guide](./deployment-guide.md#theo-dõi-lỗi-và-cảnh-báo-job). Quy tắc khi sửa code: [code-standards](./code-standards.md#theo-dõi-lỗi-và-job-nhóm-d-e).

```
lỗi ≥ 500, lỗi job, lỗi trình duyệt ──scrubber allowlist──> collector (chỉ khi có DSN)
job lỗi + heartbeat worker ──> Redis ──> /api/v1/health/jobs (monitor)
                                      └─> /api/v1/admin/job-health (thẻ dashboard)
```

| Thành phần | Vai trò | Mã nguồn |
|---|---|---|
| Cấu hình SDK và heartbeat dùng chung | Options, scrubber, reporter không ném lỗi; khóa heartbeat | `packages/shared/src/error-tracking.ts`, `packages/shared/src/worker-heartbeat.ts` |
| api | Báo lỗi ≥ 500 kèm route template. Sáu mã hạ tầng (`QUEUES_UNAVAILABLE`, `QUEUE_UNAVAILABLE`, `DB_BUSY_RETRY`, `SERVICE_UNAVAILABLE`, `RECEIPT_UPLOAD_UNAVAILABLE`, `CLIENT_ABORTED`) tối đa một báo cáo mỗi phút, theo từng tiến trình (phase 40a). Cảnh báo job, cache 5 giây | `common/error-tracking/api-error-tracking.ts`, `common/filters/http-exception.filter.ts`, `common/filters/error-report-throttle.ts`, `modules/health/job-health.service.ts`, `health-jobs.controller.ts`, `admin-job-health.controller.ts` |
| worker | Báo lỗi job cuối cùng; heartbeat; `/health`; dừng song song có deadline | `apps/worker/src/worker-activity.ts`, `worker-heartbeat.ts`, `worker-health-server.ts`, `worker-shutdown.ts`, `worker-error-tracking.ts` |
| client | Hook server (`instrumentation.ts`); SDK trình duyệt tải động khi có DSN; `connect-src` của CSP thêm origin của DSN | `apps/client/src/instrumentation.ts`, `src/lib/error-tracking/`, `src/components/layout/error-tracking-init.tsx`, `src/lib/content-security-policy.ts` |
| admin | SDK trình duyệt (`onUncaughtError`, `onCaughtError`); DSN lấy từ `/config.json`; thẻ "Hàng đợi xử lý" | `apps/admin/src/error-tracking.ts`, `pages/dashboard/failed-jobs-card.tsx` |
| Sao lưu | `pnpm db:backup`, `pnpm db:restore`, chạy từ máy vận hành, không trong container | `scripts/db-backup.mjs`, `scripts/db-restore.mjs`, `scripts/db-dump-tools.mjs` |

Dừng worker: compose đặt `stop_grace_period: 30s`; deadline mặc định 20 giây cho job đang chạy. Deadline luôn thấp hơn grace ít nhất 10 giây, vì sau deadline còn flush, ngắt Prisma và Redis.

## Kết nối database và timeout (phase 03)

- **Một client mỗi tiến trình.** API dùng `PrismaService` (`apps/api/src/modules/prisma/prisma.service.ts`) với `application_name=kamito-api`. Worker dùng một client trong `main.ts` với `application_name=kamito-worker`. Cả hai dựng bằng `createPrismaClient` (`packages/db/src/prisma-client-factory.ts`) qua adapter `pg`.
- **Chờ có giới hạn.** API chờ mở hoặc lấy kết nối tối đa `API_DB_POOL_CONNECT_TIMEOUT_MS` (2 s). Giao dịch chờ theo `maxWait` mặc định của Prisma. Quá hạn thì trả 503 `DB_BUSY_RETRY` thay vì xếp hàng vô hạn.
- **Timeout phía Postgres** gửi như tham số khởi động: `lock_timeout`, `idle_in_transaction_session_timeout`, `statement_timeout`. Giá trị `0` thì không gửi.
- **Ngân sách.** Tổng kết nối = replica API × `API_DB_POOL_MAX` + `WORKER_DB_POOL_MAX` + migrate, phải dưới `max_connections`.
- **Ánh xạ lỗi** (503 `DB_BUSY_RETRY`, 409 `CONCURRENT_UPDATE_RETRY`, fallback 404/409): [code-standards](./code-standards.md#lỗi-database-phase-03).
- **Bảng biến và checklist trước deploy:** [deployment-guide](./deployment-env-reference.md#kết-nối-database-api-và-worker), [checklist](./deployment-guide.md#checklist-kết-nối-database).

## Queue producer và request admin (phase 04, 06)

- **Producer của api fail fast.** Mọi producer tạo bằng `createProducerQueue` (`apps/api/src/modules/queue/producer-queue.ts`): không offline queue, enqueue trần 2 giây. Redis tắt thì thao tác đã commit không treo. Mỗi nơi phản hồi khác nhau:

| Producer | Khi enqueue lỗi hoặc quá 2 giây | Chi tiết |
|---|---|---|
| Import (validate, commit) | 503 `QUEUE_UNAVAILABLE`, lượt về trạng thái trước | [architecture-players-and-imports](./architecture-players-and-imports.md#queue-import) |
| Xử lý ảnh | 503 `QUEUE_UNAVAILABLE`, ảnh về `AWAITING_UPLOAD` | [architecture-data-and-media](./architecture-data-and-media.md#upload-ảnh-phase-04) |
| Dựng lại xếp hạng | 200 kèm `RANKING_RECOMPUTE_DELAYED`; dirty mark giữ để quét lại | [architecture-competition-and-public](./architecture-competition-and-public.md#tính-lại-xếp-hạng-và-queue-phase-06) |
| Chụp kỳ xếp hạng | 503 `QUEUE_UNAVAILABLE` | [architecture-competition-and-public](./architecture-competition-and-public.md#tính-lại-xếp-hạng-và-queue-phase-06) |
| Revalidate | 200 kèm `PUBLIC_REFRESH_DELAYED` | [cache-revalidation](./cache-revalidation.md) |
| Thư tài khoản người xem | 202; dòng outbox bị xóa | [auth-and-rbac](./auth-and-rbac.md#tài-khoản-người-xem-public) |

- **Request admin.** Timeout theo loại request (đọc 30 giây, ghi 75 giây, trong trận 20 giây), header nền `x-kamito-background` để polling không gia hạn phiên, và modal đăng nhập lại khi hết phiên giữa lúc làm việc. Chi tiết: [code-standards](./code-standards.md#request-và-ghi-ở-admin-phase-04), [auth-and-rbac](./auth-and-rbac.md#admin-hết-phiên-giữa-lúc-làm-việc).
- **Giới hạn đã biết (W8):** worker-side producer chưa qua factory; polling admin còn lại chưa gắn header nền.

## Ghi sau commit và CommittedWriteRunner (nhóm C)

Ghi trận và CRUD danh mục dựng response trong transaction. Sau commit, tag revalidate và enqueue xếp hạng chạy trong hai guard độc lập, không ném lỗi, và trả `PUBLIC_REFRESH_DELAYED` hoặc `RANKING_RECOMPUTE_DELAYED` khi lỗi. Chi tiết và luồng: [architecture-competition-and-public](./architecture-competition-and-public.md#ghi-sau-commit-committedwriterunner-nhóm-c). Quy tắc khi viết route mới: [code-standards](./code-standards.md#ghi-sau-commit-và-committedwriterunner-nhóm-c).

## Dữ liệu

Đã chuyển sang [architecture-data-and-media.md](./architecture-data-and-media.md#dữ-liệu).

## Upload ảnh (phase 04)

Đã chuyển sang [architecture-data-and-media.md](./architecture-data-and-media.md#upload-ảnh-phase-04).

## Vận động viên và đăng ký (phase 05)

Đã chuyển sang [architecture-players-and-imports.md](./architecture-players-and-imports.md#vận-động-viên-và-đăng-ký-phase-05).

## Bốc thăm và vòng bảng (phase 06)

Đã chuyển sang [architecture-competition-and-public.md](./architecture-competition-and-public.md#bốc-thăm-và-vòng-bảng-phase-06).

## Nhập, lịch và revalidate (phase 07)

Đã chuyển sang [architecture-competition-and-public.md](./architecture-competition-and-public.md#nhập-lịch-và-revalidate-phase-07).

## Site công khai (phase 08)

Đã chuyển sang [architecture-competition-and-public.md](./architecture-competition-and-public.md#site-công-khai-phase-08).

## Xếp hạng và hồ sơ công khai (phase 10)

Đã chuyển sang [architecture-competition-and-public.md](./architecture-competition-and-public.md#xếp-hạng-và-hồ-sơ-công-khai-phase-10).

## Xác thực và phân quyền (phase 03)

Tóm tắt. Chi tiết, bảng mã lỗi, và API xem [auth-and-rbac.md](./auth-and-rbac.md).

```
Trình duyệt (admin SPA)
  │  POST /api/v1/auth/sign-in/email   ──> Better Auth raw handler (Express, trước Nest)
  │                                         ├─ IP rate limit (Redis)
  │                                         └─ khóa theo tài khoản (Redis, Lua)
  │  Cookie phiên
  ▼
Nest guard toàn cục (theo thứ tự)
  1. SessionGuard              phiên trong bảng Session; hết hạn tuyệt đối / idle
  2. MustChangePasswordGuard   mật khẩu tạm → chỉ /auth/me, /auth/change-password
  3. PermissionGuard           deny-by-default; @RequirePermission ↔ PERMISSION_MATRIX
  4. StepUpGuard               @RequireStepUp (mở lại tỷ số, gộp VĐV, điểm và chụp xếp hạng)
  ▼
Controller: /auth/*, /admin/users, /admin/audit-logs, /admin/settings,
            /admin/tiers, /admin/event-types, /admin/categories, /admin/disciplines,
            /admin/match-formats, /admin/group-scoring-rules, /admin/venues,
            /admin/events, /admin/media
            (@Public: /media/public/*; /public/* chỉ với SsrInternalGuard, xem Site công khai)
Express (ngoài guard Nest): /api/v1/admin/queues (bull-board, kiểm lại các bước trên)
```

Quy tắc chung:
- Ma trận quyền ở `@kamito/shared` dùng chung cho api và admin UI. Admin UI chỉ ẩn, api là nơi chặn.
- Resource phase 04: `tournaments` (danh mục, địa điểm, giải, nội dung thi đấu) và `media`. `RESULTS_OPERATOR` chỉ có `tournaments` ở mức `list`, `read`. `media` chỉ ADMIN.
- Vai trò W6: `UMPIRE` (trọng tài, chỉ ghi trận được phân) và `CHIEF_REFEREE` (tổng trọng tài, có mở lại không cưỡng chế và phân trọng tài), cùng resource `officials`. Chi tiết và ma trận: [auth-and-rbac, Trọng tài và tổng trọng tài (W6)](./auth-and-rbac.md#trọng-tài-và-tổng-trọng-tài-w6).
- Vai trò, `isActive`, `mustChangePassword` đọc từ DB mỗi request. Đổi quyền có hiệu lực ngay, và thu hồi phiên khi đổi vai trò hoặc khóa.
- Ngưỡng đăng nhập, khóa, phiên, mật khẩu, và các setting phase 04 nằm ở `/settings` (`AppSetting`). Env chỉ giữ secret (`AUTH_SECRET`), URL (`ADMIN_PUBLIC_URL` cho Origin), `TRUST_PROXY_HOPS`, và trần kỹ thuật (`UPLOAD_MAX_IMAGE_BYTES`).
- Ghi audit cho mọi thay đổi user, setting, mật khẩu, phiên, danh mục, giải, nội dung thi đấu, và ảnh.

## Tài khoản người xem (public)

Hệ xác thực thứ hai cho khách truy cập, tách khỏi admin (Better Auth riêng, bảng `Public*`, queue `public-mail`). Sơ đồ và chi tiết: [auth-and-rbac](./auth-and-rbac.md#tài-khoản-người-xem-public), [public-site](./public-site-account-viewer.md#tài-khoản-người-xem).

Liên kết VĐV, hồ sơ mới và đăng ký trực tuyến (phase 16): [online-registration](./online-registration.md).

## Dịch vụ dùng chung trong api

| Dịch vụ | File | Hành vi |
|---|---|---|
| Config | `common/config/env-schema.ts`, `app-config.module.ts` | Symbol `API_ENV`. Schema zod toàn cục, global module. Bao gồm `storageEnvShape` dùng chung với worker |
| Logger | `common/logger/logger.module.ts` | pino JSON. Request ID, redact theo danh sách trong `LOG_REDACT_PATHS`. Header SSR trong danh sách lấy từ `SSR_SECRET_HEADER` |
| Error filter | `common/filters/http-exception.filter.ts` | Mọi lỗi trả `{error:{code,message,fields?}}`. Lỗi không phải HttpException → 500 `INTERNAL_ERROR` |
| Lỗi tranh chấp | `common/filters/http-exception.filter.ts` | Prisma `P2034` và Postgres `40P01`, `40001` → 409 `CONCURRENT_UPDATE_RETRY` ("thử lại"). Không lộ chi tiết lỗi gốc |
| Pagination | `common/pagination/pagination-query.ts`, `pagination-limits.ts` | Whitelist sort/filter. `pageSize` mặc định lấy từ `list.defaultPageSize` (`/settings`), trần từ env `PAGINATION_MAX_PAGE_SIZE`. `page` tối đa 10 000. Xem [code-standards.md](./code-standards.md#quy-ước-api) |
| Danh mục CRUD | `common/crud/catalog-crud.ts`, `prisma-list-query.ts`, `delete-guard.ts`, `default-flag.ts`, `catalog-fields.ts`, `ready-media.ts` | Base class cho 7 danh mục. List một đường (`prismaListQuery`), delete có kiểm phụ thuộc (409 `IN_USE`), một mặc định duy nhất. Xem [code-standards.md](./code-standards.md#danh-mục-danh-sách-và-xóa-phase-04) |
| Sanitizer | `common/html/sanitize-rich-html.ts` | `sanitize-html` với allowlist. Dùng khi ghi `infoBody`/`infoBodyEn` của giải |
| Request context | `common/audit/request-context.ts` | Middleware trên mọi route. `AsyncLocalStorage` giữ `requestId`, `ip`, `userAgent`. `SessionGuard` điền `userId`, `sessionId` |
| AuditService | `common/audit/audit.service.ts` | `record(entry, tx?)`. Actor = `USER` nếu có userId, ngược lại `SYSTEM`. Ghi `before`/`after` sau khi mask |
| PII mask | `common/audit/mask-pii.ts` | Khớp chuỗi con trên khóa, không phân biệt hoa thường. Đệ quy, tối đa 20 cấp. Không sửa object gốc |
| Auth | `modules/auth/auth-instance.ts`, `auth-raw-handler.ts`, `session-resolver.service.ts`, `auth-guards.ts` | Better Auth 1.7.21 (không dùng plugin admin). Raw handler chỉ 2 route. Phiên đọc từ DB mỗi request |
| Login throttling | `modules/auth/login-ip-rate-limiter.service.ts`, `account-lockout.service.ts` | Redis, key có `QUEUE_PREFIX`, email băm. Fail-open khi Redis lỗi |
| Access control | `modules/access-control/` | `@Public`, `@RequireSession`, `@RequirePermission`, `PermissionGuard` |
| SSR guard | `common/guards/ssr-internal.guard.ts` | `SsrInternalGuard`: so SHA-256 của header `x-internal-secret` với `SSR_INTERNAL_SECRET` bằng `timingSafeEqual`. Thiếu hoặc sai → 403 `SSR_ONLY` |
| Public scope | `modules/public-scope/public-scope.ts` | Điều kiện công khai duy nhất: event `PUBLISHED` và không hủy, draw `PUBLISHED`. Mọi truy vấn công khai dựng `where` từ đây |
| Origin check | `common/security/trusted-origin.ts` | `TrustedOriginMiddleware` cho ghi dưới `admin/*`, `auth/*`. Dùng lại trong bull-board |
| Users | `modules/users/` | CRUD user (không xóa), reset mật khẩu, thu hồi phiên, ràng buộc ADMIN cuối |
| Settings | `modules/settings/` | `AppSettingsService`: đọc DB mỗi lần, không giữ cache RAM riêng từng replica; sửa, reset, audit |
| Xếp hạng | `modules/ranking-lists/`, `ranking-rules/`, `ranking-points/`, `ranking-snapshots/`, `ranking-jobs/` | Bảng xếp hạng, quy tắc điểm (ma trận có phiên bản), sổ điểm, kỳ chốt (nháp rồi công bố), job dựng bản nháp (`GET /admin/ranking/jobs/:id`). Điểm thủ công và công bố kỳ chốt có `@RequireStepUp()`. API kiểm ngày theo `event.defaultTimezone`; `GET /admin/ranking/context` chia sẻ `{today, timeZone}` với admin |
| Audit log (đọc) | `modules/audit-logs/` | Chỉ GET. Lọc theo actor, entity, action (tiền tố), khoảng thời gian |
| Danh mục và địa điểm | `modules/tiers/`, `event-types/`, `categories/`, `disciplines/`, `match-formats/`, `group-scoring-rules/`, `venues/` | Mỗi module: controller + service kế thừa `CatalogCrudService`. Venue có thêm `admin/venues/:id/tables` (tạo nhanh nhiều bàn) |
| Giải và nội dung thi đấu | `modules/events/`, `modules/sub-events/` | Slug (`event-slug.ts`), publish/unpublish, cancel/uncancel, delete có chặn, lọc `lifecycle`/`year`/`eventTypeId`/`publishStatus`. Sub-event đơn và bulk (tối đa 50 mục mỗi lần) |
| Media (admin) | `modules/media/admin-media.controller.ts`, `media.service.ts`, `media-upload-stream.ts` | Intent, nhận nội dung, complete, GET, PATCH alt text, `config` (trần và loại ảnh) |
| Media (public) | `modules/media/media-public-files.controller.ts` | `GET /api/v1/media/public/*`, chỉ khi `MEDIA_PUBLIC_BASE_URL` trống (dev) |
| MediaQueue | `modules/media/media-queue.ts` | Producer cho queue `media` (BullMQ). `jobId = media-<id>`, 3 lần thử, backoff 5 giây |
| Storage | `modules/storage/object-storage.provider.ts`, `storage.module.ts`; `createObjectStorage` trong `@kamito/shared/object-storage` | Chọn driver theo `STORAGE_DRIVER`. Symbol `OBJECT_STORAGE` |
| Bull-board | `modules/queue/bull-board-mount.ts` | UI hàng đợi trên Express, guard theo phiên và quyền `queues`. Khi Redis không sẵn sàng, API `/api/*` trả 503 `QUEUES_UNAVAILABLE` sau tối đa 2 giây (`bull-board-readiness.ts`, phase 40a) |
| CLI | `cli/create-admin.ts` | Tạo hoặc khôi phục ADMIN đầu tiên, xác nhận DB target trước khi ghi |
| Prisma | `modules/prisma/prisma.service.ts` | `PrismaClient` + `@prisma/adapter-pg`. Đóng kết nối khi tắt |
| Redis | `modules/queue/redis-connection.provider.ts` | `enableOfflineQueue: false`: lệnh lỗi ngay khi Redis mất. Chờ ready tối đa 5 giây lúc boot. Dùng chung cho queue, bull-board, và khóa đăng nhập |
| Eviction check | `modules/queue/redis-eviction-policy-check.ts` | Kết nối riêng ngắn hạn (`redis-probe`) để đọc `CONFIG GET maxmemory-policy` |

Kiểm tra prefix queue: `isQueuePrefixValid` trong `@kamito/shared`. Dạng hợp lệ là `kamito-tt:<APP_ENV>` (có thể thêm đoạn sau). `APP_ENV` gồm `development`, `test`, `staging`, `production`.

## Packages dùng chung

| Package | Export chính | Ghi chú |
|---|---|---|
| `@kamito/db` | `PrismaClient` (generated), `MediaStatus`, `Prisma`, `buildPrismaClientOptions`, `createPrismaClient`, `findPendingMigrations`, `listBundledMigrations`, `bundledMigrationsDir`. Domain (phase 05, `src/domain/`): `allocatePlayerIdentity`, `nextPlayerCode`, `uniquePlayerSlug`, `findOrCreateCompetitor`, `refreshCompetitorNames`, `lockSubEvent`, `lockSubEventsInOrder`, `lockPlayersForShare`, `lockPlayersForUpdate`, `advisoryLock`, `playersAlreadyEntered`, `confirmedEntryCount`, `entriesInLockedDraw`, `subEventsWithLockedDraw`, `lockDraw`, `lockGroups`, `isStructureLocked`, `allocateMatchNumbers` (phase 06) | Build chạy `prisma generate` trước `tsc`. Seed `seed:config` import từ `dist/`, nên phải build trước. Domain dùng chung api và worker, nên luật khóa và định danh VĐV chỉ viết một chỗ |
| `@kamito/shared` | `parseEnv`, `appEnvSchema`, `requiredString`, `secretString`, `csvList`, `PaginatedResult`, `QueueName`, `isQueuePrefixValid`, `appSettingRegistry`, `authSettings`, `listSettings`, `tournamentSettings`, `isValidTimezone`, `APP_SETTING_GROUPS`, `DRAW_REASON_MIN_LENGTH`, `DRAW_REASON_MAX_LENGTH` (phase 06), `judgeEvictionPolicy`, `PERMISSION_MATRIX`, `can`, `permissionsFor`, `USER_ROLES`, `isUserRole`, `isHttpsUrl`, `httpsUrlSchema`, `optionalHttpsUrlSchema`, `todayInTimezone`, `isEventLifecycle`, `EVENT_LIFECYCLES`, `isValidSlug`, `slugifyVietnamese`. Phase 05: `normalizePersonName`, `stripDiacritics`, `ageOnEvent`, `checkEntryEligibility`, `ENTRY_IMPORT_COLUMNS`, `playerSettings`, `importSettings`, `importOperationalSettings`. Phase 07: `publicCacheTags`, `isValidCacheTag`, `REVALIDATE_TAGS_JOB`, `revalidateTagsJob`, `revalidateTagsJobs`, `REVALIDATE_ENQUEUE_TIMEOUT_MS`, `withTimeout`, `MATCH_REASON_MIN_LENGTH`, `MATCH_REASON_MAX_LENGTH`. Phase 08: `API_GLOBAL_PREFIX`, `PUBLIC_API_SEGMENT`, `SSR_SECRET_HEADER`, `REVALIDATE_SECRET_HEADER`, `REVALIDATE_MAX_TAGS` (`public-api.ts`), `PUBLIC_DRAW_KINDS` và kiểu `PublicBracket` (`public-bracket-contract.ts`). Phase 09: `RANKING_REASON_MIN_LENGTH`, `RANKING_REASON_MAX_LENGTH`, `RANKING_NOTE_MAX_LENGTH` (`ranking-limits.ts`), `rankingSettings` (`ranking-settings.ts`) | `redis-probe` là subpath riêng vì dùng ioredis. Ma trận quyền dùng cho cả api và admin |
| `@kamito/shared/media` | `MEDIA_PURPOSES`, `MEDIA_PROCESS_JOB`, `MEDIA_CLEANUP_JOB`, `MEDIA_FAILURE`, `incomingKeyFor`, `publicKeyFor`, `effectiveMaxImageBytes`, `parseVariantWidths`, `publicUrlFor`, `storageEnvShape`, `refineStorageEnv` | Hợp đồng media và cấu hình storage dùng chung cho api và worker |
| `@kamito/shared/object-storage` | `ObjectStorage`, `createObjectStorage`, `LocalObjectStorage`, `S3ObjectStorage`, `PayloadTooLargeError`, `assertSafeKey` | `assertSafeKey` chặn khóa có `..` hoặc ký tự lạ |
| `@kamito/competition-engine` | `previewDraw`, `generateKnockout`, `deriveMatches`, `seedPositions`, `generateQualifying`, `allocateGroups`, `generateRoundRobin`, `calculateGroupStandings`, `planGroupWithdrawal`, `placeGroupsInKnockout`, `fillQualifierSlots`, `fillGroupPlaces`, `createRng`, `DrawParamsError` (phase 06) | Hàm thuần, không I/O, không Prisma. Phụ thuộc duy nhất là `@kamito/shared`. RNG có hạt (cyrb128 + sfc32): cùng seed cho cùng kết quả |
| `@kamito/ranking-engine` | Hàm thuần cho xếp hạng: quy tắc theo ngày (`rule-for-date`), điểm theo thứ hạng (`points-for-entry`), dựng snapshot (`snapshot-builder`), xếp hạng (`competition-rank`), vòng đạt được (`stage-reached`) (phase 09) | Không I/O, không Prisma. Phụ thuộc duy nhất là `@kamito/shared`. Test đơn vị nằm cạnh source |
| `@kamito/ui-tokens` | `tokens`, `buildCssVariables`, `buildCssText` (root); `buildAntdTheme`, `antdTheme` (subpath `./antd-theme`) | `tokens.ts` là nguồn duy nhất. Build sinh `dist/tokens.css`. `brand-mark.ts` (V1): `brandIconSvg()`, `BRAND_WORDMARK`, nguồn của logo và icon VTTF |
| `@kamito/config` | `tsconfig.base.json`, `tsconfig.node.json`, `eslint.config.mjs`, `vitest-preset` | Preset Vitest: `src/**/*.test.ts`, `test/**/*.spec.ts` |

Token mặc định (màu đỏ logo `#EC1E24`, navy `#0F285D`, font Archivo) đang chờ brand guideline. Đổi màu = sửa một file. Màu theo hạng giải hoặc loại giải là dữ liệu động (cột `colorHex`), không phải token.

## Admin: menu và module

Menu lấy từ `apps/admin/src/layout/menu-groups.ts`. Một nhóm chỉ hiện khi vai trò có quyền `list` với ít nhất một mục.

| Nhóm | Mục | Đường dẫn | Resource |
|---|---|---|---|
| Giải đấu | Danh sách giải | `/events` | `tournaments` |
| Giải đấu | Địa điểm & bàn | `/venues` | `tournaments` |
| Giải đấu | Nhập tỷ số | `/results` | `matches` |
| Vận động viên | Danh sách VĐV, Cặp đôi, Lịch sử import | `/players`, `/pairs`, `/imports` | `players`, `players`, `tournaments` |
| Xếp hạng | Bảng xếp hạng, Quy tắc điểm, Sổ điểm, Kỳ chốt | `/ranking-lists`, `/ranking-rules`, `/ranking-points`, `/ranking-snapshots` | `rankings` |
| Nội dung, Nhà tài trợ | (trống, phase sau) | — | — |
| Cấu hình | Nhóm giải, Hạng giải, Nội dung chuẩn, Nhóm tuổi / trình độ, Thể thức trận, Luật vòng bảng | `/tiers`, `/event-types`, `/disciplines`, `/categories`, `/match-formats`, `/group-scoring-rules` | `tournaments` |
| Cấu hình | Cài đặt hệ thống | `/settings` | `settings` |
| Cấu hình | Hàng đợi xử lý | `/api/v1/admin/queues` (bull-board, ngoài SPA) | `queues` |
| Người dùng | Tài khoản nhân viên, Nhật ký thao tác | `/users`, `/audit-logs` | `users`, `audit-logs` |

Code phía admin (`apps/admin/src`):
- `components/`: `confirm-action-button` (xác nhận hành động nguy hiểm), `media-upload-field` và `media-upload-support` (ô tải ảnh có trạng thái), `rich-text-field` (TipTap), `slug-input` (gợi ý slug trùng).
- `components/` thêm: `sortable-list-field` (danh sách sắp thứ tự bằng kéo thả, có bàn phím; dùng cho tiêu chí xếp hạng và bàn của session), `use-debounced-value` (hook debounce cho ô tìm kiếm), `auth-gate` (chỉ 401 mới đăng xuất, lỗi khác hiện nút thử lại; xem [auth-and-rbac](./auth-and-rbac.md#admin-khi-authme-lỗi)).
- `resources/catalog-common/` và `resources/catalog-routes.tsx`: khung chung cho 7 danh mục (bảng, form, hành động dòng, màu hex). `useCatalogAccess(permission)` (mặc định `tournaments`), `CatalogCreatePage` và `CatalogEditPage` nhận `onSaved`.
- `resources/events/`, `resources/venues/`: danh sách và form giải, địa điểm và bàn (modal tạo nhanh).
- `pages/event-hub/`: hub một giải với tab **Thông tin**, **Nội dung thi đấu**, **Danh sách** (đăng ký) và **Bốc thăm** (antd `Tabs`). Tab Bốc thăm có wizard sinh nhánh, bảng sơ đồ (`admin-bracket-view.tsx`), vòng bảng (`group-card.tsx`) và modal thao tác sau công bố có xem trước. Tab Danh sách có menu dọc chọn nội dung, bảng đăng ký, form thêm đơn/đôi, thao tác hàng loạt và nút "Import Excel". Modal tạo nội dung hàng loạt nằm trong tab Nội dung thi đấu. W3 (P17) thêm tab **Bàn** sau "Lịch thi đấu": mỗi bàn một thẻ trận đang đấu, trận kế tiếp và cảnh báo; là tab mặc định khi giải `ONGOING` và có `matches.list` ([scheduling](./scheduling.md#tab-bàn-của-hub-giải)). W3 (P21) thêm hành động **VĐV trong giải** mở drawer tra cứu VĐV và điểm danh ([players và đăng ký](./architecture-players-and-imports.md#console-vđv-trong-giải-và-điểm-danh-w3-p21)).
- Tab **Lịch thi đấu** (`schedule-tab.tsx`, `session-form-modal.tsx`, `session-grid*.tsx`, `unscheduled-panel.tsx`, `use-schedule-board.ts`): session, lưới xếp lịch (hai cú bấm hoặc kéo thả bằng `@dnd-kit`), panel trận chưa xếp. `match-sheets-print-page.tsx`: in phiếu trận tại `/events/:id/print/match-sheets`, CSS riêng (`match-sheets-print.module.css`). Chi tiết: [scheduling](./scheduling.md#màn-hình-admin). `pages/results/`: màn nhập tỷ số, xem [match-results](./match-results.md#màn-hình-nhập-tỷ-số).
- `resources/players/`, `resources/pairs/`, `resources/imports/`: danh sách, sửa, tạo VĐV, modal gộp VĐV, danh sách và chi tiết lượt import.
- `components/import-wizard.tsx`, `import-preview-table.tsx`, `player-lookup-select.tsx`: wizard import (tải mẫu, tải file, kiểm tra và nhập), bảng xem trước, ô tìm VĐV dùng lại được.
- `pages/settings-field.tsx` và `pages/settings-editors/`: editor theo `editor.kind` của setting (`number`, `text`, `boolean`, `timezone`, `event`).
- `pages/ranking/`, `resources/ranking-lists/`: bốn màn Xếp hạng (bảng, quy tắc điểm dạng ma trận có phiên bản, sổ điểm, kỳ chốt). Route khai ở `pages/ranking/ranking-routes.tsx`, kiểm quyền theo resource `rankings`. Trong `pages/event-hub/` có `sub-event-ranking-field.tsx` (chọn bảng cho nội dung) và `draw-seed-suggestion-modal.tsx` (gợi ý hạt giống theo BXH). Chi tiết: [changelog 2026-11-16](./project-changelog-archive-2026-11-12-to-2026-11-20.md#2026-11-16--phase-09-màn-admin-xếp-hạng-chưa-commit).

## CMS, SEO và hardening (phase 11–12)

CMS có API admin/public cho tin, video, trang tĩnh, tài trợ và liên hệ; mutation ghi audit atomic rồi enqueue publishing/revalidation sau commit. Worker có job hẹn giờ, sweep và dọn liên hệ. Public SSR dùng whitelist, lọc/phân trang ở API; HTML được sanitize lúc ghi và lúc hiển thị. Nội dung tiếng Anh dùng fallback vi; phase 12 bổ sung category/duration/footer group và setting động `news.categoryLabelsEn` với kiểm own-property/kiểu chuỗi.
Sitemap chạy runtime qua `/sitemap.xml` và `/sitemap/[id]`, helpers ở `src/lib/sitemap.ts`/`sitemap-xml.ts`. Payload dùng public scope; bộ chia tuân thủ 50.000 URL và 50 MiB UTF-8 sau escape/wrapper, tự tạo index, không cắt URL. Root/chunk không thương lượng locale nhưng vẫn tính vào ngân sách search động trong proxy, kể cả request giả header prefetch. Có hai locale, canonical/hreflang, OG/Twitter và JSON-LD; quyết định consent 2026-11-27 tiếp tục loại hồ sơ VĐV khỏi sitemap/`Person`.

`/:locale/search` là SSR tìm giải và VĐV qua hai hàm public hiện có, chạy song song và giữ kết quả bên còn hoạt động nếu một bên lỗi. Form GET chỉ nhận `q` đã chuẩn hóa/giới hạn; bỏ trống không gọi danh sách. Kết quả tìm không cache, dùng hạn mức search hiện có và metadata `noindex`; không bổ sung API tìm tin hoặc full-text. Chi tiết: [public-site](./public-site.md#tìm-kiếm).

Helmet được đăng ký trước raw auth và bull-board. HTTP log chỉ giữ request id/method/route template/status; Better Auth và worker bỏ message/stack thô. `safeErrorSummary` chỉ xuất loại/mã được phép; Prisma mặc định không log (`log: []`). Client CSP vẫn report-only, chưa nonce, chưa nghiệm thu enforce; collector chỉ log origin/scheme marker/directive cho phép. Media public có CORP `cross-origin`, phần API còn lại giữ `same-origin`.

## Chấm điểm từng quả, lịch và link trực tiếp (V4)

Tổng quan kỹ thuật. Chi tiết API, lỗi và thao tác: [match-results](./match-results.md#chấm-điểm-từng-quả-v4-04c-1-và-04c-2), [scheduling](./scheduling.md#thời-lượng-bàn-trễ-và-buổi-nhanh-v4-04b), [public-site](./public-site.md#trực-tiếp-trên-trang-trận-v4-04a-04b-04c-2). Bảng và migration: [architecture-data-and-media](./architecture-data-and-media.md#migration-v4-2026-12-07).

```
Điện thoại trọng tài (/umpire/matches/:id)
  │  hàng đợi localStorage: clientKey, expectedSeq, gameNo, action; lô tối đa 50
  ▼
POST /api/v1/admin/matches/:id/points ── LivePointService (một transaction, khóa Draw → Group → Match)
  │  idempotent theo (matchId, clientKey); kiểm expectedSeq và gameNo; kiểm trọng tài được phân
  ├─ thêm dòng MatchPoint (seq + 1)
  └─ ván kết thúc ─▶ applyProgressGames (lõi save-progress) ─▶ Game, version + 1, audit, tag match.saveProgress
GET /api/v1/admin/matches/:id/live ─▶ AdminLiveState (games, current, lastSeq, recentKeys)

BĐH: save-progress, un-start, mở lại ─ khi giải là POINT ─▶ thêm dòng SET (clientKey "desk:…") ─▶ seq tăng
  └─ điện thoại gửi lần sau nhận 409 POINT_SEQ_CONFLICT và hiện số của BĐH

Trang công khai ─ poll 3 s ─▶ /api/live/[slug]/[matchNo] (client) ─▶ publicGet policy "live" (TTL 2 s, không tag)
  └─▶ GET /api/v1/public/events/:slug/matches/:matchNo/live
```

### Hợp đồng `recentKeys`

`AdminLiveState.recentKeys` là tối đa `LIVE_RECENT_KEYS_MAX` (200) `clientKey` mới nhất của dòng điện thoại ghi, theo `seq`, không gồm dòng BĐH. Có trong GET, trong phản hồi POST và trong `state` của mọi 409. Điện thoại dùng để bỏ qua tap đã được server nhận trước khi tải lại, nên không cộng hai lần. Server vẫn chống trùng trên toàn nhật ký theo `(matchId, clientKey)`. Điện thoại so `isOlder` (lastSeq, rồi version) trước khi nhận một trạng thái mới, để trạng thái cũ không ghi đè mới.

### Công tắc và cột

| Khóa | Nơi lưu | Mặc định | Đọc ở đâu |
|---|---|---|---|
| `liveScoringMode` | Cột `Event` (không phải `AppSetting`) | `GAME` | Service điểm, các hook của BĐH, route công khai (`mode`), form giải |
| `schedule.liveForecast` | `AppSetting`, nhóm `event`, định nghĩa trong `schedule-settings.ts` | tắt | Bộ tải dự kiến (mọi đường đọc) |
| `schedule.sessionPreset.morning` / `.afternoon` / `.evening` | `AppSetting` | `07:30` / `13:30` / `18:00` | Nút "Sáng / Chiều / Tối" |

Cột của trận và bàn (V4): `Match.streamUrl`, `Match.streamLabel` (link trực tiếp, nhúng hay mở ngoài do `VIDEO_EMBED_HOSTS` quyết định khi đọc), `Match.finishedAt` (kết thúc trận, nguồn cho dự kiến), `Match.estimatedMinutesOverride` (thời lượng riêng, 1–600), `EventSessionTable.delayMinutes` (bàn trễ, 0–240). Dự kiến không được lưu, chỉ tính khi đọc.

### Khóa và thứ tự

- Đổi `liveScoringMode` không được khi có trận LIVE không voided của giải (409 `LIVE_SCORING_MODE_LOCKED`). Mọi đường ghi điểm và hook BĐH đọc mode bằng `SELECT … FOR KEY SHARE` sau khi khóa trận. Đổi mode dùng `FOR UPDATE` và chạy cuối cùng trong PATCH giải. Lý do và cách tránh deadlock: [code-standards](./code-standards.md#chấm-điểm-từng-quả-và-khóa-v4).
- Điểm không tăng `Match.version` và không gửi tag. Trận bắt đầu hoặc ván kết thúc thì gửi tag, như save-progress.

### Ghi chú vận hành

- Trần poll của route `/api/live` (6000 mỗi phút mỗi IP) lưu trong bộ nhớ của từng instance client. N replica thì trần thực tế là N lần. Xem [matchday-runbook](./matchday-runbook.md#điểm-trực-tiếp-v4).
- Link trực tiếp dùng `VIDEO_EMBED_HOSTS`; trong CSP chỉ YouTube và Facebook được nhúng.

## CCCD của VĐV (V3)

`PlayerIdentity` là bảng riêng 1:1 với `Player`, để không lọt vào truy vấn `include: player`. CCCD được mã hóa AES-256-GCM với AAD là mã VĐV. Trùng được kiểm bằng HMAC-SHA256 của số đã chuẩn hóa. Hai khóa `PLAYER_IDENTITY_ENC_KEYS` và `PLAYER_IDENTITY_HMAC_KEY` là tùy chọn: thiếu thì tính năng tắt. Chi tiết: [CCCD của VĐV](./architecture-players-and-imports.md#cccd-của-vđv-v3-03a), khóa: [deployment-env-reference](./deployment-env-reference.md#khóa-mã-hóa-cccd-v3-03a).

## Chưa xây dựng

| Hạng mục | Phase | Trạng thái |
|---|---|---|
| Queue nghiệp vụ khác | Phase sau | `QueueName` có `maintenance` (chưa có job), `media`, `import`, `revalidate` và `public-mail` (đang dùng) |
| Nghiệm thu CMS và SEO trên staging | 11–12 | Code và targeted local test đã có; còn deploy, toàn bộ ma trận vận hành CMS, storage/CDN thật và cổng ra mắt ([public-site](./public-site.md)) |
| Gắn release cho lỗi gửi đi | W8 (tùy chọn) | Chưa có trường `release` trong options của SDK. Không ảnh hưởng cảnh báo job |
| `S3_PRESIGN_ENDPOINT`, `S3_PUBLIC_BASE_URL` | — | Không còn dùng (đã chọn thiết kế (b)). Vẫn nằm trong `env-schema.ts`, compose và `.env.example`. Gỡ ở lần dọn env |

## Quyết định kiến trúc

| # | Quyết định | Lý do (theo phase 01, phase 04 và code) |
|---|---|---|
| 1 | Monorepo pnpm + Turborepo | Chia sẻ schema, token, env validation giữa 4 app |
| 2 | NestJS 12 cho api | Module và DI; ESM-only nên toàn repo dùng ESM |
| 3 | Prisma 7 với driver adapter `@prisma/adapter-pg` | Prisma 7 bỏ Rust engine; adapter là cách kết nối chính |
| 4 | Migration là nguồn sự thật, cấm `db push` | Schema trên DB không lệch khỏi lịch sử git |
| 5 | Redis riêng cho BullMQ, bắt buộc `noeviction` | Eviction làm mất job; production từ chối chạy nếu không đúng |
| 6 | Job payload chỉ chứa id, processor nạp lại từ DB | Dữ liệu queue có thể cũ hoặc bị đụng khi Redis dùng chung. Job `process-image` chỉ mang `{ mediaId }` |
| 7 | Chỉ truy cập object storage qua S3 API (hoặc driver `local` cho dev) | MinIO community đã archive (theo phase 01, 2026-04-25). Đổi nhà cung cấp chỉ cần đổi env |
| 8 | Dev dùng RustFS 1.0.4 thay MinIO | Image MinIO không còn trên Docker Hub (ghi nhận 2026-11-12). API chỉ nói S3 nên prod có thể giữ MinIO |
| 9 | Vitest cho api, không Jest | SWC giữ được decorator metadata của Nest (`unplugin-swc`) |
| 10 | Admin đọc `/config.json` lúc chạy | Không cần build lại khi đổi URL |
| 11 | Cấu hình nghiệp vụ trong `AppSetting`, kỹ thuật trong env | Admin đổi được giá trị nghiệp vụ mà không deploy |
| 12 | Health tách live và ready | Container healthcheck không phụ thuộc DB; ready chỉ nội bộ |
| 13 | Better Auth không dùng plugin admin. Chỉ 2 route (`sign-in/email`, `sign-out`) đi qua handler raw, phần còn lại qua Nest | Allowlist chính xác, route mới mặc định bị chặn. Plugin admin không cần cho mô hình 2 vai trò |
| 14 | Phân quyền deny-by-default ở guard toàn cục; ma trận quyền một nguồn cho api và admin UI | Route quên khai báo quyền vẫn bị chặn. UI không phải lớp bảo vệ |
| 15 | Vai trò, `isActive`, `mustChangePassword` đọc từ DB mỗi request | Đổi quyền và khóa tài khoản có hiệu lực ngay, không chờ hết phiên |
| 16 | Tham số đăng nhập, phiên, mật khẩu, phân trang, và tham số phase 04 nằm ở `/settings` (`AppSetting`) | Theo luật dự án: đổi được trên giao diện, không cần redeploy. Env chỉ còn secret, URL, và trần an toàn |
| 17 | Admin dùng Refine + antd, phân quyền UI qua `accessControlProvider` cùng ma trận của api | Refine cho list, form, và router. Quyền vẫn do api quyết định |
| 18 | Upload ảnh qua API (thiết kế b), trần cứng byte, stream vào storage; không dùng URL ký | Một luồng cho mọi môi trường (dev không cần S3). Không lộ bucket cho trình duyệt. Kiểm định dạng ở worker, không tin Content-Type |
| 19 | Ảnh gốc ở `incoming/` không bao giờ được phục vụ; worker encode lại sang WebP `public/` | File gốc có thể chứa EXIF, payload lạ, hoặc ảnh quá lớn. Encode lại loại bỏ metadata và chặn ảnh giả định dạng |
| 20 | Rich text: sanitize ở server khi ghi và sẽ sanitize lại khi render. Allowlist thẻ và thuộc tính; link chỉ `https:` và `mailto:`; ảnh chỉ `https:` | TipTap xuất HTML, nên server không tin input. Sanitize hai lần giữ an toàn khi allowlist đổi |
| 21 | Lifecycle giải suy ra từ ngày và `isCancelled`, không lưu cột | Không lệch khi đổi ngày, múi giờ, hoặc hủy giải. Lọc theo múi giờ của từng giải |
| 22 | Danh mục ẩn bằng `isActive=false`, không xóa khi đang dùng (409 `IN_USE`) | Giữ lịch sử và FK `Restrict`. Admin vẫn thấy mục cũ trong dữ liệu đã có |
| 23 | Một mặc định duy nhất bằng partial unique index, cộng advisory lock trong transaction | Index là ràng buộc cuối cùng trong DB. Lock giúp báo lỗi rõ thay vì 500 khi đua nhau |
| 24 | Entry trỏ vào `Competitor`, không trỏ thẳng vào Player/Pair | Thêm đội (TEAM) sau này không đổi entry và trận đấu |
| 25 | Định danh VĐV, khớp và luật khóa nằm trong `@kamito/db` và `@kamito/shared`, api và worker cùng dùng | Hai nơi ghi (đăng ký tay và import) không lệch luật. Thứ tự khóa cố định: advisory, SubEvent, Player |
| 26 | Import là hai bước: validate ghi kết quả xem trước, commit đọc lại dữ liệu và khớp lại dưới khóa | Dữ liệu có thể đổi giữa hai bước. Xem trước không được coi là lệnh nhập. Hash file phải khớp khi commit |
| 27 | Quyền xem SĐT, email, ngày sinh theo `players.update` | Một nguồn quyền. `RESULTS_OPERATOR` không sửa được hồ sơ nên không thấy dữ liệu riêng tư |
| 28 | Bốc thăm và xếp nhánh là hàm thuần trong `@kamito/competition-engine`; api chỉ nạp dữ liệu và ghi | Test không cần DB. Cùng `randomSeed` cho cùng kết quả, nên tranh chấp tra lại được |
| 29 | Xem trước (`dryRun`) chạy đúng luồng thật rồi rollback | Không có hai bản logic có thể lệch nhau |
| 30 | `expectedVersion` cho nhánh và bảng, cộng khóa `SubEvent` → `Draw` → `Group` | Hai admin cùng sửa không ghi đè nhau. Dữ liệu đổi giữa lúc xem và lúc ghi bị phát hiện |
| 31 | Revalidate sau commit, ngoài transaction; lỗi enqueue không rollback thao tác | Transaction không chờ Redis. Cache công khai tái tạo được: một lần xóa thất bại không làm sai dữ liệu gốc, chỉ làm trang cũ lâu hơn. Job có `jobId` duy nhất vì BullMQ có thể bỏ job mới khi trùng id |
| 32 | Nội dung công khai không có hoặc chưa công bố trả 200 `{data: null}` | `publicGet` lưu null cùng dữ liệu trong Redis dùng chung để thay nội dung đã gỡ; trang Next kiểm `data` và trả 404 ra trình duyệt |
| 33 | Site công khai đọc API bằng secret nội bộ (`x-internal-secret`), không bằng phiên | API không có domain công khai nên secret là ranh giới thật. Host allowlist ở `/api/revalidate` là lớp phụ |
| 34 | Rate limit công khai ở `proxy.ts`, Redis atomic chung, ngưỡng ở `/settings` | Hai Next chia sẻ hạn mức theo IP; Redis lỗi dùng fallback cục bộ có trần, không bảo đảm tổng hạn mức toàn cụm. Header IP vẫn cần xác nhận Traefik thật |
| 35 | CSP `Content-Security-Policy-Report-Only` từ phase 08, enforce ở phase 12 | Đo vi phạm trước khi chặn. Báo cáo gửi về `/api/csp-report` có giới hạn kích thước và số lần ghi log |
| 36 | `sitemap` và `robots` sinh lúc chạy (`force-dynamic`) | Build Docker không gọi được API nên không sinh lúc build |
| 37 | Lịch: thứ tự khóa `SubEvent` → `Draw` → `Group` → `EventSession` → `Match`. `scheduleVersion` tách khỏi `Match.version`, nên sửa lịch không làm trượt khóa kết quả và ngược lại | Thứ tự chung ngăn vòng chờ giữa xếp lịch, đổi giờ session và nhập tỷ số. Chi tiết: [scheduling](./scheduling.md#khóa-và-đồng-thời) |
| 38 | Mở lại tỷ số khóa mọi nhánh của nội dung (QUALIFYING, GROUP, MAIN) trước khi khóa trận. Ảnh hưởng tính bằng hàm thuần `computeReopenImpact` dùng chung cho xem trước và thực thi | Mở lại có thể chạm suất ở nhánh khác. Xem trước và thực thi không lệch nhau. Chi tiết: [match-results](./match-results.md#mở-lại-trận) |
| 39 | Mọi route ghi `/admin` phải đăng ký trong `ROUTE_TAG_RULES`: gửi tag hoặc ghi lý do không gửi | Route mới quên tag là lỗi cache âm thầm. Test e2e buộc người viết route phải quyết định. Chi tiết: [cache-revalidation](./cache-revalidation.md#quy-tắc-phủ-route) |
| 40 | Tài khoản người xem là hệ Better Auth thứ hai: secret, cookie, bảng và đường vào HTTP tách khỏi admin. Token gửi thư chỉ nằm ở bảng outbox, queue chỉ mang id | Admin và người xem không lẫn phiên. Lỗi cấu hình hoặc Redis ở một bên không mở cửa bên kia. Token không lộ qua Redis, bull-board hay log |
| 41 | Ghi sau commit đi qua một runner: response dựng trong transaction, tail sau commit trong guard riêng không ném lỗi | Kết quả đã commit không thành 500 và không mất cache refresh. Hai tail lỗi độc lập, có cảnh báo riêng. Tail viết tay còn lại chuyển sang runner ở W8 |
| 42 | Xếp tự động áp dụng ở READ COMMITTED, khóa trước khi đọc snapshot, một lệnh UPDATE cho mọi gán | Thay đổi lúc chờ khóa được snapshot thấy, và fingerprint lệch thì STALE. Không dùng SERIALIZABLE, vì snapshot chụp trước khi khóa thì không thấy thay đổi đó |

Lưu ý về mục 7 và 8: nguồn gốc là phase 01 và ghi nhận của chủ repo. Chưa đối chiếu lại trong lần viết này.

## Liên quan

- [draws-and-groups.md](./draws-and-groups.md) và [match-results.md](./match-results.md): bốc thăm, vòng bảng, walkover, API nhập/chốt tỷ số và tag revalidate (phase 06–07).
- [public-site.md](./public-site.md): site công khai (phase 08 và 10): route, API public, xếp hạng/hồ sơ, cache, proxy, SEO, in ấn, CSP.
- [code-standards.md](./code-standards.md), [deployment-guide.md](./deployment-guide.md), [auth-and-rbac.md](./auth-and-rbac.md): quy ước code/migration, compose/triển khai/seed và đăng nhập/phân quyền.
- [project-changelog.md](./project-changelog.md) và [development-roadmap.md](./development-roadmap.md): lịch sử và trạng thái phase.
