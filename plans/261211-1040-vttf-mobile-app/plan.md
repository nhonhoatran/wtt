---
title: VTTF — app iOS và Android, người xem và trọng tài trên dev
status: in-progress
progress: "M1 code/local 7/7, native/staging 0/3; M2 implementation 7/7, verification 6/7, external acceptance 0/2; M3/M4 pending"
priority: P1
effort: large
tags: [mobile, expo, umpire, offline]
created: 2026-12-11
branch: feat/mobile-dev-continuation
base: main aef8bb69
blockedBy: []
blocks: []
---

# App VTTF

Người dùng yêu cầu tiếp tục các yêu cầu đầu tiên của app theo `sep-thuan.txt` sau phần web. File chốt làm app riêng tên VTTF, Việt/Anh, ưu tiên giải Quốc gia, xem công khai không bắt đăng nhập, phát triển cuốn chiếu để demo. M1 người xem đã có code/local; ngày 11/12 người dùng đồng ý tiếp tục M2 trọng tài trên dev theo [kế hoạch chi tiết](phase-m2-dev-umpire.md). Code hiện tại ở `F:/wtt/.worktrees/mobile-dev`, kế thừa M1 từ worktree gốc `C:/Users/Midomax/.codex/worktrees/94ad/wtt`; giữ [báo cáo M1 gốc](reports/implementation-and-validation.md) làm bằng chứng lịch sử.

