# Deployment: kiểm thử e2e và admin full-flow

> Tách từ [Deployment Guide](./deployment-guide.md) ngày 2026-12-07 (nội dung giữ nguyên). Quay về [Deployment Guide](./deployment-guide.md) cho môi trường, biến và quy trình phát hành.

## Lịch chạy unit ở root

`pnpm test` chạy Turbo riêng `@kamito/competition-engine` trước, rồi toàn bộ package có script test còn lại với filter loại đúng engine, cuối cùng giữ `node --test "scripts/**/*.test.mjs"`. Hai lượt giữ dependency build, môi trường `loose` và fail-fast; engine test không chạy lặp. Riêng engine đặt `fileParallelism: false` để các budget placement **200/1000 ms** có CPU riêng. Sweep BYE vẫn đủ **143 hình dạng × 40 seed**, chia thành case theo hình dạng thay cho một timer tổng; không tăng timeout hoặc bỏ assertion. Lịch này có thể kéo dài suite. CI vẫn phải đạt trên đúng SHA; browser/E2E/native là các cổng riêng. [Kế hoạch và bằng chứng placement](../plans/261211-1040-vttf-mobile-app/phase-m2-ci-placement-stability.md).

Root suite có kiểm tích hợp thật. Trước chạy, dùng cấu hình test riêng trong môi trường tiến trình, in target bằng `pnpm db:print-target` và xác nhận `MIGRATE_CONFIRM_TARGET` khớp DB loopback có tên kết thúc `_test`; áp migration/seed đúng target đó. Dùng DB mới khi cần baseline rỗng; giữ `.env` dùng chung và các fixture lỗi cũ để điều tra.

`QUEUE_PREFIX` phải đúng literal **`kamito-tt:test`** theo guard của suite publishing; không thêm hậu tố cho từng lượt. Cách cô lập lượt root là `REDIS_URL` trỏ tới service hoặc logical DB riêng **đã trống**, kiểm `DBSIZE = 0` trước chạy và không có runner khác dùng cùng target. Ví dụ PowerShell, sau khi nạp đầy đủ env test của job `build-test` và chọn Redis DB thuộc lượt này:

```powershell
$env:QUEUE_PREFIX = 'kamito-tt:test'
$env:REDIS_URL = 'redis://127.0.0.1:36380/4'
pnpm db:print-target
redis-cli -u $env:REDIS_URL DBSIZE
```

Số DB `/4` là ví dụ của lượt kiểm 12/12, không phải mặc định dùng lại; nếu đã có key thì chọn target khác, không `FLUSHDB` hoặc xóa queue không thuộc lượt chạy. Sau kiểm target, migration/seed, bucket/readiness và baseline fixture, chạy đúng `pnpm test`; giữ log/exit và hash source/env đầu-cuối. Lượt dừng fail-fast chưa chạy Node script tail phải được ghi là chưa hoàn tất.

Với S3/RustFS, tạo bucket test nếu chưa có rồi kiểm `HeadBucket` có xác thực bằng cùng endpoint/region/credentials mà API dùng, cho **mọi bucket đã cấu hình**: `S3_BUCKET` và `S3_INCOMING_BUCKET` nếu có. HTTP health của service chỉ chứng minh tiến trình chạy; không chứng minh bucket tồn tại hoặc API có quyền truy cập. `S3ObjectStorage.ping()` kiểm các bucket này, nên readiness vẫn trả 503 khi bucket thiếu. Probe readiness trước full suite phải có database/migrations/Redis/storage `up`; nếu không chạy worker, worker có thể `degraded` và HTTP vẫn 200 theo hợp đồng. Không đổi assertion health để bỏ qua storage lỗi. [Chẩn đoán và focused 9/9](../plans/261211-1040-vttf-mobile-app/reports/debugger-261212-job-health-readiness.md).

Fixture chạy cùng DB phải chỉ liên kết/xóa row mình sở hữu. Với `CLAIM_EXISTING` trong test retention worker, lấy `playerAId` từ registration do chính instance fixture tạo, không `player.findFirstOrThrow()` toàn cục; xóa claim owned trước teardown Player. Regression thiếu ownership anchor phải reject `P2025` ngay cả khi DB có Player khác; ca apply kiểm persisted claim trỏ đúng owned Player. Giữ FK Restrict và parallelism như cũ. [Review fixture và RED 4/1 → GREEN 12/12](../plans/261211-1040-vttf-mobile-app/reports/code-reviewer-261212-worker-fixture-final.md).

