# Deployment Guide — Kamito

> Cập nhật: 2026-11-20 · CMS và SEO/hardening phase 12 có trong working tree; API local thật 132 ca/21 spec, full public trước metadata 96/8 skip, focused SEO/axe build cuối 27/5 skip, axe 36 scan không violation; lát cắt API → BullMQ → SSR 133 ms. Lighthouse mobile bốn route đạt Performance 99–100, Accessibility/SEO 100. DB riêng `localhost:5433/kamito_tt_phase12_test` đủ 18 migration; không áp migration mới vào dev/staging. Tải nhẹ có packet riêng; staging/production Dokploy và cổng ra mắt chưa được nghiệm thu.
> Nguồn đối chiếu: `docker-compose.yml`, `docker-compose.dev.yml`, `docker/*`, `scripts/print-db-target.mjs`, `.env.example`, `.github/workflows/ci.yml`, `apps/api/src/cli/create-admin.ts`.
> Bổ sung 2026-11-27: migration19 `Discipline.colorHex` và migration20 default hồ sơ mới ẩn đã áp DB test riêng xác nhận; chưa áp dev/staging. Migration20 chỉ ALTER DEFAULT, không backfill; DB test lúc áp có 0 VĐV cũ, không suy từ đó đã test bảo toàn row cũ. Runner full-flow trong `scripts/` thay điểm vào ignored cũ; lệnh và giới hạn ở [runbook](#admin-full-flow-có-runner-trong-git).
> Bổ sung 2026-12-01 (W3): `API_DB_STATEMENT_TIMEOUT_MS` mặc định 15 000 ms; migration `20261201100000_add_event_check_ins` (xem [migration W3](#migration-w3-2026-12-01)); preflight health và Traefik cho bảng TV; runbook ngày thi đấu và tải matchday tách sang [vận hành ngày thi đấu](./matchday-runbook.md).
> Kiến trúc và luồng khởi động xem [system-architecture.md](./system-architecture.md). Tiêu chuẩn migration xem [code-standards.md](./code-standards.md#database-và-migration).

## Contents
- [Môi trường](#môi-trường)
- [Chạy dev local](#chạy-dev-local)
- [Playwright e2e (client)](#playwright-e2e-client)
- [Admin full-flow có runner trong git](#admin-full-flow-có-runner-trong-git)
- [Biến môi trường theo service](#biến-môi-trường-theo-service)
- [Kết nối database (API và worker)](#kết-nối-database-api-và-worker)
- [Dokploy: compose và domain](#dokploy-compose-và-domain)
- [Quy trình phát hành](#quy-trình-phát-hành)
- [Checklist kết nối database](#checklist-kết-nối-database)
- [Runbook: migration lỗi](#runbook-migration-lỗi)
- [Theo dõi lỗi và cảnh báo job](#theo-dõi-lỗi-và-cảnh-báo-job)
- [Sao lưu và khôi phục](#sao-lưu-và-khôi-phục)
- [Cổng nghiệm thu ra mắt (phase 12)](#cổng-nghiệm-thu-ra-mắt-phase-12)
- [Cổng liên kết VĐV và đăng ký trực tuyến (phase 16)](#cổng-liên-kết-vđv-và-đăng-ký-trực-tuyến-phase-16)
- [Kiểm tra sau deploy](#kiểm-tra-sau-deploy)
- [Xử lý sự cố](#xử-lý-sự-cố)
- [Việc còn mở](#việc-còn-mở)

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

Ảnh khi dev: `.env.example` đặt `STORAGE_DRIVER=local`, file nằm ở `apps/api/uploads/` (đã gitignore). Không cần RustFS để thử upload.

Client khi chạy `next dev` không đọc `.env` ở root. Các biến client (bảng [Biến môi trường theo service](#biến-môi-trường-theo-service), mục `client`) phải có trong shell hoặc `apps/client/.env.local` (đã gitignore qua `.env.*`). Thiếu biến thì `serverEnv` ném lỗi `Missing environment variable <TÊN>` khi trang được render.

## Playwright e2e (client)

Chạy từ root repo:

```bash
pnpm --filter @kamito/client test:e2e
```

| Mục | Nội dung | Nguồn |
|---|---|---|
| Lưu trữ biên lai | Spec biên lai (`registration-payment.spec.ts`) dừng ngay với lỗi setup rõ ràng nếu không có kho riêng tư: dùng `STORAGE_DRIVER=local` (nên dùng cho cổng), hoặc `s3` với `S3_INCOMING_BUCKET` khác `S3_BUCKET`. Không còn chờ hết 90 giây | `apps/client/tests/e2e/support/receipt-storage-guard.ts` |
| Điều kiện | Stack dev đang chạy (Postgres 5433, Redis 6380, xem [Chạy dev local](#chạy-dev-local)). `.env` ở root có đủ biến | `apps/client/playwright.config.ts` |
| Trước khi chạy | Dùng `DATABASE_URL` process-only trỏ tới PostgreSQL local có tên DB kết thúc `_test`; đặt `MIGRATE_CONFIRM_TARGET` khớp chính xác `host:port/database`, kiểm bằng `pnpm db:print-target`. Fixture từ chối đích dev trong root `.env` | `scripts/print-db-target.mjs`, `tests/e2e/support/test-database-target.ts` |
| Web server | Mặc định API source cổng `API_PORT` (3000), Next dev cổng `E2E_CLIENT_PORT` (3001). `E2E_NEXT_MODE=start` chạy Next production; `E2E_API_MODE=dist` chạy API đã build. `CI=1` không tái dùng server cũ | `playwright.config.ts` |
| Biến ghi đè | Giữ `DATABASE_URL` process-only qua child process; không sửa root `.env`. Đặt `APP_ENV=test`, `QUEUE_PREFIX=kamito-tt:test`. Địa chỉ API HTTP, canonical và allowed Host lấy theo port test; `API_FETCH_TIMEOUT_MS=5000` | `playwright.config.ts`, `api-world-runner.ts` |
| Dữ liệu | `global-setup` dọn world cũ, seed giải công khai (`apps/api/test/playwright/public-world.seed.ts`, gọi `setupPublicWorld`), gọi `/api/revalidate`, warm up route. `global-teardown` dọn lại | `tests/e2e/global-setup.ts`, `global-teardown.ts` |
| Project | `desktop` 1440×900; `mobile` 390×844 (cập nhật 2026-11-20) | `playwright.config.ts` |
| Spec | `event-pages.spec.ts` (danh sách, trang giải, nhánh, bảng đấu, VĐV); `site-chrome-and-seo.spec.ts` (locale, canonical/hreflang, Twitter/JSON-LD, header bảo mật và CSP report-only, 390 px không tràn ngang, in nhánh). Ca mới phải chạy lại trước khi nghiệm thu | `tests/e2e/` |
| CI | Job `client-e2e` trong `.github/workflows/ci.yml` (`66bd539`). Service Postgres 17.11, Redis 8.2.11 và Mailpit; migrate và seed trên `kamito_tt_ci_e2e_test`; build api, worker, client; chạy `pnpm --filter @kamito/client test:e2e --workers=1` với `CSP_MODE=enforce`, `E2E_NEXT_MODE=start`, `E2E_API_MODE=dist`, `E2E_WORKER_MODE=dist`, storage `local`. Timeout job 40 phút, bước test 30 phút. Trace và report chỉ tải lên khi lỗi (giữ 7 ngày). Chạy đầy đủ `tests/e2e`, gồm `public-account.spec.ts`. Lượt local tương đương ngày 2026-11-30: 170 ca, 154 đạt, 16 bỏ qua theo thiết kế, 0 lỗi, 297 giây. Chưa có lượt GitHub đầu tiên (chủ repo chưa push) | `.github/workflows/ci.yml` |
| Đầu ra | `apps/client/test-results/` và `apps/client/playwright-report/` (đều gitignore) | `.gitignore` |

Ngày 2026-11-25 (sau redesign Figma): chạy mặc định (Next dev, API từ mã nguồn) qua wrapper đặt `DATABASE_URL` chỉ trong tiến trình, `APP_ENV=test`, `QUEUE_PREFIX=kamito-tt:test`, `CI=1`, API 3413, client 3414, `--workers=1 --retries=0`: **113 đạt, 21 bỏ qua theo viewport, 0 lỗi, 0 flaky** (desktop 54/13, mobile 59/8). Lượt đầu có ca đọc sitemap trả HTTP 500 (`Cannot find module './sitemap.ts'` từ Next dev) khi một Next dev khác của cùng checkout đang chạy ở cổng 3001; lượt sau cùng mã không tái hiện. Nguyên nhân chưa xác định (nghi ngờ thư mục `.next/dev` dùng chung); nên chạy e2e khi không có Next dev nào khác, hoặc dùng `E2E_NEXT_MODE=start`. Luồng `playwright.admin-full-flow.config.ts` cần runner gốc, bản dựng và cổng 3371–3373, không chạy kiểu mặc định này.

Lượt production tiếp theo cùng ngày dùng API dist cổng 3421, Next start cổng 3422, CSP `enforce`, DB riêng `localhost:5433/kamito_tt_phase12_test`, worker 1, retry 0: **134 ca liệt kê, 119 đạt, 15 bỏ qua theo điều kiện môi trường/viewport, 0 lỗi/0 flaky**, 229,031 giây (desktop 57/10, mobile 62/5). Sáu ca CSP enforce đã chạy thay vì bỏ qua như Next dev. Axe 72 lượt, 0 violation mọi mức; target-size WCAG 2.2 được kiểm ở cả 72 lượt. Raw ở `test-results/261125-c11-public-bedb9d04-2764-4475-8884-842af5e96167/{playwright.log,qa-summary.json}`. Build gốc trước lượt này đạt 9/9 task (8 cache; client build mới), log `test-results/261125-c11-production-build.log`. Lighthouse và admin-full-flow có kết quả riêng, không suy ra từ public suite. [Báo cáo C11](../plans/261125-0951-figma-ui-redesign-admin-client/reports/tester-261125-client-figma-regression.md).

Lighthouse C11 r01: bốn route bắt buộc đạt (home 98/100/100, giải và nhánh 100/100/100, BXH 98/100/100; thứ tự Performance/Accessibility/SEO). Danh sách giải tham khảo 99/100/100; trang trận tham khảo 100/100/92 do thiếu `meta-description`; runner sáu route trả chưa đạt. Raw ở thư mục `lighthouse/` cùng artifact public. Không hạ ngưỡng; đang sửa mô tả theo locale rồi rebuild và kiểm tập trung. Full public 119/15 nêu trên là build trước sửa metadata. `.env` không đổi, cleanup lượt r01 đạt và hai cổng 3421/3422 đã giải phóng.

Sau bổ sung metadata trang trận: client typecheck/lint/build exit 0, regression mới trước sửa 3 lỗi/12 đạt, sau sửa + parity 16/16 đạt. Lượt production cùng port trên build `9vBGS8wTDm5ESGhYCFyEg` chỉ chạy hai spec `event-pages` và `site-chrome-and-seo`: **56 đạt/12 bỏ qua/0 lỗi/0 flaky** trong 68 ca, 44,023 giây; không thay full suite trước sửa. Lighthouse cuối bốn route bắt buộc đều **100/100/100**, hai route tham khảo (danh sách giải, trận) **99/100/100**; cả sáu `runtimeError=null`, giữ ngưỡng 85/90/95. Raw `test-results/261125-c11-public-07f833ec-9bb3-4401-8e02-abcb6df3b3fe/{playwright-results.json,lighthouse/summary.json}`. Log focused có assertion native `UV_HANDLE_CLOSING` dù Playwright exit 0 và JSON không lỗi/flaky; chưa xác định tiến trình con phát sinh, giữ nợ runtime T2. Không tuyên bố log sạch hoặc đã chạy lại admin-full-flow.

Ngày 2026-11-26, admin-full-flow sau redesign: runner gốc `test-results/261120-full-ui-runner.mjs`, API dist 3371, admin `vite preview` 3372, `next start` 3373, DB `localhost:5433/kamito_tt_phase12_test`. **Desktop 8/8 đạt một lượt, mobile 8/8 đạt hai lượt**; `.env` không đổi và dọn xong ở mọi lượt. Sáu lượt khác rớt: helper test đua thời điểm (đã sửa), worker thoát `0xC0000409`, server mất kết nối hai lần, và API trạng thái tác vụ xếp hạng trả `completed` kèm `result: null` (đã sửa cùng ngày). Chạy lại trên bản có sửa và helper cuối: desktop 8/8, mobile 8/8. Khi worker thoát đột ngột, bước dọn của runner từ chối chạy vì thiếu `full-ui-worker-stopped.json`; phải kiểm PID worker không còn rồi mới dọn riêng. [Báo cáo](../plans/reports/tester-261126-1620-admin-full-flow-after-redesign.md).

Kiểm phát hành local nên build API/client trước, rồi chạy với `E2E_NEXT_MODE=start`, `E2E_API_MODE=dist`, cặp port riêng và `CI=1`. Ngày 2026-11-15: client 3115/API 3215 đạt 51 Playwright/7 bỏ qua theo viewport, JavaScript bật; xem `plans/reports/tester-261115-phase08-remaining-debts.md`. Đây là production build chạy local, không phải staging.

Ngày 2026-11-28, cổng tài khoản người xem dùng `E2E_NEXT_MODE=start`: 130 đạt, 22 bỏ qua theo thiết kế, 0 lỗi. Đây là mốc cho cổng phát hành. Chạy mặc định `next dev` còn 5 ca desktop lỗi, đang điều tra; xem [changelog 2026-11-28](./project-changelog.md).

Ngày 2026-11-19, ba spec `content-pages`, `rankings-and-players`, `site-chrome-and-seo` đạt **55/5 bỏ qua theo viewport/0 lỗi**, API 3313 và client 3314, worker 1, không retry. Dùng DB `kamito_tt_phase12_test` đã migrate/seed, Redis thật, storage local; iframe YouTube dùng fixture. Setup/teardown hoàn tất và hai port không còn listener sau chạy. Xem [báo cáo phase 12](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/tester-261119-2234-phase-12-bilingual-public-e2e.md).

Bổ sung offline 2026-11-20: `test:print` dùng Chromium render component/CSS/font build thật, không cần API/DB; kiểm nhánh 64 và PDF A4/A3 đạt. Desktop DB E2E đổi thành 1440, các guard desktop không còn khóa 1280. Sau khi xác nhận target DB test riêng, đã chạy lại đủ 10 public spec trên stack production local API 3313/Next 3314: **104 ca liệt kê, 96 đạt, 8 bỏ qua có chủ đích theo viewport, 0 lỗi/0 flaky**, worker 1 và không retry. Xem [QA public thật](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/tester-261120-real-public-and-axe.md).

Chọn **một runtime Node/pnpm cho cùng checkout và `node_modules`** để install/build/test. Với lượt kiểm Windows này, WSL dùng chạy Docker; không install dependency xen kẽ bằng pnpm Windows và pnpm WSL trên cùng cây `node_modules`. Đợt 2026-11-20 đã gặp `EACCES` từ symlink Linux khi cài Windows, phải sao lưu link và phục hồi rồi mới frozen install thành công. Chưa có quy trình tự động chuyển đổi runtime; không xóa dependency store hoặc volume dịch vụ để xử lý lỗi link.

`accessibility.spec.ts` (từ 2026-11-25: 18 route × vi/en × hai viewport = 72 lượt, 0 vi phạm ở mọi mức; các số liệu dưới đây là của lượt 2026-11-20 với chín route) quét axe trên chín route × vi/en × hai viewport, lưu JSON từng trang và chặn cả critical lẫn serious. Vòng trước sửa có 16 serious rule-occurrence do tương phản nút Play và `aria-label` trên generic span. Đã sửa bằng token `primary-strong` và text `visually-hidden`; rebuild rồi chạy lại toàn bộ: **36 scan, 0 critical/serious/moderate/minor/unknown**. Incomplete rules vẫn lưu, không phải chứng nhận WCAG đầy đủ. Chạy riêng bằng `pnpm --filter @kamito/client test:e2e accessibility.spec.ts` chỉ sau khi xác nhận đúng target DB test và stack.

API thật ngày 2026-11-20 đạt **132 ca duy nhất/21 spec**, gồm publishing/sweep/retention. Một batch gộp gặp native Windows `0xC0000409`; các lượt cuối chạy từng spec một process tuần tự và đạt, chưa chứng minh cleanup toàn bộ fixture dở của lượt crash. Lát cắt standalone `test/playwright/vertical-slice-refresh.seed.ts` tạo và công bố giải/bốn entry qua ADMIN API, RESULTS_OPERATOR chốt, production BullMQ revalidation processor làm hai trang SSR đổi sau **133 ms**; PTTL cache trước chốt 29.978/29.947 ms, vượt cửa sổ 5 giây. Đây không phải luồng tám bước UI/staging M1. Dọn riêng fixture/UUID queues/cache đã kiểm 0; root `.env` có hash trước/sau không đổi. [API](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/tester-261120-real-api.md), [probe](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/tester-261120-local-vertical-slice.md).

Lượt Lighthouse r01 có ba trang SEO 92 do thiếu `meta-description` và route BXH native crash không có LHR. Đã sửa description home và fallback event trong dictionary, giữ summary nonblank/canonical/hreflang, rebuild/typecheck/lint đạt và client unit **83/83**. Trên build mới, `metadata-after` chọn toàn bộ SEO/chrome và axe: **32 liệt kê, 27 đạt/5 skip viewport, 0 lỗi/flaky**, regression bốn core × vi/en × hai viewport đạt, axe 36 scan vẫn 0 violation. Full-03 **96/8** là lượt trước metadata; chưa gọi focused này là full suite mới. Retained world hash khớp, không global setup/teardown; Lighthouse đo lại sau bản sửa, không hạ ngưỡng để đạt.

Runner Lighthouse yêu cầu URL đích rõ ràng, ví dụ `pnpm --filter @kamito/client audit:lighthouse https://<staging-client>/vi`. Truyền các URL trang chủ/giải/nhánh/BXH đã công bố. Ngưỡng mặc định 85/90/95 có thể đổi bằng `LIGHTHOUSE_MIN_PERFORMANCE`, `LIGHTHOUSE_MIN_ACCESSIBILITY`, `LIGHTHOUSE_MIN_SEO`; `LIGHTHOUSE_OUTPUT_DIR` chọn nơi lưu JSON/HTML. Exit 1 khi đo lỗi hoặc dưới ngưỡng, 2 khi thiếu target. Nonzero có diagnostic exit/signal ngay cả khi stderr trống. Self-check của runner không được ghi thành số đo sản phẩm; kết quả local không thay cổng staging/ra mắt. Khi tự chạy `next start` để đo local (ngoài Playwright), đặt đủ biến runtime của client, nhất là `API_FETCH_TIMEOUT_MS=5000`: Playwright tự đưa biến này vào, còn chạy tay mà thiếu thì trang trận trả 500 (gặp trong cổng W1–W2 ngày 2026-11-30).

Lighthouse sản phẩm **r02** trên build metadata cuối đã đạt cả bốn URL local với ngưỡng giữ **85/90/95**, exit 0: home **100/100/100**, event **99/100/100**, draw **100/100/100**, BXH **100/100/100** theo thứ tự Performance/Accessibility/SEO. Raw `summary.json` và bốn LHR JSON/HTML tại `apps/client/test-results/261120-real-lighthouse/r02/`; Lighthouse **13.6.0**, mobile/simulated throttling, mọi `runtimeError=null`, meta-description audit đạt. R01 fail giữ nguyên. Đây là `next start` từ build local với fixture, không chứng minh standalone image/Dokploy/Traefik/domain TLS hoặc dữ liệu phát hành.

Chi tiết lệnh, emulation 412×823/DPR 1,75 và CPU slowdown 4 trong [báo cáo Lighthouse](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/tester-261120-real-lighthouse.md); không nhầm viewport Lighthouse này với Playwright mobile 390×844.

Smoke local tiếp theo: image đã có `grafana/k6:2.4.0`, `--pull=never --rm`, mount script read-only, không truyền credentials DB. Target là WSL gateway tới trang giải Windows cổng 3314, health 200 trước đo. Cấu hình **5 arrivals/s trong 120 s**; thực tế **600 request/iteration, 600 check HTTP 200**, 0 failed/5xx/dropped; đủ bốn threshold đạt, exit 0. Raw aggregate rate **4,659093235332041/s**, p95 **14,125 ms**, p99 **30,986 ms**, max **79,964 ms**; wrapper 131.997 ms và `.env` hash không đổi. Đây là GET HTML trang giải có cache, không phải browser asset/hydration, tải phân tán hoặc staging. Container riêng đã exit và không còn sau `--rm`; world/server cleanup do agent sở hữu thực hiện riêng. [Báo cáo và raw artifact](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/tester-261120-real-smoke.md).

Cleanup retained world đã hoàn tất sau khi mọi lease được trả: seed cleanup 1/1 đạt; exact ID counts event/subevent/player/draw/entry/ranking list/snapshot/private catalog đều 0 sau dọn. Đã stop đúng identity API PID 10388 và client PID 23360; cổng 3313/3314 trống, world file gỡ, metadata server retired và `.env` hash không đổi. Bằng chứng `apps/client/test-results/261120-real-public-and-axe/cleanup-20261120-final-01/`. Không stop PostgreSQL/Redis hoặc xóa row/queue không thuộc fixture; residue không rõ chủ từ native crash không được tuyên bố sạch.

Chuẩn bị DB test riêng bằng tài khoản local đang hoạt động, không lấy credentials từ dòng comment và không in chuỗi kết nối. Tạo DB một lần, giữ credentials hiện có và chỉ đổi tên DB sang hậu tố `_test`; trước mỗi lệnh ghi phải in host/tên DB đã ẩn mật khẩu. Truyền URL qua biến process từ kho bí mật/shell hiện tại, rồi chạy quy trình sau; không chạy seed khi guard chưa xác nhận đúng đích. Không chạy fixture API và Playwright đồng thời vì chúng cùng thay đổi settings/world test.

```powershell
# DATABASE_URL must already target a dedicated local *_test database.
$env:MIGRATE_CONFIRM_TARGET = 'localhost:5433/kamito_tt_phase12_test'
$env:APP_ENV = 'test'
$env:QUEUE_PREFIX = 'kamito-tt:test'
node scripts/print-db-target.mjs --confirm
pnpm --filter @kamito/db exec prisma migrate deploy
pnpm --filter @kamito/db seed:config
```

```powershell
pnpm --filter @kamito/api build
pnpm --filter @kamito/client build
$env:E2E_NEXT_MODE = 'start'
$env:E2E_API_MODE = 'dist'
$env:E2E_CLIENT_PORT = '3115'
$env:API_PORT = '3215'
$env:CI = '1'
pnpm --filter @kamito/client test:e2e
```

Cổng dev:

| Dịch vụ | Host port | Bind | Phiên bản |
|---|---|---|---|
| PostgreSQL | 5433 (`DEV_POSTGRES_PORT`) | `127.0.0.1` | 17.11 |
| Redis | 6380 (`DEV_REDIS_PORT`) | `127.0.0.1` | 8.2.11, `noeviction`, AOF bật |
| S3 API (RustFS) | 9010 (`DEV_S3_PORT`) | `127.0.0.1` | 1.0.4 |
| S3 console | 9011 (`DEV_S3_CONSOLE_PORT`) | `127.0.0.1` | — |
| api | 3000 | — | `pnpm dev` |
| client | 3001 | — | `next dev --port 3001` |
| admin | 5173 | — | `vite`; proxy `/api/v1/admin`, `/api/v1/auth` tới 3000 |
| worker health | 3010 | — | `WORKER_HEALTH_PORT` |

Cổng được chọn để tránh trùng dịch vụ đã có trên máy (PostgreSQL 5432, Redis 6379, một dự án khác dùng 9000).

Bucket dev được tạo bởi service `s3-init` (AWS CLI) trong compose.

## Admin full-flow có runner trong git

Từ 2026-11-27, điểm vào là `scripts/admin-full-flow.mjs` (`pnpm test:admin-full-flow`); bản cũ trong `test-results/261120-full-ui-runner.mjs` chỉ là lịch sử. Cần Node 24+, dependencies/workspace đã cài, Chromium của Playwright, PostgreSQL test đã migrate/seed và Redis local. Runner chỉ nhận `localhost:5433/kamito_tt_phase12_test`, `MIGRATE_CONFIRM_TARGET` khớp và `REAL_TEST_DB_LEASE=full-ui`; không tự tạo DB hoặc migrate.

Chạy tuần tự từ root, dùng file môi trường **ignored** riêng do người vận hành chuẩn bị, không sửa `.env` gốc:

```powershell
node --env-file=test-results/261127-debt-verification/test.env scripts/print-db-target.mjs --confirm
$env:REAL_TEST_DB_LEASE = 'full-ui'
node --env-file=test-results/261127-debt-verification/test.env scripts/admin-full-flow.mjs desktop --run
node --env-file=test-results/261127-debt-verification/test.env scripts/admin-full-flow.mjs mobile --run
Remove-Item Env:\REAL_TEST_DB_LEASE
```

Runner build mặc định; `--skip-build` dành cho lượt lặp với đúng artifacts đã build. Cổng 3371/3372/3373 phải trống và database test không có tác vụ kiểm khác đang giữ lease. Runner từ chối tái dùng server cũ, tạo run UUID với queue/storage/secret riêng, lấy khóa độc quyền `test-results/admin-full-flow.lock`, seed fixture sở hữu rồi chạy API dist, admin preview, Next production và worker thật.

Đầu ra ở `test-results/admin-full-flow-<viewport>-<uuid>/`: log từng tiến trình, bản ghi exit, `result.json`, ảnh và artifacts Playwright. Khi lỗi hoặc Ctrl+C, runner hủy lệnh đang chạy, dừng cây tiến trình sở hữu, dọn fixture đúng world/namespace và nhả lock; kiểm hash `.env` trước/sau. Worker crash không có stop marker vẫn phải chứng minh cây tiến trình đã dừng và Redis không còn worker hoạt động trước khi dọn. `cleanupError` hoặc world còn lại cần được kiểm theo manifest; không xóa dữ liệu/queue ngoài fixture hoặc gỡ lock khi PID còn sống.

Kiểm helper: `node --test scripts/admin-full-flow.test.mjs`; kiểm browser component riêng: `pnpm test:admin-browser` (HTTP mock, không thay full-flow). Chạy với `NODE_ENV` unset hoặc `test`, không `production`: với `production`, `ranking-date-context.browser.mjs` lỗi 8/8 dù code đúng. Trên Windows có thể đặt `PLAYWRIGHT_CHANNEL=chrome` khi dùng Chrome đã cài. Runner ban đầu đạt 13 + 1 POSIX-only skip trên Windows và 14/14 trong Linux container. Sau bổ sung diagnostics T2, lượt Windows mới đạt 14 + 1 POSIX-only skip; không cộng các lượt hoặc suy ra đã sửa crash. [Review](../plans/reports/code-review-261127-debt-closure-search-runner.md), [báo cáo thành phần](../plans/reports/tester-261127-import-colors-runner.md).

Bản ghi exit hiện giữ thời điểm bắt đầu/kết thúc, thời lượng, phiên bản Node/libuv/V8, nền tảng/kiến trúc và `exitCodeHex` trên Windows cùng mã số gốc. Không ghi command/env hoặc tự chạy lại lệnh lỗi. Điều tra T2 trên Node 26.13.1: reproducer upstream 30/30 sạch, Application log ba ngày không có event phù hợp và không có crash dump; runtime hiện có fix Node #61999 nhưng chưa tái hiện nguyên nhân worker cũ. Giữ T2 mở; không tự hạ Node hay đổi pool từ kết quả này. [Chẩn đoán và giới hạn](../plans/reports/debugger-261127-native-windows-t2.md).

Lượt desktop `55081e38-bb68-4296-a317-941f9ca6a3b0` và mobile `d6121820-32f8-4c66-9f1a-ea2db98f476e` ngày 2026-11-27 đều qua đủ tám bước/60 phép kiểm làm mới; runner `passed=true`, worker exit 0, cleanup mọi counter 0, `.env` không đổi và lease đã nhả. API/admin/client code 1 do runner taskkill sau browser, không phải native crash. Desktop (9,3 phút) có scheduler trước default hồ sơ/G1 mới; mobile (6,2 phút) chạy sau default mới, latency 468–1173 ms. Hai lượt giữ ba trận xếp tay, tự xếp thêm lần lượt 33/31 trận; không gọi cả hai viewport là cùng build cuối. [Báo cáo tiếp nối](../plans/reports/tester-261127-admin-full-flow-continuation.md).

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
- **Sau PgBouncer:** các tham số khởi động (`lock_timeout`, `idle_in_transaction_session_timeout`, `statement_timeout`) bị PgBouncer từ chối ở mọi chế độ pool. Nếu `ignore_startup_parameters` liệt kê chúng, PgBouncer bỏ qua âm thầm và timeout không có hiệu lực. Làm theo [checklist](#checklist-kết-nối-database).

### Theo dõi lỗi và cảnh báo job (tùy chọn)

Tắt mặc định. Không đặt DSN thì SDK không khởi động và không gửi gì. Nhà cung cấp (sentry.io hoặc GlitchTip tự host) và giá trị DSN là quyết định của chủ sở hữu; mã không đổi.

| Biến | Service | Ghi chú |
|---|---|---|
| `ERROR_TRACKING_DSN` | api, worker, client (server) | DSN phía server. Trống = tắt |
| `ERROR_TRACKING_BROWSER_DSN` | client (trình duyệt, và `connect-src` của CSP), admin | DSN công khai, không phải bí mật. Admin nhận qua `/config.json` khi container khởi động, đổi giá trị cần restart |
| `APP_ENV` | api, worker, client (bắt buộc trong compose); admin (tùy chọn) | Tên môi trường trong sự kiện: `development`, `test`, `staging`, `production` |
| `JOB_ALERT_WINDOW_MINUTES`, `JOB_ALERT_FAILED_THRESHOLD`, `JOB_ALERT_REVALIDATE_BACKLOG` | api | Mặc định 15, 10, 500. Xem [cảnh báo](#theo-dõi-lỗi-và-cảnh-báo-job) |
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
6. **Lỗi:** rollback về image trước. Schema mới vẫn chạy được với code cũ nhờ [quy tắc tương thích ngược](./code-standards.md#database-và-migration). Migration lỗi giữa chừng: xem [runbook](#runbook-migration-lỗi).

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

### Migration W3 (2026-12-01)

| Migration | Tác dụng | Thời điểm | Rollback |
|---|---|---|---|
| `20261201100000_add_event_check_ins` | Tạo bảng `EventCheckIn` (khóa `(eventId, playerId)`, index theo `playerId`) và hai khóa ngoại tới `Event` và `Player`. Không đổi dữ liệu cũ | Chạy ngoài giờ thi đấu: khóa ngoại giữ khóa ngắn trên `Event` và `Player` | `DROP TABLE "EventCheckIn"`. Chỉ làm khi không cần giữ dữ liệu điểm danh. Tính năng điểm danh ([players và đăng ký](./architecture-players-and-imports.md#console-vđv-trong-giải-và-điểm-danh-w3-p21)) sẽ không hoạt động sau đó |

### Migration W4 (2026-12-01)

| Migration | Tác dụng | Thời điểm | Rollback |
|---|---|---|---|
| `20261201120000_add_registration_payments` | Thêm 11 cột trên `Registration` (lệ phí, mã chuyển khoản, hạn, xác nhận, biên lai, hoàn tiền, lý do hủy), `SubEvent.entryFeeVnd`, `Event.paymentDeadlineHours`, enum `RegistrationCancelReason`, 2 index và 8 CHECK. Không đổi dữ liệu cũ: mọi đăng ký cũ có `feeVnd` = 0 | Chạy ngoài giờ thi đấu. Khóa ngắn trên `Event`, `Registration` và `SubEvent` | SQL đầy đủ ở [vận hành thanh toán](./registration-payments.md#rollback). Chỉ dùng khi chưa có khoản đóng tiền hoặc biên lai nào |
| `20261201130000_add_registration_proposed_partner` | Thêm 4 cột nullable trên `Registration` (đối tác tự nhập) và CHECK `Registration_partner_shape_check`. Không đổi dữ liệu cũ | Ngoài giờ thi đấu. Khóa ngắn trên `Registration` | SQL ở [vận hành thanh toán](./registration-payments.md#rollback). Mất tên đối tác đã lưu |
| `20261201140000_add_registration_questions` | Thêm `Event.registrationQuestions` (JSONB, mặc định `[]`), `Registration.answers` (JSONB, `NULL`) và 2 CHECK mảng tối đa 10. Không đổi dữ liệu cũ | Ngoài giờ thi đấu: CHECK giữ khóa `ACCESS EXCLUSIVE` trên `Event` và `Registration` khi quét bảng | SQL ở [vận hành thanh toán](./registration-payments.md#rollback). Mất mọi đáp án đã lưu |

- Ba migration W4 (P23a, P25a, P26a) đã có trên `main` và deploy cùng lúc sau cổng W4, không tách.
- Thứ tự deploy: migration, rồi api và worker, rồi client và admin. Client và admin đã có giao diện thanh toán (P24a, P24b) và chỉ gọi route API mới.
- Trước sự kiện có phí đầu tiên, làm các bước của chủ sở hữu ở [vận hành thanh toán](./registration-payments.md#trước-sự-kiện-có-lệ-phí-đầu-tiên-chủ-sở-hữu): cấu hình tài khoản nhận, quét QR bằng ba ứng dụng ngân hàng, đối chiếu 12 BIN.
- Migration W5 `20261202150000_add_knockout_formats` (một migration, chỉ thêm, ngoài giờ thi đấu): cột, enum và CHECK của thể thức đi tiếp 1–4 và trận tranh hạng Ba. Kiểm trước và rollback SQL: [architecture-data-and-media](./architecture-data-and-media.md#migration-w5-2026-12-02). Chỉ rollback code khi chưa có nội dung nào bật công tắc 3P.
- Proxy phía trước API: route `PUT …/registrations/:id/receipt` nhận body tối đa 1 MiB (1 048 576 byte). Mọi lớp proxy phải cho phép tối thiểu mức này cho route đó. Repo không có cấu hình proxy cho `/api/v1/public/`, nên giá trị thật nằm ở Traefik của Dokploy và chưa kiểm trên staging.

### Kiểm tra lệch BXH bảng (W8)

Từ W8, tỷ lệ 0/0 ở các tiêu chí phá hòa và xếp hạng suất tốt nhất tính bằng 0 (xem [draws-and-groups](./draws-and-groups.md)). BXH lưu sẵn không tự đổi, nên bảng đã đấu xong nhưng chưa xếp vào nhánh chính có thể lệch sau khi deploy. Làm trước deploy W8, chỉ đọc, không ghi:

1. Build gói và api: `pnpm --filter @kamito/competition-engine build && pnpm --filter @kamito/db build && pnpm --filter @kamito/api build`.
2. `MIGRATE_CONFIRM_TARGET=<host:port/db> DATABASE_URL=... node scripts/check-group-standings-drift.mjs`. Script in target (ẩn mật khẩu), từ chối chạy nếu target chưa xác nhận.
3. Kết quả chia hai nhóm: bảng đã xếp vào nhánh chính (chỉ báo; muốn đổi phải mở lại có kiểm soát) và bảng chưa xếp (ban tổ chức quyết định, nếu cần thì gọi `POST /admin/groups/:id/recompute` có ghi audit). Mã thoát 0 là không lệch, 1 là có lệch.

### Migration W6 (2026-12-02)

Một migration `20261203090000_add_match_officials`: hai giá trị enum `UMPIRE` và `CHIEF_REFEREE`, cột trọng tài trên bàn buổi và trận, cột tên tổng trọng tài của giải. Chạy ngoài giờ thi đấu, đặt `lock_timeout` cho phiên chạy, migration trước api và worker. Tạo tài khoản trọng tài trong 24 giờ sau khi cấp mật khẩu tạm. Bước 0 và rollback đầy đủ: [architecture-data-and-media](./architecture-data-and-media.md#migration-w6-2026-12-02).

### Thương hiệu VTTF và icon (V1, 2026-12-04)

Không có migration và không có biến môi trường mới.

- **Hành vi sau deploy:** `site.logoStyle` mặc định `WORDMARK`, header đổi sang logo chữ VTTF; `public.match.showSummary` mặc định tắt, dòng "Tóm tắt" trang trận ẩn. Đặt lại ở `/settings` trước hoặc ngay sau deploy nếu không muốn.
- **Icon là file tĩnh** trong `apps/client/src/app/` và `apps/admin/public/favicon.svg`. Khi đổi `packages/ui-tokens/src/brand-mark.ts`, build gói trước rồi sinh lại: `pnpm turbo run build --filter="./packages/*"`, sau đó `node scripts/generate-brand-icons.mjs`. Commit các file icon đã sinh.
- **Kiểm tra lệch:** `node scripts/generate-brand-icons.mjs --check` thoát 1 nếu lệch (cần gói đã build). PNG và ICO so theo điểm ảnh, và script bỏ qua sai khác nhỏ ở mép do bản libvips khác nhau (xem chú thích đầu `scripts/generate-brand-icons.mjs`). Lệch thật thì sinh lại và commit.
- **Logo thật** thay bằng `site.logoMediaId` ở `/settings`, không cần build lại hay deploy.

### Migration V2 nhóm A (2026-12-05)

Hai migration, chỉ thêm, chạy ngoài giờ thi đấu: `20261205130000_add_units`, rồi `20261205130100_add_group_rule_dq_points_and_lots`. Chi tiết và rollback: [architecture-data-and-media](./architecture-data-and-media.md#migration-v2-nhóm-a-2026-12-05). Không có biến môi trường mới. Mọi công tắc mới tắt mặc định, nên deploy không đổi kết quả giải đang có.

1. Thứ tự: `migrate deploy`, rồi api và worker, rồi client và admin.
2. **Đơn vị ban đầu (tùy chọn, trước khi BTC cần đơn vị).** Chạy thử, không ghi DB: `pnpm build`, rồi `DATABASE_URL=... node scripts/backfill-units-from-club.mjs --out <file.csv>`. BTC duyệt CSV (mã, tên, loại; hai dòng cùng mã phải cùng tên và loại). Sau đó `--apply <file.csv> --from-date YYYY-MM-DD` chạy trên DB `_test` trước, rồi trên DB thật với `--production` (và `--confirm-target` nếu không phải local `_test`). Đăng ký không được backfill: điền theo từng nội dung bằng "Điền đơn vị từ hồ sơ VĐV". Chi tiết: [đơn vị thi đấu](./architecture-players-and-imports.md#backfill-từ-playerclub).
3. **Luật ITTF/VN (truất quyền 0 điểm, tự bốc thăm).** `MIGRATE_CONFIRM_TARGET=<host:port/database> pnpm --filter @kamito/db seed:config` tạo thêm luật này nếu chưa có; luật có sẵn không đổi. BTC chọn luật ITTF/VN cho nội dung trước khi bốc thăm, vì luật bị khóa sau bốc thăm. Chi tiết: [truất quyền và bốc thăm](./draws-and-groups.md#truất-quyền-bốc-thăm-tự-động-và-xếp-tay-v2-02d).

### Migration V2 nhóm C (2026-12-06, chưa merge)

**Chỉ áp dụng sau khi nhánh `v2/02c` được merge vào `main` và chủ dự án duyệt.** Một migration, chỉ thêm, chạy ngoài giờ thi đấu: `20261206110000_add_draw_pins_and_bye_balance` (`Draw.pins` JSONB null kèm CHECK mảng; `Draw.balanceByesByHalf` boolean mặc định `false`). Chi tiết và rollback: [architecture-data-and-media](./architecture-data-and-media.md#migration-v2-nhóm-c-2026-12-06). Không có biến môi trường mới và không có công tắc mới được bật mặc định; ghim, chia đều BYE và tách đơn vị nhánh chính đều tắt, nên deploy không đổi kết quả giải đang có.

1. Thứ tự: `migrate deploy`, rồi api và worker, rồi client và admin.
2. Kiểm tra: `migrate status` phải báo 37 migration và không còn chờ áp dụng.
3. Lùi: rollback code trước, rồi SQL trong comment cuối file migration. Lùi mất pin đã lưu và công tắc chia đều BYE; pin vẫn đọc được từ audit `draw.generate`.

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

## Runbook: migration lỗi

Lệnh `prisma migrate resolve` đọc `DATABASE_URL` qua `prisma.config.ts` (từ biến môi trường hoặc `.env` ở root). Trước khi chạy, luôn xác nhận target:

```bash
pnpm db:print-target
pnpm --filter @kamito/db exec prisma migrate status
```

Quy trình:
1. Xác định migration nào thất bại (từ output của `migrate status`).
2. Kiểm tra SQL đã áp dụng đến đâu trên DB đúng target.
3. Sửa nguyên nhân gốc. Thao tác trên DB dùng chung cần xác nhận trước.
4. Ghi lại trạng thái bằng một trong hai lệnh:
   - Migration chưa áp dụng gì (đã rollback sạch): `pnpm --filter @kamito/db exec prisma migrate resolve --rolled-back <migration_name>`, rồi deploy lại.
   - Đã áp dụng một phần và đã hoàn tất thủ công: `pnpm --filter @kamito/db exec prisma migrate resolve --applied <migration_name>`.
5. **Không sửa file migration đã có trong git.** Cần thay đổi thì tạo migration mới.
6. **Không dùng `prisma db push`** để "sửa" lệch schema.

Cú pháp `--applied` và `--rolled-back` đã đối chiếu với `prisma migrate resolve --help` (Prisma 7.10.1, 2026-11-12).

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
- API báo lỗi hạ tầng (`QUEUES_UNAVAILABLE`, `QUEUE_UNAVAILABLE`, `DB_BUSY_RETRY`, `SERVICE_UNAVAILABLE`, `RECEIPT_UPLOAD_UNAVAILABLE`, `CLIENT_ABORTED`) tối đa một lần mỗi phút cho mỗi mã và mỗi tiến trình. Log vẫn ghi từng request; dòng log có `suppressed: n` khi báo lại (phase 40a, chờ merge).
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

Header client được khai trong `apps/client/next.config.ts`: HSTS `max-age=31536000`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`. Chưa bật `includeSubDomains` hoặc preload vì phạm vi TLS của các subdomain chưa được xác nhận. CSP được sinh trong proxy với nonce theo request; `CSP_MODE` chỉ nhận `report-only` (mặc định) hoặc `enforce`. Production script không có `unsafe-inline`/`unsafe-eval`; style inline, ảnh HTTPS và ảnh `blob:` (bước thu nhỏ ảnh biên lai đọc tệp qua `URL.createObjectURL`) vẫn là ngoại lệ hiện hành. Iframe origins được suy từ provider hợp lệ trong `VIDEO_EMBED_HOSTS`. HTML là `private, no-store`, dữ liệu public vẫn cache trong Redis. Đối chiếu header và tài nguyên thực tế trên domain TLS sau deploy; kết quả local không chứng nhận staging. Chi tiết: [CSP của site công khai](./public-site.md#content-security-policy), [báo cáo local](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/execution-261120-csp-local.md).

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

Thứ tự deploy: migration (ba file theo thứ tự trên), rồi api và worker. Client và admin chỉ cần build cùng bản. Trang đăng ký trực tuyến chưa có ở client (xem [public-site](./public-site.md#liên-kết-vđv-và-đăng-ký-phase-16)), nên đăng ký chưa mở cho người xem dù API đã sẵn.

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
| 503 `DB_BUSY_RETRY` kèm `Retry-After: 2` | Hết chỗ trong pool, hoặc truy vấn quá `statement_timeout` (API mặc định 15 s) | Thử lại sau 2 giây. Nếu lặp lại, xem [cấu hình kết nối database](#kết-nối-database-api-và-worker) |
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
| 9 | CI (`.github/workflows/ci.yml`) chỉ chạy khi push lên `main` hoặc mở PR. Repo hiện có remote `origin`; chưa có bằng chứng workflow GitHub thành công trong đợt này | Kiểm git baseline 2026-11-19 | Xác minh lượt CI thực tế trên GitHub khi phát hành, gồm job `client-e2e` (chưa có lượt đầu) và chạy actionlint trên `ci.yml` (docker qua WSL bị từ chối, chưa chạy). Chọn chạy job trên mọi PR (mặc định) hay chỉ `main` |
| 10 | Tạo admin đầu tiên trong container `api` chưa kiểm chứng | [Tạo admin đầu tiên](#tạo-admin-đầu-tiên) | Thử trên staging |
| 11 | Deploy staging: chưa áp dụng migration nào trong 18 migration hiện có của repo; xem thứ tự trong [system-architecture](./architecture-data-and-media.md#dữ-liệu). Đợt 2026-11-19 chỉ migrate đủ 18 trên `localhost:5433/kamito_tt_phase12_test`; hai migration mới chưa áp dụng DB dev | Phase 03–12; [báo cáo API thật](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/tester-261119-phase-12-real-api.md) | Xác nhận target và sao lưu trước khi deploy đúng thứ tự; sau migrate chạy seed danh mục |
| 12 | Sharp trên image Alpine (`node:24.22.3-alpine3.23`) chưa kiểm chứng | Phase 04 | Build image rồi xử lý một ảnh thật trong container api và worker trước khi dựa vào upload |
| 13 | `STORAGE_DRIVER=s3` với bucket thật chưa thử: tải, xử lý, xóa `incoming/`, đọc `public/` | Phase 04 | Thử trên staging. Nên dùng `S3_INCOMING_BUCKET` riêng để đóng cửa sổ phơi bày (xem [Bucket công khai](#bucket-công-khai)) |
| 14 | ~~Nginx admin giới hạn `2m` cho route upload import~~ | Đã sửa 2026-11-12 | Location riêng theo `IMPORT_MAX_FILE_BYTES` (xem [Giới hạn import Excel](#giới-hạn-import-excel)) |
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
| 25 | ~~Tài khoản người xem: CI chưa chạy Playwright `public-account.spec.ts`~~. Đã đóng 2026-11-30 bằng job `client-e2e` (lượt GitHub đầu tiên còn chờ) | [giới hạn](./auth-and-rbac.md#giới-hạn-tài-khoản-người-xem) | Còn mở, không thuộc CI: CAPTCHA, dọn tài khoản chưa xác minh, xóa tài khoản. Quyết định sau khi có dữ liệu staging |
| 27 | Chuyển file import sang bucket riêng (`S3_IMPORTS_PRIVATE`) chưa chạy trên S3 thật | [Chuyển file import](#chuyển-file-import-sang-bucket-riêng) | Diễn tập trên staging, rồi production theo runbook |
| 28 | Dọn dữ liệu cá nhân của đăng ký `PENDING` không bao giờ được quyết định và VĐV mới (`NEW_PROFILE`) của đối tác/người nhận: **chưa làm, chờ chủ sở hữu chọn số ngày và mốc thời gian**. Không có purge, không migration | plan 261130 phase 39 | Ghi quyết định rồi mới viết job và test trên DB `_test` |
| 26 | Kết nối DB production: pooler có đứng giữa không, `max_connections`, số replica API (plan Q3). Quyết định `API_DB_POOL_MAX` và việc chuyển ba timeout sang role | Phase 03 (`plans/261130-0948-match-day-hardening-and-feature-program`) | Trả lời trước staging; làm [checklist kết nối database](#checklist-kết-nối-database) |

## Liên quan

- [system-architecture.md](./system-architecture.md): thành phần, luồng mạng, health endpoints.
- [auth-and-rbac.md](./auth-and-rbac.md): đăng nhập, phân quyền, lỗi thường gặp của đăng nhập.
- [code-standards.md](./code-standards.md): tiêu chuẩn migration, `.env`, git.
