# Client CI — cô lập đăng nhập admin của fixture (2026-12-09)

**Nguyên nhân đã tái hiện, probe thật và Playwright production liên quan 26/26 đạt.** Chưa gọi toàn bộ CI xanh. Không sửa giới hạn đăng nhập production, không thêm retry hoặc chờ hết cửa sổ rate limit.

## Bằng chứng và chẩn đoán

CI [48268422878](https://github.com/nhonhoatran/wtt/actions/runs/48268422878), HEAD `eb40207f`, có ba lỗi mobile tại `support/content-admin.ts:25`: accessibility signed-in vi/en và ca đầu `account-my-matches`. Raw `test-results/priority-ci-desktop-261209/remote-client-e2e-eb40207f.log`: 291 pass, 3 fail, 36 skip, 2 không chạy. Các test dừng ở HTTP 429 trước khi hành vi trang được kiểm.

`withContentAdmin` tạo user riêng và đăng nhập thật, nhưng mọi request vào API đều dùng IP loopback. `LoginIpRateLimiter` đếm tất cả lần thử theo `req.ip`, mặc định 5/60 giây; API test browser trước sửa có `TRUST_PROXY_HOPS=0`. Các worker/fixture độc lập cùng tiêu một counter; chỉ thêm `X-Forwarded-For` sẽ không có tác dụng nếu chưa cấu hình hop tin cậy.

Probe gọi **hàm helper thật** sáu lần nối tiếp trên API dist, PostgreSQL và Redis riêng. Kết quả trước sửa: `[200, 200, 200, 200, 200, 429]`; năm session đều lưu IP `127.0.0.1`. Giá trị setting được resolve từ DB/default và xác nhận vẫn 5/60. Đây là lỗi cô lập fixture, không phải lỗi đăng nhập của trang hoặc giới hạn bị đặt sai.

## Kế hoạch đã được lead review và thay đổi

1. `apps/client/tests/e2e/support/content-admin.ts`: mỗi admin tạm gửi một IP RFC1918 ngẫu nhiên trong `X-Forwarded-For`, cùng mẫu `AuthTestKit`; giữ đăng nhập thật, assertion 200 và cookie, cleanup user/audit.
2. `apps/client/playwright.config.ts`: riêng server do Playwright khởi động dùng `TRUST_PROXY_HOPS=1`, mô phỏng một proxy local. Env mặc định, code rate limiter và cấu hình triển khai không đổi.
3. `content-admin-isolation.spec.ts`: sáu helper/session thật phải độc lập, IP được lưu khác nhau và user đã dọn sau mỗi lượt; sáu attempt cùng IP vẫn phải là 401×5 rồi 429 với `Retry-After` dương. Dùng email khác nhau để tránh lẫn cơ chế account lockout với giới hạn IP.

Public-auth phía server tiếp tục dùng header IP đã xác minh kèm SSR secret; lựa chọn hop Express này không thay đường đó. Rate-limit trên Next tiếp tục đọc `x-real-ip`/forwarded chain theo logic riêng. Không xóa counter dùng chung hoặc tăng ngưỡng để làm test xanh.

## Kiểm chứng

| Kiểm | Kết quả |
|---|---|
| Probe helper trước sửa, API thật | 5 HTTP 200 rồi HTTP 429, IP loopback; tái hiện đúng |
| Probe helper sau sửa, API thật | 6/6 HTTP 200; `/auth/me` 200, sáu session lưu IP `10.*` khác nhau |
| IP cố định sau sửa | `[401,401,401,401,401,429]`, `Retry-After > 0`; giới hạn vẫn 5/60 |
| Cleanup probe | Không còn user/session fixture; DB chuyên dụng đã dọn; chỉ xóa Redis key thuộc prefix riêng |
| Client typecheck | exit 0 |
| ESLint ba file thay đổi | exit 0 |
| Diff whitespace | exit 0 |
| Playwright production affected | **26/26**, desktop + mobile, 0 skip/retry, 1,6 phút, exit 0 |

Raw và runner: `test-results/priority-ci-client-261209/{run.mjs,probe.ts,baseline-03-helper-probe.log,after-03-helper-probe.log}` (ignored). Lỗi setup đầu do đọc AppSetting chưa seed thành row được giữ ở `setup-default-row-probe.log`; runner sau sửa resolve default giống app.

Các DB riêng trên `localhost:5433`: `kamito_tt_client_ci_261209_{baseline,after,browser}_test`; mỗi lượt xác nhận chưa tồn tại trước khi tạo, migrate đủ 47 và seed. Prefix `kamito-tt:test:client-ci-261209-<lượt>`, không dùng DB/prefix của theme. Probe chỉ chạy API 3300; lượt browser dùng 3300/3301/3310 với CSP enforce, API/worker dist và Next production.

Lượt browser chạy spec mới, accessibility signed-in vi/en, cả ba ca account-my-matches và bảy hành trình đăng ký ở hai viewport. Những ca từng lỗi CI đều đạt. Raw `browser-04-affected-playwright.log`; runner `node test-results/priority-ci-client-261209/run.mjs --browser`. Global setup/teardown seed/cleanup đạt; DB browser đã xóa, 353 Redis key thuộc prefix riêng đã dọn, không còn listener 3300/3301/3310. Bộ test tận dụng build production đã có từ source trước sửa; bản sửa chỉ nằm ở fixture/config/spec nên không cần build lại app.

Log có cảnh báo Next về `next start` với cấu hình standalone, deprecation `pg` và các báo cáo CSP `blocked:eval` trong lúc axe chạy. Test 26/26 không chứng minh không có cảnh báo CSP; lượt này không sửa hoặc bỏ qua cổng bảo mật. API/worker/client đều dùng cấu hình CSP enforce như command đã nêu.

Không commit hoặc push từ vai debugger. Cần review độc lập và CI mới trên commit cuối; kết quả focused không thay thế toàn bộ suite.
