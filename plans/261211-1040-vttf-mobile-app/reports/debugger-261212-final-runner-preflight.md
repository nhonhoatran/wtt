---
date: 2026-12-12
role: debugger
scope: final-root-runner-readonly-preflight
status: conditional-go-use-empty-redis-db1-before-full-root
branch: feat/mobile-dev-continuation
---

# Preflight runner cuối — DB test mới và queue đúng CI

**Conditional GO** sau regression CCCD đỏ/xanh và một sửa môi trường trong ignored runner: dùng `redis://127.0.0.1:36380/1`, kiểm DB1 vẫn trống trước readiness/test. Giữ `QUEUE_PREFIX=kamito-tt:test`. Không cần sửa guard, assertion, source sản phẩm hoặc thuật toán placement. Lượt này áp dụng `ck-debug`, chỉ đọc source/log và gọi dịch vụ bằng truy vấn đọc; không chạy suite/build, không tạo DB/bucket/job, không flush/delete queue, không sửa env hoặc Git.

## Bằng chứng mới

Các probe trực tiếp **06:29–06:31 UTC ngày 12/12**:

| Cổng | Kết quả |
|---|---|
| PostgreSQL `127.0.0.1:35433` | DB `kamito_tt_mobile_ci_final_test` chưa tồn tại; DB resume/M2 cũ được giữ. `pg_stat_activity`: không có client khác hoạt động hoặc connection mobile còn mở. |
| Redis DB0 `127.0.0.1:36380/0` | PONG, khoảng **8213 key**; không có client khác. Namespace gốc có ranking **13 waiting / 100 completed**, public-mail **22 waiting**, revalidate **4057 waiting**; media/publishing không có job chờ/active. |
| Redis DB1 `127.0.0.1:36380/1` | PONG, **0 key**, chỉ connection probe rồi đã đóng. `INFO keyspace` lúc trước chỉ có DB0. |
| S3 test | `HeadBucket` đã ký cho bucket `wtt-placement-ci-test` trả **200**; RustFS `/health` **200**. Không tạo hoặc sửa bucket. |
| SMTP fixture | Mailpit `/livez` **200**. |
| File môi trường | `.env` tại worktree không tồn tại như thiết kế; `F:/wtt/.env`, client/mobile `.env.local` vẫn hiện diện. Không đọc/in giá trị hoặc thay file. |
| Process Windows | Không thấy Node/Vitest của lượt root cũ; chỉ thấy WSL host process. Không suy WSL idle từ Windows process list; kiểm connection DB/Redis bổ sung ở trên. |

## Vì sao cần Redis DB1

Runner cuối đang dùng PostgreSQL mới nhưng Redis DB0 dùng chung với lượt cũ. `startRankingTestWorker` (`apps/api/test/support/ranking-worker-kit.ts`) tạo worker thật theo nguyên `env.REDIS_URL` và `env.QUEUE_PREFIX`; nó có thể tiêu thụ **13 job ranking chờ của DB trước**, rồi xử lý ID không thuộc DB mới. Đây là rủi ro fixture có bằng chứng tồn tại job, chưa phải kết luận đã gây lỗi trong một lượt cuối chưa chạy.

Không đổi sang namespace tùy ý: `apps/api/test/support/publishing-test-safety.ts` cố ý yêu cầu literal **`kamito-tt:test`**, target PostgreSQL local có hậu tố `_test`, `APP_ENV=test` và confirm key khớp. Lượt resume cũ đã lỗi `beforeAll` tại đây vì namespace có suffix; không hạ guard để vượt kiểm thử.

Sửa nhỏ ở ignored `test-results/placement-ci-261212-final/run-root.mjs`:

1. Đổi riêng `REDIS_URL` thành `redis://127.0.0.1:36380/1`; giữ literal queue prefix.
2. Assert URI vẫn local, cổng `36380`, pathname `/1`; kiểm `dbsize() === 0` **trước** readiness/test tạo key. Nếu không trống thì dừng, không xóa dữ liệu để làm pass.
3. Ghi URI không có credential/DB index và `redisKeys=0` trong receipt preflight; giữ DB0 và mọi DB cũ.

API `redisConnectionProvider`, các producer/test kit và worker dùng nguyên URL; schema API/worker chỉ yêu cầu string, không bỏ pathname. Ioredis probe đã xác minh connection vào DB1. Spec TCP proxy Redis giữ pathname của URL khi thay host/port. Không có consumer liên quan được tìm thấy cố định lại DB0.

## Review runner và phạm vi test

