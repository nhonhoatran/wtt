---
date: 2026-12-11
role: code-reviewer
scope: mobile-ci-runner-and-export-guard
status: approved-local-remote-ci-pending
branch: feat/mobile-dev-continuation
base: 4bb4d939
---

# Mobile CI — review độc lập cuối

**APPROVED — 9,5/10, 0 Critical, 0 Important còn mở.** Có thể commit/push feature và mở draft PR. Chưa có nghiệm thu remote CI, main merge, staging hoặc native.

## Diff đã review

`.github/workflows/ci.yml`, root `package.json`, `scripts/mobile-browser.mjs`, `scripts/mobile-browser-contract.mjs`, `scripts/mobile-browser-contract.test.mjs`, `scripts/check-mobile-export.mjs`. Đọc cả file untracked. Context: process helper admin được dùng lại, probe Vitest M2, env validation và package graph. Không review lại toàn bộ tính năng app đã đóng gói ở `06f19e19`.

## Đối chiếu kế hoạch

| Yêu cầu | Kết luận |
|---|---|
| Giữ generic gate và cấu hình export HTTPS | Đạt; workspace/Turbo đã gồm mobile, tránh chạy trùng unit/export ở job browser |
| Real-browser gate riêng | Đạt; Node 24.15, PostgreSQL/Redis riêng job, migrate/seed rồi gọi config tường minh qua runner được track |
| Target/origin/cổng xác nhận trước chạy | Đạt; local `_test`, target chính xác, APP_ENV/namespace test và ba cổng riêng; CLI probes xác nhận fail trước spawn |
| Metro tách env backend | Đạt; OS env allowlist, development loopback origin khớp gateway, dotenv/telemetry/network check Expo bị tắt |
| Deadline và cleanup | Đạt; startup 120 giây, browser 10 phút; abort handler/finally gọi helper dừng tree, POSIX detached group TERM/KILL và Windows hidden taskkill |
| Receipt/artifact | Đạt; runtime, target đã bỏ credentials, actualBackend/native boundary, process exits; artifact upload always dùng allowlist path |
| Chứng minh cấu hình export/rò secret | Đạt; checker chạy sau build, thấy HTTPS origin trong web JS, quét mọi file UTF-8/UTF-16LE theo bảy giá trị server env, lỗi chỉ in tên biến/path |

## Adversarial review và phân xử

- **Nhánh feature không tự trigger CI:** đã xử lý bằng luồng draft PR vì workflow có `pull_request`; không cần thêm trigger rộng hoặc đẩy main để lấy CI.
- **Export xanh nhưng SITE_URL null:** workflow có HTTPS origin rõ ràng và checker hậu build. Lượt export/checker thật xác nhận 79 file, các web script được HTML tham chiếu đều hiện diện.
- **Secret/DB đích bị đưa vào Expo:** contract chỉ nhận OS env cần thiết; test xác nhận không có DATABASE_URL/REDIS_URL/AUTH_SECRET/SSR_INTERNAL_SECRET/GITHUB_TOKEN. Giá trị `EXPO_PUBLIC_SITE_URL` do runner đặt về site loopback. Không có shell interpolation từ env.
- **API/Next/browser còn sống khi test lỗi hoặc signal:** runner dùng helper đã có test nested-child abort/nonzero exit/dead-service. Probe pass mới xác nhận cleanup và cổng trống. POSIX orphan-group branch không thể được chứng nhận bằng Windows; giữ CI Linux là gate riêng.
- **Chấp nhận nhầm timeout/interruption như pass:** các kết quả timeout/preview exit/abort không có `code===0`, nên vào nhánh failure; finally vẫn dọn process và ghi receipt. Browser exit 0 chỉ được ghi pass nếu không lỗi record/log và cleanup.
- **Docker/mobile Node engine bị sai:** không có bằng chứng lỗi mới; Docker cài frozen toàn workspace rồi build service theo filter, Node 24.15 nằm trong engine đã khai của Expo/RN/Vitest. Kết quả thực trên Linux cần CI mới, không suy từ Windows.
- **Job kế thừa NODE_ENV=test làm export sai mode:** loại bỏ sau khi đọc package đã cài. Expo CLI `build/src/export/index.js` gọi `loadEnvFiles` với mode production trừ khi có `--dev`; `@expo/env@2.6.0/build/index.js:187–190` gán lại `systemEnv.NODE_ENV=mode`, xóa BABEL_ENV. Wrapper Expo cũng đặt `globalThis.__DEV__` theo mode này. Lệnh build hiện tại không có `--dev`, nên khớp lượt export production đã kiểm; không cần sửa job hoặc chạy lại bộ unit.

Không phát hiện vấn đề cần sửa source trước push trong phạm vi này. Các báo cáo/checklist phải tiếp tục phân biệt unit, simulated browser, real backend và installed native; không dùng bundle export làm bằng chứng APK/IPA ký.

## Kiểm chứng được dùng cho verdict

[Tester report](tester-261211-mobile-ci.md): root scripts **74 pass/0 fail/1 POSIX-only skip**, contract **2/2** nằm trong số đó; frozen lock không đổi; real browser **1/1, 16 bước, 0 page error**; export ba nền và checker **79 file** đạt; DB/ports sạch như baseline, root `.env` không đổi. Runtime local Windows/Node26. Không cộng lại bộ unit mobile/client không thay đổi và không tuyên bố CI trên SHA mới đã chạy.

Tiếp theo: Git packaging có scan file mới/staged, push feature và draft PR; theo dõi đầy đủ CI trên source mới, sửa nếu có lỗi môi trường. Thiết bị thật/HTTPS staging/M3/M4 giữ mở.
