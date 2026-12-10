---
date: 2026-12-10
role: project-manager
scope: full-plan-sync-after-theme-merge-and-ci-failures
status: release-ci-pending-secret-scan-false-positive-follow-up
branch: main
commit: 30757a5f
base_commit: ed743f1f
---

# Tiến độ sau tích hợp theme và CI

## Kết luận hiện tại

Hai bản sửa sản phẩm `6384f46a` (forecast) và `a92000d9` (font NATIONAL), cùng tài liệu đồng bộ, đã push lên `main` trong HEAD phát hành `30757a5f`. [CI 48496457594](https://github.com/nhonhoatran/wtt/actions/runs/48496457594) chạy trên HEAD này; `secret-scan` báo một false positive là checksum source trong báo cáo QA. Các job khác tiếp tục được theo dõi đến kết luận; chưa có kết quả CI xanh đầy đủ.

Bản sửa hẹp đã được debugger và reviewer duyệt 9,5/10: thêm đúng fingerprint lịch sử vào `.gitleaksignore` cho commit `30757a5f`, báo cáo `tester-261210-ci-fixes.md`, rule `generic-api-key`, dòng 11; đổi nhãn checksum hiện tại sang tên trung tính. Không đổi hash source, bỏ qua file/thư mục, tắt rule hoặc nới scanner. Follow-up này và CI trên HEAD tương ứng còn chờ hoàn tất.

## Lịch sử tích hợp và CI trước bản sửa

Theme A đã commit `6a14e852`, gộp/push `main` `ed743f1f`; cả **26/26 phase triển khai** của chương trình VTTF đã có trên main. Git local và `origin/main` khớp tại lúc rà. [CI 48362898708](https://github.com/nhonhoatran/wtt/actions/runs/48362898708) trên đúng merge SHA kết thúc **failure**, không phải phát hành đã đạt mọi cổng.

Cập nhật sau QA, trước push phát hành: source follow-up đã commit local `6384f46a812357808905d7f4823d87caf3a35bd1` (fixture forecast) và `a92000d9cd715cfea31fc14d49a2a2ffff98a1fd` (hero NATIONAL). Remote vẫn ở `ed743f1f` tại snapshot trước push này; CI tích hợp cần chạy trên HEAD phát hành gồm hai commit và tài liệu đồng bộ. Trạng thái local/remote khớp ở đoạn trên là snapshot trước khi tạo hai commit follow-up.

| Job CI | Kết quả |
|---|---|
| docker-images | PASS |
| secret-scan | PASS |
| admin-full-flow desktop | PASS |
| admin-full-flow mobile | PASS |
| build-test | FAIL: fixture forecast phụ thuộc giờ thật khi qua nửa đêm TP.HCM |
| client-e2e | FAIL: font-stability vi/390 trên Linux, nội dung 388 → 372 px |

Raw kết quả được đọc từ `test-results/priority-ci-desktop-261209/ci-48362898708-final.json`. Không dùng QA local trước merge hoặc replay offline để thay kết luận CI.

## Cảnh báo nhầm của secret scan trên bản phát hành

Lượt full-history bằng Gitleaks đã pin quét **710 commit, 19,50 MB**, exit **1**. Finding duy nhất là SHA-256 đã tính lại từ forecast fixture tại dòng 11 của [báo cáo tester](tester-261210-ci-fixes.md), không phải credential. Đổi nhãn ở source hiện tại chưa loại được finding trong lịch sử Git, nên bản sửa giữ đúng fingerprint commit/path/rule/line của finding đó trong `.gitleaksignore`. Kết quả quét lại sau bản sửa và CI trên commit follow-up vẫn là cổng riêng; kết luận QA local của hai bản sửa sản phẩm bên dưới không thay đổi.

## Quét và đồng bộ đủ 101 phase

| Kế hoạch | File phase đã đọc | Checkbox đạt | Checkbox mở |
|---|---:|---:|---:|
| VTTF 261204-1108 | 26 | 239 | 29 |
| Match-day 261130-0948 | 75 | 291 | 43 |

Đếm cả checkbox inline trong từng file phase theo cùng quy ước báo cáo trước. Lượt đồng bộ tiếp tục quét đủ 101 file và giữ nguyên số lượng: không có checkbox phase mới nào được đóng bằng bằng chứng ngoài phạm vi. Các mục test 05b đã đánh dấu có QA local `run20-final` trước merge và bằng chứng bổ sung trên source sửa sau CI ở dưới; CI commit mới vẫn mở. Tỷ lệ checkbox/phase không thể hiện mức sẵn sàng production.

Lượt đồng bộ trước đã cập nhật header/Next Steps của 05b, bảng và progress VTTF, progress/owner action CI của match-day, hai cook report và PM theme cũ. Checklist cook tách rõ theme integration và QA source follow-up đã xong. Source và tài liệu đã push qua `30757a5f`; lượt hiện tại chỉ cập nhật báo cáo CI này và frontmatter plan theo finding mới, không quét lại 101 phase chưa thay đổi hoặc đóng thêm checkbox. Các báo cáo review/debugger/tester do vai trò khác sở hữu không thuộc phạm vi PM lượt này.

## Ánh xạ bản sửa đã kiểm local

| Công việc | Phase | Bằng chứng hiện có | Còn thiếu |
|---|---|---|---|
| Fixture forecast | 04b | Commit `6384f46a`; Date cố định trước tạo fixture ở 11:00 TP.HCM ngày 01/05/2099, ca khác ngày là 30/04, restore trong `finally`; QA cuối 17/17 ca liên quan, gồm forecast 7; review 9,5/10 | CI tích hợp trên HEAD phát hành |
| Font hero Linux | 05b | Commit `a92000d9`; trace thực replay bằng font Linux: baseline -16 px ở 390, +4 px ở 412; source cuối có line-height 1.5 và metadata cột. QA ứng dụng production thật có 16/16 ca font delta 0, nhãn dài không cắt, browser/Lighthouse/axe/print đạt; review 9,5/10 | CI tích hợp trên HEAD phát hành; staging/thiết bị thật riêng |

Candidate badge `min-height:40px` không sửa nguyên nhân nên đã loại. Không hạ assertion, đổi luật forecast, thêm migration hoặc đổi mặc định CLASSIC. Replay Linux là chẩn đoán offline; QA production-local có bằng chứng riêng dưới đây. [Review](code-reviewer-261210-ci-fixes.md), [debugger](debugger-261210-ci-fixes.md).

## QA cuối trên đúng source

Đã đối chiếu [tester cuối](tester-261210-ci-fixes.md), review và JSON/log gốc `test-results/ci-fixes-261210/run04` cùng `run05-tail`. SHA-256 API `188de795d60b9cea51af272f41028d4a1dbe34130627b28744bed24b1c557886` và CSS `5c0dd224ef45647d7299b455a6d46fe64ef283d6f4997329998b8769530692ab` khớp source đầu/cuối cả hai lượt và source hiện tại khi rà. Tester độc lập đã kiểm lại bằng chứng; không có chênh lệch cần chạy lại suite.

| Cổng local trong phạm vi hai bản sửa | Kết quả |
|---|---|
| Migrate/seed/dependency, API/client typecheck/lint | Exit 0 |
| Production API/worker/client build | 8/8 task |
| API ba spec liên quan; theme/PWA unit | 17/17; 40/40 |
| Theme/live POINT/PWA/font/Lighthouse browser | 37 đạt, 1 skip Lighthouse trùng có chủ ý, 0 unexpected/flaky |
| Font trên ứng dụng thật; diagnostic bổ sung | 16/16 delta 0 px; 8/8 |
| NATIONAL axe; print | 72 audit không vi phạm; 9/9 |
| Lighthouse mobile | 9 report; performance 95–99, accessibility/SEO 100 |

`run04` đạt các bước sản phẩm rồi dừng vì config diagnostic phụ trợ bị nạp CommonJS; summary vẫn đúng là `completed: false`. `run05-tail` sửa ngữ cảnh module của runner, hoàn tất diagnostic/axe/print trên cùng source, không rebuild hay đổi sản phẩm. Không diễn giải thành một runner `run04` hoàn toàn xanh, root suite mới hoặc CI mới. QA local và review 9,5/10 đã đạt; CI tích hợp trên HEAD phát hành còn mở. Mọi log/ảnh/env test giữ trong `test-results`, không đưa vào commit.

## Cổng còn mở

- Hoàn tất follow-up fingerprint lịch sử cho false positive checksum của CI `48496457594` trên `30757a5f`; xác nhận quét lại và CI trên đúng HEAD mới. Không đổi lịch sử hai job đỏ của `ed743f1f` hoặc báo CI mới đã xanh khi chưa có kết luận.
- Staging/production cần target, domain và quyền truy cập thật; SMTP domain, backup off-site/mã hóa/RPO và PWA/QR/chấm điểm trên thiết bị thật còn mở.
- 05c vẫn giữ sáu tiêu chí mở riêng; kiểm worker/theme không tự đóng PWA-on Lighthouse, head identity, account/live-request matrix hoặc cài máy thật.
- Các yêu cầu visual đầy đủ, red-on-base, coverage, backfill dev-copy và quyết định owner trước đây chưa có chứng cứ mới được giữ nguyên.

Không có công việc đã hoàn tất trong lượt đồng bộ trước chưa ánh xạ được phase. Các checkbox phase visual đầy đủ, red-on-base, coverage và backfill dev-copy chưa có chứng cứ tương ứng giữ nguyên. Quét 101 phase và Unicode/diff trước đây là snapshot của lượt đó; lượt CI mới chỉ cập nhật hai file thuộc phạm vi PM. Sau kết quả follow-up và CI cần đồng bộ lại đúng SHA, giữ mọi cổng ngoài môi trường local.