- Runner đọc `build-test.env` từ workflow, chỉ kế thừa allowlist biến OS rồi override endpoint fixture local; không lấy application secret từ shell hoặc env thật. Root worktree `.env` bị từ chối nếu xuất hiện; các file local còn lại được hash trước/sau. Giữ `__NEXT_PROCESSED_ENV=true`, `EXPO_NO_DOTENV=1` như lượt đã kiểm.
- PostgreSQL bị khóa vào target mới `127.0.0.1:35433/kamito_tt_mobile_ci_final_test`; kiểm DB chưa tồn tại, không chồng DB work, migrate/seed, fixture business trống và không migration pending. Runner không tái sử dụng/xóa DB cũ. Chỉ tester chạy bước tạo/migrate sau root GO.
- Readiness boot của app có thể ghi queue metadata; debugger **không chạy** app probe chỉ để đọc. Runner tự chạy sau môi trường mới, kiểm database/migrations/Redis/storage up và worker degraded. Namespace `:preflight` chỉ dùng ở probe, full root vẫn dùng literal.
- Lệnh chính vẫn đúng **`pnpm test`**. Root script chạy engine riêng trước, phần package còn lại sau, rồi Node script tests bằng `&&`; không bỏ suite hoặc retry/skip mới. Bộ filter là thay đổi placement đã được review riêng. Source/env snapshot được kiểm lại sau test.
- Runner tiếp tục engine/test TypeScript, lint source/test liên quan, shared typecheck, root lint, invisible-character check, coverage-graph đối chiếu miền sweep/đồ thị và `git diff --check`. Cần receipt kết thúc thực tế, không coi định nghĩa lệnh là bằng chứng chúng đã chạy.
- Bằng chứng local hiện tại là Windows/Node **26.13.1**; CI dùng Linux/Node **24.15.0**. Kết quả local không thay CI đúng SHA mới.

## GO cuối và giới hạn

Tester cần root duyệt source CCCD sau receipt regression đỏ/xanh, đổi ignored runner về DB1 và xác minh lại DB/Redis/bucket ngay khi bắt đầu. Sau đó giữ source ổn định cho toàn root. Không có môi trường khác cần sửa được tìm thấy trong phạm vi đọc này.

Lượt resume trước **exit 1**, API **1874 pass / 1 fail / 7 skip**, một suite `beforeAll` lỗi; năm publishing skip do namespace và hai timing skip opt-in vốn có. Nó chưa chạy Node script tail. Report này không biến lượt đó thành pass hoặc đóng checklist app/CI/native/staging. Không có suite mới nào được chạy trong preflight này.

## Bổ sung sau khi tester phối hợp

Tester đã bắt đầu runner gốc ngay trước thông báo HOLD; dừng giữ nguyên bằng chứng sau migrate/seed/readiness. Đọc trực tiếp `placement-ci-261212-final/root-test.log` xác nhận chỉ có **181 byte banner `pnpm test`**, chưa có suite; `preflight.json` lúc **06:31:10 UTC** có DB0 **8213 key**, pending migration 0, bucket 200. DB `kamito_tt_mobile_ci_final_test` và log bị ngắt được giữ, không coi là kết quả root.

Tester đề xuất directory mới `placement-ci-261212-final-isolated` và target mới **`kamito_tt_mobile_ci_final_isolated_test`**, cùng Redis DB1; cách này giữ guard từ chối reuse/overwrite DB đã tồn tại. Root/tester nhận đề nghị sửa ignored runner và phối hợp GO. Probe đọc cuối lúc **06:33 UTC** thấy target isolated đã tạo, DB1 **7 key** sau readiness và tiến trình root hoạt động; debugger dừng mọi probe dịch vụ để không chồng lên kiểm thử. Con số DB1=0 chỉ thuộc preflight trước readiness, không yêu cầu trống sau app đã tạo metadata. Cần receipt tester để xác minh kết quả và hash cuối; report này không chứng nhận suite đang chạy đã đạt.

Đọc tiếp source/receipt trên disk (không gọi dịch vụ) xác nhận tester đã đổi đúng target isolated và Redis `/1`, thêm assertion pathname `/1` và `before.redisKeys === 0` **trước readiness**. `placement-ci-261212-final-isolated/preflight.json` lúc **06:32:46 UTC** ghi literal queue prefix, `redisLogicalDatabase: 1`, business fixture 0, activeOther 0, pending migrations 0, Redis 0 và bucket 200. **GO môi trường đã được kiểm chứng theo phạm vi preflight**; kết quả toàn root còn chờ tester. Runner hardcode URL local như thiết kế, không đổi source runtime hoặc nới guard.
