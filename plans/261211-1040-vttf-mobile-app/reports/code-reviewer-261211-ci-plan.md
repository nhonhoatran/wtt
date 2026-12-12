# Mobile M1/M2 — review kế hoạch CI

Ngày 11/12/2026. Nhánh `feat/mobile-dev-continuation`, nền review `4bb4d939` / source `06f19e19`. Phạm vi: CI, package graph, Expo export và probe browser hiện có. Đây là review tĩnh; không chạy test/build, không ghi DB hay sửa source sản phẩm.

**APPROVED — 9,5/10; không có blocker Critical cho kế hoạch dưới đây.** Được tiếp tục trong nhánh feature và tạo draft PR. Review này không chứng nhận CI đã xanh hoặc nghiệm thu native/staging.

## Phạm vi được duyệt

1. Giữ root lint/typecheck/test/build làm gate unit và export. Đặt `EXPO_PUBLIC_SITE_URL=https://mobile-ci.example.test` cho build CI; thêm minh chứng rằng origin công khai đã được đưa vào bundle thay vì chỉ dựa exit 0.
2. Thêm job `mobile-browser` riêng với Node **24.15.0 / Linux**, PostgreSQL/Redis riêng của job, DB local kết thúc `_test`, target được xác nhận và namespace `kamito-tt:test`. Dùng cấu hình giả lập của CI, không dùng environment đích hoặc secret production.
3. Thêm runner được track, gọi qua root `test:mobile-browser`. Runner sở hữu Expo web preview và tiến trình Vitest; Vitest probe hiện có sở hữu Next/API, fixture và xác minh DB. Không phụ thuộc runner trong `test-results/` bị ignore.
4. Runner xác minh target/namespace/origin/cổng trước khi spawn; giữ API/site/preview ở ba cổng khác nhau và từ chối reuse listener. Preview chạy development với origin HTTP loopback đúng `MOBILE_SITE_URL`; không dùng production export HTTP vì app chủ động chặn HTTP ngoài development.
5. Chờ preview có deadline; chạy `apps/api/vitest.mobile-browser.config.ts` với `MOBILE_BROWSER_RUN=1`; giữ kết quả GAME/POINT, DB outcome, log và receipt. Không đánh đồng fixture mô phỏng hoặc Chromium với máy native thật.
6. Dừng đúng process tree do runner tạo trên thành công, lỗi, timeout và signal. Upload log/receipt/screenshot qua `if: always()`, không dump env hoặc credentials. Kiểm thử hành vi runner đối với cấu hình sai và cleanup khi lỗi.
7. Review diff cuối; push feature branch và tạo **draft PR** để trigger workflow `pull_request`. Theo dõi CI trên SHA của source mới; chưa merge main/deploy/store. Đồng bộ plan/docs sau khi có bằng chứng.

## Các phát hiện cần xử lý trong kế hoạch

| ID | Mức | Bằng chứng / cách xảy ra | Cách xử lý được duyệt |
|---|---|---|---|
| C1 | Important | `.github/workflows/ci.yml:3–6` chỉ chạy push `main` hoặc `pull_request`; push feature đơn thuần không tạo CI | Draft PR trigger là đủ; không cần mở rộng trigger toàn bộ branch |
| C2 | Important | `apps/api/vitest.config.ts` chỉ gồm `src/**/*.test.ts`, `test/**/*.e2e-spec.ts`; probe `.browser.ts` được chọn qua config riêng và không được workflow hiện tại gọi | Job riêng gọi config tường minh; không thêm skip khi thiếu prerequisite |
| C3 | Important | `apps/mobile/src/lib/api.ts:12–24` cho phép thiếu env và trả `SITE_URL=null`; `expo export` có thể exit 0 nhưng app chỉ báo unavailable. `ci.yml` chưa khai origin Expo | Origin HTTPS không chứa secret ở build CI và receipt kiểm bundle; không nhận exit code đơn lẻ làm cấu hình hợp lệ |
| C4 | Important | Probe `mobile-umpire.browser.ts:70–75` kiểm cổng API/site, không sở hữu preview. `:54–61` chỉ gửi SIGTERM cho Next parent ở Linux; `:117` chờ `nextDone` không có deadline riêng | Outer runner sở hữu process group/tree của Vitest và Expo, cleanup có deadline/escalation; xử lý cả lỗi khởi động và signal |
| C5 | Important | Nếu truyền cùng env server vào Metro hoặc upload dump toàn env, credentials có thể đi vào artifact ngoài phạm vi cần thiết | Expo nhận allowlist env tối thiểu; không đưa biến server vào `EXPO_PUBLIC_*`. Scan bundle theo giá trị secret mà không in giá trị; upload chỉ path được chọn |

## Những nghi ngờ đã đối chiếu và loại bỏ

- **Không thiếu mobile unit/export trong graph chung:** `pnpm-workspace.yaml` chứa `apps/*`; root scripts gọi Turbo toàn workspace. Mobile có lint/typecheck/test/build, phụ thuộc package dùng chung và `turbo.json` có `@kamito/mobile#build`. Root test sẽ gồm 86 mobile và 629 client hiện hành; 130 gateway là tập con client. Không cần chạy lại cùng bộ trong job browser chỉ để tăng số gate.
- **Node 24.15 chưa bị chứng minh không tương thích:** package cài local khai Expo `^22.13.0 || ^24.3.0 || ^26.0.0 || >=27.0.0`, React Native `^22.13.0 || ^24.3.0 || >=26.0.0`, Vitest `^22.12.0 || ^24.0.0 || >=26.0.0`. CI Node 24.15 thỏa các engine này. Kết quả Linux thực tế vẫn phải lấy từ remote CI.
- **Không cần sửa Docker vì thiếu manifest mobile:** cả bốn Dockerfile đều `COPY . .`, sau đó `pnpm install --frozen-lockfile`, build theo filter service. `.dockerignore` bỏ generated dist/node_modules, vẫn giữ source app và lockfile. Cài Expo trong mỗi image làm tăng dependency install; không phải lỗi chức năng đã xác nhận.
- **Không thấy import secret/server runtime trong app:** các import `@kamito/shared` của app hiện là `import type`; runtime chấm điểm qua `competition-engine`. Các subpath shared Node-only không được app nhập. Đây là kiểm source; vẫn cần scan artifact build mới để bảo vệ ranh giới này.
- **Không cần migration mới:** adapter mobile dùng lại schema/services hiện có. Job mới phải apply đủ migration và seed cấu hình trên DB riêng; không dùng `db push` hoặc thay đổi DB đích.

## Gate review cuối

- Workflow parse được; frozen install không đổi lock; runner không có shell interpolation từ env.
- Origin/export đúng; env Metro tối thiểu; bundle/artifact không có giá trị secret server.
- Target sai hoặc cổng bận dừng trước spawn/ghi DB; mọi nhánh cleanup dọn đúng process tree sở hữu.
- Generic gates và browser probe đạt trên source mới; receipt phân biệt simulated/backend thật/native.
- Plan M1/M2 chỉ đóng CI khi remote đạt; thiết bị thật, HTTPS staging, M3/M4 vẫn mở theo phạm vi.

Không có câu hỏi owner cần thiết để bắt đầu phần CI. Tiếp tục triển khai và gửi diff cuối để review độc lập.
