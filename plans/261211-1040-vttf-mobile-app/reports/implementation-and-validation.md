# M1 app VTTF — triển khai và kiểm chứng

Ngày 11/12/2026. Nhánh `feat/mobile-public-mvp`, worktree `C:/Users/Midomax/.codex/worktrees/94ad/wtt`, nền `main aef8bb69`. Chưa commit, merge hoặc push. Không sửa checkout `F:/wtt` và các thay đổi tài liệu có sẵn của người dùng.

## Kết quả

Đã tạo app Expo/React Native cho người xem theo yêu cầu bắt đầu app trong `sep-thuan.txt`: tên/icon VTTF, Việt/Anh lưu trên máy, giải/lịch/trận, tỷ số live, nhánh/bảng, BXH, hồ sơ/lịch sử VĐV và tóm tắt tin. Bài đầy đủ/livestream mở trình duyệt hệ thống. Có retry, phân trang, thông báo dữ liệu chưa cập nhật, hủy request và poll khi blur/background.

Website có cổng GET allowlist `/api/mobile/v1/[...parts]`, dùng reader/cache/serializer công khai hiện có. Khóa SSR không đi vào mobile bundle. Không mở route admin/tài khoản/ghi điểm, không migration. Query được kiểm đường dẫn, số trang, trạng thái, ngày thật, chiều dài và tham số trùng; xử lý redirect hồ sơ gộp có giới hạn/vòng lặp. Null trả 404/no-store; upstream lỗi trả 503 không lộ exception; 429 có Retry-After. Dữ liệu site chỉ lấy tên/logo/tagline.

## Kiểm chứng

| Kiểm tra | Kết quả |
|---|---|
| `pnpm --filter @kamito/mobile lint` | PASS |
| `pnpm --filter @kamito/mobile typecheck` | PASS |
| Unit app | 8/8 PASS |
| Cổng mobile: route và HTTP handler | 23/23 PASS |
| Toàn bộ unit/integration client | 522/522 PASS, 88 file, 0 skip sau nạp Redis local |
| `pnpm --filter @kamito/client lint/typecheck/build` | PASS |
| Build các package phụ thuộc | 5/5 PASS; chỉ generate Prisma/build, không migrate |
| Expo export Web/iOS/Android | PASS; Hermes khoảng 2,6 MB mỗi nền native, chưa có package ký |
| `expo install --check` | Dependencies up to date |
| `pnpm peers check` | Không lỗi peer dependency |
| Expo Doctor | 20/20 PASS |
| `pnpm audit --audit-level high` | 0 high/critical; còn 4 moderate, 1 low như nền trước |
| Smoke preview Chromium | 12 bước PASS, 0 page error, ở 390×844 và 820×1180 |

Lượt đầu client thiếu REDIS_URL tại worktree mới đã lỗi 4 suite; sau nạp đúng biến từ cấu hình local (không in secret), chạy lại toàn bộ đạt 522/522. Giữ phân biệt đây là lỗi chuẩn bị môi trường, không sửa test để bỏ Redis.

Smoke dùng API local thật chỉ đọc, không seed hoặc ghi DB: Việt/Anh và giữ lựa chọn sau reload; giải → chi tiết; kết quả → điểm từng ván; lịch theo phiên/bàn; nhánh; vòng bảng; BXH; VĐV → lịch sử; tablet không tràn; lỗi mạng → retry. Ca POINT chặn response riêng trong browser để xác minh điểm đổi qua các lần poll và không gọi thêm sau rời màn; không ghi tỷ số thật. Receipt cuối `test-results/mobile-mvp/browser-smoke.json` và ảnh `home-390.png`, `event-390.png`, `home-820.png` được giữ local (Git ignore).

Trong lượt smoke đã sửa lỗi màn tab cũ chặn touch/accessibility ở web và lỗi Expo Router Slot từ style array ở link. Link native hiện dùng Pressable với StyleSheet.flatten. Các module UI được tách để dưới 200 dòng/file.

## Giới hạn còn mở

- Chưa cài/chạy native trên Android, iPhone hoặc iPad; chưa nghiệm thu safe area, screen reader, phông lớn, deep link, mạng thật và pin/hiệu năng thiết bị.
- Chưa có APK/IPA ký, identifier chính thức, Expo/EAS project, tài khoản/chứng chỉ store, TestFlight hoặc internal track.
- Website/cổng mobile mới chỉ chạy local; staging/production và SMTP/backup/rollback của web còn mở. CI 6/6 được ghi nhận ở nền `aef8bb69`, không phải CI của source app chưa push.
- Không có đăng nhập, tài khoản/hội viên/thu phí, push notification hoặc chấm điểm native; M2–M4 nằm trong plan. Không lưu dữ liệu offline qua lần khởi động mới.
- Live limiter vẫn theo instance như website; cần kiểm khi triển khai nhiều instance.

Hướng dẫn chạy: [mobile-app.md](../../../docs/mobile-app.md). Không có bước deploy, gửi thư hay publish store trong phiên này.
