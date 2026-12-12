---
date: 2026-12-12
role: project-manager
scope: full-mobile-plan-sync-placement-ci
status: local-engine-pass-full-root-and-new-sha-ci-open
branch: feat/mobile-dev-continuation
baseline: 3bfffdf1f1b87d7a168555c98383189da33f14fd
latest_remote_ci: 48922324643
---

# App VTTF — đồng bộ toàn kế hoạch và sửa CI placement

Đã rà `plan.md` và **cả hai file phase** của kế hoạch app; giữ `in-progress`. Checklist nghiệm thu M1/M2 vẫn **20/26**: M1 **7/10**, M2 **13/16**. Checklist workflow sửa CI riêng **4/8**; không cộng workflow vào nghiệm thu app hoặc suy ra phần trăm M3/M4. Không đổi tiêu chí native/staging/bản cài.

## Bằng chứng mới và ánh xạ

| Công việc | Bằng chứng | Đồng bộ |
|---|---|---|
| Sửa timeout/cache và allowlist đăng nhập mobile | Đã push `aefe9523`, giữ local contract 2/2, API 30/30 và browser thật 1/1 làm lịch sử | Bỏ ghi chú các sửa này chưa commit/push trong trạng thái hiện hành |
| Bản vá dependency `exceljs>unzipper` 0.12.5 | Đã commit/push **`3bfffdf1`**, không còn chỉ là diff local | Sửa trạng thái plan và phase M2; báo cáo snapshot trước giữ nguyên |
| CI source mobile hiện hành | [48922324643](https://github.com/nhonhoatran/wtt/actions/runs/48922324643), đúng `3bfffdf1`, completed/failure; **6/7 job đạt** | Giữ remote CI M2 mở; lượt `48919519835` đã cancelled, không còn desktop đang chạy |
| Chẩn đoán và kế hoạch sửa lịch chạy | [Debugger](debugger-261212-placement-ci.md), review trước code; engine không đổi so với main | Đóng bước chẩn đoán trong phase sửa CI |
| Triển khai ba file và bảo toàn miền test | [Review độc lập](code-reviewer-261212-placement-ci.md): 143 shape duy nhất × 40 seed = 5720 draw; forced sets, RNG, ngân sách, fail-fast giữ nguyên | Đóng bước triển khai và review **9,5/10, 0 Critical/Important** |
| Engine mới qua entrypoint root đầu tiên | Đọc log `test-results/placement-ci-261212/engine-first.log`: **632/632, 49 file**, không skip/retry, Vitest 25,13 s, Turbo 30,64 s | Ghi kết quả từng phần; chưa đóng bước tester có lint/typecheck/receipt cuối hoặc bước toàn root |
| Finalize và remote SHA sửa mới | Tester toàn root đang chuẩn bị môi trường riêng; docs/Git/journal và CI SHA mới chưa đủ bằng chứng cuối | Giữ mở tới receipt tương ứng |

Số test tăng từ 490 lên 632 vì thay một test sweep tổng bằng 143 test theo shape (**+142**); không phải thêm 142 hình dạng hoặc tăng công sức nghiệm thu sản phẩm. Ngưỡng 200/1000 ms và timeout mặc định 5000 ms không đổi.

## Quét toàn bộ kế hoạch

| Nguồn | Đã đóng / tổng | Còn mở |
|---|---:|---|
| `plan.md`, M1 | **7/10** | Thiết bị/deep link, screen reader/phông lớn/bàn phím native, staging/mạng thật |
| `phase-m2-dev-umpire.md` | **13/16** | CI source mobile 7/7; installed native; HTTPS/danh tính/chứng chỉ/bản cài |
| `phase-m2-ci-placement-stability.md`, workflow riêng | **4/8** | Tester cuối, toàn root, finalize, CI SHA mới |
| M3/M4 | Chưa có checklist chi tiết/triển khai | VĐV/hội viên/QR/thông báo và bản cài/phát hành |

Không có completed task chưa ánh xạ được trong phạm vi hiện có. Giữ nguyên phần triển khai/kiểm chứng lịch sử đã đạt của M1/M2 và nội dung thay đổi phase M2 có sẵn; chỉ thay mô tả CI lỗi thời bằng bằng chứng mới. Không dùng CI web xanh thay CI source app, hoặc Chromium thay thiết bị native.

## Việc tiếp theo

Hoàn tất tester trên test DB/Redis đã xác minh; cập nhật receipt và checklist tương ứng; đóng gói đúng nhánh feature, rồi xác nhận **7/7 CI trên đúng SHA sửa**. Chưa merge main, deploy hoặc phát hành store. Báo cáo tiến độ toàn dự án tại [checkout chính](../../../../../plans/reports/pm-261212-cook-continuation.md).

Phiên PM đọc plan/report/log/Git và API trạng thái CI; không chạy lại test/build, ghi DB, sửa source hoặc thực hiện Git mutation.
