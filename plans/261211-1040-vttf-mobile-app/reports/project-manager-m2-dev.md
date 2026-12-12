# M2 mobile dev — đồng bộ toàn bộ kế hoạch

Ngày 11/12/2026. Nền `main aef8bb69`, nhánh hiện tại `feat/mobile-dev-continuation`, worktree `F:/wtt/.worktrees/mobile-dev`. User đã đồng ý thứ tự sửa lỗi → hoàn thiện M2 → kiểm thử → nghiệm thu thiết bị; phiên này hoàn tất phần có thể code/kiểm trên dev.

## Trạng thái sau đối chiếu

| Phạm vi | Đã có bằng chứng | Còn mở |
|---|---|---|
| M1 người xem | **7/7 code/local**, tức **7/10 tiêu chí** đã ghi trong plan; giữ báo cáo gốc và hồi quy public giải/chi tiết/lịch qua backend thật ở M2 | Native/deep link, accessibility/bàn phím/phông lớn, staging/mạng thiết bị: **0/3** |
| M2 trọng tài dev | **7/7 triển khai**, **6/7 kiểm chứng/đóng gói**; auth/API/UI/queue/build/test, review độc lập và commit source `06f19e1` đạt | Remote CI sau push; external native/staging/store **0/2** |
| M3 VĐV/hội viên/QR/push | Chưa triển khai trong app | Staff auth M2 không thay cho tài khoản VĐV/hội viên |
| M4 bản cài/phát hành | Có export bundle Web/iOS/Android cho dev | Identifier chính thức, EAS/store/chứng chỉ, APK/IPA ký, TestFlight/internal track, nghiệm thu bản cài |

Kế hoạch toàn app giữ **`in-progress`**. Checklist hiện hành có **20/26 ô đã đóng** (M1 7/10 + M2 13/16); tỷ lệ này không bao gồm checklist chi tiết M3/M4 và không phải phần trăm hoàn thành app hoặc độ sẵn sàng phát hành. M2 tách rõ code SecureStore/native provider đã viết khỏi nghiệm thu SecureStore/lifecycle trên máy thật.

## Ánh xạ công việc đã xong

| Công việc | Chứng cứ | Đồng bộ vào |
|---|---|---|
| Bearer có chữ ký, đổi mật khẩu bắt buộc, đăng xuất, hạn phiên, role/permission | Mobile auth source + 11 auth integration/11 transport unit trong [API report](tester-api-m2-dev.md) | M2 implementation 1, verification API |
| List/detail/live/start/POINT/save/finish/unfinish/confirm theo phân công | Mobile controllers dùng lại write services, transaction guards; 9 mobile umpire integration | M2 implementation 2 |
| Staff gateway allowlist, giới hạn body, Content-Type, no Cookie/secret | 130 gateway unit; [tester/debugger](tester-debugger-m2-dev.md) | M2 implementation 3 |
| Native/web token storage, session generation, pending-password gate | 21 session lifecycle tests, UI gate, mandatory rotation thật | M2 implementation 4 |
| Assigned list, GAME/POINT, bản sửa/xung đột/review kết quả Việt/Anh | [UI implementation](ui-implementation-game-result-m2.md), simulated 16 + real backend 16 steps | M2 implementation 5 |
| Queue bền vững, idempotency/lost ACK/restart/background/account switch, giữ thao tác cần đối soát | Behavioral queue suites + browser fixture; actual offline queued point reaches backend once | M2 implementation 6 |
| Build/export/dependencies/audit/source checks | Lead kiểm API/client/mobile lint/typecheck/build, export all và dependencies/audit/invisible | M2 implementation 7, verification 3 |
| Review độc lập, mode đổi không xóa bản GAME đang sửa | [Verdict 9,5/10](code-reviewer-m2-dev.md), 0 Critical/Important; regression thứ 16 | M2 verification code review |

Đã rà tất cả phase file của app (hiện có `phase-m2-dev-umpire.md`) và checklist M1 nằm trong `plan.md`, không chỉ cập nhật phase M2. Các ô M1 cũ khớp code/báo cáo; giữ ba ô nghiệm thu ngoài local mở. Cập nhật branch/title/progress của plan app, dòng app trong plan VTTF và đoạn Mobile trong `decisions.md`; không thay tiến độ 26 phase web hoặc các quyết định nghiệp vụ khác.

## Kiểm chứng cuối và cách tính

| Phép kiểm | Kết quả | Giới hạn |
|---|---|---|
| Mobile unit | **86/86**, 9 file | Local, chưa installed native |
| Client unit/integration | **629/629**, 91 file | Local; `test-results/mobile-m2/client-test.log` |
| Gateway | **130/130**, 5 file | Tập con của 629 client, không cộng lần hai |
| API/auth/scoring/privacy/web regression | **98/98**, 16 file | PostgreSQL/Redis local test riêng; [API report](tester-api-m2-dev.md) |
| Browser API thật | **1/1**, **16 bước UI**, 25,41 giây | Expo Chromium → Next gateway → Nest → DB/Redis, kèm DB outcome; không mock |
| Browser API mô phỏng | **16/16**, 83 request/14 simulated writes, 0 page/fixture error | Receipt `test-results/mobile-m2/umpire-smoke.json`, 17:42 Bangkok; kiểm lost ACK/reload/blur/account/conflict/mode change |
| API/client/mobile lint, typecheck/build | PASS | Lead xác nhận bản cuối; không phải remote CI |
| Export Web/iOS/Android, Expo dependency check | PASS | Bundle JS/Hermes, chưa APK/IPA ký |
| Audit/invisible | 0 high/critical; 4 moderate/1 low; invisible PASS | Không có ngoại lệ hạ ngưỡng được thêm |

Real API và real browser tổng **99 test/17 file**; 16 bước browser và gateway subset không được cộng lại thành số test mới. M1 gốc có 12 bước riêng; đợt này hồi quy public mới chỉ giải/chi tiết/lịch không đăng nhập và không gọi staff, không tuyên bố chạy lại toàn bộ M1.

Code được commit local tại `06f19e1`, chưa merge/push hoặc remote CI. CI 6/6 từng ghi ở nền main chỉ là bằng chứng của baseline web. Tài liệu/kế hoạch/reports được đóng gói ở commit docs sau source; [Git report](git-manager-m2-dev.md) ghi phạm vi và kiểm trước commit. Người dùng đã cho phép thực hiện theo thứ tự đã thống nhất.

## Nghiệm thu và bước tiếp theo

1. Giữ remote CI mở cho đến khi source được push và pipeline thực sự chạy; code và tài liệu đã qua review/đóng gói local.
2. Kiểm bản cài Android rồi iPhone/iPad: SecureStore, safe area, bàn phím, screen reader/font scaling, deep link, tắt/mở app và mạng thiết bị khi đang giữ điểm.
3. Đưa API/gateway lên HTTPS dev/staging, thử kết nối từ điện thoại và phân công trọng tài thật; không dùng kết quả local thay bước này.
4. Sau khi M2 ổn định trên thiết bị, triển khai M3 theo công tắc/quy trình tài khoản Liên đoàn; hoàn tất M4 với danh tính app, tài khoản/chứng chỉ của owner.

Không có câu hỏi nghiệp vụ/backend đang chặn hoàn tất code M2 dev. Các cổng còn mở cần môi trường/thiết bị và thông tin phát hành thực tế, được giữ trong checklist thay vì đánh dấu hoàn thành từ web preview.
