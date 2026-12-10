---
date: 2026-12-10
checked_at: "2026-12-10T14:16:00+07:00"
role: project-manager
scope: project-progress-audit
status: implementation-landed-release-gates-open
branch: main
commit: ed743f1f2401f47f4c3291021faec8cd921e2711
---

# Tiến độ WTT / VTTF — 10/12/2026

Toàn bộ 26 phase triển khai ưu tiên VTTF đã gộp và push lên `main`. Git local, `origin/main` và remote trực tiếp cùng ở `ed743f1f`. Các chức năng chính đã có mã nguồn; nghiệm thu staging/production và CI của bản sửa mới vẫn còn mở.

## Tiến độ theo kế hoạch

| Kế hoạch | Phạm vi đếm | Đã đóng / tổng checkbox | Tỷ lệ | Trạng thái thực tế |
|---|---|---:|---:|---|
| [Nền tảng ban đầu](../261111-1512-kamito-table-tennis-tournament-platform/plan.md) | 12 file phase | 136/163 | 83,4% | Còn cổng staging, pilot BTC, quy chế và nghiệm thu phát hành |
| [Redesign admin + client](../261125-0951-figma-ui-redesign-admin-client/plan.md) | 22 file phase | 158/160 | 98,8% | Còn 2 tiêu chí trong kế hoạch |
| [Debt closure](../261127-debt-closure/plan.md) | 9 workstream tại plan.md | 7/9 | 77,8% | E/F còn mở về kiểm tra và review toàn phạm vi |
| [Tài khoản người xem](../261128-1036-public-account-mvp/plan.md) | 9 file phase | 73/79 | 92,4% | Metadata implemented; 6 checkbox chưa đóng |
| [Claim hồ sơ + đăng ký](../261129-1018-player-claim-and-online-registration/plan.md) | 16 file phase | 112/112 | 100% | Metadata implemented; không tự chứng minh production đã nghiệm thu |
| [Match-day / hardening](../261130-0948-match-day-hardening-and-feature-program/plan.md) | 75 file phase | 291/334 | 87,1% | Code các wave đã có trên main; còn vận hành, kiểm tra và quyết định BTC |
| [Ưu tiên VTTF](../261204-1108-vttf-boss-feedback-priorities/plan.md) | 26 file phase | 239/268 | 89,2% | 26/26 phase triển khai đã gộp; còn 29 checkbox nghiệm thu/bằng chứng |

Đếm mọi checkbox `[x]` và `[ ]` trong các file phase trực tiếp của từng kế hoạch, gồm checkbox inline; debt closure dùng workstream trong plan.md vì không có file phase. Các kế hoạch có phạm vi giao nhau: không cộng các tỷ lệ thành một phần trăm chung, không coi tỷ lệ checkbox là mức sẵn sàng production. Bản kiểm tra này không tự đóng checkbox từ bằng chứng ngoài phạm vi.

## Chức năng đã có

- Quản lý giải, nội dung, VĐV, đôi/đội, đơn vị, import/export; bốc thăm, hạt giống, vòng bảng, nhánh loại trực tiếp và tranh hạng Ba.
- Lịch theo phiên/bàn, trọng tài, điểm danh, nhập theo ván hoặc từng điểm, live score và livestream.
- Tài khoản người xem, claim hồ sơ, đăng ký có phí/VietQR, biên lai, CCCD mã hóa và hội viên.
- Xếp hạng theo thành tích, kỳ chốt, BXH CLB/đơn vị; wave 9 thêm admin EN MVP, ELO bảng đơn và trường môn thi đấu.
- Site công khai Việt/Anh, CMS, PWA có công tắc, màn bốc thăm và theme A Quốc gia. `CLASSIC` vẫn là theme mặc định; hiện mới hỗ trợ bóng bàn.

Đối chiếu README, bảng phase, lịch sử merge và diff thực tế. README ngày 09/12 vẫn ghi theme chờ tích hợp; lịch sử Git ngày 10/12 xác nhận theme đã gộp.

## CI và bản sửa đang chờ tích hợp

