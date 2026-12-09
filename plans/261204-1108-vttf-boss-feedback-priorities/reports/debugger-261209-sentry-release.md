# Sentry release/session CI failure — 2026-12-09

## Chẩn đoán đã tái hiện

CI [48268422878](https://github.com/nhonhoatran/wtt/actions/runs/48268422878) trên `eb40207f` qua audit, lint và typecheck nhưng fail đúng một API test tại `test/error-tracking.e2e-spec.ts:71`. Collector nhận một error event đúng scrubber và thêm một envelope `session`, trái hợp đồng chỉ gửi lỗi. Kết quả API: 302 file đạt, 1 file fail, 1 skip; 1.847 test đạt, 1 fail, 2 skip.

Repro giữ nguyên source/assertion trước sửa, chỉ thay biến môi trường:

| Môi trường | Existing API collector spec |
|---|---|
| Không có release/commit env | 4/4 đạt, exit 0 |
| `GITHUB_SHA=eb40207feb48b45737ae360d03e9bea56213ca30` | 3/4 đạt, session envelope gây exit 1 |
| `SENTRY_RELEASE=wtt-ci-sentry-regression` | 3/4 đạt, cùng lỗi, exit 1 |

Script/raw: `test-results/priority-ci-desktop-261209/reproduce-sentry-release.mjs`, `sentry-before-*.log`, `sentry-before-summary.json`. Không dùng database hay thay cấu hình dịch vụ đang chạy cho repro collector này.

## Chuỗi nguyên nhân

1. `nodeErrorTrackingOptions` đang truyền `integrations` là array chứa strict `OnUnhandledRejection`. SDK **merge** array này với defaults, không thay thế defaults.
2. SDK đang cài `@sentry/node` **11.13.0** có `ProcessSession` trong defaults, tự `startSession()` khi init. Khi báo lỗi, core tăng lỗi của session và gửi session đó.
3. `getSentryRelease` lấy `SENTRY_RELEASE`, hoặc commit env như `GITHUB_SHA`. Local không có release thì SDK bỏ session trước gửi; CI có SHA nên gửi. Đây là thiếu coverage môi trường release, không phải timing flake hay lỗi unzipper.
4. Default `Http` còn bật request sessions (`sessions: true`). Chỉ bỏ `ProcessSession` sẽ không đáp ứng hợp đồng chỉ gửi lỗi khi process phục vụ HTTP.
5. Shared wrapper dùng ở API, worker và Next server. Browser đã lọc `BrowserSession` riêng; lỗi mới thuộc Node wrapper.

Bằng chứng SDK đọc trực tiếp từ installed build: `sdk/index.js` (defaults + merge + release), `integrations/processSession.js`, `integrations/http/httpServerIntegration.js` (`sessions` mặc định true), core `utils/commitEnv.js` và `client.js` (session cần release).

## Kế hoạch và triển khai đã được lead review

1. Đổi Node `integrations` sang callback: bỏ `ProcessSession`, thay `Http` bằng `sdk.httpIntegration({ sessions: false })`, giữ các tích hợp mặc định khác và strict `OnUnhandledRejection` tường minh.
2. Shared unit kiểm API/worker/client giữ error integrations, bỏ session integration, strict handler đúng mode và HTTP sessions false.
3. Existing API collector spec tự đặt release cố định, restore env khi đóng; giữ nguyên kiểm không có session/transaction và không rò dữ liệu. Thêm kiểm runtime không cài `ProcessSession`.
4. Chạy regression đỏ trước product fix, rồi xanh sau fix; chạy ba môi trường repro, full shared tests và build/typecheck các app dùng Node wrapper. Không đổi/hạ SDK, không bỏ assertion, không xóa `GITHUB_SHA` trong CI.
5. Nhờ reviewer kiểm diff; root quyết định commit/push cùng các CI follow-up còn lại. CI toàn bộ cần lượt mới trên final HEAD.

Lead đã duyệt kế hoạch sau bằng chứng repro, rồi review diff tĩnh **READY 9.5/10**. Ba file thay đổi: shared wrapper, unit của wrapper và API collector spec. Không thay dependency hoặc test threshold. Các default error integrations giữ nguyên; thay đúng `ProcessSession`, `Http`, `OnUnhandledRejection` để tắt cả process/request sessions và giữ unhandled rejection strict.

## Xác minh sau sửa

| Kiểm mới | Kết quả |
|---|---|
| Full shared suite | 60 file, **440/440** đạt, exit 0 |
| API collector, release cố định | **4/4** đạt, exit 0; giữ toàn bộ sentinel/route/event-only assertions |
| Kiểm HTTP sau `flush` trong API collector | Không có envelope ngoài `event`; 4/4 vẫn đạt sau khi thêm assertion |
| Ba lượt repro no-release/GITHUB_SHA/SENTRY_RELEASE | Cả ba exit 0 sau sửa |
| Shared build | Exit 0 |
| API, worker, client typecheck | Cả ba exit 0 |
| API, worker, client production build | Cả ba exit 0 |
| ESLint API collector + diff whitespace | Exit 0 |
| `pnpm check:invisible` | Exit 0 |

Không chỉ kiểm cấu trúc options: probe dùng SDK thật với release, HTTP server và collector thật trong process riêng. Negative control bật lại **chỉ** `httpIntegration({ sessions: true })` gửi hai envelope loại `sessions`; cấu hình cuối gửi **0 envelope** cho HTTP request không lỗi. Các file `sentry-http-negative-http-sessions.json` và `sentry-http-fixed.json` giữ bằng chứng; không cần ngủ 60 giây vì SDK flush cả session aggregates khi `flush()`.

Regression mới đã chạy trên code cũ trước product fix: release cố định làm **2 fail/2 pass**, do event-only assertion phát hiện session và runtime assertion còn thấy `ProcessSession`. Sau product fix cùng spec **4/4**. Raw `sentry-regression-before-fix.log`, `sentry-after-api-http-collector.log`; script/tổng kiểm `verify-sentry-fix.mjs`, `sentry-after-verification.json`; client build bổ sung `sentry-after-client-build.log`.

Trạng thái: source sửa xong, kiểm local đạt, chờ root điều phối commit/push và CI mới. Lỗi client 429 và desktop admin-browser có kết quả/điều tra riêng; không gọi CI `eb40207f` xanh.
