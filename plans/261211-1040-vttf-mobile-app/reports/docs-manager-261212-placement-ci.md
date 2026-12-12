---
date: 2026-12-12
role: docs-manager
scope: mobile-ci-placement-status-and-test-scheduling
status: docs-updated-engine-verified-root-open
branch: feat/mobile-dev-continuation
baseline: 3bfffdf1f1b87d7a168555c98383189da33f14fd
---

# Đồng bộ tài liệu — CI placement của mobile

Đã đọc diff ba file triển khai, [kế hoạch](../phase-m2-ci-placement-stability.md), [chẩn đoán](debugger-261212-placement-ci.md) và [review độc lập](code-reviewer-261212-placement-ci.md). Không chạy test, build, truy vấn DB hoặc đọc secret. Tester xác nhận source mới đạt **632/632 engine test/49 file**, không skip/retry; Vitest 25,13 giây, Turbo 30,641 giây. Toàn root còn đang chạy, chưa đóng gate đó.

## Nội dung cập nhật

- `docs/mobile-app.md`: sửa trạng thái dependency thành đã commit/push `3bfffdf1`; thay lượt CI cũ bằng [48922324643](https://github.com/nhonhoatran/wtt/actions/runs/48922324643) kết thúc 6/7. Ghi đúng hai lỗi thời gian engine, các job mobile-browser/Docker/secret-scan/client E2E/admin desktop/mobile đều đạt.
- `docs/deployment-e2e-testing.md`: thêm đoạn hướng dẫn lịch root engine trước, package khác sau, Node script tests cuối; `fileParallelism: false` chỉ engine, giữ dependency build và fail-fast.
- `docs/journals/261212-mobile-ci-placement-stability.md`: ghi chẩn đoán, quyết định ba file, tradeoff thời gian từ baseline trước sửa và gate kiểm chứng còn mở.

Giữ đủ 143 hình dạng × 40 seed = 5720 draw, cùng forced sets, budget 200/1000 ms và timeout. Số test tăng do chia case, không phải tăng coverage thuật toán. Baseline 23,89/11,52 giây được ghi rõ là source trước sửa, không thay receipt mới.

## Ranh giới và bước tiếp theo

Nhật ký thuộc `docs/journals/`; báo cáo thuộc `reports/` của plan theo `ck-journal` và `ck-project-organization` (advisory). Không di chuyển file. Không đổi README, source, phase/app plan, commit hoặc push. Các trạng thái kế hoạch do PM đồng bộ riêng.

Cần chèn số liệu tester cuối khi receipt có sẵn; giữ remote CI mở đến 7/7 trên đúng SHA mới. Nghiệm thu Android/iPhone/iPad, SecureStore/lifecycle/accessibility, HTTPS staging, signed distribution và M3/M4 đều mở. Không có câu hỏi nghiệp vụ mới trong phạm vi tài liệu này.