Đã đọc trực tiếp GitHub Actions API cho nhánh `main` và jobs của [CI 48362898708](https://github.com/nhonhoatran/wtt/actions/runs/48362898708). Đây là lượt mới nhất ở thời điểm kiểm tra, trên đúng SHA `ed743f1f`, kết thúc failure lúc 01:06 ngày 10/12 theo giờ Việt Nam.

| Job | Kết quả |
|---|---|
| docker-images, secret-scan | PASS |
| admin-full-flow desktop, mobile | PASS |
| build-test | FAIL tại pnpm test; chẩn đoán: fixture forecast phụ thuộc giờ thực sát nửa đêm |
| client-e2e | FAIL; chẩn đoán: bố cục NATIONAL dịch khi font tải trên Linux |

Hai bản sửa duy nhất trong diff mã nguồn/test hiện tại là [fixture forecast](../../apps/api/test/schedule-forecast.e2e-spec.ts) và [CSS event hero](../../apps/client/src/components/events/event-hero.module.css). Chúng vẫn chưa commit/push. [Review cuối](../261204-1108-vttf-boss-feedback-priorities/reports/code-reviewer-261210-ci-fixes.md) chấp thuận 9,5/10, không có phát hiện chặn trong phạm vi hai file.

## Bằng chứng QA mới nhất

Đã đọc summary, logs và JSON gốc của `run04` + `run05-tail`; SHA-256 hai file hiện tại khớp source đầu/cuối cả hai lượt. Không chạy lại bộ test hoặc thao tác DB trong phiên kiểm tra tiến độ này.

| Kiểm tra bản sửa | Kết quả đã lưu |
|---|---|
| Typecheck/lint API + client; build production | PASS; build 8/8 task |
| API forecast và hành vi liên quan | 17/17 |
| Unit theme/PWA | 40/40 |
| Browser theme/live POINT/PWA/font/Lighthouse | 37 đạt, 1 skip Lighthouse trùng có chủ ý, 0 flaky |
| Font trên ứng dụng thật | 16/16; độ dịch 0 px |
| Diagnostic font bổ sung | 8/8 |
| Accessibility NATIONAL | 72 audit, 0 vi phạm axe; thêm 4 audit live POINT cũng 0 |
| Print | 9/9 |
| Lighthouse mobile | 9 report; performance 95–99, accessibility/SEO 100 |

`run04` giữ `completed: false`: runner dừng ở cấu hình module của diagnostic phụ trợ. `run05-tail` sửa ngữ cảnh runner rồi hoàn tất phần còn lại trên cùng source, không rebuild hay đổi mã sản phẩm. Vì vậy có đủ bằng chứng QA local trong phạm vi hai bản sửa; không diễn giải thành một lượt root suite/CI hoàn toàn xanh.

Nguồn: [tester cuối](../261204-1108-vttf-boss-feedback-priorities/reports/tester-261210-ci-fixes.md), [run04](../../test-results/ci-fixes-261210/run04/summary.json), [run05-tail](../../test-results/ci-fixes-261210/run05-tail/summary.json).

## Việc kế tiếp theo ưu tiên

1. Đồng bộ ghi chú QA đang cũ, commit/push hai bản sửa đã review; xác nhận CI xanh trên đúng commit mới. Đây là công việc tiếp theo được xác định, chưa thực hiện trong phiên kiểm tra tiến độ.
2. Chốt môi trường staging/domain/quyền truy cập; nghiệm thu luồng giải thật, migration/drift, rollback/restore, SMTP và backup ngoài máy chủ có mã hóa/RPO. Diễn tập local trước đó không tự đóng các cổng này.
3. Kiểm PWA trên Android/iPhone thật, VietQR với ứng dụng ngân hàng và chấm điểm trên thiết bị thật. PWA vẫn có 6 tiêu chí riêng còn mở, gồm Lighthouse khi bật công tắc, head identity và ma trận request tài khoản/live score.
4. Hoàn tất bằng chứng visual/keyboard, red-on-base, coverage và backfill dev-copy theo từng phase; các lượt QA theme mới không tự đóng các mục đó.

## Quyết định còn mở

- BTC xác nhận tham số ELO K=32, điểm khởi đầu 1500 và luật RETIRED/DISQUALIFIED trước khi công bố kỳ đầu; thử bảng nháp trên dữ liệu thật.
- Chọn chính sách lưu dữ liệu đăng ký có phí còn pending, xác nhận quy tắc 0/0 trong xếp bảng và quy chế điểm chính thức.
- Lượt dịch admin EN tiếp theo và môn thi đấu thứ hai nếu mở rộng. Bản xem bốc thăm công khai để sau.

Ghi chú về độ cập nhật: roadmap, plan VTTF và PM CI đầu ngày còn ghi QA browser/axe/print/Lighthouse đang chạy; tester và reviewer cuối đã có kết quả đủ của `run04` + `run05-tail`. Báo cáo này ghi nhận bằng chứng mới, giữ nguyên các file đang được chỉnh trước phiên kiểm tra. `git diff --check` đạt khi kiểm tra; chỉ bổ sung báo cáo tiến độ này.
