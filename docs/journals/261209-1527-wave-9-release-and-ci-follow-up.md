---
date: 2026-12-09
scope: wave-9-release-local-preflight-ci-follow-up
status: release-merged-ci-follow-up-awaiting-final-run
---

# Wave 9 lên main và xử lý cổng phát hành

## Bối cảnh

User yêu cầu cook các việc ưu tiên sau kiểm tiến độ. Wave 9 đã có code/gate trên worktree nhưng `main` và nhiều tài liệu còn ghi “đang code”; theme 05b chưa chọn. Phiên này đối chiếu Git, kiểm lại bằng chứng và tách rõ code đã gộp với nghiệm thu môi trường thật.

## Đã làm và kết quả

- Review độc lập candidate `e8a2b435` đạt 9,5/10. Tester phát hiện log cuối cho ELO 10/10 không còn được giữ đúng như báo cáo cũ; chạy lại production đúng candidate đạt 10/10, không retry. Merge/push `main` `9193c5aa` giữ tree khớp candidate.
- Preflight dùng hai DB test mới; 47 migration, drift trên hai nhóm có dữ liệu và backup/restore drill đạt. Drift cố tình tạo được phát hiện; dry-run không ghi DB. Dữ liệu snapshot/media/tài khoản trong fixture rỗng, nên không mở rộng kết luận restore vượt phạm vi đã thử.
- GitHub CI thật bắt dependency unzipper có advisory high và lỗi layout 360px ở Linux. Override chỉ nhánh ExcelJS lên unzipper 0.12.4; audit giữ ngưỡng, 0 high/critical. Typecheck/build API+worker và các test import/export liên quan đạt.
- Lỗi trọng tài là khác biệt metric font, không phải assertion quá chặt: DejaVu Sans làm hai nút xuống hai hàng, ăn vào cột điểm. Bản sửa để nhãn xuống dòng trong hai nút cùng hàng; thêm hồi quy font rộng, giữ kiểm cột, scroll, 48px và không cắt chữ. Hai suite focused 10/10 đạt. Selector câu hỏi đăng ký chuyển từ mọi popup còn hiển thị sang popup do chính combobox chỉ ra.
- Actionlint có ShellCheck đã chạy thật và đạt sau sửa các guard kiểm âm và biến vòng lặp không dùng. Các lượt CI cũ vẫn là bằng chứng đỏ; commit sửa cuối cần run mới.
- User chọn theme A “Quốc gia”; kế hoạch đã review, triển khai ở worktree riêng. Chưa có kết luận QA/merge theme trong nhật ký này.

## Bài học và quyết định

Giữ raw log theo commit và scope; không cộng full run có lỗi với rerun thành một full run xanh. Một breakpoint kiểm đúng trên Windows chưa đủ để khẳng định Linux: font fallback cũng là đầu vào của layout. Vá dependency qua override có phạm vi giúp giữ API ExcelJS hiện có và kiểm được thay đổi phụ thuộc.

## Việc tiếp

Theo dõi GitHub CI trên commit sửa cuối; QA theme A riêng và giữ CLASSIC mặc định. Staging cần target/quyền truy cập thật, SMTP domain, backup off-site/RPO và nghiệm thu thiết bị. Nguồn: [review](../../plans/261204-1108-vttf-boss-feedback-priorities/reports/code-reviewer-261209-priority-release.md), [preflight](../../plans/261204-1108-vttf-boss-feedback-priorities/reports/tester-261209-release-preflight.md), [desktop](../../plans/261204-1108-vttf-boss-feedback-priorities/reports/debugger-261209-ci-desktop.md).
