---
date: 2026-12-12
role: debugger
scope: placement-ci-local-readiness-failures
status: fixture-corrected-focused-green-root-ci-pending
---

# Chẩn đoán lỗi health trong kiểm tổng thể mobile

## Kết quả

Log `test-results/placement-ci-261212/root-test.log` cuối cùng có **3 lỗi**, không chỉ hai ca `job-health`: một ca `health.e2e-spec.ts` và hai ca `job-health.e2e-spec.ts` đều đợi readiness HTTP 200 nhưng nhận 503. Các assertion heartbeat, failed job, backlog, RBAC và không lộ payload đạt.

Đã tái hiện cả **3/9 lỗi** trong hai file gốc bằng runner ignored `debug-health.mjs`, không đổi assertion hoặc source sản phẩm. PostgreSQL chỉ dùng `127.0.0.1:35433/kamito_tt_mobile_m2_test`, Redis `127.0.0.1:36380`; xác nhận không có truy vấn DB khác đang active trước chạy. Môi trường lấy riêng từ job `build-test` và OS allowlist, không đọc root `.env` hoặc in secret.

## Nguyên nhân và bằng chứng

- Probe API trực tiếp: HTTP **503**, `not_ready`; `database`, `migrations`, `redis` đều `up`, `storage` là `down` với `UnknownError`; worker thiếu heartbeat chỉ `degraded`, đúng hợp đồng.
- RustFS riêng ở `http://127.0.0.1:39000` trả service health tốt nhưng **chưa có bucket nào**. SDK có xác thực: `HeadBucket` cho bucket cấu hình `wtt-placement-ci-test` nhận **404 NotFound**, `ListBuckets` trả `[]`.
- Runner cũ `run-root.mjs` chỉ kiểm `/health` của RustFS, bỏ sót bước tạo bucket. CI thật đã có bước `Create CI bucket` trước test. `S3ObjectStorage.ping()` dùng `HeadBucket`, nên readiness hiện tại báo lỗi storage là đúng.
- Artifact ignored: `debug-storage.json`, `debug-readiness.log`, `debug-health-repro.log` và receipt JSON trong `test-results/placement-ci-261212/`.

Đây là thiếu bước chuẩn bị fixture local; chưa có bằng chứng lỗi `JobHealthService`, readiness hoặc bản sửa lịch chạy placement. Source test và ứng dụng giữ nguyên.

## Kế hoạch sửa tối thiểu và kiểm chứng

1. Trên RustFS/container riêng hiện hữu, tạo đúng bucket `wtt-placement-ci-test` qua SDK với thông tin test đã có; nếu bucket đã tồn tại thì xác minh bằng `HeadBucket`, không xóa/đổi bucket hoặc container khác.
2. Thêm preflight authenticated `HeadBucket` vào runner local; service HTTP health riêng không đủ chứng minh storage sẵn sàng.
3. Chạy lại nguyên hai file health/job-health (**9 ca**) rồi giao DB cho tester độc lập. Không nới timeout, thay assertion hoặc chuyển sang mock/local storage để né lỗi S3.
4. Tester chạy toàn root entrypoint. Receipt lần trước để lại một `player` và một `publicUser`; runner strict-zero cũ không tái chạy được nguyên trạng. Dùng DB `_test` mới hoặc inventory fixture trước/sau, không tự xóa dữ liệu ngoài ID owned. Giữ kết quả Windows/Node 26 riêng với CI Linux/Node 24.

Gate root và remote CI vẫn mở đến khi có receipt tương ứng. Không commit/push hoặc sửa `.env` trong bước chẩn đoán.

## Sửa fixture và xác nhận

Root agent duyệt kế hoạch fixture ở chế độ `--auto`; đã tạo đúng bucket riêng bằng SDK, không thay code sản phẩm/test:

- `HeadBucket` trước **404 NotFound**, danh sách bucket `[]`; sau `CreateBucket`, `HeadBucket` **200**. Receipt: `debug-storage-repaired.json`.
- API readiness sau sửa **200 degraded**: database/migrations/Redis/storage đều **up**, worker chỉ degraded vì probe trực tiếp không tạo heartbeat. Đây là hành vi mong đợi; không giả định probe trực tiếp phải ready khi không chạy worker.
- Hai file gốc health/job-health đạt **9/9, 2 file**, **0 fail/skip/retry**, Vitest **10,30 giây**, wrapper **11,468 giây**, exit **0**. Test trong suite có tự đặt heartbeat và kiểm `ready/up`; các assertion đó giữ nguyên. Receipt `debug-health-repro-green.json`, raw `debug-health-repro-green.log`, probe `debug-readiness-green.log`.
- `git diff --check` đạt. Không đổi source hoặc dependency, không chỉnh `.env`, không commit/push. Database lease đã trả cho tester để dùng DB `_test` mới cho toàn root, không dọn fixture còn lại của lượt cũ.

## Câu hỏi còn mở

Không có câu hỏi sản phẩm. Kiểm toàn root và remote CI trên source mới vẫn phải có bằng chứng riêng.
