---
date: 2026-12-12
role: code-reviewer
scope: placement-scheduling-cook-resume
status: approved-source-full-root-and-remote-ci-open
branch: feat/mobile-dev-continuation
base: 3bfffdf1f1b87d7a168555c98383189da33f14fd
---

# Review tiếp tục cook — lịch chạy placement

**APPROVED source — 9,5/10; 0 Critical, 0 Important, 0 lỗi code cần sửa.** Ba file triển khai hiện hành khớp SHA-256 của [review trước](code-reviewer-261212-placement-ci.md), tuân thủ [kế hoạch](../phase-m2-ci-placement-stability.md). Cổng toàn root và CI trên SHA mới vẫn mở; đây không phải xác nhận phát hành.

## Kiểm chứng độc lập

Đã đọc diff/source, manifest mọi workspace, `turbo.json`, preset Vitest, file ngân sách, health/readiness và các log hiện có. Lượt này chạy hai Turbo **dry-run** mới, đoạn Node nhỏ đối chiếu source/miền shape và `git diff --check`; tất cả exit 0. Không chạy test/build/lint nặng, không truy vấn DB, không sửa implementation/plan, không commit/push.

| Yêu cầu | Kết quả |
|---|---|
| Engine chạy trước, phần còn lại sau | Dry-run đầu chỉ có `@kamito/competition-engine#test`; dry-run sau có 10 task ID `#test` còn lại, gồm hai placeholder config/db không có script. Chín workspace có test runnable đều được phủ đúng một lần, không giao nhau. |
| Không chạy engine test lại qua dependency | Mọi cạnh của `#test` chỉ trỏ tới `#build` như trước. Engine build ở lượt hai phục vụ các consumer; engine test không có trong đồ thị lượt hai. |
| Cache/fail-fast | Các test task đều có cache local/remote false, status MISS; build caching giữ nguyên. Hai dấu `&&` dừng chuỗi khi có lỗi; Node script tests giữ nguyên. Log root lỗi cũ thực tế dừng ở API, chưa chạy đoạn script cuối. |
| Giữ miền sweep | 143 shape duy nhất, cùng thứ tự `g=1..8`, `n=1..4`, `m=0..g-1`, tổng tối thiểu 2; 40 seed `wb0..wb39`, đủ **5720 draw**. |
| RNG/forced sets/assertion | Bỏ riêng khai báo `SHAPES` mới thì prefix trước sweep khớp nguyên source HEAD. RNG, helper, vét cạn 8 vị trí và 10 ví dụ giữ nguyên. Forced sets vẫn là `['2-3-0', '2-3-1']` và `[]`; các phần tử đều nằm trong miền. Assertion trực tiếp 0/40 theo membership tương đương hai bước count/tập hợp cũ trên miền đã đối chiếu. Count 1–39 vẫn thất bại. |
| Ngân sách/cấu hình | `group-placement-properties.test.ts` byte-identical với HEAD, giữ 200/1000 ms. Cấu hình chỉ thêm `fileParallelism: false`, không đổi pool/include/isolation/coverage/timeout/retry. Chia một sweep thành 143 case làm số test tăng 142, không tăng phạm vi draw. |

## Rà rủi ro và giới hạn

Đã tìm đường bỏ sót/lặp test, cache che lỗi, shell xử lý filter phủ định, phụ thuộc khiến engine test chạy lại, mất seed/shape và giảm assertion. Không có phát hiện phải sửa trong ba file. `SHAPES` chỉ khai báo đồng bộ một lần, test không mutate; mỗi draw khởi tạo RNG riêng. Không thêm dependency, route, schema, dữ liệu nhạy cảm hoặc thay source thuật toán. Việc tuần tự file làm suite dài hơn là đánh đổi đã duyệt; vẫn cần CI Linux chứng minh ngân sách trên runner đó.

Đọc raw `root-test.log` và receipt: lượt cũ **exit 1**, API **1877 pass / 3 fail / 2 skip**, 307 file. Ba lỗi là một readiness trong `health.e2e-spec.ts` và hai readiness trong `job-health.e2e-spec.ts`. `debug-readiness.log` ghi **storage down / UnknownError**, trong khi database/migrations/Redis up. Readiness controller trả 503 khi có dependency down đúng contract; stale worker chỉ degraded/200. Vì vậy chưa có căn cứ sửa product job-health hoặc hạ assertion; debugger cần xác định và khắc phục cấu hình/provision storage của fixture. HTTP health của S3 không chứng minh `HeadBucket` của mọi bucket được cấu hình thành công.

Debugger/lead bổ sung chẩn đoán sau lượt đọc raw trên: S3 `/health` up nhưng `ListBuckets=[]`, `HeadBucket` trả 404. Lead duyệt **chỉ provision fixture** và dùng DB `_test` chuyên dụng mới cho full rerun, giữ nguyên source/assertion API. Đây là dữ kiện từ debugger/lead; reviewer không tự gọi S3/DB. Cách sửa môi trường phù hợp với contract readiness và không mở rộng diff implementation đã duyệt.

## Điều kiện còn mở

- Xác nhận storage/bucket bằng client và cấu hình app thật; chạy lại focused health/job-health giữ nguyên assertion, rồi full root qua đúng entrypoint. Ghi rõ mọi skip vốn có; không gộp log lỗi cũ với focused pass thành full-root pass.
- Tester xác nhận toàn root đến Node script tests, lint/typecheck phù hợp và source hash; tránh tác vụ CPU nặng khác khi engine đo ngân sách. Engine **632/632** ở log trước vẫn là bằng chứng lịch sử, lượt này không chạy lại.
- CI **7/7** trên đúng SHA sửa sau push, native/HTTPS staging và M3/M4 không được đóng bằng review hoặc local pass.

## Source đối chiếu

| File | SHA-256 |
|---|---|
| `package.json` | `bcd7c0bcf852dd67a4ece86022f44cdbb6e52b0aaf2c6c3317c1fe5163a5d4a6` |
| `packages/competition-engine/vitest.config.ts` | `77d87afc40a87472bbc8531763fa4c5e12325f8da77b9f556426be8d3d6790a3` |
| `packages/competition-engine/src/group-placement-winner-byes.test.ts` | `ade7e9b6814640638a4d6c2573e90cc77e9c5cac4f76bbaf51edd7b21e3bf5e0` |
| `packages/competition-engine/src/group-placement-properties.test.ts` (giữ nguyên) | `7d48bcb39f420c72073d5db7c8693c04d45c71f06c5a8ed3e10318cf3157b4f7` |

Không có câu hỏi cần chủ repo quyết định trong phạm vi source. Toàn root và remote CI là thiếu bằng chứng kiểm chứng, không phải blocker code được phát hiện.
