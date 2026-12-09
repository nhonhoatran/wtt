---
date: 2026-12-09
type: project-progress
scope: repository-and-local-worktrees
main: 1fb0edeaf45b050c32d15e4415be5456ecaa0e4c
integration: e8a2b435f13f2541dc0c500d0c64647d48012d48
---

# Tiến độ WTT / VTTF — 2026-12-09

## Tổng quan

Phần ưu tiên VTTF đã vào `main` đến phase 08. Wave 9 (admin tiếng Anh, ELO, trường môn thi đấu) đã code, review và có gate tích hợp xanh trên `v9/int`; chưa gộp `main`. Theme 05b mới có đề xuất A/B/C, chưa có code. Nghiệm thu staging/production và các điều kiện vận hành vẫn còn mở trong tài liệu; phiên kiểm tra này không xác nhận môi trường triển khai thực tế.

## Phát hiện

### Tiến độ kế hoạch VTTF

Đếm 26 phase có file riêng trong `261204-1108-vttf-boss-feedback-priorities`. Không tính lại phase 38 từ kế hoạch trước, nút kết thúc trận UF, hay app riêng mới ở mức outline. Đây là số phase, không phải phần trăm công sức hoặc mức sẵn sàng ra mắt.

| Trạng thái | Số phase | Phạm vi |
|---|---:|---|
| Đã gộp `main` | 22/26 | 00, 01a–01d, 02a–02e, 03a–03c, 04a/04b/04c-1/04c-2, 05a/05c, 06a, 07, 08 |
| Đã xong trên `v9/int`, gate xanh | 3/26 | 09a, 09b, 09c |
| Đề xuất thiết kế, chưa code | 1/26 | 05b: chờ chọn A/B/C |

Đã có trên `main`: thương hiệu VTTF; công tắc tài khoản công khai; bốc thăm/hạt giống/tách đơn vị; hồ sơ CCCD mã hóa; hội viên và QR phí; link livestream; lịch theo buổi và giờ dự kiến; chấm từng điểm, màn trọng tài và tỷ số live công khai; PWA; bốc thăm trực quan; BXH CLB; khóa điểm sau kết thúc, giữ điểm chưa gửi và giao diện trọng tài 360×640.

Các đợt W1–W8 của kế hoạch match-day trước đó đã có các đợt triển khai và gate local, bao gồm đăng ký/thanh toán, QR check-in, thể thức mở rộng, trọng tài và đồng đội. Một số dòng trạng thái cũ chưa theo kịp commit đã merge. Kế hoạch vẫn giữ mở việc phát hành và các follow-up.

### Wave 9 đã hoàn thành gì

| Phase | Kết quả | Giới hạn |
|---|---|---|
| 09a — Admin tiếng Anh | Có công tắc và chọn ngôn ngữ; dịch khung admin, đăng nhập, Tổng quan, danh sách giải | MVP khoảng 12% phạm vi chuỗi; nhiều màn nghiệp vụ vẫn tiếng Việt |
| 09b — ELO | Engine, worker, API, admin và site công khai; kỳ chốt đóng băng phương pháp | Cho trận đơn; BTC còn cần xác nhận tham số/quy tắc trước lần công bố đầu |
| 09c — Môn thi đấu | `Event.sport` và từ ngữ theo môn | Mới có `TABLE_TENNIS`; chưa hỗ trợ môn thứ hai |

Nguồn: [kế hoạch mới nhất trên v9/int](../../../wtt-wt/v9-int/plans/261204-1108-vttf-boss-feedback-priorities/plan.md).

### Bằng chứng kiểm thử

Theo [gate wave 9 ngày 09/12](../../../wtt-wt/v9-int/plans/261204-1108-vttf-boss-feedback-priorities/reports/tester-261209-v9-integration-gate.md):