API web nền đã trên `main`; [CI nền `aef8bb69`](https://github.com/nhonhoatran/wtt/actions/runs/48509719239) đạt 6/6. Nhánh app đã push tại `aefe9523`, PR #1 còn ở dạng draft. Sau khi sửa hai lỗi CI đầu trên `63291803`, [CI `48919519835`](https://github.com/nhonhoatran/wtt/actions/runs/48919519835) xác nhận `mobile-browser`, Docker, secret-scan, client E2E và admin mobile đều đạt; `build-test` dừng ở high-severity audit của `unzipper` ≤0.12.4, còn desktop vẫn chạy tại lần kiểm mới nhất. Override/lock local đã chuyển lên bản vá 0.12.5; audit mức high và test đọc ExcelJS đạt, review độc lập duyệt. Diff dependency chưa commit/push nên CI trên bản sửa mới còn chờ. Staging/production và thiết bị thật vẫn chưa nghiệm thu.

## Các đợt

| Đợt | Phạm vi | Trạng thái |
|---|---|---|
| M1 | Nền Expo, cổng API chỉ đọc, Việt/Anh, giải/lịch/trận/live/nhánh/bảng/BXH/VĐV | Code/local 7/7; nghiệm thu 7/10, còn native/accessibility/staging. Nhánh đã push, chưa merge |
| M2 | [Trọng tài trên dev](phase-m2-dev-umpire.md): tài khoản được cấp, trận được phân, GAME/POINT, finish/confirm, xung đột và offline queue | Đã code, kiểm local và commit `06f19e1`; review độc lập 9,5/10. CI `aefe9523` đã xác nhận browser/mobile admin và các job khác đạt, nhưng `build-test` bị chặn bởi audit high của `unzipper` cũ; desktop còn chạy tại lần kiểm cuối. Override/lock 0.12.5 đạt local, chờ commit/push và CI mới. Nghiệm thu native/staging còn mở |
| M3 | Tài khoản VĐV/hội viên/QR khi mở chức năng; thông báo/deep link | Chưa triển khai; giữ công tắc và quy trình cấp tài khoản của Liên đoàn |
| M4 | Cài trên Android/iPhone/iPad, cấu hình danh tính app, package ký, TestFlight/internal track, phát hành | Chưa triển khai; cần môi trường HTTPS và tài khoản/chứng chỉ của chủ app |

## CI follow-up — 2026-12-12

- CI ban đầu `48808890114` trên `63291803` có 5/7 job đạt; `mobile-browser` lỗi vì job thiếu ba biến timeout/cache bắt buộc, còn `build-test` lỗi do audit quyền nhận nhầm route đăng nhập mobile là public ngoài danh sách cho phép. Các sửa lỗi đó đã được đẩy lên `aefe9523` trong PR nháp #1.
- Worktree đang có bản sửa: runner đặt giá trị test mặc định cho `API_FETCH_TIMEOUT_MS`, `PUBLIC_REVALIDATE_SECONDS`, `MATCHDAY_REVALIDATE_SECONDS` và vẫn giữ override; permission audit chỉ cho phép đúng route sign-in của mobile công khai.
- Kiểm chứng local cho bản sửa: contract **2/2**, permission/auth/umpire API **30/30**; báo cáo tester giữ bằng chứng browser/backend thật **1/1 với 16 bước**. Review độc lập không thấy blocker. Các thay đổi chưa commit/push; không đánh dấu CI remote hoàn tất cho tới khi có kết quả trên SHA mới.
- Lượt [CI `48919519835`](https://github.com/nhonhoatran/wtt/actions/runs/48919519835) trên `aefe9523` xác nhận `mobile-browser`, Docker, secret-scan, client E2E và admin full-flow mobile đã đạt. `build-test` thất bại ở high audit: `GHSA-2756-j7rr-9464` đi theo `unzipper` ≤0.12.4; `admin-full-flow (desktop)` vẫn chạy ở lần poll mới nhất.
- Worktree đã có override scoped `exceljs>unzipper` và lockfile đổi sang `0.12.5`. Local `pnpm audit --audit-level high` đạt, còn 1 low/4 moderate; worker ExcelJS reader tests **4/4** đạt; review độc lập duyệt. Hai file dependency vẫn chưa commit/push, nên lượt CI trên bản vá này chưa chạy.
- Giữ checklist app ở **20/26** (M1 7/10, M2 13/16), M3/M4 chưa triển khai; native/staging/bản cài ký vẫn là nghiệm thu riêng. Bước kế tiếp là commit/push phần sửa và kiểm CI Linux mới.

Chi tiết đồng bộ: [báo cáo tiến độ 12/12](reports/project-manager-261212-mobile-ci.md), [debug CI](reports/debugger-261211-mobile-ci-follow-up.md), [tester](reports/tester-261211-mobile-ci.md), [review](reports/code-reviewer-261211-mobile-ci.md).

## M1 — tiêu chí

- [x] Workspace `apps/mobile`, package ghim phiên bản, Metro hỗ trợ pnpm, Expo Doctor 20/20.
- [x] Tên/icon VTTF, Việt/Anh lưu trên thiết bị; không bắt đăng nhập.
- [x] Giải/tìm kiếm/phân trang; tổng quan, phiên/bàn, trận và chi tiết.
- [x] Nhánh chính/vòng loại/hạng ba, bảng/suất tốt nhất, BXH và hồ sơ/lịch sử VĐV.
- [x] Tỷ số live, retry/backoff, hủy poll khi blur/background; thông báo khi không cập nhật được.
- [x] API mobile công khai chỉ đọc allowlist trên Next.js; không lộ khóa SSR/route ghi; test route, rate limit, null/503 và hồ sơ gộp. M2 dùng prefix staff xác thực riêng.
- [x] Kiểm preview Chromium: 12 bước tại điện thoại/tablet; dữ liệu thật local và live POINT giả lập riêng.
- [ ] Chạy thử native Android/iPhone/iPad và xác nhận deep link bằng app đã cài.
- [ ] Kiểm screen reader/phông lớn và bàn phím native.
- [ ] Đưa cổng mobile lên dev/staging, nghiệm thu kết nối từ điện thoại trong mạng thực tế.

## Giới hạn và quyết định

Dùng backend/schema hiện có, thêm adapter xác thực và API trọng tài mobile; không migration mới. M2 dùng lại `competition-engine`, quyền/luật/phiên và write service hiện có; không đưa secret vào biến `EXPO_PUBLIC_*` hoặc Redis/S3/Node runtime vào bundle. Không sao chép màn web bằng WebView. Bài CMS đầy đủ và livestream mở trình duyệt hệ thống trong đợt đầu.

M1 chỉ giữ dữ liệu đọc trong bộ nhớ và báo chưa cập nhật khi mạng lỗi; không hứa xem offline sau khi đóng app. M2 giữ POINT queue bền vững theo origin/tài khoản/trận, lưu trước khi gửi, giữ xung đột/đổi phân công để đối soát; GAME giữ bản đang sửa khi server đổi và không tự retry thao tác có kết quả chưa rõ. Token native dùng SecureStore; preview web giữ token trong bộ nhớ, đăng nhập lại sau reload. Poll public theo contract hiện tại (3 giây), không mở WebSocket mới. Chưa đóng cổng staging hay tạo tài khoản store.

## Kiểm chứng M2 local — 11/12/2026

Mobile **86/86 test**, client **629/629 (91 file)**; **130/130 gateway** là tập con của client, không cộng lần hai. API/auth/scoring/privacy **98/98 (16 file)** và browser backend thật **1/1 (16 bước UI)** được báo riêng. Browser mô phỏng **16/16**, 83 request/14 thao tác ghi giả lập, 0 page/fixture error. Browser backend thật dùng PostgreSQL/Redis test riêng, kiểm cả DB sau GAME/POINT và dọn fixture; public hồi quy mới chỉ giải/chi tiết/lịch, không phải chạy lại toàn bộ M1.

API/client/mobile lint/typecheck/build đạt; export Web/iOS/Android và kiểm dependency Expo đạt. `pnpm audit` không có high/critical, còn 4 moderate/1 low; kiểm ký tự ẩn đạt. Các kết quả này là local, không phải APK/IPA ký, nghiệm thu máy thật hoặc remote CI. [API/browser thật](reports/tester-api-m2-dev.md), [queue/gateway/browser mô phỏng](reports/tester-debugger-m2-dev.md), [review độc lập](reports/code-reviewer-m2-dev.md).

Hướng dẫn: [mobile-app.md](../../docs/mobile-app.md). Đồng bộ tiến độ: [PM M2](reports/project-manager-m2-dev.md). Kế hoạch toàn app giữ `in-progress`: M3 hội viên/QR/thông báo và M4 phát hành chưa triển khai.
