---
date: 2026-12-10
role: project-manager
scope: full-plan-sync-after-theme-merge-and-ci-failures
status: admin-focus-focused-pass-full-browser-and-release-ci-pending
branch: main
commit: 8e9add55
ci_head: 6ec619ac
base_commit: ed743f1f
---

# Tiến độ sau tích hợp theme và CI

## Kết luận hiện tại

Release `6ec619ac2165a4554d182a881da927e4abdb2ade` đã được [CI 48498637257](https://github.com/nhonhoatran/wtt/actions/runs/48498637257) kiểm đến kết luận **failure**, với **5/6 job đạt**. Forecast/font và secret scan đã qua; phần desktop full-flow cũng đạt nhưng job desktop thất bại ở bước admin browser tiếp theo (428/429). Không diễn giải kết quả này thành CI xanh đầy đủ.

Lỗi còn lại thuộc P11/P22: initial autofocus 80 ms trong grid nhập tỷ số có thể giành focus ô thứ hai khi người dùng đang nhập. Candidate hai file giữ focus đã ở trong grid, có regression đỏ 2/2 trên source cũ rồi original + regression xanh 4/4 ở 390/1440 px, không retry. Admin lint/typecheck/build đã exit 0; [review source cuối](code-reviewer-261210-admin-focus-ci.md) **duyệt 9,5/10, không blocker**. Source đã commit `8e9add5590db37bbda83ff22d4ac5daa91f8fa6e`. **Bộ `pnpm test:admin-browser` đầy đủ đang chạy tại snapshot này**, chưa có receipt cuối; CI trên HEAD phát hành tiếp theo còn mở.

| Job trên `6ec619ac` | Kết quả cuối |
|---|---|
| secret-scan | PASS |
| build-test | PASS |
| client-e2e | PASS |
| docker-images | PASS |
| admin-full-flow mobile | PASS |
| admin-full-flow desktop | FAIL ở admin browser 428/429; bước full-flow trước đó PASS |

Nguồn: `test-results/priority-ci-desktop-261209/ci-48498637257-final.json` và `test-results/ci-fixes-261210/ci-48498637257-admin-desktop.log`. Đây là kết luận trên đúng HEAD, tách khỏi QA candidate focus local chưa tích hợp.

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

Snapshot trước: [CI 48496457594](https://github.com/nhonhoatran/wtt/actions/runs/48496457594) trên `30757a5f` báo checksum source ở dòng 11 của [báo cáo tester](tester-261210-ci-fixes.md) là secret. Lượt full-history bằng Gitleaks đã pin quét **710 commit, 19,50 MB**, exit **1**, chỉ có finding đó. Debugger và reviewer duyệt 9,5/10 bản sửa hẹp: đúng fingerprint commit/path/rule/line trong `.gitleaksignore` và nhãn checksum hiện tại trung tính; không bỏ qua file/thư mục hoặc tắt rule. Bản sửa đã vào `6ec619ac`; `secret-scan` của CI `48498637257` **PASS**. Không còn giữ cảnh báo nhầm này như blocker hiện tại; QA của forecast/font không đổi.

## Quét và đồng bộ đủ 101 phase

| Kế hoạch | File phase đã đọc | Checkbox đạt | Checkbox mở |
|---|---:|---:|---:|
| VTTF 261204-1108 | 26 | 239 | 29 |
| Match-day 261130-0948 | 75 | 291 | 43 |

Đếm cả checkbox inline trong từng file phase theo cùng quy ước báo cáo trước. Lượt đồng bộ tiếp tục quét đủ 101 file và giữ nguyên số lượng: không có checkbox phase mới nào được đóng bằng bằng chứng ngoài phạm vi. Các mục test 05b đã đánh dấu có QA local `run20-final` trước merge và bằng chứng bổ sung trên source sửa sau CI ở dưới; CI commit mới vẫn mở. Tỷ lệ checkbox/phase không thể hiện mức sẵn sàng production.

Quét read-only tiếp tục đã đọc đủ 101 phase khi ánh xạ lỗi focus, xác nhận lại 291/43 và 239/29 như trên. Lượt ghi hiện tại chỉ cập nhật ghi chú P11/P22, hai plan, báo cáo PM CI và cook continuation. Không đóng checkbox phase: red/green focused mới không thay toàn bộ visual/calibration hoặc historical red-on-base của P11/P22. Báo cáo tester/reviewer/debugger do vai trò khác sở hữu; PM đọc bằng chứng, không điều khiển runner hoặc sửa source.

## Ánh xạ bản sửa đã kiểm local

| Công việc | Phase | Bằng chứng hiện có | Còn thiếu |
|---|---|---|---|
| Fixture forecast | 04b | Commit `6384f46a`; Date cố định trước tạo fixture ở 11:00 TP.HCM ngày 01/05/2099, ca khác ngày là 30/04, restore trong `finally`; QA 17/17 ca liên quan, review 9,5/10; `build-test` CI trên `6ec619ac` PASS | Gate phát hành tổng theo focus follow-up |
| Font hero Linux | 05b | Commit `a92000d9`; replay Linux và 16/16 ca font ứng dụng thật delta 0, nhãn dài không cắt, Lighthouse/axe/print đạt; review 9,5/10; `client-e2e` CI trên `6ec619ac` PASS | Gate phát hành tổng theo focus follow-up; staging/thiết bị thật riêng |
| Giữ focus grid khi sửa tỷ số | Match-day P11/P22 | Commit `8e9add55`: `game-score-inputs.tsx` + regression `score-drawer-hardening.browser.mjs`; baseline đỏ 2/2, original + new xanh 4/4 ở 390/1440; lint/typecheck/build exit 0; final review duyệt 9,5/10 | Receipt full admin browser đang chạy và CI trên HEAD phát hành tiếp theo |

Candidate badge `min-height:40px` không sửa nguyên nhân nên đã loại. Không hạ assertion, đổi luật forecast, thêm migration hoặc đổi mặc định CLASSIC. Replay Linux là chẩn đoán offline; QA production-local có bằng chứng riêng dưới đây. [Review](code-reviewer-261210-ci-fixes.md), [debugger](debugger-261210-ci-fixes.md).

## Bản sửa focus đang kiểm cuối

Failure remote là ca operator không có quyền reopen cần nhận hướng dẫn nhờ admin khi sửa đổi người thắng. CI giữ ván đầu 11–5, thay vì 5–11 mà thao tác test yêu cầu; hai ván sau là 5–11, nên draft chưa hoàn tất và logic không hiện hướng dẫn là đúng. Debugger đã chứng minh trên source không đổi rằng callback 80 ms chuyển focus từ ô `0-1` về `0-0`, khiến ký tự ghi vào ô đầu. Đây là lỗi focus, không thay RBAC hoặc luật xác định người thắng.

Bản sửa đã review kế hoạch 9,5/10: callback kiểm active element trong owner document của grid; nếu đang nằm trong grid thì giữ nguyên, nếu không vẫn autofocus ô đầu như cũ. Regression điều khiển clock đúng ranh giới 80 ms, không thêm chờ/retry để che lỗi. Artifact `test-results/ci-fixes-261210/admin-reopen/regression-base-red-evidence.json` ghi source sản phẩm bằng `6ec619ac`, 0 đạt/2 lỗi đúng assertion ở 390/1440. `green-focused.log` ghi 4/4, 0 skip/cancel/fail, gồm ca cũ và ca mới ở cả hai chiều rộng. Source hai file hiện tại khớp `green-source-start.json`; các receipt lint/typecheck/build đều exit 0.

Review cuối đã duyệt 9,5/10, không phát hiện chặn, trên đúng source hash và source đã commit `8e9add55`. Chưa kết luận bộ browser đầy đủ khi chưa có tester receipt. Cổng này đang chạy, sau đó mới ghi số tổng và kết luận trên source cuối; CI HEAD phát hành tiếp theo luôn là cổng riêng. Các yêu cầu P11/P22 về visual, calibration, lịch sử red-on-base khác và thiết bị thật không tự đóng.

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

- Hoàn tất bộ admin browser đang chạy trên source focus P11/P22 `8e9add55` đã được final review duyệt, rồi theo CI trên đúng HEAD phát hành tiếp theo. Giữ lịch sử CI `6ec619ac` failure 5/6 job, không cộng focused 4/4 thành full-suite pass hoặc sửa kết luận CI trước.
- Staging/production cần target, domain và quyền truy cập thật; SMTP domain, backup off-site/mã hóa/RPO và PWA/QR/chấm điểm trên thiết bị thật còn mở.
- 05c vẫn giữ sáu tiêu chí mở riêng; kiểm worker/theme không tự đóng PWA-on Lighthouse, head identity, account/live-request matrix hoặc cài máy thật.
- Các yêu cầu visual đầy đủ, red-on-base, coverage, backfill dev-copy và quyết định owner trước đây chưa có chứng cứ mới được giữ nguyên.

Không có công việc đã hoàn tất chưa ánh xạ được phase; focus follow-up thuộc P11/P22, release tracking thuộc hai plan. Final review đã duyệt trên source commit `8e9add55`; các checkbox phase visual đầy đủ, red-on-base, coverage và backfill dev-copy chưa có chứng cứ tương ứng giữ nguyên. Sau receipt full-suite và CI cần đồng bộ đúng nguồn/SHA, giữ mọi cổng ngoài môi trường local.