- Migrate deploy: 47 migration; hai migration ELO và sport đã áp trên DB test. Từng lane có diễn tập rollback.
- Lint, typecheck, build force: đạt.
- Test: API 1.848 đạt + 2 bỏ qua; client 492; competition-engine 490; shared 438; worker 164; ranking-engine 89.
- Admin browser lượt đầy đủ: 427/428; lỗi spec đếm radio đã sửa, chạy lại nhóm `team-entries` 6/6.
- Client Playwright production lượt đầy đủ: 290 đạt, 36 bỏ qua, 2 lỗi và 4 chưa chạy thuộc spec ELO; sau sửa selector/cache, ELO chạy lại 10/10 desktop/mobile. Không diễn giải thành một lượt toàn bộ mới không lỗi.
- Full-flow desktop/mobile: đều đạt.

Phiên kiểm tra tiến độ này chỉ đọc Git, mã thay đổi và bằng chứng đã lưu; không chạy lại test/build hoặc thay đổi DB. Chưa xác minh GitHub CI trực tiếp.

### Git và độ cập nhật tài liệu

| Nguồn | Trạng thái khi kiểm tra |
|---|---|
| Local `main` | `1fb0edea`, trước khi tạo báo cáo không có thay đổi chưa commit |
| Remote `main` | `b9aecec5`, xác nhận bằng `git ls-remote`; phase 08 đã merge và push |
| Local `main` so remote | Ahead 1 commit tài liệu chuẩn bị wave 9/theme |
| `v9/int` | `e8a2b435`, không có thay đổi chưa commit; hơn `main` 49 commit, 158 file thay đổi |
| Ba worktree 09a/09b/09c | Không có thay đổi chưa commit; đã gộp vào `v9/int` |

Kế hoạch trên `main` còn ghi wave 9 đang code; bản trên `v9/int` và gate mới hơn xác nhận đã xong. Ngay cả bản kế hoạch mới cũng còn dòng phase 08 chờ merge và header từng phase 09 ghi gate chờ; các dòng này lỗi thời so với Git và gate. README/roadmap có snapshot cũ. Vì vậy không dùng tổng checkbox nhiều kế hoạch làm tỷ lệ hoàn thành toàn dự án, không tự đánh dấu các tiêu chí nghiệm thu còn thiếu bằng chứng.

## Đề xuất thứ tự tiếp theo

1. Hoàn tất bước duyệt phát hành wave 9, gộp `v9/int` vào `main` và push theo quy trình hiện có. Không thực hiện merge/push trong phiên kiểm tra tiến độ.
2. Chọn theme 05b trong [bản xem A/B/C](../261204-1108-vttf-boss-feedback-priorities/visuals/05b-theme-options.html); phương án A “Quốc gia” là đề xuất trong phase.
3. Trước mục tiêu giải Quốc gia đầu năm 2027: xác minh staging, chạy luồng nghiệm thu, migration/drift, backup/restore, SMTP/domain thư và cấu hình production. Các cổng hiện vẫn được tài liệu giữ mở.
4. Kiểm PWA trên Android/iPhone thật, thử QR chuyển khoản và bấm điểm trên thiết bị thực; xác nhận quy chế điểm trước công bố. Chốt cấu hình khóa CCCD, hội viên và dữ liệu đơn vị trước bật các tính năng liên quan.
5. Đồng bộ các dòng trạng thái cũ theo bằng chứng hiện tại trong lượt cập nhật tài liệu tiếp theo.

Nguồn vận hành: [deployment guide](../../docs/deployment-guide.md), [việc owner của kế hoạch match-day](../261130-0948-match-day-hardening-and-feature-program/plan.md#owner-actions-the-plan-is-not-done-until-w3w8-ship).

## Quyết định còn mở

- Theme 05b: A/B/C.
- ELO: thử trên bản nháp dữ liệu thật; BTC xác nhận K=32, khởi đầu 1500, RETIRED/DISQUALIFIED trước công bố.
- Admin EN: nhóm người dùng và các màn cần dịch tiếp.
- Môn thể thao thứ hai và thuật ngữ; app Expo/React Native vẫn là đề xuất chờ duyệt.
- Quy tắc dọn đăng ký có lệ phí còn chờ sau giải; bản bốc thăm công khai cho khán giả để sau.
- Staging/production, CSP enforce, backup ngoài máy chủ/RPO, SMTP và nghiệm thu vận hành chưa được xác nhận đóng trong bằng chứng đọc được.
