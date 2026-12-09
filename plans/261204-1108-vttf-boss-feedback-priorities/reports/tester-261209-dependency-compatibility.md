# Tương thích ExcelJS với unzipper 0.12.4 — 2026-12-09

**Kết quả: READY.** Override có phạm vi `exceljs>unzipper: 0.12.4` đã được kiểm thực tế ở API và worker. Không sửa source, không nới test hay bỏ qua lỗi để đạt.

## Cấu hình kiểm

- Repo `F:/wtt`, main sau merge wave 9 `9193c5aa`; dependency thay đổi đang chờ commit.
- Xác nhận module resolution từ cả `apps/api` và `apps/worker`: ExcelJS **4.4.0** → unzipper **0.12.4**.
- DB mới chuyên dụng `localhost:5433/kamito_tt_dependency_261209_test`, xác nhận host/port/tên trước khi tạo; áp đủ **47 migration**, seed catalog. Không dùng DB gate.
- Redis queue prefix chuyên dụng `kamito-tt:test:dependency-261209`; không chạy thêm API/client/worker server, không chiếm standard ports.
- Credential nạp process từ retained test env; không thay env file hoặc xuất secret. Raw đã lọc credential nằm ở `test-results/priority-dependency-261209/` (gitignored).

## Kết quả thực tế

| Kiểm | Kết quả |
|---|---|
| DB generate + build | đạt |
| API typecheck / build | đạt / đạt |
| Worker typecheck / build | đạt / đạt sau rebuild dependency dist cũ |
| Worker `vitest run src/import` | **35/35**, 5 file, exit 0 |
| API 8 spec tích hợp phía dưới | **70/70**, 8 file, exit 0; 96,88 s Vitest |

API specs chạy:

```text
test/imports.e2e-spec.ts
test/imports-worker.e2e-spec.ts
test/imports-commit-guards.e2e-spec.ts
test/player-import.e2e-spec.ts
test/player-import-guards.e2e-spec.ts
test/scheduling-outputs.e2e-spec.ts
test/registration-questions-export.e2e-spec.ts
test/officials-dashboard-and-export-scope.e2e-spec.ts
```

Các ca trên thực sự tạo XLSX, đọc qua `ExcelJS.stream.xlsx.WorkbookReader` của worker, chạy validate/commit trên Postgres và tải output XLSX của `WorkbookWriter` qua API rồi đọc lại để kiểm nội dung. Bao gồm:

- Import 1.000 dòng, 20 lỗi có chủ đích, commit 980 dòng và idempotence.
- ZIP với thứ tự entry giống Excel, shared strings, năm dạng số, giá trị cached của công thức và hàng trống.
- Header hiện tại/cũ, giới hạn hàng/file/giải nén, ZIP bomb và central-directory chồng lấn bị chặn.
- Template entry/player, export entry, lịch, kết quả, đăng ký/câu hỏi, phân quyền và cột trọng tài bật/tắt.
- Player-only import có dữ liệu mã hóa, matching/commit guards và minimize dữ liệu nhạy cảm.

Đây là byte XLSX đọc/ghi thật bằng thư viện và app, không phải test chỉ mock unzipper. Fixture “Excel save” được tạo có cấu trúc như Excel; không có Microsoft Excel desktop thật trong lượt này.

## Hai lỗi setup đã sửa trong runner local

1. Root `packages/ranking-engine/dist` còn từ 08:30 trước merge, thiếu export ELO; worker typecheck đầu trả TS2724/TS2305. Rebuild ranking-engine từ source hiện tại rồi worker typecheck/build đạt. Không phải lỗi override.
2. Prefix cô lập đầu tiên `kamito-tt:dependency-261209-test` không đúng segment `APP_ENV=test`; API boot từ chối trước khi test hành vi chạy. Sửa runner sang `kamito-tt:test:dependency-261209`, tạo DB mới rồi chạy lại đủ 8 spec xanh. Không sửa validation sản phẩm.

Raw cũ giữ ở `00-worker-typecheck-stale-dist.log`, `00-api-invalid-prefix.log`; kết quả tốt ở `05-api-typecheck.log`, `06-worker-typecheck.log`, `07-api-build.log`, `08-worker-build.log`, `09-worker-import-tests.log`, `10-api-import-export-tests.log`. Lệnh/script tái lập `run.mjs`; metadata hai lượt ở `runs-build-and-worker-pass.json`, `summary.json`.

## Dọn dẹp và giới hạn

DB chuyên dụng đã xóa trong finally sau kết quả; chỉ 115 Redis key thuộc prefix chuyên dụng bị xóa. Không đổi DB cũ, source hoặc lockfile. Có warning deprecation `pg` về query chồng lấn trong một số test; không có test failure và không liên quan unzipper.

Không chạy toàn bộ regression vì phạm vi chỉ dependency XLSX; audit high/critical do lead chạy riêng. Kết quả này đủ cho kiểm tương thích stream giữa unzipper 0.10 và 0.12 trên các luồng import/export đang dùng trong repo.
