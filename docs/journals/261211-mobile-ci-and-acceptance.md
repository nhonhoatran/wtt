---
type: journal
date: 2026-12-11
plan: plans/261211-1040-vttf-mobile-app
tags: [mobile, ci, browser, export]
---

# Mobile — đưa bằng chứng dev vào CI

## Bối cảnh

M1/M2 đã có code và kiểm local, nhưng app chưa được kiểm trên CI của chính source mới. Root Turbo đã nhận workspace mobile; probe browser thật dùng config riêng nên không tự chạy trong gate thông thường. Export exit 0 cũng chưa chứng minh app có origin API hợp lệ.

## Việc đã làm

Đóng gói runner được track cho Expo preview → Next gateway → Nest → PostgreSQL/Redis. Runner xác nhận target `_test`, namespace và cổng trước spawn, giới hạn thời gian, dừng đúng process tree và lưu receipt. Metro dùng env tối thiểu, không nhận secret backend. Job `mobile-browser` riêng gọi probe thật; generic gate giữ unit/export ba nền, thêm HTTPS origin mẫu và kiểm các giá trị server không có trong bundle.

Local mới đạt 74 root script test với một skip POSIX-only trên Windows, 1/1 browser/backend thật có 16 bước, export ba nền/checker 79 file. Dữ liệu test trở về baseline, cổng được giải phóng, `.env` dùng chung không đổi. Nhánh đã push qua `63291803`, mở draft PR #1; CI đầu `48808890114` gặp lỗi probe Linux đang điều tra, chưa có remote gate xanh.

## Nhìn lại và quyết định

Tái dùng graph build và process helper đã có tránh tạo bộ kiểm trùng. Browser/backend thật kiểm được đường truyền và dữ liệu sau ghi điểm; fixture mô phỏng giữ vai trò kiểm lỗi hiếm. Cả hai vẫn khác nghiệm thu native. Quét export theo giá trị env bắt được rò cấu hình của lượt chạy, không thay secret-scan toàn lịch sử hoặc kiểm an toàn phát hành.

Lỗi remote đầu tiên cho thấy local pass không thay cổng Linux/Node 24. Giữ artifact thất bại và chẩn đoán theo môi trường, không hạ assertion hoặc dùng CI web nền để đóng app.

## Tiếp theo

Sửa nguyên nhân probe CI, review và kiểm lại source cuối; chỉ đóng checklist remote khi có kết luận cùng SHA. Android/iPhone/iPad thật, SecureStore/lifecycle/accessibility, HTTPS staging, bản cài ký và M3/M4 vẫn cần bằng chứng riêng.
