---
date: 2026-12-10
scope: phase-05b-ci-fixes-and-integration
status: admin-focus-focused-pass-full-suite-and-ci-pending
---

# Sau tích hợp theme: kiểm giờ chạy và font Linux

## Bối cảnh

User tiếp tục yêu cầu QA và tích hợp. Theme Quốc gia đã được gộp, push vào `main` qua `ed743f1f`, cùng các bản sửa telemetry và fixture đăng nhập. QA production-local `run20-final` trước merge đã đạt, nhưng CI [48362898708](https://github.com/nhonhoatran/wtt/actions/runs/48362898708) bắt thêm hai lỗi ở `build-test` và `client-e2e`. Docker, secret scan và admin full-flow desktop/mobile của lượt này đạt.

## Kết quả và chẩn đoán

Fixture dự kiến giờ đấu dùng ngày hiện tại nhưng lấy giờ bắt đầu bằng hiện tại trừ 120 hoặc 180 phút. Khi CI chạy sát nửa đêm ở Việt Nam, giờ đó thuộc hôm trước; sản phẩm ghép giờ vào ngày phiên đấu nên hiểu thành buổi chưa bắt đầu. Test được cố định Date trước khi dựng fixture tại 11:00 ngày 01/05/2099, giữ ca khác ngày và trả đồng hồ thật trong `finally`. QA production-local cuối đạt 17/17 ca API liên quan, gồm forecast 7, tài khoản 1 và kết thúc trận 9; unit theme/PWA 40/40, typecheck/lint API và client, build 8/8 cũng đạt.

Lỗi font không tái hiện với Arial trên Windows. Bản dựng lại DOM/CSS/font từ trace trên Linux dùng DejaVu Sans Bold làm font dự phòng, tái hiện đúng nội dung dịch 16 px ở 390 px. Ngày và địa điểm từ hai hàng thành một; badge và thống kê còn đổi chiều cao mỗi phần 1 px. Bản sửa giữ hai hàng metadata và dùng chiều cao dòng kế thừa 1,5 trên NATIONAL mobile. Bản tái hiện sau sửa có độ dịch 0 ở 390 và 412 px, nhãn dài không tràn hoặc bị cắt. Trên ứng dụng production-local, cả 16 ca font cũng có độ dịch 0 px; replay Linux vẫn là bằng chứng chẩn đoán riêng, cần CI trên source sửa để xác nhận tích hợp Linux đầy đủ.

## Chốt QA local

`run04` đạt browser theme/runtime 37 ca, 1 skip Lighthouse trùng có chủ ý và 0 flaky; chín Lighthouse report đạt Performance 95–99, Accessibility/SEO 100, CLS lớn nhất 0,0005923. Runner dừng ở diagnostic phụ trợ vì ngữ cảnh module nên summary vẫn là `completed: false`. `run05-tail` sửa cấu hình runner, đạt diagnostic 8/8, 72 axe audit không vi phạm và bản in 9/9. Hai lượt có hash source đầu/cuối giống nhau; không đổi hoặc build lại sản phẩm giữa hai lượt. Review cuối đạt 9,5/10, không còn phát hiện chặn trong hai file sửa.

## Bài học và quyết định

Giữ font rồi thả chỉ có ý nghĩa khi kiểm đúng font dự phòng của môi trường gặp lỗi. Kết quả Windows không đủ phủ bố cục Linux. Đồng hồ fixture cũng phải mô tả một buổi đấu hợp lệ, thay vì phụ thuộc giờ thật của runner. Giữ assertion và ngưỡng hiện có; sửa dữ liệu kiểm thử và quy tắc bố cục tại nguyên nhân.

## Việc tiếp

Snapshot trước commit/push ngày 10/12/2026: user đã đồng ý tiếp tục sau báo cáo tiến độ; hai bản sửa đã qua QA nhưng chưa commit/push, remote `main` ở `ed743f1f`. Bước tiếp là commit/push và theo CI của commit tương ứng. Giữ bằng chứng trước merge, replay và QA ứng dụng theo phạm vi riêng. Staging, SMTP production, backup ngoài máy chủ/RPO và kiểm PWA/QR/chấm điểm trên thiết bị thật chưa được nghiệm thu trong lượt này.

## CI sau push: checksum trong báo cáo bị nhận nhầm

[CI 48496457594](https://github.com/nhonhoatran/wtt/actions/runs/48496457594) trên `30757a5f` bị chặn ở `secret-scan`. Gitleaks 8.30.1 quét 710 commit, 19,50 MB và báo đúng một finding `generic-api-key` tại dòng 11 báo cáo tester. Giá trị được tính lại và khớp SHA-256 của fixture forecast đã commit trong `6384f46a`; đây là checksum của source. Các bản sửa nguồn `6384f46a` và `a92000d9` cùng bằng chứng QA local giữ nguyên.

Bản xử lý local thêm đúng fingerprint commit/file/rule/dòng vào [.gitleaksignore](../../.gitleaksignore), đồng thời đổi nhãn checksum trong báo cáo thành mô tả trung tính. Review đạt 9,5/10; phạm vi quét lịch sử và các rule giữ nguyên. Tại snapshot này, bản xử lý chưa được commit/push; lượt quét toàn lịch sử sau commit và CI mới còn chờ, chưa kết luận scanner hay cổng tích hợp đã đạt.

## CI 5/6: autofocus làm đổi ô nhập tỷ số

[CI 48498637257](https://github.com/nhonhoatran/wtt/actions/runs/48498637257) trên `6ec619ac` đã qua secret-scan, build-test, client-e2e, Docker và mobile full-flow. Desktop full-flow cũng đạt, nhưng bước admin browser tiếp theo chỉ đạt 428/429. Timer focus ô đầu sau 80 ms có thể chạy giữa lúc chọn ô thứ hai và nhập chữ số, biến ván dự định 5–11 thành 11–5; bản nháp BO5 chưa đủ ba ván thắng nên cảnh báo cần mở lại không xuất hiện đúng như phân tích tỷ số hiện có.

Chẩn đoán trên source chưa sửa tái hiện ở cả 390 và 1440 px. Guard giữ mọi control đang có focus bên trong khối nhập điểm bằng `ownerDocument.activeElement`; khi chưa tương tác trong khối vẫn giữ autofocus đầu tiên. Regression mới đỏ 2/2 trên baseline, sau sửa cùng ca cũ xanh 4/4; lint/typecheck/build admin đạt, review chấp thuận 9,5/10. Không thêm retry, tăng timeout hay đổi quyền để né lỗi.

Snapshot QA 15:38:07 ngày 10/12: bộ admin browser đầy đủ còn chạy, đã thấy 113 test case đạt và 5 dòng suite, 0 lỗi, chưa có exit cuối. Local dùng Node 26/Windows; CI dùng Node 24/Linux. Candidate có thể commit/push trong lúc chờ bộ local, nhưng kết quả bộ đầy đủ và CI trên commit mới đều còn mở. Staging, SMTP, backup ngoài máy chủ/RPO và kiểm thiết bị thật vẫn cần nghiệm thu. Bài học: tách thao tác focus/chọn/nhập bằng đồng hồ kiểm thử giúp chứng minh lỗi thời điểm; giữ hành động người dùng đã chọn trong khối nhập điểm.

Tham chiếu focus: [QA](../../plans/261204-1108-vttf-boss-feedback-priorities/reports/tester-261210-admin-autofocus.md), [review](../../plans/261204-1108-vttf-boss-feedback-priorities/reports/code-reviewer-261210-admin-focus-ci.md).

Tham chiếu: [chẩn đoán](../../plans/261204-1108-vttf-boss-feedback-priorities/reports/debugger-261210-ci-fixes.md), [review](../../plans/261204-1108-vttf-boss-feedback-priorities/reports/code-reviewer-261210-ci-fixes.md), [QA cuối](../../plans/261204-1108-vttf-boss-feedback-priorities/reports/tester-261210-ci-fixes.md).
