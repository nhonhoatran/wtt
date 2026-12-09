# Deployment Guide — Kamito

> Cập nhật: 2026-12-09 · wave 9 đã gộp/push `main` `9193c5aa`; preflight local trên DB test mới đã áp 47 migration, kiểm drift có dữ liệu và diễn tập backup/restore. Staging/production Dokploy và cổng ra mắt chưa được nghiệm thu. Số liệu kiểm gắn ngày trước là lịch sử; xem [bằng chứng phát hành hiện tại](#bằng-chứng-phát-hành-2026-12-09).
> Nguồn đối chiếu: `docker-compose.yml`, `docker-compose.dev.yml`, `docker/*`, `scripts/print-db-target.mjs`, `.env.example`, `.github/workflows/ci.yml`, `apps/api/src/cli/create-admin.ts`.
> Bổ sung 2026-11-27: migration19 `Discipline.colorHex` và migration20 default hồ sơ mới ẩn đã áp DB test riêng xác nhận; chưa áp dev/staging. Migration20 chỉ ALTER DEFAULT, không backfill; DB test lúc áp có 0 VĐV cũ, không suy từ đó đã test bảo toàn row cũ. Runner full-flow trong `scripts/` thay điểm vào ignored cũ; lệnh và giới hạn ở [runbook](./deployment-e2e-testing.md#admin-full-flow-có-runner-trong-git).
> Bổ sung 2026-12-01 (W3): `API_DB_STATEMENT_TIMEOUT_MS` mặc định 15 000 ms; migration `20261201100000_add_event_check_ins` (xem [migration W3](./deployment-migration-runbooks.md#migration-w3-2026-12-01)); preflight health và Traefik cho bảng TV; runbook ngày thi đấu và tải matchday tách sang [vận hành ngày thi đấu](./matchday-runbook.md).
> Kiến trúc và luồng khởi động xem [system-architecture.md](./system-architecture.md). Tiêu chuẩn migration xem [code-standards.md](./code-standards.md#database-và-migration).

## Contents
- [Bằng chứng phát hành 2026-12-09](#bằng-chứng-phát-hành-2026-12-09)
- [Môi trường](#môi-trường)
- [Chạy dev local](#chạy-dev-local)
- [Kiểm thử e2e và admin full-flow](#kiểm-thử-e2e-và-admin-full-flow) → [deployment-e2e-testing.md](./deployment-e2e-testing.md)
- [Biến môi trường, database và giới hạn](#biến-môi-trường-database-và-giới-hạn) → [deployment-env-reference.md](./deployment-env-reference.md)
- [Dokploy: compose và domain](#dokploy-compose-và-domain)
- [Quy trình phát hành](#quy-trình-phát-hành)
- [Checklist kết nối database](#checklist-kết-nối-database)
- [Migration theo nhóm phát hành](#migration-theo-nhóm-phát-hành) → [deployment-migration-runbooks.md](./deployment-migration-runbooks.md)
- [Tạo admin đầu tiên](#tạo-admin-đầu-tiên)
- [Seed danh mục mặc định](#seed-danh-mục-mặc-định)
- [Theo dõi lỗi và cảnh báo job](#theo-dõi-lỗi-và-cảnh-báo-job)
- [Sao lưu và khôi phục](#sao-lưu-và-khôi-phục)
- [Cổng nghiệm thu ra mắt (phase 12)](#cổng-nghiệm-thu-ra-mắt-phase-12)
- [Cổng tài khoản người xem](#cổng-tài-khoản-người-xem)
- [Cổng liên kết VĐV và đăng ký trực tuyến (phase 16)](#cổng-liên-kết-vđv-và-đăng-ký-trực-tuyến-phase-16)
- [Kiểm tra sau deploy](#kiểm-tra-sau-deploy)
- [Xử lý sự cố](#xử-lý-sự-cố)
- [Việc còn mở](#việc-còn-mở)

Tài liệu được tách theo chủ đề: [deployment-e2e-testing.md](./deployment-e2e-testing.md), [deployment-env-reference.md](./deployment-env-reference.md), [deployment-migration-runbooks.md](./deployment-migration-runbooks.md).

## Bằng chứng phát hành 2026-12-09

Wave 9 (admin EN MVP, ELO, trường môn thi đấu) đã có trên `origin/main` `9193c5aa`. Gate local và ELO production mới 10/10 xác minh candidate; chi tiết ở [tester phát hành](../plans/261204-1108-vttf-boss-feedback-priorities/reports/tester-261209-priority-release.md).

| Kiểm mới | Kết quả và giới hạn |
|---|---|
| Migration trên DB mới | 47/47, Prisma status up to date; DB test chuyên dụng, không áp staging |
| Drift vòng bảng | Hai nhóm có dữ liệu, clean → phát hiện hai drift cố tình tạo → clean; dry-run giữ nguyên stored standings |
| Backup/restore | Dump 215.572 byte, checksum đúng; restore drill khớp 47 migration và 16 bảng của manifest, DB tạm đã dọn |
| Dữ liệu restore | Có giải, VĐV, entry, draw, match, game, standing; tài khoản/media/snapshot rỗng nên chưa chứng minh đường dữ liệu đó hoặc object storage |
| Hạ tầng local | Redis PONG/`noeviction`; Mailpit/RustFS health 200, không thay SMTP hoặc bucket staging |
| Cổng CI sau sửa | Audit 0 high/critical; full actionlint có ShellCheck exit 0; focused desktop 10/10. CI `eb40207f` bắt thêm session telemetry và fixture login 429; bản sửa có collector 4/4 và public affected 26/26. CI toàn bộ trên HEAD cuối vẫn cần kết quả riêng |

[Báo cáo preflight](../plans/261204-1108-vttf-boss-feedback-priorities/reports/tester-261209-release-preflight.md) giữ lệnh tái lập và phạm vi dữ liệu. Chưa tìm được target/domain/credential staging từ cấu hình hiện có; cần chủ hạ tầng cung cấp target thật trước kiểm readiness, TLS/proxy, CSP enforce, migration và restore trên môi trường đó. Vẫn phải chốt backup off-site/mã hóa/RPO, SMTP domain và kiểm PWA/QR/chấm điểm trên thiết bị thật.

## Môi trường

| Môi trường | Nơi chạy | Cách cấu hình | Ghi chú |
|---|---|---|---|
| Dev local | Host Windows + Docker trong WSL2 | `.env` ở root (từ `.env.example`) | Apps chạy bằng `pnpm dev` trên host |
| Staging | Dokploy, project riêng | Env khai trong Dokploy | `QUEUE_PREFIX=kamito-tt:staging`, DB và bucket riêng |
| Production | Dokploy, project riêng | Env khai trong Dokploy | `QUEUE_PREFIX=kamito-tt:production`, DB và bucket riêng |

Cả staging và production dùng cùng `docker-compose.yml`. Giá trị khác nhau nằm ở project Dokploy.

## Chạy dev local

**Yêu cầu:** Node 24.15.0, pnpm 11.3.0, Docker trong WSL2.

1. Tạo `.env` từ `.env.example`. Thay mọi placeholder `replace-with-*` và `change-me-*`. Secret phải từ 32 ký tự trở lên, và năm secret (`AUTH_SECRET`, `PUBLIC_AUTH_SECRET`, `REVALIDATE_SECRET`, `SSR_INTERNAL_SECRET`, `IP_HASH_SALT`) phải khác nhau.
2. Dựng dependency dev (chạy từ PowerShell hoặc Git Bash trên Windows):
   ```bash
   wsl.exe -e bash -lc "cd /mnt/d/Project/wtt && docker compose --env-file .env -f docker-compose.dev.yml up -d"
   ```
   Luôn truyền `--env-file .env`. Compose có giá trị mặc định khi thiếu `.env`, và giá trị đó không khớp `.env.example`. Mailpit (SMTP `127.0.0.1:1025`, giao diện `http://127.0.0.1:8025`) nhận thư tài khoản người xem và không relay ra ngoài.
3. Cài và chạy:
   ```bash
   pnpm install --frozen-lockfile
   pnpm build
   pnpm dev
   ```
4. Áp migration cho DB local (xem [quy trình tạo migration](./code-standards.md#database-và-migration)):
   ```bash
   pnpm db:print-target
   pnpm --filter @kamito/db exec prisma migrate deploy
   ```
5. Seed danh mục mặc định (một lần, không bắt buộc). Xem [Seed danh mục mặc định](#seed-danh-mục-mặc-định).
6. Tạo ADMIN đầu tiên để đăng nhập admin. Xem [Tạo admin đầu tiên](#tạo-admin-đầu-tiên).

**Khởi động client.** Image production chạy `node apps/client/server.js` từ output `standalone` (`docker/client.Dockerfile`), không chạy `next start`. `pnpm --filter @kamito/client start` và chế độ `E2E_NEXT_MODE=start` của Playwright vẫn dùng `next start --port 3001`; Next in cảnh báo rằng lệnh này không dành cho `output: standalone`. Cảnh báo đó là bình thường ở local và e2e, không cần xử lý. Cách kiểm lệnh thật khi không có Docker: dựng client, chép `.next/static` vào `apps/client/.next/standalone/apps/client/` (đúng như Dockerfile, chỉ chép `.next/standalone` và `.next/static`; repo không có `apps/client/public`), rồi chạy `node server.js` trong thư mục đó với `PORT`, `HOSTNAME` và biến client (cần API chạy và cùng `SSR_INTERNAL_SECRET`, nếu không `/vi` trả 500/403). Lượt 2026-12-07 (phase 40e) dùng cách này, vì máy không có Docker: `/vi` và `/vi/events` trả 200, file trong `_next/static` trả 200. Image Docker thật chưa được dựng trên máy này; CI vẫn dựng đủ năm target nhưng chỉ smoke admin.

**Ký tự ẩn trong mã nguồn.** `pnpm check:invisible` (`scripts/check-invisible-characters.mjs`, chạy ở job chính của CI sau `pnpm install`) duyệt file do git theo dõi và báo `đường-dẫn:dòng:cột U+XXXX` cho ký tự không hiển thị hoặc điều khiển chiều chữ (U+200B–200F, 2028, 2029, 202A–202E, 2060–2064, 2066–2069, 061C, FEFF, 00AD, thẻ E0000–E007F và bộ chọn biến thể E0100–E01EF; U+2028/2029 kết thúc một dòng chú thích `//` mà không hiện ra). File bị xóa cục bộ nhưng còn trong git được bỏ qua. Giữ mục `ALLOWLIST` hẹp (đúng đường dẫn và đúng mã), vì U+200D cũng bị cờ, ví dụ trong chuỗi emoji ghép, thoát 1 nếu có. Bỏ qua `plans/**` và file nhị phân. U+00A0 được phép (khoảng trắng nhìn thấy trong chữ Việt). Ngoại lệ hợp lệ thêm vào mảng `ALLOWLIST` trong script, kèm `reason`, và qua review.

Ảnh khi dev: `.env.example` đặt `STORAGE_DRIVER=local`, file nằm ở `apps/api/uploads/` (đã gitignore). Không cần RustFS để thử upload.

Client khi chạy `next dev` không đọc `.env` ở root. Các biến client (bảng [Biến môi trường theo service](./deployment-env-reference.md#biến-môi-trường-theo-service), mục `client`) phải có trong shell hoặc `apps/client/.env.local` (đã gitignore qua `.env.*`). Thiếu biến thì `serverEnv` ném lỗi `Missing environment variable <TÊN>` khi trang được render.

## Kiểm thử e2e và admin full-flow

Chạy Playwright e2e (client), kiểm admin full-flow, Lighthouse/k6 local và các số đo kèm theo nằm ở [deployment-e2e-testing.md](./deployment-e2e-testing.md) (mục [Admin full-flow](./deployment-e2e-testing.md#admin-full-flow-có-runner-trong-git)).

## Biến môi trường, database và giới hạn

Bảng biến theo service, pool database, bucket công khai, runbook chuyển file import và giới hạn upload/import nằm ở [deployment-env-reference.md](./deployment-env-reference.md):

- [Biến môi trường theo service](./deployment-env-reference.md#biến-môi-trường-theo-service)
- [Kết nối database (API và worker)](./deployment-env-reference.md#kết-nối-database-api-và-worker)
- [Bucket công khai](./deployment-env-reference.md#bucket-công-khai) và [Chuyển file import sang bucket riêng](./deployment-env-reference.md#chuyển-file-import-sang-bucket-riêng)
- [Giới hạn upload ảnh](./deployment-env-reference.md#giới-hạn-upload-ảnh) và [Giới hạn import Excel](./deployment-env-reference.md#giới-hạn-import-excel)
- [Khóa mã hóa CCCD](./deployment-env-reference.md#khóa-mã-hóa-cccd-v3-03a) (`api` và `worker`, tùy chọn) và `VIDEO_EMBED_HOSTS` (`api`, `client`)
- [Điểm trực tiếp: giới hạn poll theo instance](./matchday-runbook.md#điểm-trực-tiếp-v4) (N replica thì trần nhân N)

## Dokploy: compose và domain

- File: `docker-compose.yml` (một file cho staging và production). Project name: `kamito-tt`.
- Service:

  | Service | Build target | Mạng | Ghi chú |
  |---|---|---|---|
  | `migrate` | `docker/api.Dockerfile`, target `migrate` | `internal` | `restart: "no"`, chạy một lần |
  | `api` | `docker/api.Dockerfile`, target `runtime` | `internal` | `expose: 3000`, không có domain. Phụ thuộc `migrate` hoàn tất |
  | `worker` | `docker/worker.Dockerfile` | `internal` | Phụ thuộc `migrate`. Health cổng 3010. Gọi `client:3000/api/revalidate` qua mạng `internal` |
  | `client` | `docker/client.Dockerfile` | `internal`, `dokploy-network` | Domain công khai |
  | `admin` | `docker/admin.Dockerfile` | `internal`, `dokploy-network` | Domain quản trị. Port 8080 |

- `dokploy-network` là mạng external, phải tồn tại trên Dokploy.
- Domain gắn ở tab Domains của Dokploy cho `client` và `admin`. Không gắn domain cho `api`.
- `depends_on: service_completed_successfully` có hiệu lực hay không là câu hỏi Spike D. Chưa kiểm chứng.
- **Fallback chưa có trong compose:** nếu Dokploy bỏ qua điều kiện trên, phương án là đưa `migrate` vào `profiles: [tools]` và chạy tay trước mỗi lần redeploy. Compose hiện chưa có profile, nên phương án này cần sửa file trước khi dùng.

### Preflight hạ tầng (trạng thái)

Kết quả preflight chưa có trong repo. Ghi lại khi có, kèm output lệnh làm bằng chứng.

| Hạng mục | Cần biết | Trạng thái |
|---|---|---|
| PostgreSQL | Phiên bản, quyền `CREATE`, pooler, SSL, giới hạn kết nối; DB riêng cho staging và prod; có dùng chung với dự án khác không | Chưa có |
| Role DB | Role runtime (chỉ DML, nếu được cấp) và role migrate riêng | Chưa có |
| Redis | `maxmemory-policy` hiện tại; có dùng chung không. Nếu không phải `noeviction` thì cần Redis riêng cho BullMQ (cổng ra phase 01) | Chưa có |
| S3 / MinIO | Trình duyệt có tới được qua HTTPS không; ai đặt được bucket policy và CORS; service account giới hạn một bucket | Chưa có |
| Thiết kế upload | (a) trình duyệt upload trực tiếp bằng URL ký, hoặc (b) upload qua API | Chưa chọn |
| Traefik | Có chuyển IP thật vào container không; có ghi đè XFF không; có tin `forwardedHeaders` không. Rate limit công khai của client đọc `X-Real-Ip`, nếu không có thì phần tử cuối `X-Forwarded-For`. Nếu Traefik tin header do client gửi, client giả được IP để vượt ngưỡng hoặc gây 429 cho người khác. Quy tắc chặn `/api/revalidate` theo path cũng nằm ở Traefik | Chưa kiểm (chưa có staging) |
| Sao lưu | Chủ sở hữu, RPO, lịch, thời gian giữ, nơi lưu | Chưa chốt |
| Health và revalidate (W3, P18) | `GET /api/health` của client công khai phải trả 200 và không cache (`no-store`). Quy tắc Traefik chặn `/api/revalidate` phải khớp đúng path, không `PathPrefix(/api)`, nếu không bảng TV ngừng làm mới. Chi tiết: [vận hành ngày thi đấu](./matchday-runbook.md#preflight-trước-ngày-thi-đấu) | Chưa kiểm (chưa có staging) |

## Quy trình phát hành

Áp dụng cho mỗi lần phát hành staging và production. Diễn tập đầy đủ ở Spike D.

1. **Build image.** Qua CI hoặc build trực tiếp trên Dokploy. Phương án build ở CI cần registry (chưa chốt).
2. **Xác nhận target.** Người phát hành đọc output của `migrate` (host, port, database) và danh sách migration chờ. Xác nhận đúng môi trường trước khi tiếp tục.
3. **Sao lưu.** `pnpm db:backup` DB của môi trường đó trước migrate (xem [Sao lưu và khôi phục](#sao-lưu-và-khôi-phục)); nơi lưu ngoài máy do chủ hạ tầng chỉ định. Không ghi đè bản trước. Chưa có nơi lưu đã chốt: không nạp dữ liệu thật cho đến khi có.
4. **Migrate.** Chạy qua `depends_on` (tự động) hoặc tay qua profile `tools` (nếu đã cấu hình).
5. **Đổi container** api, worker, client, admin. Kiểm `/api/v1/health/live` và smoke test. Từ W3: deploy client cùng lúc hoặc trước API, vì API mới gửi tag `players-list`. Ngày thi đấu: xem [vận hành ngày thi đấu](./matchday-runbook.md).
6. **Lỗi:** rollback về image trước. Schema mới vẫn chạy được với code cũ nhờ [quy tắc tương thích ngược](./code-standards.md#database-và-migration). Migration lỗi giữa chừng: xem [runbook](./deployment-migration-runbooks.md#runbook-migration-lỗi).

### Cổng xác nhận target

`migrate-entrypoint.sh` gọi `node scripts/print-db-target.mjs --confirm`:

| Điều kiện | Kết quả |
|---|---|
| `DATABASE_URL` trống | In `DATABASE_URL is not set`, thoát `2` |
| `MIGRATE_CONFIRM_TARGET` không khớp đúng `host:port/database` | In target cần khớp, thoát `3`. Không chạy migration |
| Khớp | In `DB target confirmed`, rồi `migrate status` (chỉ để xem), rồi `migrate deploy` |

Lưu ý:
- Khóa so khớp có **port**. Staging và prod có thể trùng host nhưng khác database. Trước đây không xét port, đã sửa ở review phase 01 (M4).
- Mật khẩu không bao giờ được in ra.
- `migrate status` thoát khác 0 khi còn migration chờ. Điều này là bình thường trong bước này.

### Checklist kết nối database

Làm trước lần deploy staging hoặc production đầu tiên, và sau mỗi lần đổi endpoint DB.

| # | Việc | Cách kiểm hoặc lệnh |
|---|---|---|
| 1 | `DATABASE_URL` của api và worker trỏ thẳng tới Postgres, không qua PgBouncer | Nếu có pooler ở giữa: đặt `API_DB_LOCK_TIMEOUT_MS=0`, `API_DB_IDLE_IN_TX_TIMEOUT_MS=0`, `API_DB_STATEMENT_TIMEOUT_MS=0` và ba biến `WORKER_DB_*` tương ứng. Sau đó đặt giới hạn trên role: `ALTER ROLE <app_role> SET lock_timeout = '10s';` và `ALTER ROLE <app_role> SET idle_in_transaction_session_timeout = '60s';`. Role này cũng áp cho worker nếu dùng chung role; muốn tách thì tạo role worker riêng |
| 2 | Không để PgBouncer nhận các tham số khởi động của timeout | Mọi chế độ pool đều từ chối. Với `ignore_startup_parameters`, timeout mất hiệu lực âm thầm. Xem mục 1 |
| 3 | Sau deploy, `database` của readiness là `up` | `GET /api/v1/health/ready`. `/health/live` và healthcheck của compose không chạm DB, nên container có thể báo healthy dù DB lỗi |
| 4 | Ngân sách kết nối đủ | replica API × `API_DB_POOL_MAX` + `WORKER_DB_POOL_MAX` + migrate < `max_connections` (`SHOW max_connections;`). `WORKER_DB_POOL_MAX` ≥ tổng concurrency của job dùng DB |
| 5 | Mỗi service nằm trong pool của mình | `SELECT application_name, count(*) FROM pg_stat_activity GROUP BY 1;`. `kamito-api` và `kamito-worker` không vượt pool size |

Số liệu production còn mở (pooler, `max_connections`, số replica API) ghi ở [Việc còn mở](#việc-còn-mở), mục 26.

## Migration theo nhóm phát hành

Runbook migration theo nhóm (W3 đến V2 nhóm C, kèm kiểm tra lệch BXH W8) nằm ở [deployment-migration-runbooks.md](./deployment-migration-runbooks.md). Runbook xử lý migration lỗi: [Runbook migration lỗi](./deployment-migration-runbooks.md#runbook-migration-lỗi).

## Tạo admin đầu tiên

Chạy một lần cho mỗi database, sau khi migration đã áp dụng. Code không có tài khoản mặc định.

**Dev local** (đã đối chiếu với `apps/api/package.json`, script `create-admin`):

```bash
pnpm --filter @kamito/api create-admin --email <email> --name "<Họ tên>"
```

Lệnh này đọc `DATABASE_URL` từ `.env` ở root (`--env-file-if-exists=../../.env`). Không truyền `DATABASE_URL` bằng tay.

Thứ tự hỏi khi chạy:

| Bước | CLI in ra | Bạn làm |
|---|---|---|
| 1 | `DB target: <host>:<port>/<database> (user: ...)` | Đọc và đối chiếu với đúng môi trường |
| 2 | `Type the database name (<database>) to continue:` | Gõ đúng tên database. Sai thì thoát, không ghi gì |
| 3 | Nếu email đã có: `... exists. Make it an active ADMIN and set a new password? (yes/no)` | Gõ `yes` để khôi phục |
| 4 | `Password (min N characters):` | Nhập mật khẩu, không hiện ra màn hình. `N` lấy từ `auth.password.minLength` (mặc định 10) |
| 5 | `Repeat password:` | Nhập lại |

Kết quả:
- Tạo mới: `Created ADMIN <email>`. Tài khoản không bắt đổi mật khẩu ở lần đăng nhập đầu, vì mật khẩu do người vận hành nhập.
- Khôi phục: `Restored ADMIN <email>`. Đặt `isActive` và vai trò `ADMIN`, xóa mọi phiên hiện có.
- Ghi audit `user.admin.create.cli` hoặc `user.admin.restore.cli` với actor `SYSTEM`.

Lưu ý:
- **Không xóa khóa đăng nhập trong Redis.** Nếu tài khoản đang bị khóa tạm, phải chờ hết thời gian khóa (mặc định tối đa 30 phút) hoặc xóa key bằng tay.
- Tự động hóa: CLI nhận stdin khi không có TTY (`printf` các dòng theo đúng thứ tự trên). Không ghi mật khẩu vào lệnh, file, hay lịch sử shell.
- **Staging và production: chưa kiểm chứng.** Image `api` chỉ chứa `dist/` và dependency production, không có `.env` ở root và không có `devDependencies` (`@swc-node/register`). `dist/cli/create-admin.js` có trong build, nhưng chưa thử chạy trong container. Thử trên staging trước khi dựa vào đường này. Trước khi chạy, đối chiếu dòng `DB target` với `MIGRATE_CONFIRM_TARGET` của môi trường đó.

## Seed danh mục mặc định

Chạy sau migration khi cần dữ liệu mẫu: nhóm giải `KAMITO` và hạng giải `KAMITO_CHAMPIONSHIP`, `KAMITO_OPEN`, năm nội dung chuẩn (MS, WS, MD, WD, XD), một thể thức mặc định (5 ván, 11 điểm, cách 2), một luật vòng bảng mặc định. Nguồn: `packages/db/prisma/seed/seed-config-defaults.ts`.

```bash
pnpm db:print-target                      # đọc host:port/database cần xác nhận
pnpm build                                # seed import từ dist/ của @kamito/db
MIGRATE_CONFIRM_TARGET=<host:port/database in ra> pnpm --filter @kamito/db seed:config
```

Lệnh đọc `DATABASE_URL` từ `.env` ở root. Không truyền `DATABASE_URL` bằng tay.

| Điều kiện | Kết quả |
|---|---|
| `DATABASE_URL` trống | Báo `DATABASE_URL is not set`, thoát lỗi, không ghi gì |
| `MIGRATE_CONFIRM_TARGET` không khớp target | Báo `Set MIGRATE_CONFIRM_TARGET=... to confirm this target`, không ghi gì |
| Khớp | In `Catalog defaults seeded` |

Hành vi:
- Idempotent: dòng đã có (theo `code`, hoặc `name` với thể thức và luật vòng bảng) được giữ nguyên, kể cả khi admin đã sửa.
- Mặc định (`isDefault`) chỉ được đặt khi chưa có mặc định nào.
- Seed cũ để `withdrawalPolicy` trống nên rút giữa bảng bị chặn. Người dùng đã chốt `KEEP_PLAYED_RESULTS` ngày 2026-11-27; source seed mới đã dùng lựa chọn này theo [quyết định](../plans/261127-debt-closure/btc-consent-decisions.md), kiểm/áp DB ghi riêng. Seed idempotent **không đổi rule cùng tên đã tồn tại, kể cả `withdrawalPolicy=null`**; chạy lại seed không bật policy cho giải cũ. Người vận hành đối chiếu/chọn rule phù hợp qua luồng quản trị đã duyệt; không mass-backfill hoặc seed khi lease kiểm khác còn giữ.
- Staging và production: chỉ chạy sau khi đã đối chiếu `MIGRATE_CONFIRM_TARGET` của môi trường đó, cùng quy tắc với migrate.

## Theo dõi lỗi và cảnh báo job

Nguồn: `packages/shared/src/error-tracking.ts`, `apps/api/src/modules/health/job-health.service.ts`, `apps/worker/src/worker-health-server.ts`. Quyền riêng tư của lỗi gửi đi: [code-standards](./code-standards.md#theo-dõi-lỗi-và-job-nhóm-d-e).

| Endpoint | Ai gọi | Kết quả |
|---|---|---|
| `GET /api/v1/health/jobs` | Uptime monitor trên mạng `internal` (ví dụ `http://api:3000/api/v1/health/jobs`) | `200 {"status":"ok"}`, hoặc `503 {"status":"alert","reasons":[...]}` |
| `GET /api/v1/admin/job-health` | Thẻ "Hàng đợi xử lý" trên dashboard (quyền `queues.read`, chỉ ADMIN) | Số job lỗi và chờ theo hàng đợi, trạng thái worker. `503 QUEUES_UNAVAILABLE` khi không đọc được hàng đợi |
| `GET /health` của worker (cổng 3010) | Healthcheck compose, monitor nội bộ (`http://worker:3010/health`) | `ok` và `degraded` trả 200; `down` trả 503 |

`reasons` của `/health/jobs`:

| Reason | Điều kiện mặc định |
|---|---|
| `WORKER_STALE` | Heartbeat cũ hơn 60 giây, hoặc không đọc được Redis |
| `FAILED_JOBS` | Job lỗi kết thúc trong 15 phút gần nhất ≥ 10 |
| `REVALIDATE_BACKLOG` | Job `revalidate` chờ ≥ 500 |

- Heartbeat: worker ghi `<QUEUE_PREFIX>:worker-heartbeat` mỗi 10 giây. Key sống `max(3 × interval, WORKER_HEARTBEAT_STALE_SECONDS)`. Không ghi khi Redis chưa sẵn sàng.
- Worker `down`: Redis không sẵn sàng quá 30 giây. Khi Redis lên lại, `/health` tự về `ok`.
- Monitor đặt trên mạng `internal`. Nginx admin và client không chuyển `/health/*`. Đưa ra domain công khai cần sửa nginx và CI smoke, chưa làm.
- Dừng: compose đặt `stop_grace_period: 30s`. Worker chờ job đang chạy tối đa `WORKER_SHUTDOWN_DEADLINE_MS` (20 giây), rồi flush lỗi, ngắt Prisma và Redis. Giữ deadline thấp hơn grace ít nhất 10 giây; Docker mặc định chỉ 10 giây.
- API báo lỗi hạ tầng (`QUEUES_UNAVAILABLE`, `QUEUE_UNAVAILABLE`, `DB_BUSY_RETRY`, `SERVICE_UNAVAILABLE`, `RECEIPT_UPLOAD_UNAVAILABLE`, `CLIENT_ABORTED`) tối đa một lần mỗi phút cho mỗi mã và mỗi tiến trình. Log vẫn ghi từng request; dòng log có `suppressed: n` khi báo lại (phase 40a, đã merge vào `main`).
- Đường báo lỗi từ trình duyệt chưa được chạy với DSN thật: môi trường cổng không có `ERROR_TRACKING_BROWSER_DSN`, nên spec trình duyệt bị bỏ qua (skip). Chạy một lần với DSN, hoặc giữ ghi chú này, trước khi đóng cổng phase 40.
- CSP client: khi có `ERROR_TRACKING_BROWSER_DSN`, origin của DSN được thêm vào `connect-src`. Không có DSN thì `connect-src 'self'`. Sau khi bật trên staging, kiểm header CSP để xác nhận collector được phép.

### Runbook: worker không khỏe

1. Xem trạng thái từ trong container: `docker exec <worker-container> wget -qO- http://127.0.0.1:3010/health`. Đọc `status`, `detail` và `redis`.
2. `down` hoặc `Redis not ready`: kiểm Redis và mục `redis` của `/api/v1/health/ready`. Redis phải `noeviction`. Khôi phục Redis trước.
3. `WORKER_STALE` mà `/health` vẫn `ok`: kiểm key `<QUEUE_PREFIX>:worker-heartbeat` có TTL. Không có key thì worker không ghi beat, xem log.
4. Xem log: `docker logs --tail 200 <worker-container>`. Tìm dòng shutdown, lỗi kết nối, hoặc lỗi job cuối cùng.
5. Khi nguyên nhân đã sửa: `docker restart <worker-container>`. Job đang chờ trong Redis không mất.
6. `FAILED_JOBS`: xem lý do lỗi của job trong bull-board, sửa nguyên nhân trước khi chạy lại.

## Sao lưu và khôi phục

**Trạng thái:** công cụ đã có trong repo (`scripts/db-backup.mjs`, `scripts/db-restore.mjs`, `scripts/db-dump-tools.mjs`), đã diễn tập local ngày 2026-11-30. Chủ sở hữu, nơi lưu ngoài máy, mã hóa, RPO và lịch chưa chốt; đây là việc của chủ hạ tầng.

Trước pilot (tuần 9 theo phase 01):
- Chốt chủ sở hữu, nơi lưu off-site, mã hóa (age, gpg hoặc bucket), RPO và lịch. Dump chứa dữ liệu cá nhân. `backups/` đã gitignore và không đưa vào artifact CI.
- Diễn tập khôi phục trên staging, xong **trước khi nạp dữ liệu thật đầu tiên**.
- Mỗi lần phát hành chạy `pnpm db:backup` trước migration (bước 3 của quy trình).

### Sao lưu

```bash
set -a; . <env-file>; set +a   # DATABASE_URL vào tiến trình, không in giá trị
pnpm db:backup --confirm-target <host>:<port>/<database> [--via local|docker] [--container <name>] [--out-dir backups] [--keep 7]
```

- `--confirm-target` phải khớp đúng dòng `DB target` in ra (hoặc đặt `BACKUP_CONFIRM_TARGET`).
- Đầu ra: `<database>-YYYYMMDD-HHmmss.dump` (UTC, `pg_dump -Fc`) và `.dump.json` (số dòng các bảng chính, danh sách migration, sha256, số byte; không có secret). Ghi vào `.partial` rồi đổi tên khi xong.
- `--via`: mặc định `local` nếu có `pg_dump`, `psql`, `pg_restore`; không thì `docker`. `docker` chỉ dùng khi host của `DATABASE_URL` là `localhost` hoặc `127.0.0.1`. Máy chủ từ xa dùng `--via local`.
- Retention: giữ `--keep` bản mới nhất (mặc định 7) cho cùng tên database và cùng `host:port`. Chỉ xóa file đúng mẫu tên và manifest của nó. Lỗi khi xóa không làm hỏng bản vừa tạo; script chỉ in cảnh báo.
- PgBouncer: chạy thẳng tới PostgreSQL, không qua pool ở chế độ transaction. Backup giữ snapshot (`pg_export_snapshot`) trong một session.

### Khôi phục

```bash
pnpm db:restore --file backups/<dump> --into <new_database> --confirm-target <host>:<port>/<new_database> [--via local|docker] [--container <name>]
pnpm db:restore --drill --file backups/<dump> --into <database>_restore_drill_test --confirm-target <host>:<port>/<database>_restore_drill_test
```

- `--into` là tên mới, khớp `^[a-z][a-z0-9_]{0,62}$`, khác DB nguồn và DB trong `DATABASE_URL`. Script không ghi đè DB đã có.
- Trước khi restore, dump phải khớp `.json` (kích thước, sha256). Không khớp thì không restore.
- Xác nhận: gõ đúng `host:port/<into>`, hoặc `--confirm-target`. Không có TTY và không có `--confirm-target` thì không restore.
- Restore dùng `pg_restore --no-owner --no-privileges`. Sau đó so migration và số dòng với manifest.
- Cần quyền `CREATEDB`: dùng URL của owner hoặc migrate role.
- `--drill`: restore, kiểm, rồi xóa DB `_restore_drill_test`.
- Trỏ app vào DB đã khôi phục: đổi tên DB trong `DATABASE_URL` của api và worker, khởi động lại. Thay DB gốc là thao tác tay của chủ sở hữu sau khi đã kiểm.

| Mã | Lệnh | Ý nghĩa |
|---|---|---|
| 0 | cả hai | Thành công. Restore in `verify ok` |
| 1 | cả hai | Lỗi khi chạy: pg tools, kết nối, hoặc DB `--into` đã tồn tại. Backup xóa `.partial` |
| 2 | cả hai | Sai tham số, thiếu `DATABASE_URL`, thiếu dump hoặc manifest, manifest hỏng, tên `--into` sai, dump không khớp manifest |
| 3 | cả hai | Xác nhận đích không khớp, hoặc không có xác nhận |
| 4 | restore | Verify lệch migration hoặc số dòng. DB được giữ để kiểm, không trỏ app vào |
| 5 | restore | Diễn tập: không xóa được DB `_restore_drill_test`. Xóa tay |
| 130 | restore | Bị ngắt (SIGINT). Diễn tập đã xóa DB tạm. Restore thường để DB dở, xóa tay |

Diễn tập local 2026-11-30: backup rồi `restore --drill` đạt, số migration và số dòng khớp, DB tạm đã xóa. Trên Windows không có pg tools, script gọi `docker exec` qua WSL; mật khẩu chỉ đi qua biến môi trường.

## Cổng nghiệm thu ra mắt (phase 12)

**Trạng thái: chưa đạt.** Staging/Dokploy, thông tin sao lưu và các quyết định quy chế còn mở theo [kế hoạch](../plans/261111-1512-kamito-table-tennis-tournament-platform/plan.md#phụ-thuộc). Kiểm local hoặc bằng API mẫu không thay cho các bước dưới đây.

| Cổng | Bằng chứng phải ghi trước khi đóng |
|---|---|
| Hạ tầng và bảo mật biên | Domain client/admin, TLS, API không có domain công khai; kiểm giả mạo forwarded headers và `TRUST_PROXY_HOPS`; xác minh `/api/revalidate` và `/api/v1/public/*` không lộ qua domain công khai |
| Migration và dữ liệu mẫu | In host/tên DB thực tế, xác nhận target, `pg_dump` trước migration và deploy migration đúng thứ tự. Không lấy cấu hình từ dòng `.env` đã comment; không dùng `prisma db push` |
| CSP enforce | Nonce per-request và opt-in `CSP_MODE=enforce` đã kiểm production local (104 đạt/8 skip). Cần đối chiếu asset/CDN/video/proxy thực và báo cáo staging không còn chặn tài nguyên hợp lệ trước khi bật env ở môi trường phát hành |
| Hiệu năng và khả năng truy cập | Lighthouse mobile trang chủ/giải/nhánh/BXH: Performance ≥ 85, Accessibility ≥ 90, SEO ≥ 95; axe không có lỗi critical. Ghi URL, phiên bản build, điều kiện đo và artifact báo cáo |
| Tải nhẹ staging | Trang giải đang diễn ra: 5 req/s trong 2 phút, không có 5xx, lưu p95 và số phản hồi theo mã HTTP; chỉ chạy với target đã thống nhất và công cụ đã kiểm license |
| E2E vận hành | Luồng giải đầy đủ với PostgreSQL/Redis/storage thật, ADMIN và RESULTS_OPERATOR, import, kết quả, mở lại và công bố BXH; kiểm 1440/390 px. Ca đã viết hoặc pass bằng API mẫu chưa đóng cổng này |
| Rollback và khôi phục | Diễn tập Spike D trên staging với bản phát hành hiện tại, xác minh bản trước chạy được trên schema mới. Khôi phục PostgreSQL và object storage vào đích staging đã chỉ định; ghi bản sao dùng, thời gian, kết quả và người vận hành |

Header client được khai trong `apps/client/next.config.ts`: HSTS `max-age=31536000`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`. Chưa bật `includeSubDomains` hoặc preload vì phạm vi TLS của các subdomain chưa được xác nhận. CSP được sinh trong proxy với nonce theo request; `CSP_MODE` chỉ nhận `report-only` (mặc định) hoặc `enforce`. Production script không có `unsafe-inline`/`unsafe-eval`; style inline, ảnh HTTPS và ảnh `blob:` (bước thu nhỏ ảnh biên lai đọc tệp qua `URL.createObjectURL`) vẫn là ngoại lệ hiện hành. Iframe origins được suy từ provider hợp lệ trong `VIDEO_EMBED_HOSTS`. HTML là `private, no-store`, dữ liệu public vẫn cache trong Redis. Đối chiếu header và tài nguyên thực tế trên domain TLS sau deploy; kết quả local không chứng nhận staging. Chi tiết: [CSP của site công khai](./public-site-cache-seo-security.md#content-security-policy), [báo cáo local](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/execution-261120-csp-local.md).

Lighthouse/k6 trước CSP nonce là số đo của build trước thay đổi cách render HTML. Cần ghi build và đo lại sau thay đổi này; không gộp kết quả cũ thành bằng chứng hiệu năng của nonce build.

API đăng ký Helmet trước các raw handler xác thực và bull-board trong `apps/api/src/bootstrap-app.ts`, với chính sách ở `common/security/api-security-headers.ts`: HSTS `max-age=15552000`, không `includeSubDomains`/preload, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`; Helmet bổ sung `X-Content-Type-Options: nosniff`. Tắt CSP và `Cross-Origin-Embedder-Policy` ở middleware API; không áp CSP của Next lên các route này. Kiểm lại bull-board và ảnh media qua domain admin khi nghiệm thu staging.

Log HTTP dùng allowlist method, request id, route template và status; không ghi raw URL/query/header/body/IP. Error sink chỉ xuất loại/mã đã lọc, không xuất message/stack/cause. Better Auth và worker dùng cùng nguyên tắc. Prisma mặc định `log: []`, chỉ opt-in có chủ đích. Probe SQL lỗi chỉ đọc trên DB `_test` xác nhận cấu hình mặc định không rò sentinel nhạy cảm, trong khi negative control `log: ['error']` phát hiện sentinel. Media công khai có CORP `cross-origin`; response API còn lại giữ mặc định `same-origin`.

`tests/load/event-page-smoke-test.js` đã chuẩn bị target và ngưỡng cấu hình; mới kiểm cú pháp/inspect, chưa có lượt tải staging đạt. Snapshot audit dependency ngày 2026-11-19 còn 2 moderate, 0 high/critical sau override có phạm vi; phải chạy lại trên lockfile phát hành, không coi snapshot cũ là toàn bộ cổng bảo mật đã đóng.

Lượt 2026-11-20 sau thêm công cụ audit phát hiện một high ở Effect 3.20.0 qua `@prisma/config`. Override riêng `@prisma/config>effect: 3.22.1` đã được reviewer kiểm trên dependency thực; audit cuối **0 high/critical, 2 moderate**, exit 1 vì `uuid`/`minimatch` moderate. Frozen install và Prisma validate/generate/DB build, client build, API/worker typecheck/build đạt sau bản vá; không query PostgreSQL trong các kiểm này. Lịch sử lỗi symlink Windows/WSL và phạm vi kiểm có trong [review](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/code-reviewer-261120-phases08-12.md), [QA](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/tester-261120-local-checks.md). Audit này không đóng các cổng phát hành khác.

Người dùng đã duyệt quy trình consent ngày 2026-11-27: BTC lưu bằng chứng ngoài ứng dụng; hồ sơ mới chỉ bật sau xác nhận đúng phạm vi, tuổi tắt và noindex bật. URL hồ sơ VĐV tiếp tục không bổ sung vào sitemap hoặc JSON-LD `Person`. Tôn trọng `isPublicProfile`, `noindex` và tên công khai thay thế khi kiểm dữ liệu phát hành; noindex không ẩn trang. Phê duyệt quy trình không chứng minh consent của dữ liệu cũ. [Quyết định và checklist nơi lưu/người phụ trách/dữ liệu cũ/VĐV nhỏ tuổi](../plans/261127-debt-closure/btc-consent-decisions.md#4-checklist-triển-khai-và-vận-hành).

Default source/schema/API/admin/import đã đổi về ẩn, migration20 chỉ ALTER DEFAULT đã áp test; không backfill. Kiểm mới API 6 spec/61 test, worker 9 file/46 test và component browser 22/22 đạt; API explicit opt-in/PATCH omission giữ flags, form thật default/opt-in đúng ở 390/1440. DB test lúc migrate có 0 VĐV cũ nên phép so flags rỗng không thay test giữ dữ liệu. Mobile full-flow trên build mới đã đạt; scoped API/worker/admin lint+typecheck 6/6 đạt. Dev/staging chưa áp migration. [Bằng chứng có phạm vi](../plans/reports/tester-261127-admin-modal-continuation.md), [full flow](../plans/reports/tester-261127-admin-full-flow-continuation.md).

## Cổng tài khoản người xem

**Trạng thái: chưa đạt.** Code API, worker và client đã có trong working tree, chưa commit, chưa deploy, chưa áp migration ở môi trường nào. Cổng này phải đóng trước khi mở đăng ký cho người xem.

| Cổng | Bằng chứng phải ghi trước khi đóng |
|---|---|
| Env trước khi boot | `PUBLIC_AUTH_SECRET` khác bốn secret còn lại. Worker có `SMTP_HOST`, `SMTP_PORT`, `MAIL_FROM`, `PUBLIC_SITE_URL`. Thiếu hoặc trùng thì service thoát khi boot. Cập nhật `.env` local và biến Dokploy **trước** khi deploy |
| Migration | `pnpm db:print-target`, `pg_dump`, rồi `migrate deploy` áp `20261128130000_add_public_auth` (chỉ thêm 5 bảng, không đụng bảng admin) và `20261128140000_public_auth_expiry_indexes` (chỉ thêm index) |
| SMTP production | Chọn nhà cung cấp, đặt `SMTP_USER` và `SMTP_PASSWORD`, gửi thử một thư. Cấu hình SPF, DKIM, DMARC (bảng dưới). Chưa có thì không mở đăng ký |
| Trang quyền riêng tư | BTC tạo và công bố trang tĩnh slug `chinh-sach-bao-mat` bằng `vi` và `en` ở admin. Không có trang thì link ở form đăng ký trả 404 |
| Luồng thử | Đăng ký bằng địa chỉ thử, nhận thư, mở link, bấm xác minh, vào `/account`, đổi tên, đăng xuất, quên mật khẩu, đặt lại, đăng nhập lại |
| Giới hạn tốc độ | Gửi quá `publicAuth.mail.emailMaxRequests` thư tới một địa chỉ trong cửa sổ và xác nhận thư thừa không đến. Redis tắt thì đăng ký trả 503 |
| Header và robots | `X-Robots-Tag: noindex, nofollow` trên sáu trang tài khoản. `robots.txt` có `Disallow` cho các trang này |

Bản ghi DNS cho domain của `MAIL_FROM` (thay `<domain>` và `<selector>`; giá trị do nhà cung cấp SMTP cấp):

| Bản ghi | Mục đích | Ghi chú |
|---|---|---|
| TXT `<domain>` (SPF) | Khai máy chủ được phép gửi thư cho domain | Chỉ một bản ghi SPF cho mỗi domain |
| TXT `<selector>._domainkey.<domain>` (DKIM) | Chữ ký thư | Selector do nhà cung cấp cấp |
| TXT `_dmarc.<domain>` (DMARC) | Chính sách khi SPF và DKIM lỗi | Bắt đầu bằng `p=none` để đo, sau đó nâng dần |

Thứ tự deploy: migration trước, rồi api và worker với env mới. Thư xếp hàng trong queue `public-mail` nhưng không được gửi cho tới khi worker chạy đủ env SMTP.

Các việc còn mở của tính năng nằm ở [mục 24–25](#việc-còn-mở) và [giới hạn tài khoản người xem](./auth-and-rbac.md#giới-hạn-tài-khoản-người-xem).

## Cổng liên kết VĐV và đăng ký trực tuyến (phase 16)

**Trạng thái: chưa đạt.** Code (schema, API, worker, client, admin) đã có trong working tree, chưa commit, chưa deploy, chưa áp migration ở môi trường nào. Chi tiết tính năng: [online-registration](./online-registration.md).

| Cổng | Bằng chứng phải ghi trước khi đóng |
|---|---|
| Env | Không có env mới. Cần đủ env của cổng tài khoản người xem ở trên, vì thư thông báo đi qua cùng queue `public-mail` |
| Migration, đúng thứ tự | 1. `20261129110000_add_player_claims_and_registrations` (bảng `PlayerClaim`, `Registration`, cột `Event.registrationOpensAt`/`registrationClosesAt`). 2. `20261129110100_add_account_link_constraints` (index duy nhất từng phần và CHECK). 3. `20261129120000_registration_entry_non_unique` (bỏ unique `Registration.entryId`). Không đổi dữ liệu có sẵn; file 3 chỉ bỏ một unique index |
| Migration và `migrate dev` | `migrate dev` có thể đề xuất `DROP INDEX` cho `PlayerClaim_player_approved_key` và `PlayerClaim_user_player_active_key`, và không biết các CHECK. Không áp migration sinh ra từ đề xuất đó. Xem [code-standards](./code-standards.md#database-và-migration) |
| Setting | Mặc định: `publicAccount.lookup.userMaxRequests` = 60, `publicAccount.write.userMaxRequests` = 20. Chỉnh trên `/settings` nếu cần, không cần deploy |
| Worker | Phải chạy để gửi thư thông báo. Worker tắt thì quyết định vẫn được lưu, thư chờ trong queue. Job lặp `account-notice-redrive` chạy mỗi 15 phút, xếp lại thông báo của quyết định đã duyệt/từ chối chưa có `notifiedAt`, trong khoảng 10 phút tới 7 ngày. Khi không xếp được job, API trả cảnh báo `ACCOUNT_NOTICE_DELAYED` |
| Luồng thử | Trên staging: gửi yêu cầu nhận hồ sơ, duyệt bằng admin, nhận thư; gửi hồ sơ mới, duyệt bằng `create-player`, kiểm VĐV `noindex` và không hiện công khai; mở cửa sổ đăng ký, đăng ký một nội dung, duyệt; thử merge hai VĐV đã có claim |

Thứ tự deploy: migration (ba file theo thứ tự trên), rồi api và worker. Client và admin chỉ cần build cùng bản. Trang đăng ký trực tuyến chưa có ở client (xem [public-site](./public-site-account-viewer.md#liên-kết-vđv-và-đăng-ký-phase-16)), nên đăng ký chưa mở cho người xem dù API đã sẵn.

## Kiểm tra sau deploy

Chạy từ máy có quyền truy cập domain (thay `<admin-domain>`):

```bash
curl -fsS https://<admin-domain>/healthz                 # 200 {"status":"ok"}
curl -s -o /dev/null -w '%{http_code}\n' https://<admin-domain>/api/v1/health/ready   # 404 (đúng: không lộ ra ngoài)
curl -s -o /dev/null -w '%{http_code}\n' https://<admin-domain>/api/v1/public/x      # 404
curl -fsS https://<admin-domain>/config.json             # chỉ 3 khóa: API_BASE_PATH, ADMIN_PUBLIC_URL, PUBLIC_SITE_URL
curl -s -o /dev/null -w '%{http_code}\n' https://<admin-domain>/api/v1/auth/me          # 401 (chưa đăng nhập)
curl -s -o /dev/null -w '%{http_code}\n' https://<admin-domain>/api/v1/admin/queues     # 401 (bull-board, chưa đăng nhập)
curl -s -o /dev/null -w '%{http_code}\n' https://<admin-domain>/api/v1/admin/media/config  # 401 (chưa đăng nhập)
curl -s -o /dev/null -w '%{http_code}\n' https://<admin-domain>/api/v1/media/public/x    # 404 (không có file)
```

Kiểm nội bộ, trong container api (cùng lệnh với healthcheck của compose):

```bash
wget -qO- http://127.0.0.1:3000/api/v1/health/live
wget -qO- http://127.0.0.1:3000/api/v1/health/ready      # status: ready hoặc degraded (không phải not_ready)
```

Trong container worker: `wget -qO- http://127.0.0.1:3010/health`.

Staging phải có 4 service `healthy`, client và admin mở được qua domain, api không có domain công khai.

Kiểm bổ sung cho phase 10 sau khi có staging:

- Công bố kỳ mới ở admin, theo dõi queue `revalidate`, mở `/vi/rankings/:listCode` và kiểm ngày/thứ tự mới; thử tìm tên không dấu và mở chi tiết điểm khi tắt JavaScript.
- Mở hồ sơ chuẩn `p-<UUID>`, thử slug cũ/đã gộp nhận 301 và đích ẩn nhận 404. Kiểm `robots` theo `noindex`, không có URL VĐV trong sitemap hay JSON-LD `Person`.
- Nội dung gắn bảng đang bật phải có điểm theo vòng ở tab Thông tin, theo phiên bản tại ngày kết thúc giải. Đổi quy tắc phải làm mới tab qua `rankingRules.write`.
- Phase 10 không thêm migration. Snapshot cũ không có `eventId` trong breakdown che nhãn/link giải nguồn nhưng vẫn giữ điểm; tạo kỳ mới nếu cần nhãn đầy đủ, không sửa kỳ đã công bố. Ngân sách 80 KiB của rankings đo body HTTP gzip; không áp cho JSON thô hay HTML trang.

Kiểm tài khoản người xem (sau khi có staging):

```bash
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://<admin-domain>/api/v1/public-auth/me   # 404 (admin không chuyển tiếp)
curl -sI https://<client-domain>/vi/sign-in | grep -i x-robots-tag                              # noindex, nofollow
curl -fsS https://<client-domain>/robots.txt | grep -c 'account\|sign-in'                       # lớn hơn 0
```

- Log worker có `public mail processed` kèm `outcome=sent`. Log không chứa token, link hay địa chỉ email.
- Thư không đến sau vài phút: kiểm `outcome` (`skipped-*` nghĩa là bị bỏ), hạn mức mail của địa chỉ, và thư mục spam.

## Xử lý sự cố

| Triệu chứng | Nguyên nhân thường gặp | Xử lý |
|---|---|---|
| `migrate` thoát `3` | `MIGRATE_CONFIRM_TARGET` sai (thiếu port, sai tên DB) | Sửa đúng `host:port/database` in ra. Không sửa thành giá trị bất kỳ để qua |
| `migrate` thoát `2` | Không gặp qua compose (`DATABASE_MIGRATE_URL` là biến bắt buộc). Chỉ gặp khi chạy image bằng `docker run` tay thiếu `DATABASE_URL` | Chạy qua compose, hoặc truyền `DATABASE_URL` khi chạy tay |
| api thoát `1`, log `Refusing to start: migrations not applied` | `migrate` chưa chạy hoặc thất bại | Xem `migrate` log, chạy lại sau khi sửa |
| worker thoát `1`, log `refusing to run` | Redis không tới được, hoặc policy khác `noeviction` ở production | Kiểm Redis. Không đặt override để bỏ qua policy sai |
| worker health `degraded` | Policy khác `noeviction` ở staging/dev, hoặc policy không đọc được | Xem `detail` trong `/health`. Lưu ý: vẫn trả 200 nên healthcheck của compose không phát hiện được |
| api `/health/ready` trả 503 | Có check `down` (DB, Redis, S3, migration) | Xem `checks` trong body để biết mục nào |
| Service thoát ngay khi start, log có tên biến | Biến bắt buộc thiếu hoặc sai | Thêm biến theo tên trong log. Log không in giá trị |
| `/config.json` của admin sai | `API_BASE_PATH`, `ADMIN_PUBLIC_URL` hoặc `PUBLIC_SITE_URL` của service `admin` sai | Sửa env rồi restart container. Không cần build lại |
| Secret bị từ chối | Ngắn hơn 32 ký tự, hoặc bắt đầu bằng `replace-with` / `change-me` | Thay bằng giá trị ngẫu nhiên mới |
| Đăng nhập admin trả 429 `TOO_MANY_REQUESTS` | Vượt ngưỡng đếm theo IP, hoặc đang bị khóa tạm theo tài khoản | Chờ hết `Retry-After`. Nếu ngưỡng quá thấp, chỉnh ở `/settings` (không tắt bằng env) |
| Nhiều người cùng bị 429 trong một lúc | `TRUST_PROXY_HOPS` thấp hơn số proxy thật, nên mọi client chung một IP | Kiểm số hop thực tế của Traefik và nginx, rồi đặt lại biến |
| Ghi bị 403 `ORIGIN_MISMATCH` | `ADMIN_PUBLIC_URL` không khớp scheme và host của domain admin | Sửa `ADMIN_PUBLIC_URL` của service `api` (và `admin`), redeploy |
| 403 `PASSWORD_CHANGE_REQUIRED` | Tài khoản đang có mật khẩu tạm | Đổi mật khẩu ở màn `/change-password`. Quá hạn tạm thì quản trị reset lại |
| 401 `SESSION_IDLE_TIMEOUT` hoặc `SESSION_EXPIRED` | Hết `auth.session.idleMinutes` hoặc `auth.session.maxAgeHours` | Đăng nhập lại |
| 409 `LAST_ACTIVE_ADMIN` | Thao tác sẽ làm hệ thống không còn ADMIN đang hoạt động | Cấp ADMIN khác trước, rồi mới hạ hoặc khóa |
| Đổi setting, replica khác chưa thấy | Kiểm request/DB và tag invalidation | API đọc DB mỗi lần, không còn cache RAM 10 giây; client JSON cache dùng Redis chung |
| Log `login rate limit unavailable` hoặc `lockout ... unavailable` | Redis lỗi. Đăng nhập đang fail-open (không đếm, không khóa) | Khôi phục Redis. Đây là cửa mở, xem [giới hạn đã biết](./auth-and-rbac.md#giới-hạn-đã-biết) |
| `complete` ảnh trả 503 `QUEUE_UNAVAILABLE` | api không đưa được job vào Redis trong 2 giây | Ảnh trở về `AWAITING_UPLOAD`. Khôi phục Redis rồi bấm lại |
| Xác nhận hoặc nhập import trả 503 `QUEUE_UNAVAILABLE` | api không đưa được job vào Redis trong 2 giây | Lượt import trở về trạng thái trước. Khôi phục Redis rồi bấm lại |
| Thông báo "Bảng xếp hạng sẽ cập nhật chậm hơn" (`RANKING_RECOMPUTE_DELAYED`) | Enqueue xếp hạng lỗi hoặc quá 2 giây. Thay đổi đã được lưu | Không cần làm ngay. Quét dirty xếp lại trong khoảng 10 phút. Kiểm bảng xếp hạng sau khi Redis ổn |
| Admin báo "Máy chủ không phản hồi kịp" (`TIMEOUT`) | Request quá 30 giây (đọc), 75 giây (ghi) hoặc 20 giây (trong trận) | Thao tác có thể đã lưu. Kiểm dữ liệu trước khi gửi lại |
| `/api/v1/admin/queues` (API của bull-board) trả 503 `QUEUES_UNAVAILABLE` sau khoảng 2 giây | Redis không sẵn sàng, từ lúc khởi động hoặc rớt sau đó (phase 40a) | Kiểm `/api/v1/health/ready` và Redis. Khi Redis lên lại, tải lại trang. Đã kiểm bằng e2e lúc Redis rớt sau khi khởi động; chưa kiểm sau khi Redis lên lại. Nếu vẫn 503, khởi động lại api và báo lại |
| Ảnh `FAILED` với `PROCESSING_TIMEOUT` | Worker chết hoặc không chạy, hoặc Redis mất job | Xem worker health và log. Tải lại ảnh. Ngưỡng ở `/settings` (`media.processingTimeoutMinutes`) |
| Ảnh `FAILED` với `PROCESSING_ERROR` | Hết 3 lần thử, thường do storage hoặc DB lỗi kéo dài | Kiểm `/api/v1/health/ready`, mục `storage` và `database`. Tải lại ảnh |
| Ảnh `FAILED` với `NOT_AN_IMAGE` hoặc `TOO_LARGE` | Định dạng ngoài `UPLOAD_ALLOWED_IMAGE_TYPES`, hoặc quá 40 triệu điểm ảnh | Dùng ảnh khác |
| Tải ảnh 413 `PAYLOAD_TOO_LARGE` hoặc 415 `CONTENT_TYPE_MISMATCH` | Vượt `media.maxImageMegabytes`, hoặc `Content-Type` không khớp loại đã khai lúc tạo intent | Giảm ảnh. Không vượt `UPLOAD_MAX_IMAGE_BYTES` |
| Tải ảnh bị 413 từ nginx, api không nhận được | `UPLOAD_MAX_IMAGE_BYTES` của container admin khác với api | Đặt cùng một giá trị cho cả hai service, restart |
| Ảnh dev không hiện (`STORAGE_DRIVER=local`) | api không chạy, hoặc thư mục `UPLOAD_LOCAL_DIR` không nằm cùng repo root với worker | Kiểm `apps/api/uploads/public/` có file không. Api và worker đều tính đường dẫn từ repo root |
| Đăng ký, gửi lại hoặc quên mật khẩu trả 503 `SERVICE_UNAVAILABLE` | Redis lỗi ở đường fail-closed | Khôi phục Redis. Đăng nhập, xác minh và đặt lại không bị ảnh hưởng (fail open) |
| Người dùng không nhận thư | Vượt `publicAuth.mail.emailMaxRequests` trong cửa sổ, worker chưa chạy, SMTP lỗi, hoặc thư vào spam | Xem log `public mail processed` (`outcome`). Chỉnh ngưỡng ở `/settings` nếu cần |
| 503 `DB_BUSY_RETRY` kèm `Retry-After: 2` | Hết chỗ trong pool, hoặc truy vấn quá `statement_timeout` (API mặc định 15 s) | Thử lại sau 2 giây. Nếu lặp lại, xem [cấu hình kết nối database](./deployment-env-reference.md#kết-nối-database-api-và-worker) |
| `/api/v1/health/jobs` trả 503 với `WORKER_STALE` | Worker dừng hoặc treo, hoặc Redis không đọc được | [Runbook: worker không khỏe](#runbook-worker-không-khỏe) |
| `/api/v1/health/jobs` trả 503 với `FAILED_JOBS` hoặc `REVALIDATE_BACKLOG` | Job lỗi hoặc backlog vượt ngưỡng | Xem lý do lỗi trong bull-board. Ngưỡng ở biến `JOB_ALERT_*` |
| `pnpm db:restore` thoát `4` | Verify lệch migration hoặc số dòng | Không trỏ app vào DB đó. So manifest, diễn tập lại từ dump khác |
| Link xác minh hoặc đặt lại báo `INVALID_TOKEN` | Quá hạn (24 giờ với xác minh, 1 giờ với đặt lại) hoặc đã dùng | Gửi lại thư từ trang tương ứng |

## Việc còn mở

| # | Việc | Nguồn | Hướng xử lý |
|---|---|---|---|
| 1 | Dokploy có tôn trọng `service_completed_successfully` không | Spike D | Nếu không: thêm profile `tools` cho `migrate` vào compose |
| 2 | Traefik có ghi đè XFF do client gửi không; có tin forwarded headers không | Review M7, phase 01 | Chốt giá trị `TRUST_PROXY_HOPS` theo kết quả |
| 3 | Tên DNS `api` có đụng service khác trên `dokploy-network` không | Review H3 | Alias riêng, hoặc Isolated Deployment |
| 4 | Build image trên Dokploy hay ở CI kèm registry | Phase 01 rủi ro | Chưa chốt |
| 5 | Chủ sở hữu, RPO, lịch, nơi lưu off-site và mã hóa dump. Công cụ đã có ([Sao lưu](#sao-lưu-và-khôi-phục)) | Phase 01 bước 15; plan 261130 phase 13 | Chưa chốt (việc của chủ sở hữu) |
| 6 | Thiết kế upload | Phase 04 (2026-11-12) | Đã chốt (b): ảnh đi qua API. Không còn việc mở |
| 7 | Hạ tầng PostgreSQL, Redis, MinIO có dùng chung không; role và quyền | Phase 01 bước 15 | Chưa có câu trả lời |
| 8 | Client chưa truyền `ADMIN_PUBLIC_URL` trong compose (phase 01 bảng biến có ghi) | So sánh compose với bảng phase | Thêm nếu client cần đọc |
| 9 | CI GitHub đã chạy sau push main; lượt wave 9 `48252418050` bắt lỗi phông chữ tại màn trọng tài 360px. Các sửa local đã review, chờ CI trên commit sửa cuối | [Chẩn đoán desktop](../plans/261204-1108-vttf-boss-feedback-priorities/reports/debugger-261209-ci-desktop.md) | Xác nhận mọi job của commit phát hành, gồm `client-e2e`; full actionlint có ShellCheck đã đạt sau sửa, không còn chờ lượt chạy đầu |
| 10 | Tạo admin đầu tiên trong container `api` chưa kiểm chứng | [Tạo admin đầu tiên](#tạo-admin-đầu-tiên) | Thử trên staging |
| 11 | Deploy staging: chưa áp dụng migration nào của repo lên dev/staging; danh sách và thứ tự đầy đủ nằm ở [mục dữ liệu](./architecture-data-and-media.md#dữ-liệu) (không ghi số ở đây vì số tăng theo phase). Đợt 2026-11-19 chỉ migrate trên `localhost:5433/kamito_tt_phase12_test` (lúc đó 18 migration) | Phase 03–12; [báo cáo API thật](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/tester-261119-phase-12-real-api.md) | Xác nhận target và sao lưu trước khi deploy đúng thứ tự; sau migrate chạy seed danh mục |
| 12 | Sharp trên image Alpine (`node:24.22.3-alpine3.23`) chưa kiểm chứng | Phase 04 | Build image rồi xử lý một ảnh thật trong container api và worker trước khi dựa vào upload |
| 13 | `STORAGE_DRIVER=s3` với bucket thật chưa thử: tải, xử lý, xóa `incoming/`, đọc `public/` | Phase 04 | Thử trên staging. Nên dùng `S3_INCOMING_BUCKET` riêng để đóng cửa sổ phơi bày (xem [Bucket công khai](./deployment-env-reference.md#bucket-công-khai)) |
| 14 | ~~Nginx admin giới hạn `2m` cho route upload import~~ | Đã sửa 2026-11-12 | Location riêng theo `IMPORT_MAX_FILE_BYTES` (xem [Giới hạn import Excel](./deployment-env-reference.md#giới-hạn-import-excel)) |
| 15 | Deploy staging và 4 migration phase 05 chưa chạy: `20261112074412_add_players_pairs_competitors`, `20261112074503_add_entries`, `20261112074532_add_import_jobs`, `20261112074553_add_player_merge` | Phase 05 bước 1 và 6 đến 8 | Làm sau migration phase 04 theo [roadmap](./development-roadmap.md). Trước `migrate deploy` chạy `pnpm db:print-target` |
| 16 | Test API có một lần crash native `0xC0000409` (1/6 lần chạy đầy đủ, Windows), chưa rõ nguyên nhân | `plans/reports/tester-261112-1436-phase-05-test-run-2.md` | Chạy lặp với reporter verbose để tìm file cuối trước khi crash. Trùng với F1 phase 04 |
| 17 | Chưa thử file xlsx do Excel thật tạo. Bộ test dùng file viết tay có cấu trúc giống Excel | `plans/reports/tester-261112-1436-phase-05-test-run-2.md` | Thêm một file mẫu nhỏ, không có dữ liệu thật, vào `apps/api/test/fixtures/` trước pilot |
| 18 | Worker đọc sheet đầu theo tên `xl/worksheets/sheetN.xml`, không theo thứ tự tab. Nếu người dùng đổi thứ tự tab, kiểm header báo lỗi | `plans/reports/code-reviewer-261112-1436-phase-05-review-2.md` | Ghi rõ trong hướng dẫn cho BTC: sheet đăng ký phải là sheet đầu tiên của file |
| 19 | Route `/api/revalidate` ở client đã có (phase 08 lát cắt, đã commit). Chưa kiểm trên staging: worker gọi `client` qua mạng `internal` và Host khớp `REVALIDATE_ALLOWED_HOSTS` | [system-architecture](./architecture-competition-and-public.md#route-apirevalidate-ở-client-phase-08), review phase 08 | Deploy staging, chốt một trận hoặc bỏ công bố một nhánh, rồi xem job `revalidate` trong bull-board và trang công khai |
| 20 | Phase 08 chưa lên staging (mốc M1): Playwright mới chạy trên máy dev, chưa chạy trên staging | [public-site](./public-site.md#việc-còn-mở) | Sau khi deploy: kiểm trang giải, nhánh, `robots.txt`, `sitemap.xml`, header CSP report-only trên domain staging |
| 21 | Rate limit công khai và `forwardedHeaders` của Traefik chưa kiểm | Mục Traefik ở [Preflight hạ tầng](#preflight-hạ-tầng-trạng-thái) | Trên staging: gửi `X-Forwarded-For` giả từ client và xem IP mà client thấy. Chỉnh Traefik nếu nó tin header client |
| 22 | `API_FETCH_TIMEOUT_MS` giữ ở env vì giới hạn request bootstrap API/settings | Đã đối chiếu 2026-11-15 | Không còn chờ quyết định; xem `plans/reports/reviewer-261115-phase08-review-debt-audit.md`. Timeout của revalidation nền do Next điều khiển vẫn là giới hạn riêng |
| 23 | Phase 12 chưa nghiệm thu trên staging: CSP enforce, hiệu năng/axe/tải, E2E toàn luồng, rollback/restore | Phase 12 | Lighthouse/axe local ngày 2026-11-20 đã có bằng chứng; tiếp tục cổng [ra mắt](#cổng-nghiệm-thu-ra-mắt-phase-12) trên môi trường phát hành, không dùng local để đóng staging |
| 24 | Tài khoản người xem: SMTP production, SPF/DKIM/DMARC, trang `chinh-sach-bao-mat`, migration `20261128130000_add_public_auth` và `20261128140000_public_auth_expiry_indexes`, env mới trên staging chưa làm | [Cổng tài khoản người xem](#cổng-tài-khoản-người-xem) | Làm theo cổng trước khi mở đăng ký |
| 25 | ~~Tài khoản người xem: CI chưa chạy Playwright `public-account.spec.ts`~~. Có job `client-e2e` từ 2026-11-30 và đã có lượt GitHub thực tế; vẫn đối chiếu kết quả theo từng commit phát hành | [giới hạn](./auth-and-rbac.md#giới-hạn-tài-khoản-người-xem) | Còn mở, không thuộc CI: CAPTCHA, dọn tài khoản chưa xác minh, xóa tài khoản. Quyết định sau khi có dữ liệu staging |
| 27 | Chuyển file import sang bucket riêng (`S3_IMPORTS_PRIVATE`) chưa chạy trên S3 thật | [Chuyển file import](./deployment-env-reference.md#chuyển-file-import-sang-bucket-riêng) | Diễn tập trên staging, rồi production theo runbook |
| 28 | Job đóng đăng ký miễn phí/hồ sơ mới chờ quá hạn đã có ở phase 07; mặc định tắt, số ngày chỉnh trong Cài đặt. Đăng ký có lệ phí còn chờ vẫn cần quy tắc riêng | [Dọn hồ sơ chờ](./deployment-env-reference.md#tự-đóng-hồ-sơ-chờ-quá-hạn) | Chạy dry-run trước khi bật; không coi các đăng ký có lệ phí là đã được dọn |
| 26 | Kết nối DB production: pooler có đứng giữa không, `max_connections`, số replica API (plan Q3). Quyết định `API_DB_POOL_MAX` và việc chuyển ba timeout sang role | Phase 03 (`plans/261130-0948-match-day-hardening-and-feature-program`) | Trả lời trước staging; làm [checklist kết nối database](#checklist-kết-nối-database) |

## Liên quan

- [system-architecture.md](./system-architecture.md): thành phần, luồng mạng, health endpoints.
- [auth-and-rbac.md](./auth-and-rbac.md): đăng nhập, phân quyền, lỗi thường gặp của đăng nhập.
- [code-standards.md](./code-standards.md): tiêu chuẩn migration, `.env`, git.
