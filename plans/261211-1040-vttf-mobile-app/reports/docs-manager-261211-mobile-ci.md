---
date: 2026-12-11
role: docs-manager
scope: mobile-ci-guide-status-and-journal
status: documentation-updated-remote-fix-pending
branch: feat/mobile-dev-continuation
source_commit: 63291803
---

# Mobile CI — đồng bộ tài liệu

## Kết quả

Cập nhật README, roadmap, changelog và `docs/mobile-app.md` cho nhánh mobile đã push/draft PR #1, runner backend thật được track và gate export mới. Thêm journal `docs/journals/261211-mobile-ci-and-acceptance.md` theo cấu trúc hiện hành. Không sửa source, phase checkbox hoặc báo cáo lịch sử; không commit/push.

## Phạm vi

- Hướng dẫn target local `_test`, xác nhận `MIGRATE_CONFIRM_TARGET`, APP_ENV/namespace test, migrate/seed/build package và Playwright trước chạy. Có lệnh `pnpm test:mobile-browser` và cách nạp env test riêng, không sửa `.env` chung hoặc dump credentials.
- Giải thích quyền sở hữu cổng/tiến trình, timeout/cleanup, env Metro tối thiểu và đường dẫn receipt/probe.
- Phân biệt generic CI unit/export với job real-browser, fixture mô phỏng và nghiệm thu native. Origin CI HTTPS là placeholder; checker quét theo giá trị server env, không thay secret-scan lịch sử.
- README web dùng bằng chứng `aef8bb69` CI 6/6 và admin local 431/431. Các snapshot cũ vẫn giữ lịch sử.
- CI app đầu `48808890114` được ghi rõ gặp lỗi probe Linux đang điều tra; không dùng local pass để đóng remote. Bản cài ký, native/staging và M3/M4 vẫn mở.

## Kiểm tra và tiếp theo

Đã đối chiếu script/workflow cùng báo cáo tester/review/Git hiện tại; kiểm link local và ký tự ẩn trong sáu file tài liệu thay đổi. Không chạy test sản phẩm cho thay đổi văn bản. Sau bản sửa remote, chủ phiên cần cập nhật snapshot CI theo HEAD cuối trước đóng gói tài liệu.

Không có câu hỏi nghiệp vụ mới trong phạm vi tài liệu này.
