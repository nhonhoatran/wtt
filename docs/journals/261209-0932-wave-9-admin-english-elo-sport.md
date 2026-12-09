# Wave 9: admin tiếng Anh, ELO và trường môn thi đấu (2026-12-09)

**Trạng thái:** ba phase xong trên `v9/int` (= `main` `1fb0ede` + 09c + 09b + 09a), review xong, gate chờ. Chưa gộp `main`, chưa push.

## Đã làm
- **09a:** công tắc `admin.englishEnabled` (tắt mặc định). Khi bật, menu tài khoản có mục chọn ngôn ngữ, và khung admin, đăng nhập, Tổng quan, danh sách giải có chữ EN. Review 8/10, đã sửa ba mục.
- **09b:** `RankingList.method` (`PLACEMENT` | `ELO`), engine ELO thuần, worker dựng bản nháp từ trận đơn, API và client hiển thị ELO. Review 7.5, sau hai vòng sửa đạt 9.2 READY.
- **09c:** `Event.sport` (hiện chỉ `TABLE_TENNIS`) và 16 nhãn "ván/bàn" đi qua token. Review 9/10; chữ bóng bàn giữ nguyên từng byte.
- Hai migration chỉ thêm (`20261209130000`, `20261209130100`). Rollback đã diễn tập trên DB `_test`.

## Điều đi tốt
- Quyết định E1–E11 (09b) và D1–D8 (09c) chốt theo đề xuất trước khi cook, nên không có vòng hỏi lại giữa chừng.
- Mọi thay đổi hành vi đều sau công tắc mặc định tắt, hoặc mặc định bằng hành vi cũ. Deploy không đổi số liệu hay chữ nào đang hiện.
- Review 09b bắt được ba lỗi có hệ quả trước merge: so kỳ trước lẫn phương pháp (H2), worker PLACEMENT đọc kỳ ELO (M1), bảng admin hiển thị ELO bằng nhãn PLACEMENT (H1). Đã sửa, có e2e cho chuỗi ELO → PLACEMENT → ELO.
- Migration 09c được tập dượt đủ ba bước (áp, lùi, áp lại), không drift.

## Điều đi chưa tốt
- **Browser spec viết khi chưa chạy.** 09a và 09b đều phải sửa lại sau khi chạy: lỗi mock (mock thiếu field, mock locale chưa đủ) và assertion viewport (chữ EN dài, phụ thuộc thứ tự phần tử). Dấu vết: `dea7cbe`, `81bfee9a`, `d8bbede6`, `b4adafe8`. Bài học: chạy spec ngay sau khi viết, không để sang vòng sau.
- **Danh sách file trong plan thiếu.** 09b đụng thêm ít nhất bốn file không có trong "Related Code Files" (ví dụ `public-home-rankings.ts`, `player-hero.tsx`). Lần sau nên grep các điểm gọi trước khi cook, rồi cập nhật danh sách trong plan.
- **Lệch so với plan ở 09a:** `applyAdminEnglishFlag` được gọi trong `loadCurrentUser`, không phải trong `AuthGate` như plan. Ghi trong báo cáo developer, không ảnh hưởng hành vi.
- **Phạm vi dịch 09a nhỏ (~12%).** Đã nêu trong plan; trộn ngôn ngữ ở màn chưa dịch là đánh đổi có chủ đích (DP8, DP9).

## Còn mở
- Gate đầy đủ (lint, typecheck, toàn bộ test, admin browser, Playwright client) chạy bởi lead. Chưa có kết quả khi viết nhật ký này.
- Review 09a chưa có vòng sau sửa. Cần kiểm sider 1440 px với nhãn EN dài (L2).
- 09b: N1–N4 (chữ polish, chú thích test) và L1/L2 đã chấp nhận.
- Owner: mục 5–10 trong [plan.md](../../plans/261204-1108-vttf-boss-feedback-priorities/plan.md#việc-owner-còn-mở-cập-nhật-2026-12-09). Đặc biệt K = 32, 1500 và luật RETIRED/DISQUALIFIED phải được BTC xác nhận trước khi công bố kỳ ELO đầu tiên.