Lượt kiểm chứng ngày 12/12 trên source cuối đã chạy đúng `pnpm test`, **06:41:53.694–07:07:56.274 UTC**, Windows/Node **26.13.1**, **exit 0**, source/env không đổi. Engine **632/632**, worker **165/165**, API **1880 đạt/2 skip**, Node script tail **74 đạt/1 skip**; các suite còn lại và số file trong [tester cuối](../plans/261211-1040-vttf-mobile-app/reports/tester-261212-ci-final-validation.md). Hai API skip là timing opt-in `API_TIMING=1`, Node skip là POSIX-only trên Windows; không thêm skip để đạt. Root lint, full typecheck, build **10/10**, audit high, invisible và graph đều đạt. Targeted lint đã kiểm đủ năm file, còn một `no-useless-escape` có sẵn ở normalizer shared, khớp baseline `3bfffdf1`; không có lỗi mới và không gọi targeted lint hoàn toàn xanh. Sau root còn Player/PublicUser/audit/Redis residue được ghi trong receipt, không tuyên bố cleanup toàn target sạch. Local không thay CI Linux/Node24 đúng SHA, browser hoặc native/staging.

## Playwright e2e (client)

Chạy từ root repo:

```bash
pnpm --filter @kamito/client test:e2e
```

| Mục | Nội dung | Nguồn |
|---|---|---|
| Lưu trữ biên lai | Spec biên lai (`registration-payment.spec.ts`) dừng ngay với lỗi setup rõ ràng nếu không có kho riêng tư: dùng `STORAGE_DRIVER=local` (nên dùng cho cổng), hoặc `s3` với `S3_INCOMING_BUCKET` khác `S3_BUCKET`. Không còn chờ hết 90 giây | `apps/client/tests/e2e/support/receipt-storage-guard.ts` |
| Điều kiện | Stack dev đang chạy (Postgres 5433, Redis 6380, xem [Chạy dev local](./deployment-guide.md#chạy-dev-local)). `.env` ở root có đủ biến | `apps/client/playwright.config.ts` |
| Trước khi chạy | Dùng `DATABASE_URL` process-only trỏ tới PostgreSQL local có tên DB kết thúc `_test`; đặt `MIGRATE_CONFIRM_TARGET` khớp chính xác `host:port/database`, kiểm bằng `pnpm db:print-target`. Fixture từ chối đích dev trong root `.env` | `scripts/print-db-target.mjs`, `tests/e2e/support/test-database-target.ts` |
| Web server | Mặc định API source cổng `API_PORT` (3000), Next dev cổng `E2E_CLIENT_PORT` (3001). `E2E_NEXT_MODE=start` chạy Next production; `E2E_API_MODE=dist` chạy API đã build. `CI=1` không tái dùng server cũ | `playwright.config.ts` |
| Biến ghi đè | Giữ `DATABASE_URL` process-only qua child process; không sửa root `.env`. Đặt `APP_ENV=test`, `QUEUE_PREFIX=kamito-tt:test`. Địa chỉ API HTTP, canonical và allowed Host lấy theo port test; `API_FETCH_TIMEOUT_MS=5000` | `playwright.config.ts`, `api-world-runner.ts` |
| Dữ liệu | `global-setup` dọn world cũ, seed giải công khai (`apps/api/test/playwright/public-world.seed.ts`, gọi `setupPublicWorld`), gọi `/api/revalidate`, warm up route. `global-teardown` dọn lại | `tests/e2e/global-setup.ts`, `global-teardown.ts` |
| Project | `desktop` 1440×900; `mobile` 390×844 (cập nhật 2026-11-20) | `playwright.config.ts` |
| Spec | `event-pages.spec.ts` (danh sách, trang giải, nhánh, bảng đấu, VĐV); `site-chrome-and-seo.spec.ts` (locale, canonical/hreflang, Twitter/JSON-LD, header bảo mật và CSP report-only, 390 px không tràn ngang, in nhánh). Ca mới phải chạy lại trước khi nghiệm thu | `tests/e2e/` |
| CI | Job `client-e2e` trong `.github/workflows/ci.yml` (`66bd539`). Service Postgres 17.11, Redis 8.2.11 và Mailpit; migrate và seed trên `kamito_tt_ci_e2e_test`; build api, worker, client; chạy `pnpm --filter @kamito/client test:e2e --workers=1` với `CSP_MODE=enforce`, `E2E_NEXT_MODE=start`, `E2E_API_MODE=dist`, `E2E_WORKER_MODE=dist`, storage `local`. Timeout job 40 phút, bước test 30 phút. Trace và report chỉ tải lên khi lỗi (giữ 7 ngày). Chạy đầy đủ `tests/e2e`, gồm `public-account.spec.ts`. Lượt local tương đương ngày 2026-11-30: 170 ca, 154 đạt, 16 bỏ qua theo thiết kế, 0 lỗi, 297 giây. Chưa có lượt GitHub đầu tiên (chủ repo chưa push) | `.github/workflows/ci.yml` |
| Đầu ra | `apps/client/test-results/` và `apps/client/playwright-report/` (đều gitignore) | `.gitignore` |

Ngày 2026-11-25 (sau redesign Figma): chạy mặc định (Next dev, API từ mã nguồn) qua wrapper đặt `DATABASE_URL` chỉ trong tiến trình, `APP_ENV=test`, `QUEUE_PREFIX=kamito-tt:test`, `CI=1`, API 3413, client 3414, `--workers=1 --retries=0`: **113 đạt, 21 bỏ qua theo viewport, 0 lỗi, 0 flaky** (desktop 54/13, mobile 59/8). Lượt đầu có ca đọc sitemap trả HTTP 500 (`Cannot find module './sitemap.ts'` từ Next dev) khi một Next dev khác của cùng checkout đang chạy ở cổng 3001; lượt sau cùng mã không tái hiện. Nguyên nhân chưa xác định (nghi ngờ thư mục `.next/dev` dùng chung); nên chạy e2e khi không có Next dev nào khác, hoặc dùng `E2E_NEXT_MODE=start`. Luồng `playwright.admin-full-flow.config.ts` cần runner gốc, bản dựng và cổng 3371–3373, không chạy kiểu mặc định này.

Lượt production tiếp theo cùng ngày dùng API dist cổng 3421, Next start cổng 3422, CSP `enforce`, DB riêng `localhost:5433/kamito_tt_phase12_test`, worker 1, retry 0: **134 ca liệt kê, 119 đạt, 15 bỏ qua theo điều kiện môi trường/viewport, 0 lỗi/0 flaky**, 229,031 giây (desktop 57/10, mobile 62/5). Sáu ca CSP enforce đã chạy thay vì bỏ qua như Next dev. Axe 72 lượt, 0 violation mọi mức; target-size WCAG 2.2 được kiểm ở cả 72 lượt. Raw ở `test-results/261125-c11-public-bedb9d04-2764-4475-8884-842af5e96167/{playwright.log,qa-summary.json}`. Build gốc trước lượt này đạt 9/9 task (8 cache; client build mới), log `test-results/261125-c11-production-build.log`. Lighthouse và admin-full-flow có kết quả riêng, không suy ra từ public suite. Báo cáo C11 (báo cáo chưa từng được commit; số liệu ở [nhật ký 261125](./journals/261125-client-final-gates.md)).

Lighthouse C11 r01: bốn route bắt buộc đạt (home 98/100/100, giải và nhánh 100/100/100, BXH 98/100/100; thứ tự Performance/Accessibility/SEO). Danh sách giải tham khảo 99/100/100; trang trận tham khảo 100/100/92 do thiếu `meta-description`; runner sáu route trả chưa đạt. Raw ở thư mục `lighthouse/` cùng artifact public. Không hạ ngưỡng; đang sửa mô tả theo locale rồi rebuild và kiểm tập trung. Full public 119/15 nêu trên là build trước sửa metadata. `.env` không đổi, cleanup lượt r01 đạt và hai cổng 3421/3422 đã giải phóng.

Sau bổ sung metadata trang trận: client typecheck/lint/build exit 0, regression mới trước sửa 3 lỗi/12 đạt, sau sửa + parity 16/16 đạt. Lượt production cùng port trên build `9vBGS8wTDm5ESGhYCFyEg` chỉ chạy hai spec `event-pages` và `site-chrome-and-seo`: **56 đạt/12 bỏ qua/0 lỗi/0 flaky** trong 68 ca, 44,023 giây; không thay full suite trước sửa. Lighthouse cuối bốn route bắt buộc đều **100/100/100**, hai route tham khảo (danh sách giải, trận) **99/100/100**; cả sáu `runtimeError=null`, giữ ngưỡng 85/90/95. Raw `test-results/261125-c11-public-07f833ec-9bb3-4401-8e02-abcb6df3b3fe/{playwright-results.json,lighthouse/summary.json}`. Log focused có assertion native `UV_HANDLE_CLOSING` dù Playwright exit 0 và JSON không lỗi/flaky; chưa xác định tiến trình con phát sinh, giữ nợ runtime T2. Không tuyên bố log sạch hoặc đã chạy lại admin-full-flow.

Ngày 2026-11-26, admin-full-flow sau redesign: runner gốc `test-results/261120-full-ui-runner.mjs`, API dist 3371, admin `vite preview` 3372, `next start` 3373, DB `localhost:5433/kamito_tt_phase12_test`. **Desktop 8/8 đạt một lượt, mobile 8/8 đạt hai lượt**; `.env` không đổi và dọn xong ở mọi lượt. Sáu lượt khác rớt: helper test đua thời điểm (đã sửa), worker thoát `0xC0000409`, server mất kết nối hai lần, và API trạng thái tác vụ xếp hạng trả `completed` kèm `result: null` (đã sửa cùng ngày). Chạy lại trên bản có sửa và helper cuối: desktop 8/8, mobile 8/8. Khi worker thoát đột ngột, bước dọn của runner từ chối chạy vì thiếu `full-ui-worker-stopped.json`; phải kiểm PID worker không còn rồi mới dọn riêng. [Báo cáo](../plans/reports/tester-261126-1620-admin-full-flow-after-redesign.md).

Kiểm phát hành local nên build API/client trước, rồi chạy với `E2E_NEXT_MODE=start`, `E2E_API_MODE=dist`, cặp port riêng và `CI=1`. Ngày 2026-11-15: client 3115/API 3215 đạt 51 Playwright/7 bỏ qua theo viewport, JavaScript bật; xem `plans/reports/tester-261115-phase08-remaining-debts.md`. Đây là production build chạy local, không phải staging.

Ngày 2026-11-28, cổng tài khoản người xem dùng `E2E_NEXT_MODE=start`: 130 đạt, 22 bỏ qua theo thiết kế, 0 lỗi. Đây là mốc cho cổng phát hành. Chạy mặc định `next dev` còn 5 ca desktop lỗi, đang điều tra; xem [changelog 2026-11-28](./project-changelog-archive-2026-11.md).

Ngày 2026-11-19, ba spec `content-pages`, `rankings-and-players`, `site-chrome-and-seo` đạt **55/5 bỏ qua theo viewport/0 lỗi**, API 3313 và client 3314, worker 1, không retry. Dùng DB `kamito_tt_phase12_test` đã migrate/seed, Redis thật, storage local; iframe YouTube dùng fixture. Setup/teardown hoàn tất và hai port không còn listener sau chạy. Xem [báo cáo phase 12](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/tester-261119-2234-phase-12-bilingual-public-e2e.md).

Bổ sung offline 2026-11-20: `test:print` dùng Chromium render component/CSS/font build thật, không cần API/DB; kiểm nhánh 64 và PDF A4/A3 đạt. Desktop DB E2E đổi thành 1440, các guard desktop không còn khóa 1280. Sau khi xác nhận target DB test riêng, đã chạy lại đủ 10 public spec trên stack production local API 3313/Next 3314: **104 ca liệt kê, 96 đạt, 8 bỏ qua có chủ đích theo viewport, 0 lỗi/0 flaky**, worker 1 và không retry. Xem [QA public thật](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/tester-261120-real-public-and-axe.md).

Chọn **một runtime Node/pnpm cho cùng checkout và `node_modules`** để install/build/test. Với lượt kiểm Windows này, WSL dùng chạy Docker; không install dependency xen kẽ bằng pnpm Windows và pnpm WSL trên cùng cây `node_modules`. Đợt 2026-11-20 đã gặp `EACCES` từ symlink Linux khi cài Windows, phải sao lưu link và phục hồi rồi mới frozen install thành công. Chưa có quy trình tự động chuyển đổi runtime; không xóa dependency store hoặc volume dịch vụ để xử lý lỗi link.

`accessibility.spec.ts` (từ 2026-11-25: 18 route × vi/en × hai viewport = 72 lượt, 0 vi phạm ở mọi mức; các số liệu dưới đây là của lượt 2026-11-20 với chín route) quét axe trên chín route × vi/en × hai viewport, lưu JSON từng trang và chặn cả critical lẫn serious. Vòng trước sửa có 16 serious rule-occurrence do tương phản nút Play và `aria-label` trên generic span. Đã sửa bằng token `primary-strong` và text `visually-hidden`; rebuild rồi chạy lại toàn bộ: **36 scan, 0 critical/serious/moderate/minor/unknown**. Incomplete rules vẫn lưu, không phải chứng nhận WCAG đầy đủ. Chạy riêng bằng `pnpm --filter @kamito/client test:e2e accessibility.spec.ts` chỉ sau khi xác nhận đúng target DB test và stack.

API thật ngày 2026-11-20 đạt **132 ca duy nhất/21 spec**, gồm publishing/sweep/retention. Một batch gộp gặp native Windows `0xC0000409`; các lượt cuối chạy từng spec một process tuần tự và đạt, chưa chứng minh cleanup toàn bộ fixture dở của lượt crash. Lát cắt standalone `test/playwright/vertical-slice-refresh.seed.ts` tạo và công bố giải/bốn entry qua ADMIN API, RESULTS_OPERATOR chốt, production BullMQ revalidation processor làm hai trang SSR đổi sau **133 ms**; PTTL cache trước chốt 29.978/29.947 ms, vượt cửa sổ 5 giây. Đây không phải luồng tám bước UI/staging M1. Dọn riêng fixture/UUID queues/cache đã kiểm 0; root `.env` có hash trước/sau không đổi. [API](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/tester-261120-real-api.md), [probe](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/tester-261120-local-vertical-slice.md).

Lượt Lighthouse r01 có ba trang SEO 92 do thiếu `meta-description` và route BXH native crash không có LHR. Đã sửa description home và fallback event trong dictionary, giữ summary nonblank/canonical/hreflang, rebuild/typecheck/lint đạt và client unit **83/83**. Trên build mới, `metadata-after` chọn toàn bộ SEO/chrome và axe: **32 liệt kê, 27 đạt/5 skip viewport, 0 lỗi/flaky**, regression bốn core × vi/en × hai viewport đạt, axe 36 scan vẫn 0 violation. Full-03 **96/8** là lượt trước metadata; chưa gọi focused này là full suite mới. Retained world hash khớp, không global setup/teardown; Lighthouse đo lại sau bản sửa, không hạ ngưỡng để đạt.

Bổ sung 2026-12-07 (phase 40e), Lighthouse: hồ sơ VĐV công khai đo bằng URL một VĐV đã seed ở chế độ công khai (`/vi/players/<slug>`; seed tải `matchday-load.seed.ts` ghi `playerSlugs` dạng `p-<uuid>` vào `world.json`, đúng URL chuẩn, không qua 301). Trang `/account` cần phiên đăng nhập công khai; runner chỉ nhận URL, không có cookie hay đăng nhập, nên Lighthouse cho `/account` là giới hạn đã ghi nhận, chưa đo (thêm đầu vào đăng nhập nằm ngoài phase 40e).

Runner Lighthouse yêu cầu URL đích rõ ràng, ví dụ `pnpm --filter @kamito/client audit:lighthouse https://<staging-client>/vi`. Truyền các URL trang chủ/giải/nhánh/BXH đã công bố. Ngưỡng mặc định 85/90/95 có thể đổi bằng `LIGHTHOUSE_MIN_PERFORMANCE`, `LIGHTHOUSE_MIN_ACCESSIBILITY`, `LIGHTHOUSE_MIN_SEO`; `LIGHTHOUSE_OUTPUT_DIR` chọn nơi lưu JSON/HTML. Exit 1 khi đo lỗi hoặc dưới ngưỡng, 2 khi thiếu target. Nonzero có diagnostic exit/signal ngay cả khi stderr trống. Self-check của runner không được ghi thành số đo sản phẩm; kết quả local không thay cổng staging/ra mắt. Khi tự chạy `next start` để đo local (ngoài Playwright), đặt đủ biến runtime của client, nhất là `API_FETCH_TIMEOUT_MS=5000`: Playwright tự đưa biến này vào, còn chạy tay mà thiếu thì trang trận trả 500 (gặp trong cổng W1–W2 ngày 2026-11-30).

Lighthouse sản phẩm **r02** trên build metadata cuối đã đạt cả bốn URL local với ngưỡng giữ **85/90/95**, exit 0: home **100/100/100**, event **99/100/100**, draw **100/100/100**, BXH **100/100/100** theo thứ tự Performance/Accessibility/SEO. Raw `summary.json` và bốn LHR JSON/HTML tại `apps/client/test-results/261120-real-lighthouse/r02/`; Lighthouse **13.6.0**, mobile/simulated throttling, mọi `runtimeError=null`, meta-description audit đạt. R01 fail giữ nguyên. Đây là `next start` từ build local với fixture, không chứng minh standalone image/Dokploy/Traefik/domain TLS hoặc dữ liệu phát hành.

Chi tiết lệnh, emulation 412×823/DPR 1,75 và CPU slowdown 4 trong [báo cáo Lighthouse](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/tester-261120-real-lighthouse.md); không nhầm viewport Lighthouse này với Playwright mobile 390×844.

Bổ sung 2026-12-07 (phase 40e), k6 match-day churn (`scripts/load/matchday-churn.k6.js`): có thể đọc thêm trang bảng (`/vi/events/<slug>/board`, metric `site_board`) và hồ sơ VĐV (`/vi/players/<slug>`, `site_player_profile`) bên cạnh tổng quan, trận trực tiếp, thông tin session, nhánh và chi tiết trận. Mặc định (không đặt `READER_PAGES`) vẫn là năm trang cũ, nên so được với baseline p16; `READER_PAGES=all` (runner: `--reader-pages=all`) hoặc danh sách cách nhau bằng dấu phẩy mới thêm hai trang mới, và khi đó chỉ so từng endpoint, không so tổng hay "per page render" với p16. URL hồ sơ là dạng chuẩn `p-<uuid>` lấy từ `PUBLIC_PROFILE_WHERE`. Ranh giới tải chưa phủ: (1) trang tài khoản, vì harness chưa đăng nhập được tài khoản người xem; (2) tự làm mới của trang bảng, tức `GET /api/health` rồi `router.refresh()` (yêu cầu RSC) theo chu kỳ `matchdayRevalidateSeconds` từ các tab và màn TV đang mở, không có kịch bản k6 mới cho việc này. Các trang tài khoản không có trong kịch bản vì harness chưa đăng nhập được tài khoản người xem (giới hạn đã ghi nhận). Lượt tải mới chưa chạy trên máy phase 40e (không có Docker/k6 ở máy này); không có số đo mới, nên chưa so được với baseline p16 và không có kết luận về thông lượng. Smoke local tiếp theo: image đã có `grafana/k6:2.4.0`, `--pull=never --rm`, mount script read-only, không truyền credentials DB. Target là WSL gateway tới trang giải Windows cổng 3314, health 200 trước đo. Cấu hình **5 arrivals/s trong 120 s**; thực tế **600 request/iteration, 600 check HTTP 200**, 0 failed/5xx/dropped; đủ bốn threshold đạt, exit 0. Raw aggregate rate **4,659093235332041/s**, p95 **14,125 ms**, p99 **30,986 ms**, max **79,964 ms**; wrapper 131.997 ms và `.env` hash không đổi. Đây là GET HTML trang giải có cache, không phải browser asset/hydration, tải phân tán hoặc staging. Container riêng đã exit và không còn sau `--rm`; world/server cleanup do agent sở hữu thực hiện riêng. [Báo cáo và raw artifact](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/tester-261120-real-smoke.md).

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
