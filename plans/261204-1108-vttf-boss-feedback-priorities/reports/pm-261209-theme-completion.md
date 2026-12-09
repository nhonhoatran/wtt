---
date: 2026-12-09
role: project-manager
scope: full-plan-sweep-and-theme-release
status: final-runtime-qa-passed-awaiting-git
---

# Đồng bộ theme và cổng phát hành

## Kết luận hiện tại

Đã quét lại đủ **101 file phase** của hai chương trình. Kế hoạch VTTF giữ **25/26 phase triển khai đã gộp**; theme A đã đạt QA production-local độc lập trên `v5/p05b` sau sửa mobile đã review 9,5/10. Chưa commit/merge theme hoặc đánh dấu CI xanh. Hai kế hoạch tiếp tục `in-progress` vì còn nghiệm thu vận hành và các việc để sau có chủ ý.

| Kế hoạch | File phase đã quét | Checkbox đạt | Checkbox mở |
|---|---:|---:|---:|
| VTTF 261204-1108 | 26 | 239 | 29 |
| Match-day 261130-0948 | 75 | 291 | 43 |

Đếm cả checkbox inline theo cùng cách với báo cáo [đồng bộ trước](pm-261209-priority-sync.md). Đây là snapshot sau QA theme; không diễn giải tỷ lệ checkbox thành mức sẵn sàng production. Đã đóng đúng hai mục 05b có bằng chứng: test tổng hợp và docs/`ui-consistency:verifying`. Header 05b và owner-action CI được cập nhật theo bằng chứng mới, không đổi lịch sử lượt đỏ.

## Ánh xạ công việc và bằng chứng

| Công việc lượt tiếp tục | Phase | Bằng chứng và phạm vi |
|---|---|---|
| Theme core, CLASSIC font isolation, NATIONAL và bản in route thật | 05b | `run13-expanded-core/05-theme-playwright.log`: 14/14, gồm vi/en và desktop/mobile; bản in NATIONAL A4/A3 có kiểm tên đọc được |
| Bản in legacy sau khi TierBadge thành async | 05b | `run09-print/07-print.log`: 9/9, hai suite; không coi renderer test đồng bộ lỗi trước sửa là đạt |
| POINT polling và worker/cache/offline/recovery thật | 05b | `run11-runtime/05-runtime.log`: 6/6, exit 0; worker kiểm trong cùng browser context sau khi giải phóng document streaming |
| Axe NATIONAL | 05b | Lượt `run07-axe-print`: 18 route × vi/en × 2 viewport = 72 trang, 0 vi phạm; tách khỏi các cổng Lighthouse/visual |
| CLASSIC markup TierBadge | 05b | M1 đã đóng trong [review trước](code-reviewer-261209-p05b-final.md); renderer streaming giữ assertion thực |
| CLS và Lighthouse | 05b | `run20-final`: CLASSIC 97–99, NATIONAL 98–100 performance; accessibility/SEO 100; max NATIONAL CLS 0.0012659687; long-title CLS 0.000175907; thresholds 85/90/95 đạt |
| Unit, typecheck, lint, build, API, runtime, accessibility, print | 05b | `run20-final`: unit 40/40, typecheck/lint exit 0, build 8/8, API 12/12, Playwright 37 passed + 1 opt-in skip, axe 4/4, print 9/9 |
| Hai bản sửa CI | Match-day 12/40, release | Local `1788dc64` và `c51dc608` đã có review/test; remote vẫn ở `eb40207f`, CI cũ thất bại. Kết quả local không thay kết luận CI remote |

Các raw theme artifact nằm dưới `F:/wtt-wt/v5-p05b/test-results/p05b-national-261209/`, không đưa log, ảnh hoặc dữ liệu test vào Git. Kết quả review hiện tại ở [review hoàn tất](code-reviewer-261209-p05b-completion.md); review tĩnh không bỏ qua M2 hoặc thay nghiệm thu môi trường thật.

Không phát hiện công việc đã hoàn tất của lượt tiếp tục chưa có phase để ánh xạ. Task tools không có trong runtime; trạng thái được giữ ở plan/report có thể review. `functions.exec` đã kiểm hoạt động trong lượt PM tiếp tục; PM chỉ đọc artifact, không điều khiển test runner hoặc DB của lead.

## Các cổng được giữ mở

- **05b:** QA production-local đã đạt và phase test/docs được đánh dấu; chưa commit/merge vào `main`. Chưa ghi `26/26 merged` khi Git chưa chứng minh merge; CI trên HEAD tích hợp vẫn cần chạy.
- **05c:** đủ sáu mục mở được giữ nguyên: Lighthouse có bật PWA, full visual verification, so toàn bộ HTML head theo byte, browser account/live-request matrix, ngưỡng Lighthouse khi PWA bật và cài trên Android/iPhone thật. Kiểm worker của theme không tự đóng các yêu cầu này.
- **Các phase trước:** giữ nguyên các yêu cầu kiểm visual đầy đủ, red-on-base, coverage và backfill trên dev copy chưa có chứng cứ tương ứng. Axe hoặc focused pass không thay toàn bộ checklist riêng.
- **Vận hành:** target/domain/quyền truy cập staging, SMTP domain, backup off-site/mã hóa/RPO, QR ngân hàng và chấm điểm/PWA trên thiết bị thật còn mở. Preflight local 47 migration và backup/restore không thay staging.
- **Owner:** quy chế/tham số ELO trước công bố, nhóm người dùng admin EN, môn thứ hai, quy tắc dữ liệu đăng ký có lệ phí còn chờ và bản bốc thăm công khai cho khán giả giữ nguyên.

## Bước đồng bộ cuối

Sau QA/review cuối, bước kế tiếp là re-read diff, commit/merge/push theme cùng các bản sửa CI và ghi đúng SHA/run CI; giữ lịch sử các lượt đỏ. Nếu Git/CI đạt, quét lại toàn bộ 101 phase để đồng bộ merge state. Staging và thiết bị thật vẫn là các cổng riêng.
