# Code Standards — Kamito

> Cập nhật: 2026-12-05 (phase 38b: khóa đổi loại môn) · Phạm vi: phase 01, 03–12 và nhóm B của match-day hardening (phase 04–06: request admin, nhãn vòng, queue producer); W3 (P16) đổi 57014 thành 503 `DB_BUSY_RETRY`; cổng phát hành staging còn mở.
> Nguồn đối chiếu: `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `packages/*/package.json`, `apps/*/package.json`, `.editorconfig`, `.gitignore`, `apps/api/src/common/*`, `apps/worker/src/*`.
> Mô tả kiến trúc xem [system-architecture.md](./system-architecture.md); quy trình triển khai xem [deployment-guide.md](./deployment-guide.md).

## Contents
- [Toolchain đã ghim](#toolchain-đã-ghim)
- [Cấu trúc thư mục](#cấu-trúc-thư-mục)
- [Module và TypeScript](#module-và-typescript)
- [Đặt tên](#đặt-tên)
- [Kích thước file và comment](#kích-thước-file-và-comment)
- [Cấu hình và biến môi trường](#cấu-hình-và-biến-môi-trường)
- [Database và migration](#database-và-migration)
- [Quy ước API](#quy-ước-api)
- [Danh mục, danh sách và xóa (phase 04)](#danh-mục-danh-sách-và-xóa-phase-04)
- [URL và rich text (phase 04)](#url-và-rich-text-phase-04)
- [Lỗi database (phase 03)](#lỗi-database-phase-03)
- [Worker và queue](#worker-và-queue)
- [Nghiệp vụ VĐV và import (phase 05)](#nghiệp-vụ-vđv-và-import-phase-05)
- [Bốc thăm và vòng bảng (phase 06)](#bốc-thăm-và-vòng-bảng-phase-06)
- [Lịch và nhập tỷ số (phase 07)](#lịch-và-nhập-tỷ-số-phase-07)
- [Ghi sau commit và CommittedWriteRunner (nhóm C)](#ghi-sau-commit-và-committedwriterunner-nhóm-c)
- [Route ghi admin phải đăng ký tag](#route-ghi-admin-mới-phải-đăng-ký-tag)
- [Cảnh báo ghi (warnings) ở admin](#cảnh-báo-ghi-warnings)
- [Request và ghi ở admin (phase 04)](#request-và-ghi-ở-admin-phase-04)
- [Frontend](#frontend)
- [Xếp hạng và hồ sơ công khai (phase 10)](#xếp-hạng-và-hồ-sơ-công-khai-phase-10)
- [Song ngữ, SEO và log (phase 12)](#song-ngữ-seo-và-log-phase-12)
- [Theo dõi lỗi và job (nhóm D, E)](#theo-dõi-lỗi-và-job-nhóm-d-e)
- [Kiểm thử](#kiểm-thử)
- [Git và commit](#git-và-commit)
- [Thư viện mới](#thư-viện-mới)

## Toolchain đã ghim

| Thành phần | Phiên bản | Nơi khai báo |
|---|---|---|
| Node.js (dev) | 24.15.0 | `setup-node` trong `.github/workflows/ci.yml`; `engines.node >=24.0.0` |
| Node.js (image) | `node:24.22.3-alpine3.23` | `ARG NODE_IMAGE` trong `docker/*.Dockerfile` |
| pnpm | 11.3.0 | `packageManager` trong `package.json` |
| Turborepo | 2.11.10 | `devDependencies` root |
| TypeScript | 6.0.3 | root + mọi package |
| NestJS | 12.3.2 | `apps/api/package.json` |
| Helmet | 8.3.0 | `apps/api/package.json`; middleware trước raw auth và bull-board |
| Better Auth | 1.7.21 | `apps/api/package.json` (không dùng plugin admin) |
| BullMQ | 6.5.1 | `apps/api` (producer, bull-board), `apps/worker` (processor) |
| bull-board | 9.10.5 | `apps/api/package.json` |
| sharp | 0.35.5 | `apps/api`, `apps/worker` (xử lý ảnh) |
| sanitize-html | 2.18.1 | `apps/api` (rich text giải) |
| Prisma + adapter | 7.10.1 | `packages/db/package.json` (`prisma`, `@prisma/client`, `@prisma/adapter-pg`) |
| Next.js / React | 16.4.5 / 19.3.1 | `apps/client/package.json`; vá bảo mật ở phase 10 |
| Vite / antd | 8.3.5 / 5.29.3 | `apps/admin/package.json` |
| Refine | core 5.0.12, antd 6.0.3, router 2.0.4 | `apps/admin/package.json` |
| `@dnd-kit` | core 6.3.1, sortable 10.0.0, utilities 3.2.2 | `apps/admin/package.json` (kéo thả trận trên lưới lịch, sắp thứ tự trong danh sách) |
| react-router | 7.18.5 | `apps/admin/package.json` |
| TipTap | 3.33.1 (`react`, `starter-kit`, `extension-link`, `pm`) | `apps/admin/package.json` (ô soạn rich text) |
| Vitest | 5.0.5 | `apps/api`, `apps/worker`, `packages/shared`, `packages/ui-tokens` |
| zod | 4.6.7 | api, worker, shared |
| ioredis | 6.0.0 | api, worker, shared |
| PostgreSQL (dev) | 17.11 | `docker-compose.dev.yml` |
| Redis (dev) | 8.2.11 | `docker-compose.dev.yml` |
| S3-compatible (dev) | RustFS 1.0.4 | `docker-compose.dev.yml` |

Quy ước:
- Phụ thuộc ghim bản chính xác (không `^`, `~`). CI và Docker dùng `pnpm install --frozen-lockfile`.
- Chọn bản đã phát hành ít nhất khoảng 2 tuần thay vì thêm exclude cho bản mới. Repo chưa có `minimumReleaseAge` trong `pnpm-workspace.yaml` (kiểm 2026-11-12).
- Build script chỉ được chạy cho package có trong `allowBuilds` của `pnpm-workspace.yaml`: `prisma`, `@prisma/engines`, `@swc/core`. Kiểm lại khi thêm `sharp` lên image: sharp dùng binary prebuilt, chưa kiểm chứng trên Alpine (xem [deployment-guide.md](./deployment-env-reference.md#biến-môi-trường-theo-service)).
- TypeScript 7 (native) chưa thử. Lý do: chưa kiểm chứng việc emit decorator metadata cho Nest. Xem lại sau.

## Cấu trúc thư mục

```
apps/
  api/        NestJS 12 (Express 5). REST /api/v1/{admin,public,auth,media}
    src/      main.ts, bootstrap-app.ts, app.module.ts
              common/{config,logger,filters,pagination,audit,security,validation}/   (phase 01, 03)
              common/{crud,html,http}/   (phase 04: CatalogCrudService, list query, delete guard, sanitizer, body limit)
              modules/{health,prisma,storage,queue}/   (phase 01)
              modules/{auth,access-control,users,settings,audit-logs}/   (phase 03)
              modules/{tiers,event-types,categories,disciplines,match-formats,group-scoring-rules,venues}/   (phase 04: danh mục)
              modules/{events,sub-events,media}/   (phase 04)
              modules/{players,pairs,entries,imports,exports}/   (phase 05)
              modules/{draws,groups,matches,match-results,revalidation}/   (phase 06: nhánh, vòng bảng, đọc trận; phase 07: nhập tỷ số, revalidate)
              modules/{sessions,scheduling}/   (phase 07: session, xếp lịch, phiếu trận)
              modules/public-competition/, modules/public-scope/, common/guards/   (phase 08: API nhánh đấu công khai, SsrInternalGuard)
              modules/{public-rankings,public-players}/   (phase 10: kỳ chốt và hồ sơ công khai)
              cli/      create-admin.ts (chạy tay, không nằm trong luồng HTTP)
    test/     *.e2e-spec.ts (dùng dependency thật), support/
  worker/     Node + ioredis + BullMQ. Health HTTP nội bộ. Media worker (queue `media`).
    src/      main.ts, worker-env.ts, redis-eviction-guard.ts, worker-health-server.ts
              media-worker.ts (khởi động worker, scheduler dọn), processors/ (process-image, cleanup)
  client/     Next.js App Router. Segment [locale], i18n vi/en.
    src/      app/[locale]/ (events/, rankings/, players/), app/api/revalidate, proxy.ts,
              lib/ (api-client, server-env, internal-request), i18n/, components/ (bracket, layout, rankings, players)
  admin/      Vite + React + antd + Refine. Runtime config từ /config.json.
    src/      main.tsx, app.tsx, runtime-config.ts
              api/ (http-client), providers/ (auth, access control, data, current-user)
              components/ (require-access, list-filter-bar, step-up-modal, temp-password-modal,
                           confirm-action-button, media-upload-field, rich-text-field, slug-input)
              layout/ (admin-layout, menu-groups), pages/ (login, change-password, settings, role home,
                           event-hub/, settings-editors/)
              resources/{users,audit-logs,catalog-common,tiers,event-types,categories,disciplines,
                         match-formats,group-scoring-rules,events,venues}/, i18n/vi.ts
    test/     *.test.mjs (node:test)
packages/
  config/     tsconfig.base.json, tsconfig.node.json, eslint.config.mjs, vitest-preset
  db/         prisma/schema/*.prisma, prisma/migrations/, prisma/seed/, prisma.config.ts, src/
  shared/     pagination, queue-names, app-setting-registry, auth-settings, list-settings,
              tournament-settings, permissions, user-role, env-validation, redis-eviction-policy, redis-probe,
              slugify-vietnamese, lifecycle-from-dates, tiebreak-criteria, https-url,
              media/ (contract, storage-env), object-storage/ (local, s3, create-object-storage)
              public-api (prefix và tên header dùng chung), public-bracket-contract (phase 08)
              public-ranking-contract, public-player-slug (phase 10)
  competition-engine/  hàm thuần cho nhánh, vòng loại, vòng bảng, BXH (phase 06). Chỉ phụ thuộc `@kamito/shared`
  ranking-engine/  hàm thuần cho quy tắc điểm theo ngày, điểm theo vòng, snapshot và xếp hạng (phase 09). Chỉ phụ thuộc `@kamito/shared`
  ui-tokens/  tokens.ts -> tokens.css, antd-theme.ts
docker/       Dockerfile x4, admin-nginx.conf, admin-api-proxy.conf, admin-security-headers.conf,
              admin-entrypoint.sh, migrate-entrypoint.sh
scripts/      print-db-target.mjs (+ test), generate-brand-icons.mjs (+ test; icon VTTF, `--check`)
docs/         tài liệu dự án
```

## Module và TypeScript

- Mọi package và app là ESM: `"type": "module"`. Nest 12 chỉ có ESM.
- `packages/config/tsconfig.node.json`: `module` và `moduleResolution` đều là `NodeNext`; `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `isolatedModules`.
- Import tương đối trong TypeScript của api/worker/shared kết thúc bằng `.js`, ví dụ `import { AppModule } from './app.module.js'`.
- API bật `experimentalDecorators` và `emitDecoratorMetadata` (`apps/api/tsconfig.json`). Nest DI cần metadata này.

## Đặt tên

| Đối tượng | Quy ước | Ví dụ |
|---|---|---|
| File | kebab-case, tên nói rõ mục đích | `redis-eviction-policy-check.ts`, `audit.service.ts`, `media-image-processor.ts` |
| Unit test | `*.test.ts` (api, shared, ui-tokens), `*.test.mjs` (admin, scripts) | `mask-pii.test.ts` |
| E2E | `*.e2e-spec.ts` trong `apps/api/test/` | `health.e2e-spec.ts`, `media-upload.e2e-spec.ts` |
| Class / Nest provider | PascalCase, hậu tố theo loại | `AuditService`, `HealthLiveController`, `PrismaService`, `TiersService` |
| Symbol DI | UPPER_SNAKE | `API_ENV`, `REDIS_CONNECTION`, `OBJECT_STORAGE` |
| Biến môi trường | UPPER_SNAKE | `QUEUE_PREFIX`, `S3_FORCE_PATH_STYLE`, `STORAGE_DRIVER` |
| Model / field Prisma | PascalCase model, camelCase field | `AuditLog.actorType`, `AppSetting.updatedById`, `MediaAsset.incomingKey` |
| Enum Prisma | PascalCase, giá trị UPPER_SNAKE | `AuditActorType.USER`, `MediaStatus.AWAITING_UPLOAD` |
| Migration | `YYYYMMDDHHMMSS_snake_name` do Prisma sinh | `20261112015704_init_app_settings_audit_log` |
| Partial index (SQL) | `<Model>_<mô tả>` | `MatchFormat_single_default` |
| Queue name | camelCase giá trị trong `QueueName` | `QueueName.Media = 'media'`, `QueueName.Maintenance = 'maintenance'` |
| Job name | kebab-case | `process-image`, `cleanup-expired-intents` |
| Redis key | `QUEUE_PREFIX` + `:` + phần khóa | `kamito-tt:production:...` |
| Action audit | `<entityCamel>.<hành động>` (xem bên dưới) | `tier.create`, `subEvent.update`, `event.publish`, `media.complete` |

Action audit: danh mục dùng `auditPrefix` (`tier`, `eventType`, `matchFormat`...), giải dùng `event.*`, nội dung thi đấu `subEvent.*`, ảnh `media.*`. Entity ghi vào cột `entity` là tên model Prisma (`Tier`, `SubEvent`). Chuỗi action theo camelCase, khác với mẫu `match.result.confirm` trong ví dụ của [system-architecture.md](./architecture-data-and-media.md#dữ-liệu).

## Kích thước file và comment

- Mỗi file code dưới 200 dòng. Vượt thì tách module hoặc hàm tiện ích.
- Comment bằng tiếng Anh, ít. Chỉ viết khi cần giải thích **vì sao** (ràng buộc, workaround, hành vi bất ngờ).
- Không comment lại điều code đã nói rõ. Không viết docstring cho hàm đơn giản.
- Không comment kiểu chia khu hoặc kể lịch sử sửa đổi.
- Tài liệu (`docs/`) viết tiếng Việt. Commit message viết tiếng Anh.
- `.editorconfig`: UTF-8, LF, 2 space, có newline cuối file.

## Cấu hình và biến môi trường

- **Validate lúc boot.** API và worker parse env bằng zod (`parseEnv` trong `@kamito/shared`). Thiếu hoặc sai thì dừng, báo **tên biến và lý do**, không in giá trị.
- **Secret:** tối thiểu 32 ký tự. Giá trị bắt đầu bằng `replace-with` hoặc `change-me` bị từ chối. `AUTH_SECRET`, `PUBLIC_AUTH_SECRET`, `REVALIDATE_SECRET`, `SSR_INTERNAL_SECRET`, `IP_HASH_SALT` phải khác nhau (api kiểm trong `env-schema.ts`).
- **Giá trị nghiệp vụ không hard-code.** Giá trị admin có thể đổi (tên site, ngưỡng, khung thời gian, múi giờ mặc định...) đi vào bảng `AppSetting`. Mỗi key khai báo trong registry `packages/shared/src/app-setting-registry.ts` với zod schema và default.
- **Tham số vận hành** (ngưỡng đăng nhập, khóa tạm, phiên, mật khẩu, page size, thời gian chờ tải ảnh, trần kích thước ảnh) cũng đi vào `AppSetting`, sửa ở `/settings`. Key khai báo bằng `defineNumberSetting` (`auth-settings.ts`, `list-settings.ts`, `tournament-settings.ts`) kèm khoảng min/max và mặc định, hoặc `defineAppSetting` với zod schema và `editor`. Danh sách đầy đủ: [auth-and-rbac.md](./auth-and-rbac.md#cài-đặt-vận-hành-settings).
- **Tham số kỹ thuật** (timeout, concurrency, chu kỳ dọn, trần an toàn của hạ tầng) đi vào env. Giá trị mặc định nằm trong code khi biến là tùy chọn. Pool và timeout DB là env (`API_DB_*`, `WORKER_DB_*`, xem [deployment-guide](./deployment-env-reference.md#kết-nối-database-api-và-worker)). Env rỗng được coi như không khai.
- **Đọc nhiều setting:** `AppSettingsService.getMany(defs)` lấy nhiều key trong một truy vấn, trả giá trị đúng thứ tự `defs` và resolve giống `get()`. Trang `/site` dùng cách này: 15 truy vấn còn 1.
- **Không có giá trị kết nối trong code hay compose.** `.env.example` chỉ chứa placeholder. Danh sách biến theo service xem [deployment-guide.md](./deployment-env-reference.md#biến-môi-trường-theo-service).
- **`.env` không được commit** (`.gitignore`). Gitleaks chạy trong CI.
- **Khi lệnh có đụng database:**
  - Không tự truyền `DATABASE_URL` bịa ra. Để script đọc `.env`.
  - Chạy `pnpm db:print-target` trước để in `host:port/database` (mật khẩu được ẩn).
  - Xác nhận target đúng môi trường rồi mới chạy migration, seed hoặc truy vấn.
  - Không lấy giá trị từ dòng đã comment `#` trong `.env`. Khi grep, neo đầu dòng: `^DATABASE_URL=`.

### Settings hay env: hằng số giữ trong code có chủ đích

Phân loại:
- Admin quyết định, đổi không cần deploy → `AppSetting` (`/settings`). Nếu là giới hạn ảnh thì bị chặn bởi một trần env.
- Thuộc hạ tầng theo môi trường → env.
- Thiết kế của queue, thuật toán, hoặc trần an toàn của tiến trình → hằng số trong code. Đổi chúng là đổi kỹ thuật, cần review. Đây là ngoại lệ được phép theo luật dự án, nêu lý do ở bảng dưới.

| Hằng số | Giá trị | Nơi | Lý do giữ trong code |
|---|---|---|---|
| Số lần thử job ảnh và backoff | 3 lần; exponential từ 5 giây | `apps/api/src/modules/media/media-queue.ts` | Thiết kế retry của queue. Đổi phải kiểm lại hành vi khi lỗi tạm thời. Không phải tham số cho admin |
| Giữ job đã xong và job lỗi | 1000 job xong; job lỗi giữ 7 ngày | `media-queue.ts` | Giới hạn bộ nhớ Redis và thời gian debug trên bull-board |
| Giữ job dọn định kỳ | 10 job xong; 50 job lỗi | `apps/worker/src/media-worker.ts` | Chỉ để xem lịch sử gần nhất |
| Chất lượng WebP | 82 | `apps/worker/src/processors/media-image-processor.ts` | Đổi thì ảnh mới của mọi giải đổi chất lượng. Cần đo trước, không phải quyết định hằng ngày của admin |
| Trần điểm ảnh đầu vào | 40 triệu điểm ảnh | `media-image-processor.ts` | Chống decompression bomb làm cạn bộ nhớ sharp. Trần an toàn của tiến trình |
| Số dòng mỗi lượt dọn | 200 | `apps/worker/src/processors/media-intent-cleanup-processor.ts` | Giới hạn để một lượt quét không chiếm worker. Lượt sau xử lý tiếp |
| Bulk tạo nội dung thi đấu | tối đa 50 mục mỗi request | `apps/api/src/modules/sub-events/sub-event-dtos.ts` | Một request một transaction |
| Bulk tạo bàn | 1–100 bàn mỗi request | `apps/api/src/modules/venues/venue-dtos.ts` | Một request một transaction (ghi chú trong code) |
| Độ dài trường (tên 200, mã bàn 8, rich text 100 000 ký tự...) | theo từng DTO | `*-dtos.ts` | Ràng buộc với cột DB và giao diện, không phải chính sách |
| Trần body JSON | tính từ `MAX_INFO_BODY` | `apps/api/src/common/http/json-body-limit.ts` | Phải đủ cho hai trường rich text tối đa. Nginx admin đặt `2m`, cũng phải lớn hơn |
| Timeout enqueue revalidate | 2 giây | `packages/shared/src/revalidate-job-options.ts` | Hằng độ tin cậy nội bộ: khi Redis tắt, thao tác đã commit phải trả về nhanh với cảnh báo, không chờ. Dùng chung API và worker import |
| Số lần thử và backoff revalidate | 5 lần; exponential từ 2 giây | `packages/shared/src/revalidate-job-options.ts` | Hằng độ tin cậy nội bộ. Revalidate idempotent, và trang vẫn hết TTL nếu mọi lần thử lỗi. Không phải tham số admin |
| Số lần thử và backoff thư tài khoản người xem | 5 lần; exponential từ 10 giây | `packages/shared/src/public-mail-job.ts` | Hằng độ tin cậy của queue `public-mail`. Job id `pmail-<mailId>` chống trùng. Không phải tham số admin |
| Giữ job thư tài khoản người xem | Job xong xóa ngay; job lỗi giữ 7 ngày | `public-mail-job.ts` | Giới hạn bộ nhớ Redis. Job không mang token nên giữ lâu cũng không lộ token |
| Timeout enqueue thư tài khoản người xem | 2 giây (`PUBLIC_MAIL_ENQUEUE_TIMEOUT_MS`) | `public-mail-job.ts` | Redis tắt thì enqueue lỗi, dòng outbox bị xóa và API vẫn trả 202 như bình thường |
| Timeout enqueue của mọi producer API | 2 giây (`PRODUCER_ENQUEUE_TIMEOUT_MS`) | `apps/api/src/modules/queue/producer-queue.ts` | Hằng độ tin cậy: thao tác đã commit không được treo khi Redis tắt. Producer không có offline queue (`enableOfflineQueue: false`), `maxRetriesPerRequest: 1` |
| Số lần thử và backoff job dựng lại xếp hạng | 5 lần; exponential từ 5 giây | `packages/shared/src/ranking-job-options.ts` | Hằng độ tin cậy của queue `ranking`. Job id gắn sub-event, dedupe theo `keepLastIfActive` (xem [Worker và queue](#worker-và-queue)) |
| Số lần thử và backoff job chụp xếp hạng | 3 lần; exponential từ 5 giây | `packages/shared/src/ranking-job-options.ts` | Như trên, cho `rankingSnapshotJob`. Không dedupe |
| Timeout request admin: đọc | 30 giây (`READ_TIMEOUT_MS`) cho GET/HEAD | `apps/admin/src/api/http-client.ts` | Thiết kế UX của thao tác mạng trên màn admin. Không phải chính sách |
| Timeout request admin: ghi | 75 giây (`WRITE_TIMEOUT_MS`) cho POST/PUT/PATCH/DELETE | `apps/admin/src/api/http-client.ts` | Như trên. Quá hạn thì lỗi `TIMEOUT` và thao tác có thể đã lưu (xem [Request và ghi ở admin](#request-và-ghi-ở-admin-phase-04)) |
| Timeout request admin: gọi trong trận | 20 giây (`MATCH_DAY_WRITE_TIMEOUT_MS`) | `apps/admin/src/api/http-client.ts` | Truyền tường minh ở call site cần phản hồi nhanh khi đang thi đấu (ví dụ quyết định yêu cầu gắn VĐV) |
| Hạn token xác minh và đặt lại | 24 giờ và 1 giờ | `apps/api/src/modules/public-auth/public-auth-instance.ts` | Chính sách xác thực. Đổi cần review, không để admin hạ xuống. Thời điểm hết hạn của từng thư lưu ở `PublicAuthMail.expiresAt` |
| Trần POST tới trang tài khoản (proxy) | 30 mỗi IP trong 60 giây (`PUBLIC_AUTH_PAGE_POST_LIMIT`) | `packages/shared/src/public-auth-contract.ts` | Trần an toàn của tiến trình client. Hạn mức nghiệp vụ theo IP và email nằm ở `/settings` |
| Phiên, độ dài mật khẩu, tên, email tài khoản người xem | Phiên 30 ngày, mật khẩu 8–128, tên tối đa 120, email tối đa 254 | `public-auth-contract.ts`, `public-auth-instance.ts` | Chính sách xác thực, không đưa vào `/settings` (khác admin: admin đổi `auth.password.minLength` ở `/settings`). Đổi cần review |
| Timeout ghi trận | 30 giây (`MATCH_WRITE_TIMEOUT_MS`) | `apps/api/src/modules/match-results/match-write-runner.ts` | Giao dịch ghi trận giữ khóa Draw và Group, và có cả việc đọc chi tiết trận trả về. Transaction bị kẹt phải tự dừng trước khi client thử lại |
| Timeout giao dịch lịch | 30 giây (`SCHEDULE_TX_TIMEOUT_MS`) | `apps/api/src/modules/scheduling/schedule-tx.ts` | Mặc định 5 giây của Prisma làm hỏng một lần sửa lịch hợp lệ khi phải chờ nhập tỷ số |
| Trễ tìm kiếm trên admin | 300 ms (`SEARCH_DEBOUNCE_MS`) | `apps/admin/src/components/use-debounced-value.ts` | Cảm giác gõ phím, không phải chính sách. Ô kiểm slug có hằng riêng (`CHECK_DEBOUNCE_MS`, 400 ms) cũng giữ cố định cùng lý do |

Giữ dạng env (chốt trong plan phase 04):

| Biến | Lý do |
|---|---|
| `UPLOAD_MAX_IMAGE_BYTES` | Trần cứng. Dùng cho api, worker và `client_max_body_size` của nginx admin. Setting `media.maxImageMegabytes` không được vượt trần này |
| `UPLOAD_ALLOWED_IMAGE_TYPES` | Chốt an toàn. Mở rộng sai là lỗ bảo mật |
| `MEDIA_IMAGE_VARIANT_WIDTHS` | Gắn với `srcset` của site công khai. Đổi theo bản deploy |
| `MEDIA_WORKER_CONCURRENCY`, `MEDIA_CLEANUP_INTERVAL_MINUTES` | Hạ tầng theo môi trường |
| `STORAGE_DRIVER`, `UPLOAD_LOCAL_DIR` | Chọn nơi lưu theo môi trường |

## Database và migration

- Schema tách theo domain trong `packages/db/prisma/schema/*.prisma`. Generator `prisma-client` xuất ra `packages/db/src/generated/prisma` (gitignored), `moduleFormat = "esm"`.
- Prisma 7 không tự nạp `.env`. `prisma.config.ts` đọc `.env` ở root qua `dotenv`.
- Kết nối luôn qua driver adapter. Dùng `buildPrismaClientOptions` (hoặc `PrismaService` trong api), không `new PrismaClient()` trần.
- **Cấm `prisma db push`** (kể cả script `db:push`). Mọi thay đổi schema đi qua migration:
  1. Sửa `*.prisma`.
  2. `pnpm --filter @kamito/db exec prisma migrate dev --create-only --name <snake_name>`.
  3. Đọc SQL sinh ra, không tự ý sửa migration đã tạo.
  4. Áp dụng: `migrate dev` ở DB local; `migrate deploy` ở staging và production.
  5. `pnpm --filter @kamito/db exec prisma generate` (hoặc `pnpm build`).
- **Migration tương thích ngược:**
  - Chỉ thêm: bảng mới, cột nullable hoặc có default, index.
  - Bước phá hủy (xóa hoặc đổi tên cột, thêm NOT NULL không default) để sang release sau, khi không còn code dùng.
  - Migration phải chạy được trước code cần nó.
- **Partial unique index** (`WHERE "isDefault"`): Prisma không biểu diễn được `WHERE`, nên index nằm trong SQL migration. Khi sửa schema các model `MatchFormat` và `GroupScoringRule`, kiểm SQL sinh ra không có `DROP INDEX` cho `*_single_default`.
- **Liên kết tài khoản (phase 16):** Cùng quy tắc, các ràng buộc sau nằm trong migration `20261129110100_add_account_link_constraints`, không có trong `*.prisma`:
  - Index duy nhất từng phần: `PlayerClaim_player_approved_key` (một VĐV chỉ có một claim `APPROVED`) và `PlayerClaim_user_player_active_key` (một tài khoản không có hai claim `PENDING`/`APPROVED` cho cùng VĐV).
  - CHECK: `PlayerClaim_kind_shape_check`, `PlayerClaim_new_profile_state_check`, `Registration_pair_order_check`, `Event_registration_window_check`.
  - **Cảnh báo:** `prisma migrate dev` có thể đề xuất `DROP INDEX` cho hai index từng phần và không biết các CHECK. Khi migration sinh ra có lệnh `DROP` các tên trên thì không áp dụng; dừng lại và viết migration thủ công (SQL có `CREATE` lại đúng tên, hoặc không có thay đổi), theo quy tắc step 3 ở trên.
  - Migration `20261129120000_registration_entry_non_unique` bỏ unique trên `Registration.entryId`. Một `Entry` có thể được nhiều đăng ký tham chiếu, vì entry bị rút rồi xác nhận lại.
- **Thanh toán đăng ký (W4, P23a):** migration `20261201120000_add_registration_payments` thêm 8 CHECK, không có trong `*.prisma`:
  - trên `Registration`: `Registration_fee_check`, `Registration_payment_shape_check`, `Registration_paid_by_check`, `Registration_refund_check`, `Registration_receipt_check`, `Registration_cancel_reason_check`;
  - trên `SubEvent` và `Event`: `SubEvent_entry_fee_check`, `Event_payment_deadline_check`.
  - Index: `Registration_paymentCode_key` (unique) và `Registration_status_paymentDueAt_idx`. Chi tiết: [registration-payments](./registration-payments.md#mô-hình-dữ-liệu).
- **Đối tác tự nhập và câu hỏi (W4, P25a, P26a):** CHECK `Registration_partner_shape_check` (migration `20261201130000_add_registration_proposed_partner`); `Registration_answers_array_check` và `Event_registrationQuestions_array_check` (migration `20261201140000_add_registration_questions`). Chi tiết: [online-registration](./online-registration.md#đối-tác-đôi-tự-nhập-p25a).
- **Thể thức đi tiếp và tranh hạng Ba (W5, P27a):** migration `20261202150000_add_knockout_formats` thêm ba CHECK viết tay, không có trong `*.prisma`:
  - `Draw_bestPlacedCount_check`: `"bestPlacedCount" IS NULL OR "bestPlacedCount" > 0` (không có suất tốt nhất là `NULL`, không ghi `0`);
  - `Draw_advancePerGroup_check`: `"advancePerGroup" IS NULL OR "advancePerGroup" BETWEEN 1 AND 4`;
  - `Match_loserNextMatchSide_check`: `"loserNextMatchSide" IS NULL OR "loserNextMatchSide" IN (1, 2)`.
  - Chi tiết và rollback: [architecture-data-and-media](./architecture-data-and-media.md#migration-w5-2026-12-02).
- Không sửa migration đã áp dụng ở bất kỳ môi trường nào. Sai thì tạo migration mới.
- Migration được track trong git. Danh sách migration đi kèm image: `packages/db/src/migration-state.ts` (`listBundledMigrations`).
- Kiểm tra migration chờ áp dụng: `findPendingMigrations(prisma)` trong `@kamito/db`. API dùng hàm này lúc boot và ở `/api/v1/health/ready`.
- **Seed danh mục mặc định:** `packages/db/prisma/seed/seed-config-defaults.ts`, chạy bằng `pnpm --filter @kamito/db seed:config`. Idempotent theo `code` hoặc `name`: dòng đã có được giữ nguyên, kể cả khi admin đã sửa. Seed import từ `dist/`, nên phải build `@kamito/db` trước. Chi tiết xem [deployment-guide.md](./deployment-guide.md#seed-danh-mục-mặc-định).

## Quy ước API

- Global prefix `api/v1` (`API_GLOBAL_PREFIX`). Route nội bộ nằm dưới `/api/v1/{admin,public,auth,media}`, health dưới `/api/v1/health/*`.
- **Hằng dùng chung API và client** khai trong `packages/shared/src/public-api.ts`: `API_GLOBAL_PREFIX`, `PUBLIC_API_SEGMENT`, `SSR_SECRET_HEADER`, `REVALIDATE_SECRET_HEADER`, `REVALIDATE_MAX_TAGS`. Client và worker không gõ lại chuỗi. Prefix không đọc từ env: `API_BASE_PATH` chỉ admin dùng.
- **API công khai (`/public/*`):**
  - Controller có `@Public()` và `@UseGuards(SsrInternalGuard)`. Test "guards every /public controller" quét metadata và báo lỗi nếu thiếu guard.
  - Điều kiện công khai lấy từ `publicScope` (`modules/public-scope/public-scope.ts`). Không viết lại `where` trong từng query.
  - Serializer là whitelist: liệt kê từng trường (`toPublicBracket`), không spread entity. Thêm hoặc bớt trường thì cập nhật `EXPECTED_FIELDS` trong `public-bracket.e2e-spec.ts` (field snapshot).
  - Nội dung không có hoặc chưa công khai: 200 `{data: null}`. `publicGet` cache cả null trong Redis; trang Next gọi `notFound()` và trả 404. Tham số query sai được chuẩn hóa/bỏ qua trước truy vấn ([public-site](./public-site.md#api-công-khai)).
- Thư mục: `common/` cho hạ tầng dùng chung, `modules/<feature>/` cho nghiệp vụ.
- **Lỗi** trả về một dạng duy nhất:
  ```json
  { "error": { "code": "INVALID_QUERY", "message": "Invalid pagination query", "fields": { "page": "..." } } }
  ```
  `fields` chỉ có khi lỗi validate từng trường. Lỗi 500 luôn trả `INTERNAL_ERROR`, không lộ chi tiết.
  Lỗi 409 và 422 có thể kèm khóa chi tiết (ví dụ `groups` của 422 `CANNOT_PLACE_GROUPS`). Filter chỉ giữ các khóa trong whitelist `DETAIL_KEYS` (`common/filters/http-exception.filter.ts`): `currentVersion`, `pendingSections`, `pendingGroups`, `groups`, `entryIds`, `withdrawnEntryIds`, `missingEntryIds`, `dirtySubEvents`, `preview`, `slots`, `candidates`. Khóa mới phải thêm vào whitelist, nếu không sẽ bị bỏ khỏi phản hồi.
- **Mã HTTP theo loại lỗi:**

  | Loại | HTTP | Ví dụ `code` |
  |---|---|---|
  | Query danh sách sai (sort, filter, `q`) | 400 | `INVALID_QUERY` |
  | Dữ liệu body sai, kể cả URL không phải https, slug trùng, mã trùng | 422 | `VALIDATION_FAILED`, `SLUG_TAKEN`, `DUPLICATE`, `SLUG_LOCKED` |
  | Đăng ký không hợp lệ theo luật (có `issues`) | 422 | `ENTRY_INELIGIBLE` |
  | Xung đột trạng thái: đang được dùng, mặc định, đã công bố, phiên tải ảnh, đã đăng ký, đã gộp | 409 | `IN_USE`, `IS_DEFAULT`, `EVENT_PUBLISHED`, `DEFAULT_CHANGED`, `INTENT_EXPIRED`, `ALREADY_ENTERED`, `SEED_TAKEN`, `PLAYER_MERGED`, `MERGE_RETRY`, `MERGE_CONFLICT`, `NOT_COMMITTABLE` |
  | Có quyền vào màn hình nhưng không đủ quyền cho một tham số (ghi đè chỉ ADMIN) | 403 | `OVERRIDE_FORBIDDEN`, `OVERRIDE_ADMIN_ONLY` |
  | Phiên bản nhánh hoặc bảng lệch (`expectedVersion`) | 409 | `DRAW_VERSION_CONFLICT`, `GROUP_VERSION_CONFLICT` (kèm `currentVersion`) |
  | Phiên bản trận hoặc lịch lệch; ô đã có trận; session đã đủ; tranh chấp khóa (deadlock, serialization) | 409 | `MATCH_VERSION_CONFLICT`, `SCHEDULE_VERSION_CONFLICT` (kèm `currentVersion`), `SCHEDULE_SLOT_OCCUPIED`, `SESSION_FULL`, `CONCURRENT_UPDATE_RETRY` ("thử lại") |
  | Mở lại tỷ số: ảnh hưởng đã đổi hoặc đang bị chặn (kèm `preview`); cần nhập lại mật khẩu; chỉ ADMIN cưỡng chế | 409, 403 | `REOPEN_BLOCKED`, `REOPEN_IMPACT_CHANGED`; `STEP_UP_REQUIRED`, `FORCE_REOPEN_ADMIN_ONLY` |
  | File import: quá lớn, sai loại, rỗng | 413, 415, 422 | `PAYLOAD_TOO_LARGE`, `CONTENT_TYPE_MISMATCH`, `EMPTY_UPLOAD` |
  | Không tìm thấy | 404 | `EVENT_NOT_FOUND`, `TIER_NOT_FOUND` |

  Quy tắc: dữ liệu sai đã biết trước theo field → 422. Trạng thái hiện tại không cho phép → 409. Slug trùng là 422 (không phải 409) để form gắn lỗi vào field `slug`, kèm `suggestion` là slug còn trống.
- **Lỗi validate dữ liệu** (body) trả 422 `VALIDATION_FAILED`, `fields` theo từng trường (`parseBody`, `fieldError`). Lỗi query danh sách trả 400 `INVALID_QUERY`.
- **Danh sách** dùng `parsePaginationQuery(raw, rules, limits)` (`common/pagination/pagination-query.ts`). `limits` lấy từ `PaginationLimitsService`:
  - `page` ≥ 1, tối đa 10 000.
  - `pageSize` mặc định lấy từ setting `list.defaultPageSize` (20, khoảng 5–100, sửa ở `/settings`). Trần cứng là env `PAGINATION_MAX_PAGE_SIZE` (mặc định 100).
  - `sort=field:asc|desc`: field phải nằm trong whitelist của resource.
  - `q`: tối đa `QUERY_MAX_LENGTH` ký tự.
  - `filter[key]`: key phải nằm trong whitelist. Key lạ trả 400.
  - Lọc, sắp xếp, phân trang chạy ở server. Response: `{ data, total, page, pageSize }`.
- **Request ID:** nhận `x-request-id` nếu khớp `^[A-Za-z0-9._-]{1,64}$`, không thì sinh UUID mới. Luôn trả lại trong header response.
- **Proxy:** `app.set('trust proxy', TRUST_PROXY_HOPS)`. Không đọc `X-Forwarded-For` ngoài số hop đã khai.
- **Ghi audit:** mọi thay đổi dữ liệu nghiệp vụ gọi `AuditService.record(entry, tx)`, truyền transaction client để bản ghi audit cùng commit với thay đổi. Không truyền `tx` thì audit ghi ngoài transaction.
- **PII trong audit:** `maskPii` thay giá trị bằng `***` cho khóa chứa `phone`, `email`, `birth`, `dob`, `address`, `cccd`, `idnumber`, `password`, `token`, `secret`, `apikey`, `authorization`, `cookie` (so khớp chuỗi con, không phân biệt hoa thường). Giá trị `null` giữ nguyên.
- **Log:** pino JSON. Redact `req.headers.authorization`, `req.headers.cookie`, `req.headers["x-internal-secret"]` (tên lấy từ `SSR_SECRET_HEADER`), `res.headers["set-cookie"]`, `*.password`, `*.secret`, `*.token`. Không log request health.
  - Header chứa secret phải dùng hằng từ `@kamito/shared` và có trong `LOG_REDACT_PATHS`. Tên header lệch danh sách thì secret lọt vào log.
- **Body JSON:** giới hạn tính từ `JSON_BODY_LIMIT` (`common/http/json-body-limit.ts`), không dùng mặc định 100 kB của Express. Tiếng Việt có dấu làm rich text vượt 100 kB sớm.

## Danh mục, danh sách và xóa (phase 04)

### Danh sách: một đường duy nhất

Mọi danh sách admin dùng `prismaListQuery` (`common/crud/prisma-list-query.ts`), mỗi module khai một `ListSpec`:

| Thành phần | Hành vi |
|---|---|
| `sortable` | Whitelist. `sort` ngoài danh sách → 400 `INVALID_QUERY`. Luôn có thêm `id asc` để thứ tự ổn định |
| `defaultSort` | Sắp xếp khi không có `sort` |
| `searchFields` | `q` → `contains`, không phân biệt hoa thường, nối bằng `OR` |
| `filters` | Converter cho từng `filter[key]`: `booleanFilter`, `enumFilter` (nhiều giá trị bằng dấu phẩy), `idFilter` (danh sách id). Key lạ → 400 |
| `findMany` + `count` | Trong một `$transaction`, để `total` gần khớp trang. `prismaListQuery` vẫn dùng mức cô lập mặc định (READ COMMITTED), nên ghi xen giữa hai câu lệnh vẫn có thể làm lệch; xem đoạn ngoại lệ bên dưới |

Ví dụ, rút gọn từ `apps/api/src/modules/tiers/tiers.service.ts`:

```ts
export const TIER_LIST_SPEC = {
  sortable: ['order', 'name', 'code', 'createdAt'],
  defaultSort: { field: 'order', direction: 'asc' },
  searchFields: ['code', 'name', 'nameEn'],
  filters: { isActive: booleanFilter('isActive') },
} as const;
```

Giải dùng cùng cơ chế, nhưng thêm `EVENT_LIST_RULES` với `filterable`: `eventTypeId`, `year`, `lifecycle`, `publishStatus`. Lọc `lifecycle` tính theo múi giờ từng giải (`lifecycle-filter.ts`).

**Ngoại lệ: danh sách đọc bằng service riêng (phase 40b).** Danh sách nội dung admin (tin, video, nhà tài trợ, trang tĩnh, liên hệ), nhật ký thao tác và danh sách tin/video công khai không dùng `prismaListQuery`. Chúng nằm ở `content/content-query.service.ts`, `audit-logs/audit-log-query.service.ts` và `public-content/public-content.query.ts`. Mỗi lượt đọc trang và `count` chạy trong một `$transaction` với `isolationLevel: RepeatableRead`, nên cùng một snapshot và `total` khớp trang. Controller chỉ gọi service, không inject `PrismaService` cho các lượt đọc này.

- Transaction dùng mặc định của Prisma: timeout 5 giây, chờ kết nối tối đa 2 giây. Danh sách chậm quá mức này lỗi P2028 và trả 503 `DB_BUSY_RETRY`, không trả chậm như trước.
- Thứ tự khi bằng nhau: `id asc` là khóa cuối. Các dòng có cùng giá trị sắp xếp (ví dụ `publishedAt` rỗng) giờ theo id, không theo thứ tự vật lý.
- Mở rộng sang `prismaListQuery` cần đổi sang `RepeatableRead` ở một chỗ và kiểm lại các danh sách admin dùng nó. Phạm vi phase 40b không làm việc này.

### Danh mục: `CatalogCrudService`

Bảy danh mục (nhóm giải, hạng giải, nội dung chuẩn, nhóm tuổi/trình độ, thể thức trận, luật vòng bảng, địa điểm) dùng chung một base class `CatalogCrudService<Row>` (`common/crud/catalog-crud.ts`). Service con khai báo cấu hình và chỉ override khi cần:

```ts
export class TiersService extends CatalogCrudService<Tier> {
  protected readonly config: CatalogConfig = {
    entity: 'Tier',
    auditPrefix: 'tier',
    notFoundCode: 'TIER_NOT_FOUND',
    uniqueField: 'code',
    listSpec: TIER_LIST_SPEC,
  };
  protected delegate(db: Tx): CrudDelegate<Tier> {
    return db.tier;
  }
}
```

Các hook cần override:

| Hook | Dùng để |
|---|---|
| `prepare(tx, input, existing)` | Kiểm chéo field, kiểm ảnh đã `READY` (`assertReadyMedia`), chuẩn hóa dữ liệu ghi |
| `usage(tx, row)` | Đếm phụ thuộc. Trả về map `tên → hàm đếm`, có số > 0 thì chặn xóa |
| `assertDeletable(row)` | Chặn xóa theo quy tắc riêng. `MatchFormat` và `GroupScoringRule` chặn mục mặc định |
| `toView(row)` | Định dạng response |

Create, update, delete chạy trong transaction và ghi audit `<auditPrefix>.create|update|delete` cùng transaction. Update khóa dòng `FOR NO KEY UPDATE` rồi mới đọc ảnh cũ; delete khóa `FOR UPDATE`. Chi tiết: [mục ghi sau commit](#ghi-sau-commit-và-committedwriterunner-nhóm-c).

### Xóa và 409

| Tình huống | HTTP | `code` | Ghi chú |
|---|---|---|---|
| Đang được dùng (đếm phụ thuộc > 0) | 409 | `IN_USE` | Kèm `dependants: { <tên>: <số> }` để UI hiện "đang dùng ở N nơi" |
| Phụ thuộc được tạo giữa lúc đếm và lúc xóa (FK P2003) | 409 | `IN_USE` | Lưới an toàn (`rethrowForeignKeyAsInUse`) |
| Xóa mục mặc định | 409 | `IS_DEFAULT` | `MatchFormat`, `GroupScoringRule` |
| Giải không phải nháp, hoặc đã có nội dung thi đấu | 409 | `IN_USE` | `dependants.subEvents` |
| Thể thức trận đang được nội dung, nhánh hoặc vòng ghi đè dùng | 409 | `IN_USE` | `dependants: { subEvents, draws, rounds }`. Xem [khóa luật](#khóa-luật-khi-đã-bốc-thăm-phase-02) |
| Xóa nội dung thi đấu khi giải đã công bố | 409 | `EVENT_PUBLISHED` | Hủy công bố trước |
| Mặc định bị đổi giữa chừng | 409 | `DEFAULT_CHANGED` | Vi phạm partial unique index |

Quy ước UI (theo plan phase 04, cần đối chiếu lại trong giao diện): khi `IN_USE` thì hộp xác nhận hiện số phụ thuộc và nút **Ẩn** (`isActive = false`). Ẩn là cách chính để bỏ một mục đang dùng.

### Một mặc định duy nhất

`MatchFormat` và `GroupScoringRule` có cột `isDefault`. Có hai lớp bảo vệ:
1. Advisory lock (`lockDefault`, tên khóa trong `defaultLockName`) khi sửa và xóa, trong transaction.
2. Partial unique index `WHERE "isDefault"` trong SQL. Đây là lớp cuối cùng. Vi phạm → 409 `DEFAULT_CHANGED`.

Seed chỉ đặt mặc định khi chưa có mặc định nào.

### Khóa luật khi đã bốc thăm (phase 02)

`MatchFormat` và `GroupScoringRule` khóa các trường tính kết quả khi đang được dùng: nội dung đã có nhánh (`DRAWN_SUB_EVENTS`), `Draw` có `matchFormatId`, hoặc `Round` ghi đè. Helper nằm trong `common/crud/rule-catalog-lock.ts`:

| Helper | Việc làm |
|---|---|
| `ruleView(row)` | Thay `_count` bằng `rulesLocked: boolean`. Chỉ cờ này ra khỏi server, số đếm không lộ |
| `assertRuleFieldsUnchanged(data, existing, fields, error)` | So giá trị đã chuẩn hóa với bản đang lưu. Chỉ xét key có trong `data` |
| `lockedFieldErrors(changed, text)` | Tạo `fields` cho 409: mỗi trường bị đổi một lý do |

Luồng sửa catalog: `lockDefault` → đọc lại dòng cùng `_count` trong transaction → `prepare` → kiểm khóa → ghi. Đếm lại sau khóa nên hai lần sửa đồng thời không lọt qua cùng lúc.

Nội dung thi đấu dùng `sub-event-rules-lock.ts` (`resolveRuleUpdate`), chạy sau khóa dòng `SubEvent`. Quy tắc nghiệp vụ và bảng mã: [draws-and-groups](./draws-and-groups.md#khóa-luật-sau-bốc-thăm-phase-02).

### Mã trùng

- Mã (`code`) và các khóa unique khác: P2002 → 422 `DUPLICATE` gắn vào field (`uniqueField`). Khi module không bắt lỗi này, fallback toàn cục trả 409 `DUPLICATE` (xem [Lỗi database](#lỗi-database-phase-03)).
- Slug giải: 422 `SLUG_TAKEN` với `suggestion`. Slug đã công bố không đổi được: 422 `SLUG_LOCKED`.

## URL và rich text (phase 04)

### URL https

`httpsUrlSchema` và `optionalHttpsUrlSchema` (`packages/shared/src/https-url.ts`) dùng cho `mapUrl` của địa điểm và `ticketUrl` của giải:
- Chỉ `https:`, có hostname, không có `user:pass@`.
- Tối đa 2048 ký tự. Không có khoảng trắng hoặc ký tự điều khiển.
- Chuỗi rỗng là xóa giá trị. Sai → 422 với `fields.<tên>`.

### Rich text: sanitize ở server

`infoBody` và `infoBodyEn` của giải được làm sạch bằng `sanitizeRichHtmlOrNull` (`common/html/sanitize-rich-html.ts`, dùng `sanitize-html` 2.18.1) **khi ghi**. Admin soạn bằng TipTap, xuất HTML, rồi API làm sạch.

Allowlist:

| Thành phần | Quy tắc |
|---|---|
| Thẻ | `p`, `br`, `strong`, `em`, `u`, `s`, `h2`, `h3`, `h4`, `ul`, `ol`, `li`, `blockquote`, `a`, `img`, `table`, `thead`, `tbody`, `tr`, `th`, `td`, `hr` |
| `a[href]` | Scheme `https:` hoặc `mailto:`. Chỉ `target="_blank"` được giữ, đi kèm `rel="noopener noreferrer nofollow"` |
| `img[src]` | Chỉ `https:`. `width` và `height` phải là số. Không có `src` hợp lệ thì bỏ cả thẻ `img` |
| Thẻ ngoài allowlist | Bỏ thẻ, giữ chữ bên trong (`disallowedTagsMode: 'discard'`, theo README sanitize-html 2.18.1) |
| Kết quả rỗng | Chuỗi chỉ có khoảng trắng hoặc thẻ rỗng → `null` |

Sanitize lại khi render là yêu cầu của site công khai. Trang nhánh đấu (phase 08) không render rich text. Trang nào render HTML từ DB phải sanitize lại trước khi render. Đó là lớp thứ hai, để allowlist đổi không làm dữ liệu cũ thành nguy hiểm.

## Lỗi database (phase 03)

Lỗi DB mà module không bắt sẽ đi qua `mapDbError` (`common/filters/db-error-map.ts`) trong `HttpExceptionFilter`. Thứ tự ưu tiên:
1. Mapper của module đi trước. Lỗi có `code` riêng (ví dụ `IN_USE` từ `rethrowForeignKeyAsInUse`) không bị fallback ghi đè. `HttpException` luôn được xử lý trước `mapDbError`.
2. `mapDbError` kiểm theo thứ tự: xung đột ghi retry được → lock timeout → statement timeout/hủy → bận (503) → mã Prisma (P2025/P2003/P2002).

| Điều kiện (mã Prisma hoặc SQLSTATE) | HTTP | `code` | Ghi chú |
|---|---|---|---|
| P2034; `40P01` (deadlock); `40001` (serialization); message “deadlock detected” | 409 | `CONCURRENT_UPDATE_RETRY` | Client thử lại |
| `55P03` (quá `lock_timeout`) | 409 | `CONCURRENT_UPDATE_RETRY` | Khóa bị giữ quá lâu |
| P2028, P2024, P2037; SQLSTATE `53300`, `57P03`, `57014` (quá `statement_timeout` hoặc bị hủy); lỗi pool “timeout exceeded when trying to connect” hoặc “Connection terminated due to connection timeout” | 503 | `DB_BUSY_RETRY` | Kèm `Retry-After: 2` (`DB_BUSY_RETRY_AFTER_SECONDS`). Hết chỗ trong pool, hết kết nối, hoặc không mở được kết nối |
| P2025 | 404 | `NOT_FOUND` | |
| P2003 | 409 | `IN_USE` | Dữ liệu liên quan đã đổi hoặc đang được dùng |
| P2002 | 409 | `DUPLICATE` | |
| Khác | 500 | `INTERNAL_ERROR` | Thân lỗi cố định, không lộ chi tiết |

- Hai mã retry (`DB_BUSY_RETRY`, `CONCURRENT_UPDATE_RETRY`) là lỗi tạm thời: chờ `Retry-After` (nếu có) rồi thử lại.
- Lỗi đã ánh xạ chỉ log `status`, `code`, `prismaCode` và `sqlState` (đã kiểm định dạng), không log thông điệp gốc của driver. 503 ghi mức `warn` (`database busy`). Lỗi 5xx chưa ánh xạ ghi `error` kèm `safeErrorSummary`.
- `57014` (W3, P16) là 503 `DB_BUSY_RETRY` kèm `Retry-After: 2`, không còn 409. Truy vấn chậm quá `statement_timeout` (API mặc định 15 000 ms) không phải xung đột ghi, nên client chờ rồi thử lại thay vì coi là xung đột. Trước W3 mã này là 409.
- Giới hạn đã biết: P2003 cũng đến từ thao tác không phải xóa; khi đó mã `IN_USE` dễ gây hiểu nhầm.

## Worker và queue

- BullMQ bắt buộc `maxmemory-policy noeviction` trên Redis. Redis dùng chung làm cache có eviction sẽ mất job.
- Mọi khóa Redis và tên queue có tiền tố `QUEUE_PREFIX`, dạng `kamito-tt:<APP_ENV>[:...]`. Prefix sai thì api và worker không khởi động.
- **Job payload chỉ chứa id.** Processor nạp lại bản ghi từ DB, kiểm trạng thái, rồi mới làm việc. Không tin dữ liệu trong payload. Ví dụ: `process-image` chỉ mang `{ mediaId }`.
- Tên queue khai trong `packages/shared/src/queue-names.ts`: `maintenance` (chưa có job), `media` (phase 04), `import` (phase 05), `revalidate` (phase 07), `public-mail` (phase 09).
- **Token không vào queue.** Job `send-public-mail` chỉ mang `{ mailId }`. Token nằm ở bảng `PublicAuthMail` đến khi thư được gửi hoặc hết hạn. Không log token, link, địa chỉ email hay nội dung thư; worker chỉ log id và `outcome`.
- **Job import** (`import`): job id gắn `attemptNo` (`imp-<id>-validate-<n>`, `imp-<id>-commit-<n>`). Job commit mang `attemptNo` trong payload. Worker bỏ qua job có `attemptNo` cũ hơn lượt hiện tại. Chi tiết xem [system-architecture](./architecture-players-and-imports.md#queue-import).
- **Job id cố định khi cần chống trùng:** `media-<mediaId>`. Trước khi `add`, xóa job cũ cùng id (`queue.remove`), vì BullMQ bỏ qua `add` khi job cùng id còn tồn tại.
- **Retry:** job ảnh tối đa 3 lần, backoff exponential từ 5 giây. Lỗi tạm thời (storage, DB) để dữ liệu tạm cho lần sau. Hết lượt thử thì worker đặt trạng thái cuối (`FAILED`) và xóa dữ liệu tạm. Nếu worker chết giữa chừng, job dọn định kỳ đảm nhận.
- **Job lặp:** dùng `upsertJobScheduler` với id cố định (`media-intent-cleanup`), không dùng `setInterval`.
- **Job dọn tài khoản người xem:** `public-auth-retention` (`PUBLIC_AUTH_RETENTION_JOB`) chạy mỗi giờ trên queue `publishing`, xóa dòng hết hạn của `PublicAuthMail`, `PublicSession`, `PublicVerification`. Chi tiết: [auth-and-rbac](./auth-and-rbac.md#tài-khoản-người-xem-public).
- **Revalidate** (queue `revalidate`): `revalidateTagsJobs` (`packages/shared/src/revalidate-job-options.ts`) chia tối đa 200 tag mỗi job, `jobId` duy nhất `reval-<uuid>`, hằng timeout dùng chung `REVALIDATE_ENQUEUE_TIMEOUT_MS`. Lỗi vĩnh viễn (payload sai) không retry. Chi tiết: [cache-revalidation](./cache-revalidation.md#hàng-đợi-và-thử-lại).
- **Producer của API fail fast** (phase 06). Mọi queue producer của api tạo bằng `createProducerQueue` (`apps/api/src/modules/queue/producer-queue.ts`): không offline queue, một lần thử, có error listener pino. Enqueue bọc `addWithTimeout` hoặc `withTimeout` với 2 giây. Không tự `new Queue(...)` trong module mới. Bull-board dùng cùng factory. Log `queue connection error` của producer tối đa một lần mỗi phút cho mỗi tên queue và mỗi logger, có `suppressed` khi báo lại (phase 40a). Retry và fail-fast không đổi.
- **Worker-side producer chưa đổi:** `import-worker.ts` và `publishing-worker.ts` vẫn enqueue revalidate trên kết nối chung (`maxRetriesPerRequest: null`). Giới hạn đã biết, để W8.
- **Dựng lại xếp hạng có dedupe** (phase 06): `rankingRecomputeJob(subEventId)` đặt `deduplication: { id: 'rank-se-<subEventId>', keepLastIfActive: true }`. `jobId` vẫn duy nhất. Khi job đang chờ, enqueue mới bị bỏ (job chờ đọc DB lúc chạy). Khi đang chạy, đúng một lần chạy tiếp theo được xếp. Chi tiết: [architecture-competition-and-public](./architecture-competition-and-public.md#tính-lại-xếp-hạng-và-queue-phase-06).
- **Bỏ qua khi sạch:** queue handler gọi `recomputeSubEvent(..., { skipIfClean: true })`. Nếu không còn dirty mark thì trả outcome `'clean'` ngay, không đọc bản ghi và không ghi ledger. Opt-in, chỉ queue handler dùng. Đường gọi khác vẫn tính lại đầy đủ.
- **Một Prisma client cho mọi worker:** `apps/worker/src/main.ts` tạo một client (`createPrismaClient`, pool `WORKER_DB_POOL_MAX`) và truyền vào từng worker. Pool là ngân sách DB của cả tiến trình: tăng concurrency của job nào thì kiểm lại pool.
- BullMQ là dependency của `apps/api` và `apps/worker` (xem [Toolchain](#toolchain-đã-ghim)). Khi thêm queue mới, kiểm license và mức bảo trì như mục [Thư viện mới](#thư-viện-mới).

## Nghiệp vụ VĐV và import (phase 05)

- **Logic dùng chung nằm trong package, không copy giữa api và worker.**
  - `@kamito/db` (`packages/db/src/domain/`): định danh và mã VĐV, competitor, khóa (`lockSubEvent`, `lockPlayersForShare`, `advisoryLock`...), kiểm đăng ký.
  - `@kamito/shared`: hàm thuần (`normalizePersonName`, `ageOnEvent`, `checkEntryEligibility`), cột import (`ENTRY_IMPORT_COLUMNS`), định nghĩa setting.
  - Module Nest chỉ gọi các hàm này. Không viết lại trong service.
- **Thứ tự khóa là luật bắt buộc.** Advisory lock, rồi dòng `SubEvent` theo id tăng dần, rồi dòng `Player` theo id tăng dần. Đoạn code mới ghi entry hoặc Player phải tuân theo. Lấy khóa sai thứ tự có thể gây deadlock với gộp VĐV và commit import. Đọc lại dữ liệu sau khi đã có khóa, không đọc trước rồi mới khóa.
- **Kiểm tra trùng và sức chứa phải nằm dưới khóa.** Kiểm trước khi khóa rồi ghi là đua điều kiện. Ràng buộc DB (unique, CHECK) là lớp cuối. Lỗi P2002 được map theo tên index (`entry-errors.ts`), không map theo chuỗi thông báo. P2002 không khớp index đã biết được ném lại nguyên trạng.
- **Lỗi nghiệp vụ hợp lệ** trả 422 (hoặc 409 khi xung đột trạng thái), có mảng `issues` tùy chọn. Filter lỗi giữ nguyên `issues` và `fields` trong envelope `{ error: { code, message, ... } }`. Admin UI dùng `issues` để hiện lỗi ngay dưới ô liên quan. Mỗi issue có `code`, `message`, `overridable`, và `playerId` nếu có.
- **Ghi đè** (`overrideReason`) chỉ ADMIN được gửi, và chỉ bỏ qua issue `overridable`. Đăng ký tay lưu lý do vào `Entry.eligibilityOverrideReason`. Import lưu vào `ImportJob.overrideReason` và ghi audit `import.commit.request`.
- **Dữ liệu riêng tư** (SĐT, email, ngày sinh): API chỉ trả khi có `players.update` (`canSeePlayerPii`) ở danh sách và chi tiết VĐV. Lookup, export và dòng import không đưa các trường này vào select. Phần công khai (`GET /public/*`) dùng serializer whitelist và field snapshot test (phase 08), xem [Quy ước API](#quy-ước-api).
- **Đọc file Excel:** chỉ đọc qua stream và đếm byte thật. Không tin kích thước khai trong header zip. Mọi file từ người dùng đều được coi là không tin cậy. Chi tiết và giới hạn: [system-architecture](./architecture-players-and-imports.md#giới-hạn-và-bảo-vệ-file-import).
- **Commit import idempotent.** Dòng `COMMITTED` không được xử lý lại. Lô được commit trong một transaction. Chạy lại sau lỗi không được tạo bản ghi trùng.
- **Mọi INSERT Player trong API đi qua `PlayerCreationService.createInTx`** (`apps/api/src/modules/players/player-creation.service.ts`), gồm `POST /admin/players` và `create-player` của yêu cầu hồ sơ mới. Worker import vẫn dùng `commit-entry-write.ts` riêng. Hàm ghi audit `player.create` kèm ngày sinh và giới tính như admin tạo tay.
- **Ô nhập ngày giờ gắn với giải** (giờ mở và đóng đăng ký, giờ thi đấu) nhập theo giờ treo tường của `Event.timezone`. Server đổi sang UTC bằng `zonedTimeToInstant` và kiểm thứ tự. Đổi múi giờ giải giữ nguyên giờ treo tường, cùng cách với session.
- **Phản hồi công khai và người xem không bao giờ mang thông báo về tư cách** (đủ tuổi, sai giới tính, trùng). Chỉ trả `needsReview` (boolean). Cờ lưu trong DB chỉ là mã, không có thông báo.

## Bốc thăm và vòng bảng (phase 06)

- **Engine là hàm thuần.** `packages/competition-engine/src/` không import Prisma, Nest hay Node I/O, và không gọi `Date` hay `Math.random`. Ngẫu nhiên chỉ đi qua `createRng(seed)`. Seed được truyền vào từ api: `randomBytes(16)` khi sinh nháp và khi xếp suất vòng loại. Test viết cạnh file nguồn (`*.test.ts`), chạy bằng Vitest, không cần DB.
- **Ngoại lệ có chủ đích:** `placementSeed` của `place-qualifiers` được sinh mới mỗi lần và ghi audit, không dùng `randomSeed` của nhánh. Lý do ghi trong [draws-and-groups](./draws-and-groups.md#vòng-loại-và-nhánh-chính).
- **`expectedVersion` là bắt buộc trên mọi thao tác ghi nhánh** (swap, publish, delete, place-qualifiers, unpublish, replace-entry, withdraw-entry, sửa thể thức vòng). Lệch → 409 `DRAW_VERSION_CONFLICT` kèm `currentVersion`. Sinh nháp mới khi đã có nháp cùng loại cũng bắt buộc `expectedVersion`. Nếu thiếu, trả cùng mã lỗi (không ghi đè lặng lẽ). Ngoại lệ không có version: `POST /groups/:id/recompute` (idempotent). Nhập hạng tay dùng `Group.version` với `GROUP_VERSION_CONFLICT`.
- **Khóa trước khi đọc.** Mọi thao tác ghi nhánh mở bằng `loadDrawLocked` (SubEvent, Draw, rồi mới kiểm version). Thao tác bảng dùng `lockForWrite` (Draw, rồi `lockGroups` theo `id`). Không lấy khóa Draw trước SubEvent. Thứ tự đầy đủ: [system-architecture](./architecture-competition-and-public.md#bốc-thăm-và-vòng-bảng-phase-06).
- **Thao tác có xem trước dùng `executeOperation`** (`apps/api/src/modules/draws/draw-impact.ts`). Logic nằm trong một hàm chạy trong transaction, `dryRun` ném `DryRunAbort` để rollback. Không viết nhánh logic riêng cho dry run. Lỗi nghiệp vụ có `code` trả `allowed: false` với `blockedCode`. `DRAW_VERSION_CONFLICT` và `VALIDATION_FAILED` không bị nuốt.
- **Lý do thao tác sau công bố** dùng hằng số trong `@kamito/shared` (`DRAW_REASON_MIN_LENGTH`, `DRAW_REASON_MAX_LENGTH`). UI import cùng hằng số, không tự khai báo lại.
- **Đưa VĐV vào một phía trận** phải gọi `settleDeferredWalkover` sau khi ghi (xem [walkover treo](./draws-and-groups.md#walkover-treo)). Quên gọi làm walkover treo không được hoàn tất.
- **Mã trận** lấy từ `allocateMatchNumbers` dưới khóa dòng `EventMatchCounter`. Không tự đếm `matchNo` từ `max + 1`.
- **Lỗi engine** là `DrawParamsError(code, message, details?)`; `details` là các trường có kiểu (ví dụ `groups`) để API không phải đọc câu tiếng Anh. `runEngine` đổi thành 422 với cùng `code`. Không ném lỗi engine ra thẳng.
- **Nhãn vòng chỉ qua parser.** Mã vòng đọc bằng `describeRoundCode` (`packages/competition-engine/src/round-codes.ts`), nghịch đảo của các hàm sinh mã. Admin (`roundTitle`), client (`roundLabel`) và bảng xếp hạng client (`rankingStageLabel`, phase 40d) đều gọi hàm này. Không tách chuỗi `QF-`, `GR`, `R` bằng regex riêng trong màn mới. Ngoại lệ duy nhất là nhánh dự phòng cho mã `R{n}` tự khai (ví dụ R8, R24), vì parser chỉ nhận `R{n}` với n ≥ 16 và n là lũy thừa của 2. Bảng nhãn: [draws-and-groups](./draws-and-groups.md#nhãn-vòng-phase-05).

## Lịch và nhập tỷ số (phase 07)

- **Thứ tự khóa:** `SubEvent` → `Draw` → `Group` → `EventSession` → `Match`. Lịch dùng `lockScheduleScope` (`apps/api/src/modules/scheduling/schedule-locks.ts`), nhập tỷ số dùng `loadMatchLocked` và `loadMatchLockedAcrossDraws`. Đoạn code mới khóa `EventSession` hoặc `Match` phải theo đúng thứ tự này. Chi tiết: [system-architecture](./architecture-competition-and-public.md#thứ-tự-khóa-phase-07).
- **Hai khóa phiên bản tách nhau:** `scheduleVersion` cho lịch, `Match.version` cho kết quả. Không dùng một cột cho cả hai.
- **Giờ trận:** tính lại bằng `recomputeSessionTimes` (một câu UPDATE theo tập giá trị) sau mọi thao tác đổi ô hoặc giờ. Trận `LIVE` và `OFFICIAL` giữ `scheduledAt`.
- **Timeout tường minh:** transaction xếp lịch và nhập tỷ số khai `SCHEDULE_TX_TIMEOUT_MS` hoặc `MATCH_WRITE_TIMEOUT_MS` (30 giây). Không dùng mặc định 5 giây của Prisma.
- **Giải phóng ô:** khi trận không còn đấu được (void, bỏ công bố, dựng lại nhánh), phải gọi `releaseScheduleSlots`. Thiếu lời gọi thì session không xóa được và ô bị chiếm.
- **Xung đột lịch chỉ cảnh báo:** `computeScheduleConflicts` không được dùng để chặn xếp lịch.
- **Múi giờ:** lưu instant UTC, đọc theo múi giờ của giải. Đổi múi giờ gọi `reconvertSessionsTimezone` trong cùng transaction với thao tác đổi.
- **Ảnh hưởng khi mở lại tỷ số:** chỉ tính ở `computeReopenImpact` (`packages/competition-engine/src/reopen-impact.ts`). Không viết lại logic này trong service.
- **Xếp tự động:** áp dụng chạy READ COMMITTED, khóa `SubEvent` và `EventSession` trước rồi mới đọc snapshot. Không đổi sang SERIALIZABLE, vì snapshot sẽ cũ hơn lúc khóa. Chi tiết: [scheduling](./scheduling.md#xếp-tự-động-và-áp-dụng).

Chi tiết: [scheduling](./scheduling.md), [match-results](./match-results.md).

## Ghi sau commit và CommittedWriteRunner (nhóm C)

Sáu mutation ghi trận (`start`, `unStart`, `saveProgress`, `confirm`, `amend`, `reopen`) và CRUD danh mục đi qua `CommittedWriteRunner` (`apps/api/src/common/write/committed-write-runner.ts`, module `CommittedWriteModule`). Ghi trận gọi qua `MatchWriteRunner` (`modules/match-results/match-write-runner.ts`).

```ts
return this.committed.run(
  async (tx) => ({
    data: await this.query.detail(matchId, tx), // đọc trong transaction, trước commit
    tags: () => CACHE_TAGS[mutation](ctx),      // hàm: chạy sau commit
    rankingSubEventIds: [subEventId],           // đánh dấu dirty trong cùng transaction
  }),
  { timeout: MATCH_WRITE_TIMEOUT_MS },
);
```

| Quy tắc | Lý do |
|---|---|
| Dựng `data` từ `tx`, không đọc qua `this.prisma` sau commit | Response không có đoạn đọc sau commit |
| Tag và enqueue xếp hạng sau commit, mỗi cái trong guard riêng, không ném lỗi | Commit xong thì không được trả 500. Một tail lỗi không làm mất tail kia |
| Lỗi tail thêm `PUBLIC_REFRESH_DELAYED` hoặc `RANKING_RECOMPUTE_DELAYED` vào `warnings` | Admin hiện qua helper ở mục [Cảnh báo ghi](#cảnh-báo-ghi-warnings) |
| `tags` là hàm khi cần đọc DB để dựng tag | Hàm chạy sau commit nên thấy dữ liệu đã commit |
| Đánh dấu xếp hạng trong transaction (`markRankingDirty`) | Dirty mark còn lại nếu enqueue lỗi. Quét dirty là lưới an toàn |

- **Khóa dòng danh mục** (`common/crud/catalog-row-lock.ts`): update khóa `FOR NO KEY UPDATE`, delete khóa `FOR UPDATE`. Delete dùng `FOR UPDATE` để insert con đang chạy (FK xin `KEY SHARE`) xong trước, rồi kiểm tra "đang dùng" mới thấy dòng đó.
- **Đổi loại môn và tạo nội dung** (`disciplines/discipline-kind-lock.ts`, 38b): đổi `competitorKind` khóa dòng `Discipline` `FOR UPDATE` trước khi đếm nội dung. Tạo nội dung (create, bulkCreate) khóa `FOR KEY SHARE` theo id tăng dần, rồi kiểm lại luật đội và `assertRankingListFits` trong cùng transaction. Hai thứ tự xung đột nên đúng một bên thắng: chèn trước thì đổi loại bị 409; đổi trước thì chèn áp luật mới.
- **`rankingSubEventIds`:** runner đánh dấu dirty (`markRankingDirty`: khóa SubEvent theo id tăng dần rồi `GREATEST`) cho **mọi** id được truyền, không chỉ enqueue. Chỉ truyền id thật sự nợ recompute: truyền cả sub-event đã dirty sẽ khóa chúng (chờ writer ngày thi đấu) và đẩy mốc dirty lên, làm job đang chạy không xóa được mốc.
- **Hook danh mục `rankingTargets(tx, before, after)`** (`common/crud/catalog-crud.ts`, mặc định `[]`): chỉ chạy trong `updateRefreshed`. Trả id sub-event cần recompute sau khi sửa (đọc trong transaction); runner đánh dấu và enqueue. `RankingListsService` trả các sub-event gắn với bảng khi `validityDays` hoặc `groupStageByRank` đổi, ngược lại `[]`.
- **Đã chuyển sang runner (P36a, P36c):** content, sponsor-order, media; ranking-rules save, ranking-snapshot publish, ranking-lists update, recompute request, auto-schedule apply, scheduling, sessions. Service trong `RankingJobsModule` không inject được runner (module runner import `RankingJobsModule`); route recompute nằm ở `RankingRecomputeModule`.
- **Đã chuyển sang runner (P36b):** entries (tạo, sửa, hàng loạt), events, groups (xếp hạng tay, tính lại; view đọc trong transaction), draws (công bố, xếp suất vòng loại và đội đi tiếp, sửa sau công bố), players (tạo, sửa, gộp; view đọc trong transaction), sub-events, bàn của địa điểm (sửa). Service đã ghi sẵn dirty trong transaction (entries, events, draws) vẫn truyền id cho runner; đánh dấu lần hai trong cùng transaction không đổi gì.
- **Tail còn viết tay:** `EntryCreationService.afterCommit` và `PlayerCreationService.afterCommit`, dùng bởi duyệt đăng ký và duyệt hồ sơ mới (transaction của luồng đăng ký online, thuộc P37). Tạo, xóa và tạo hàng loạt bàn của địa điểm không có tag công khai nên không có tail. Route ghi mới dùng runner, không viết tail tay.

## Route ghi admin mới phải đăng ký tag

- Mọi route `POST`, `PUT`, `PATCH`, `DELETE` dưới `/admin` phải có một dòng trong `ROUTE_TAG_RULES` (`apps/api/src/modules/revalidation/route-tag-coverage.ts`): `tags(...)` hoặc `none(lý do)`.
- Route làm đổi thứ trang công khai hiển thị: thêm mutation vào `CACHE_TAGS` (`cache-tags.ts`), gọi `RevalidationEnqueueService.enqueue` **sau commit**, và đặt tên mutation đó trong mã nguồn. Thiếu bất kỳ bước nào thì `apps/api/test/cache-tags-coverage.e2e-spec.ts` rớt.
- `none` phải nêu lý do cụ thể, và lý do phải đúng với code. Test chỉ kiểm có lý do, không kiểm lý do đúng hay sai. Người review phải đối chiếu code. Đã có một lý do sai (xem [cache-revalidation](./cache-revalidation.md#khe-hở-đã-biết)).
- Lỗi enqueue không rollback thao tác đã commit. Không gửi tag bên trong transaction.
- Route mới trả `warnings` thì admin hiện qua helper ở mục dưới.
- Hàm dựng tag dùng chung tách ra file riêng cạnh `cache-tags.ts` (`match-tag-builders.ts`, `match-stream-tags.ts`), để `cache-tags.ts` giữ dưới 200 dòng. `cache-tags.ts` chỉ import và ánh xạ mutation.

### Cảnh báo ghi (warnings)

- Mọi mutation trả `warnings` phải hiện qua `apps/admin/src/api/write-warnings.ts`: `showWarnings(message, warnings)` và `warningsOf(response)`. Không tự đọc `warnings` ở từng trang.
- Mã mới thêm vào `WARNING_LABELS`. Mã chưa có nhãn thì hiện đúng chuỗi mã, nên nhãn nên được thêm trước khi đưa route ra.
- Nhãn nói "Đã lưu". Chỉ dùng cho thao tác có ghi dữ liệu. Thao tác chỉ gửi lệnh (ví dụ "Làm mới trang công khai") cần nhãn riêng.

## Request và ghi ở admin (phase 04)

- **Chọn công cụ theo màn.** Danh sách và form CRUD dùng Refine (resource, `useTable`, form). Màn tùy biến (modal quyết định, thao tác nhiều bước, màn có polling) dùng TanStack Query và `useApiMutation` (`apps/admin/src/api/use-api-mutation.ts`) cho mọi ghi. Ghi mới không gọi `apiFetch` trực tiếp trong component. Các ghi viết tay còn lại chuyển ở W8.
- **Timeout** (`apiFetch`, `apps/admin/src/api/http-client.ts`): GET/HEAD 30 giây, ghi 75 giây, gọi trong trận truyền `MATCH_DAY_WRITE_TIMEOUT_MS` (20 giây). Bảng hằng số: [settings hay env](#settings-hay-env-hằng-số-giữ-trong-code-có-chủ-đích). `timeoutMs: 0` tắt timeout. Caller hủy (React Query) nhận `AbortError`, không nhận `TIMEOUT`.
- **Lỗi `TIMEOUT`** mang `kind: 'timeout'` và câu "Thao tác có thể đã được lưu, kiểm tra lại trước khi gửi lại". Timeout không bật banner mất kết nối.
- **Không rõ kết quả.** Với `kind` `offline`, `timeout` hoặc `conflict`, `useApiMutation` gọi `reconcile` nếu màn khai báo. Nếu `reconcile` trả bản ghi đã lưu, toast là "Đã lưu" và thao tác coi như thành công. Không có `reconcile` thì hiện lỗi, người dùng tự kiểm.
- **Toast sau ghi.** Toast thành công (`successText`, nếu khai) và toast cảnh báo (`showWarnings` cho `warnings` của cùng response) hiện cùng lúc, theo thứ tự đó. Lỗi sau ghi (invalidate, `onSuccess`) chỉ ghi console, không biến thành lỗi ghi. Màn có lỗi inline khai `toastErrors: false` và hiện `problem.text`.
- **Polling nền.** Polling không do người dùng bấm gọi `apiFetch(path, { background: true })`. Với GET/HEAD, request gửi header `x-kamito-background: 1` (`ADMIN_BACKGROUND_HEADER`, `packages/shared/src/public-api.ts`). API vẫn kiểm phiên nhưng không ghi `lastSeenAt`, nên polling không kéo dài phiên không thao tác. Header bị bỏ qua với mọi method khác. Đang dùng: `re-login-modal`, danh sách nhập tỷ số (`use-results-list.ts`) và lưới session hôm nay (`use-session-grid-matches.ts`). Chưa dùng, chuyển ở W8: `use-ranking-date-context.ts` (60 giây), `snapshot-jobs-tracker.tsx`, `use-import-job.ts`, đếm tin liên hệ (`contact-message-list.tsx`).
- **Hết phiên giữa lúc làm việc.** `SESSION_IDLE_TIMEOUT`, `SESSION_EXPIRED`, `UNAUTHORIZED` mở modal đăng nhập lại, giữ nguyên form đang nhập. Đăng nhập đúng tài khoản thì thao tác được thử lại một lần. `ACCOUNT_DISABLED` không qua modal: về `/login` kèm lý do. Chi tiết: [auth-and-rbac](./auth-and-rbac.md#admin-hết-phiên-giữa-lúc-làm-việc).
- **Mất kết nối.** Banner "Mất kết nối" (`apps/admin/src/layout/offline-banner.tsx`) hiện khi trình duyệt báo offline hoặc request gần nhất trả `NETWORK_ERROR`. Banner ẩn ngay khi có một phản hồi từ máy chủ.

## Xếp hạng (phase 09)

- **Hằng độ dài lý do và ghi chú** nằm trong `@kamito/shared` (`packages/shared/src/ranking-limits.ts`): `RANKING_REASON_MIN_LENGTH`, `RANKING_REASON_MAX_LENGTH`, `RANKING_NOTE_MAX_LENGTH`. API DTO và form admin cùng import, không viết lại số.
- **"Hôm nay" của nghiệp vụ** lấy từ `rankingToday(settings)` (`apps/api/src/modules/ranking-jobs/ranking-today.ts`), theo `event.defaultTimezone`. Admin đọc `{today, timeZone}` từ `GET /admin/ranking/context` qua `useRankingDateContext`, làm mới khi mở màn/modal và mỗi phút; ngày mặc định, giới hạn chọn ngày và nhãn "Hết hạn" cùng dùng mốc này. Không suy ngày nghiệp vụ từ UTC server hoặc múi giờ máy người dùng. Trường chỉ có ngày giữ nguyên ngày lịch khi hiển thị.
- **Ràng buộc nghiệp vụ kiểm ở API.** Lưu ma trận từ chối `effectiveFrom < today`; điểm thủ công từ chối `earnedAt > today`; dựng bản nháp và công bố kỳ chốt từ chối `asOfDate > today`. Lỗi 422 gắn đúng trường. Kiểm khi công bố áp dụng cả bản nháp cũ đã tồn tại trước guard; `disabledDate` của admin hỗ trợ người nhập.
- **Theo dõi tác vụ dựng bản nháp:** chỉ `completed` kèm `snapshotId` của đúng job là thành công. Giữ lỗi worker, lỗi mạng/HTTP, 404 và completed thiếu kết quả trên màn hình; cho hỏi lại cùng job hoặc mở lịch sử kỳ chốt. Không tự tạo job mới hoặc chuyển sang bản nháp khác khi trạng thái chưa rõ.

- **Phương pháp xếp hạng (09b).** `RankingList.method` chọn nguồn số: `PLACEMENT` từ sổ điểm, `ELO` từ phát lại trận (`replayElo` trong `packages/ranking-engine/src/elo-rating.ts`, hàm thuần). Nhãn và luật hiển thị đọc từ `RankingSnapshot.method`, không đọc từ cấu hình đang sửa. Chỗ so kỳ trước (tóm tắt, dòng, `previousRank` của worker) lọc cùng phương pháp; riêng bước công bố so với mọi phương pháp. Không thêm nhánh ELO vào luồng PLACEMENT.

## Xếp hạng và hồ sơ công khai (phase 10)

- Điểm công khai chỉ đọc kỳ `PUBLISHED` mới nhất của bảng đang bật. Dùng breakdown đã lưu trong snapshot; không đọc ledger sống để dựng chi tiết điểm, không cắt khoản điểm theo ngân sách payload.
- Breakdown nội bộ giữ `eventId` để kiểm phạm vi giải nguồn theo định danh ổn định. Public không xuất id; tên/điểm giữ giá trị đã chốt, link theo slug hiện tại của cùng id. Snapshot cũ thiếu id phải che nhãn/link thay vì tin slug có thể được tái sử dụng; không sửa kỳ đã công bố.
- URL hồ sơ sinh từ `publicPlayerSlug(playerId)`, dạng `p-<UUID>`; parser dùng `publicPlayerIdFromSlug`. Không xuất `Player.slug` ra public vì slug cũ có thể chứa tên thật. Whitelist tên tôn trọng `publicDisplayName`; tên thật tiếng Anh bị che khi có tên thay thế.
- `isActive && isPublicProfile && !mergedIntoId` mới có link và ảnh hồ sơ. Hồ sơ ẩn trả null; slug cũ/đã gộp chỉ redirect khi đích còn công khai. Profile không có SĐT/email/ngày/năm sinh. Tuổi chỉ khi setting bật; `noindex` phải vào metadata. Chưa có JSON-LD `Person` và sitemap VĐV.
- **Một predicate hồ sơ công khai (phase 40c).** Điều kiện `isActive && isPublicProfile && !mergedIntoId` nằm ở `apps/api/src/modules/public-scope/public-player-privacy.ts` (`PUBLIC_PROFILE_WHERE`, `publicProfileSql`, `hasPublicProfile`, `PUBLIC_PLAYER_NAME_SELECT`). Danh sách, hồ sơ, kết quả, bảng đấu và yêu cầu liên kết VĐV dùng chung nó; không viết lại điều kiện trong module mới. Kết quả và thành tích VĐV tra danh sách `entryId` trước (`public-player-results-where.ts`), rồi lấy trang và tổng trong một `$transaction` REPEATABLE READ. Bằng chứng EXPLAIN cho đường này chỉ có trên fixture nhỏ (Match 23, Entry 24); chưa có số liệu hiệu năng trên dữ liệu lớn, nên không dùng từ "nhanh hơn" trong tài liệu.
- Phân trang và `sort=name|rank` chạy ở DB trước LIMIT/OFFSET; lọc tên qua `normalizedPublicName`. `q` tối đa `PUBLIC_SEARCH_MAX_LENGTH`; CLB dùng chung `PLAYER_CLUB_MAX_LENGTH` (200) ở DTO và API, tránh cắt khác nhau giữa nơi ghi và nơi lọc.
- Loader revalidate VĐV phải chứa cả slug cũ và định danh `p-<UUID>` cho entry, trận, nhánh, import, kỳ công bố; giữ tag chung theo `lib/public-data.ts`. Lưu ma trận quy tắc gửi `rankingRules.write` vì tab điểm theo vòng đọc quy tắc trực tiếp.
- `sendPublicJson` dùng gzip gốc của Node cho rankings; SSR yêu cầu gzip. Ngân sách 80 KiB áp cho body HTTP sau nén, kiểm cả bytes và đủ breakdown bằng HTTP thật; không coi fixture một khoản điểm là bằng chứng cho hồ sơ nhiều giải.

## Chấm điểm từng quả và khóa (V4)

- **Công tắc chế độ đọc bằng `FOR KEY SHARE`, không `FOR SHARE`.** `FOR SHARE` xung đột với `FOR NO KEY UPDATE` mà mọi `tx.event.update` lấy. PATCH giải khóa SubEvent sau khi đã update Event, nên hai luồng có thể chờ nhau theo vòng và deadlock (đã tái hiện ở 04c-1, N1). `FOR KEY SHARE` vẫn xung đột với `FOR UPDATE` của lệnh đổi mode, nên giữ được ràng buộc "không đổi mode khi có trận LIVE".
- **Kiểm đổi mode là bước cuối của PATCH giải**, sau mọi bước khóa SubEvent (`assertModeSwitchable`). Đặt sớm hơn là tạo lại vòng khóa đó.
- **Hàng đợi phía client khử theo khóa, không theo số lượng.** Sau một lô được nhận, bỏ đúng các `clientKey` đã gửi. Bỏ theo số lượng sai khi hàng đợi đã đổi lúc lô đang bay (điểm bị mất khi tải lại trang, 04c-2 N1, sửa ở `f819d63`).
- **Cắt hàng đợi theo lỗi phải khớp đúng thao tác.** Khi 422 `SCORE_INVALID` đến, cắt từ thao tác bị từ chối trở đi và giữ các điểm trước đó. Bản sửa hiện chọn SET đầu tiên trong lô, nên có thể cắt nhầm khi lỗi đến từ một điểm kết thúc ván. Đây là mức thấp, còn mở (N3 của 04c-2).
- **Mã lỗi 409 mang `state`** khi phía điện thoại cần đồng bộ lại. Không thêm vòng tự đồng bộ không có điểm dừng: `POINT_SEQ_CONFLICT` do lệch nhật ký cần SET để sửa, đồng bộ lại không đủ.

## Frontend

- **Client (Next.js):**
  - App Router, mọi trang nằm dưới `src/app/[locale]/`. Locale hợp lệ: `vi`, `en` (`src/i18n/locales.ts`). Mặc định `vi`.
  - Danh sách, tìm kiếm, lọc, phân trang: render ở server (Server Component + `searchParams`). Không tải toàn bộ dữ liệu về trình duyệt rồi lọc bằng JS.
  - `next.config.ts` dùng `output: 'standalone'`, `outputFileTracingRoot` là root monorepo.
  - Dữ liệu công khai chỉ đọc qua `publicGet()` (`lib/api-client.ts`, chỉ chạy trên server). Tham số đưa vào URL phải qua regex trước khi gọi API, để `..` hay `/` không đi ra khỏi `/public`.
  - Dữ liệu tài khoản người xem (phiên, thông tin, thao tác) không đi qua `publicGet()` và không vào cache Redis công khai. Chỉ đi qua `callPublicAuth()` và `getPublicSession()` (`lib/public-auth/`, chỉ server); cookie chuyển cho trình duyệt bằng `relaySetCookies()`. Chi tiết: [public-site](./public-site-account-viewer.md#tài-khoản-người-xem).
  - Tham số query công khai (lọc, trang, năm) đi qua `toQuery()` (`lib/public-query.ts`) trước khi gọi fetch có cache. Chỉ giá trị được luật của khóa chấp nhận mới vào URL gọi API, theo thứ tự khóa cố định. Cache phản hồi/tag nằm ở Redis dùng chung; query rác không được tạo vô hạn khóa.
  - Mọi trang hiển thị nội dung gọi `pageMetadata()` hoặc `eventPageMetadata()` (`lib/page-metadata.ts`). Trang chỉ chuyển hướng và `not-found` được miễn. Không tự viết `metadata` lẻ trong từng trang.
  - Trang có `q` (tìm kiếm tự do) dùng policy `none`, không cache. Trang còn lại chọn `standard` hoặc `matchday` trong `publicGet()`.
  - Trận đang và sắp diễn ra (trang chủ, trang giải) đi qua `loadNowAndNext()` (`lib/load-now-and-next.ts`) và một component `NowAndNextMatches`. Không viết lại cặp fetch live/upcoming trong từng trang (phase 40d).
  - Chữ trang giải có nhắc ván hoặc bàn dùng token `{@Game}`, `{@game}`, `{@Games}`, `{@games}`, `{@Court}`, `{@court}` trong `vi.json`/`en.json`; `getDictionary(locale, event.sport)` thay token một lần khi nạp (`fillSportTermsDeep` của `@kamito/shared`). Không viết cứng "ván"/"bàn" vào component. Môn lạ hoặc thiếu = bóng bàn.
  - `error.tsx` và `not-found.tsx` là client component: chữ lấy từ `i18n/boundary-copy.ts`, không import `getDictionary()`, để không đưa cả `vi.json` và `en.json` vào trình duyệt. Test so sánh với hai file JSON, nên đổi chữ phải sửa cả hai nơi (phase 40d).
  - Env client đọc theo request (`lib/server-env.ts`), không lúc build: Docker build không có env runtime.
  - Route nội bộ (`/api/revalidate`) kiểm Host ở `proxy.ts` và ở route. Secret so bằng `timingSafeEqual` trên SHA-256.
- **Admin (Vite + React + antd):**
  - Không đọc URL từ biến build-time. Đọc `/config.json` lúc chạy (`runtime-config.ts`). Container sinh file này khi start.
  - Chỉ gọi `/api/v1/admin/*` và `/api/v1/auth/*`. Cùng khớp với proxy trong `vite.config.ts` và nginx.
  - Ô tải ảnh, ô rich text, ô slug, và hộp xác nhận hành động nguy hiểm là component dùng chung trong `components/`. Không viết lại trong từng resource.
  - Danh sách sắp thứ tự dùng `SortableListField` (`components/sortable-list-field.tsx`), ô tìm kiếm có trễ dùng `useDebouncedValue` (`components/use-debounced-value.ts`). `AuthGate` (`components/auth-gate.tsx`) chỉ đẩy về `/login` khi `/auth/me` trả 401; lỗi khác hiện nút thử lại.
  - Lựa chọn lọc được nhớ trong localStorage theo khóa `kamito.admin.<khu vực>.<tên>` (ví dụ `kamito.admin.results.status`). Storage bị chặn thì lựa chọn chỉ không được nhớ, trang vẫn dùng được.
  - CSS in ấn nằm trong module riêng của trang (`match-sheets-print.module.css`), không đặt global, để không làm đổi kiểu của các trang admin khác.
  - Danh mục có quyền khác `tournaments` gọi `useCatalogAccess(permission)`. Lọc phụ của danh sách chọn gọi `useCatalogRows(resource, filters)`. Mặc định chỉ lấy dòng đang hiện, `isActive: ''` thì lấy cả dòng đã ẩn.
- **Design token:** sửa màu, bo góc, khoảng cách ở `packages/ui-tokens/src/tokens.ts`. Không hard-code hex trong component.
  - `tokens.css` sinh bởi `scripts/write-tokens-css.mjs` lúc build. Client import qua `@kamito/ui-tokens/tokens.css`.
  - Theme antd lấy từ `@kamito/ui-tokens/antd-theme`.
  - Màu theo hạng giải hoặc loại giải là dữ liệu động (`colorHex` trong DB), không phải token.

## Song ngữ, SEO và log (phase 12)

- Dữ liệu CMS có nhãn nghiệp vụ vi/en qua schema/DTO/admin/public whitelist/SSR; dùng fallback vi khi bản en trống. Không làm mất tóm tắt chỉ có tiếng Anh. `Article.categoryEn`, `Video.durationTextEn`, `StaticPage.footerGroupEn` đi qua migration nullable. Nhãn bộ lọc lấy từ setting động `news.categoryLabelsEn`, chỉ dùng own-property có kiểu chuỗi và mã chuyên mục được cấu hình; không hardcode bản dịch trong component.
- Metadata tập trung ở `page-metadata.ts`, JSON-LD qua helper an toàn, URL canonical/hreflang cùng nguồn dữ liệu. Sitemap runtime phải kiểm public scope và cả giới hạn 50.000 URL lẫn 50 MiB UTF-8 sau escape/wrapper; đây là giới hạn giao thức, không phải tham số nghiệp vụ. Tách index/chunk thay vì truncate; chunk không hợp lệ trả 404 và không cache. Root/chunk bỏ qua thương lượng locale nhưng vẫn dùng ngân sách search động hiện có; header prefetch không bỏ qua giới hạn. Không thêm hồ sơ VĐV vào sitemap/`Person` khi gate đồng ý công khai chưa chốt.
- Log HTTP dùng allowlist request id, method, route template và status. Không log raw URL/query, headers, body, IP, tokens, email, error message/stack/cause. Dùng `safeErrorSummary` cho loại/mã cho phép; Better Auth và worker giữ ngữ cảnh cố định. Prisma mặc định `log: []`; opt-in chỉ khi có mục đích rõ và không chứa dữ liệu nhạy cảm. Probe SQL lỗi phải có negative control để chứng minh phép kiểm phát hiện được rò rỉ.
- CSP client mặc định report-only (`CSP_MODE`). Job `client-e2e` chạy `enforce` trên build production nên lỗi CSP bị bắt trước deploy. Bật enforce trên staging hay production vẫn là quyết định vận hành, không chỉ dựa vào test header. Cần nonce/script policy, nguồn media hợp lệ và báo cáo staging sạch. Collector chỉ giữ origin/scheme marker/directive cho phép, không ghi nguyên báo cáo.
- Fixture CMS/public browser phải nhận `DATABASE_URL` process-only là PostgreSQL local có tên kết thúc `_test` và `MIGRATE_CONFIRM_TARGET` khớp chính xác `host:port/database`; root `.env` trỏ dev bị từ chối có chủ đích. Đặt `APP_ENV=test`, `QUEUE_PREFIX=kamito-tt:test`, không sửa root `.env` hoặc chạy fixture ghi đồng thời trên cùng DB. Migrate/seed theo [deployment guide](./deployment-e2e-testing.md#playwright-e2e-client), không dùng `prisma db push`.
- Báo cáo phải tách unit, API tích hợp, browser, mock và staging; không cộng các lượt chạy đè cùng test. Kết quả local không thay cho Lighthouse/axe/load, container, S3/CDN, rollback/restore hoặc luồng giải 8 bước.

## Chữ song ngữ ở admin

- Admin có hai ngôn ngữ, `vi` (mặc định) và `en`, không dùng thư viện i18n. Mỗi màn có một object chữ viết bằng `defineCopy({ vi: {...}, en: {...} })` (`apps/admin/src/i18n/define-copy.ts`); thiếu key tiếng Anh thì typecheck báo lỗi. Component gọi `useCopy(COPY)`, code ngoài React (http client, auth provider) gọi `pickCopy(COPY)`.
- Giữ nguyên chuỗi tiếng Việt đang có, chỉ thêm bản `en` bên cạnh. Không dịch tên giải, tên người, nhãn setting và lỗi API.
- File chữ có test chạy bằng node phải import bằng đuôi `.ts`. Mục menu mới cần nhãn trong `layout/menu-labels-en.ts`; thiếu thì menu giữ nhãn tiếng Việt và unit test `admin-locale.test.mjs` báo thiếu.
- Thuật ngữ: Giải đấu = Tournaments, Nội dung = Events, Vận động viên = Players, Xếp hạng = Rankings. Câu viết sentence case, có dấu chấm cuối như bản tiếng Việt.

## Theo dõi lỗi và job (nhóm D, E)

Vận hành và endpoint: [deployment-guide](./deployment-guide.md#theo-dõi-lỗi-và-cảnh-báo-job). Quy tắc khi sửa code:

- **Một nơi cấu hình.** Mọi runtime khởi tạo SDK qua `packages/shared/src/error-tracking.ts` (`errorTrackingOptions`, `nodeErrorTrackingOptions`, `browserErrorTrackingOptions`, `createErrorReporter`). Không gọi `Sentry.init` trực tiếp trong app.
- **Tắt khi không có DSN.** Không DSN thì không `init`, `report` là no-op, và trình duyệt không tải chunk SDK.
- **Allowlist.** `scrubErrorEvent` chỉ giữ khóa event trong `KEEP_EVENT_KEYS`; tag thuộc `service`, `route`, `route_type`, `queue`, `job` và giá trị không chứa `@ ? = &`; `server_name` chỉ là tên dịch vụ đã biết. Không gửi message, request, user, breadcrumbs, extra hay contexts. Trường mới phải vào allowlist kèm test âm trong `packages/shared/src/error-tracking.test.ts`.
- **Không tracing, không trace header, không session telemetry.** Không đặt `tracesSampleRate`, kể cả `0`, vì SDK vẫn cài tích hợp tracing. `tracePropagationTargets: []`. Browser lọc `BrowserSession`; Node bỏ `ProcessSession` và dùng `httpIntegration({ sessions: false })`, giữ các tích hợp xử lý lỗi còn lại. Test collector phải đặt release để bắt cả hành vi SDK tự suy release từ `GITHUB_SHA` trong CI.
- **Unhandled rejection strict** ở Node (api, worker, client server): `onUnhandledRejectionIntegration({ mode: 'strict' })`. Process vẫn thoát như khi không có SDK. Không đổi sang `warn`.
- **Báo lỗi job.** Worker chỉ báo lỗi job cuối cùng (hết attempts hoặc `UnrecoverableError`), mỗi job một lần. Sự kiện `error` của worker giới hạn 60 giây mỗi hàng đợi. Lỗi tạm thời đang retry không báo.
- **Giới hạn báo cáo của api (phase 40a).** Sáu mã `QUEUES_UNAVAILABLE`, `QUEUE_UNAVAILABLE`, `DB_BUSY_RETRY`, `SERVICE_UNAVAILABLE`, `RECEIPT_UPLOAD_UNAVAILABLE`, `CLIENT_ABORTED` chỉ gửi một báo cáo mỗi mã mỗi 60 giây cho mỗi tiến trình (`common/filters/error-report-throttle.ts`). Giới hạn chỉ áp dụng cho báo cáo; dòng log vẫn ghi từng request. Mã 5xx khác vẫn báo từng lần. Client ngắt giữa chừng request (upload) được log `warn` `client aborted request`, giữ status đã trả, không ghi `error`. Thân lỗi bull-board không bao giờ chứa thông điệp của driver. Bộ đếm `suppressed` ở dòng log là số lần bị chặn từ lần báo trước của cùng mã, nên số đếm của một đợt lỗi trước có thể mang sang lần báo sau (phase 40a, L6); đọc nó như "đã có bao nhiêu lần bị nén", không phải số lỗi của request hiện tại. Khi đóng module queue (teardown e2e), hai spec `bull-board-redis-dropped` và `bull-board-redis-down` còn ghi dòng `Stream isn't writeable and enableOfflineQueue options is false`. Test vẫn đạt; dòng này do ioredis ghi lúc đóng kết nối đã rớt, chưa được tắt trong code (phase 40e ghi nhận, không đổi hành vi).
- **Heartbeat và shutdown.** Heartbeat không ghi khi Redis chưa sẵn sàng. `stopAll` (`worker-shutdown.ts`) dừng các worker song song, có deadline `WORKER_SHUTDOWN_DEADLINE_MS`, rồi disconnect Prisma và Redis một lần. Thoát `1` nếu có dừng lỗi hoặc còn treo.
- **Test.** `packages/shared/src/error-tracking.test.ts`, `apps/worker/src/worker-*.test.ts`, `apps/api/test/error-tracking.e2e-spec.ts`, `apps/api/test/job-health.e2e-spec.ts`.

## Kiểm thử

| Khu vực | Công cụ | Lệnh | Ghi chú |
|---|---|---|---|
| api, worker, shared, ui-tokens | Vitest 5 | `pnpm test` (qua turbo) | Không dùng Jest |
| api (Nest) | Vitest + `unplugin-swc` | `pnpm --filter @kamito/api test` | SWC để giữ decorator metadata; esbuild không làm được |
| api e2e | Vitest, `apps/api/test/*.e2e-spec.ts` (72 file) | như trên | Dùng dependency thật từ `.env` ở root, **không mock**. Chạy 2026-11-14 (dev worker đã dừng): 67/67 file, 420 test. Lần chạy tester 2026-11-12 13:29: 169/169 ở hai lần, một lần crash native (xem [roadmap](./development-roadmap.md)) |
| admin | `node --test` | `pnpm --filter @kamito/admin test` | Kiểm allowlist của `docker/admin-entrypoint.sh` |
| scripts | `node --test` | `pnpm test` (root) | `scripts/*.test.mjs` |
| migration | Prisma CLI | `prisma migrate deploy` trên DB test | CI chạy trên Postgres service container |
| client e2e | Playwright 1.64.1 | `pnpm --filter @kamito/client test:e2e` | Cần stack local thật; truyền DB PostgreSQL local `*_test` và target xác nhận chính xác bằng env process-only. `.env` root chỉ là nguồn cấu hình, không phải quyền chạy fixture vào DB dev. Chi tiết: [deployment-guide](./deployment-e2e-testing.md#playwright-e2e-client) |

Quy tắc:
- E2E cần dependency dev đang chạy (`docker-compose.dev.yml`). CI có service container Postgres 17.11, Redis 8.2.11 và RustFS 1.0.4.
- **Dừng dev worker trước khi chạy api e2e.** Worker dev lấy job import của test, nên test import rớt không rõ lý do. Chạy xong mới bật lại.
- **Kiểm hàng đợi `revalidate` trong test:** dùng `apps/api/test/support/revalidate-queue-probe.ts` (`tagsSince`, `removeOwn`). Helper chỉ đọc 300 job mới nhất mỗi trạng thái và xóa job do chính test tạo. Không quét cả hàng đợi: hàng đợi local có thể có hàng nghìn job chưa xử lý, quét đủ sẽ timeout.
- Vitest trên Windows có thể crash native (`0xC0000409`) và làm mất output của một chunk. Chạy lại chunk đó. Không bỏ qua nếu chunk còn assertion lỗi.
- `vitest.config.ts` của api nạp `../../.env` nếu có. CI đặt env trực tiếp.
- Không mock để qua build. Test lỗi phải kiểm lỗi thật.
- Test upload ảnh đi qua luồng API thật (intent → content → complete) với file JPEG thật. Tester ghi nhận một test ảnh 3 MB chạy khoảng 644 ms (báo cáo 2026-11-12 13:29).
- Turbo đã tắt cache cho `test` và `dev` (`turbo.json`).
- CI chạy: `pnpm audit --audit-level high`, gitleaks, `lint`, `typecheck`, `test`, `build`, build 5 Docker target và smoke test admin. Kiểm tra `db push` trong `package.json`.

Lint: ESLint 10 (flat config). `apps/api`, `apps/admin`, `apps/client` có `eslint.config.mjs`. `typescript-eslint` 8.72.1 khai trong `@kamito/config`.

## Git và commit

- Commit message tiếng Anh, conventional commit: `feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`. Không nhắc tới AI.
- Ví dụ:
  ```
  feat: add audit log service with PII masking
  fix: reject placeholder secrets at boot
  ```
- Lịch sử commit: xem `git log`. Code phase 01 đến 08 đã commit (kiểm 2026-11-14).
- Snapshot 2026-11-12: repo chưa có remote, tài khoản dự kiến là `midomax-hoa` với SSH host alias `github.com`; thông tin này là lịch sử, không dùng để suy ra tài khoản hiện tại.
- Đối chiếu 2026-11-19: đã có remote `origin`, `main` đồng bộ `origin/main` tại lượt bàn giao phase 12. Lượt này không thêm/đổi remote, stage, commit hoặc push. Giữ target đã có; chỉ thêm remote mới sau khi xác nhận tài khoản GitHub, email commit và tên repo. Dùng SSH alias, không tự đổi sang HTTPS. Email commit đặt bằng `git config user.email` mức repo, không đặt `--global`.
- Không commit `.env`, `packages/db/src/generated/`, `dist/`, `.next/`, `.turbo/`, `coverage/`, `apps/api/uploads/`.

## Thư viện mới

Trước khi dùng thư viện lần đầu:
1. Kiểm license (ghi rõ trong PR hoặc tài liệu liên quan).
2. Kiểm repo còn được bảo trì (commit gần đây, issue được xử lý).
3. Đọc doc chính thức của đúng phiên bản đã ghim. Không suy từ trí nhớ. Ví dụ đã làm: `disallowedTagsMode` của sanitize-html đọc từ README trong `apps/api/node_modules/sanitize-html` (2.18.1).
4. Với chức năng lớn (sửa Office, ký số, chat, BI, workflow, PDF...), tìm giải pháp tự host hoặc tích hợp có sẵn trước khi tự viết.

Đối chiếu thư viện mới phase 12 ngày 2026-11-19: `pnpm view helmet@8.3.0 license repository --json` trả giấy phép `MIT`, repository chính chủ `helmetjs/helmet`. Công cụ tải k6 được chạy ngoài ứng dụng; nguồn giấy phép và kết quả inspect ghi tại [tests/load/README.md](../tests/load/README.md). Đây là ghi nhận nguồn, không phải kết luận pháp lý.

## Liên quan

- [system-architecture.md](./system-architecture.md): thành phần, luồng mạng, luồng khởi động, upload ảnh.
- [deployment-guide.md](./deployment-guide.md): môi trường, compose, quy trình phát hành, seed.
- [auth-and-rbac.md](./auth-and-rbac.md): đăng nhập, phân quyền, cài đặt vận hành.
