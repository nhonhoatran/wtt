---
date: 2026-12-09
scope: phase-05b-runtime-qa-and-final-ci
status: admin-focus-focused-pass-full-browser-and-release-ci-pending
updated: 2026-12-10
---

# Tiếp tục theme A và cổng CI

Trạng thái hiện tại ngày 10/12: CI `48498637257` trên `6ec619ac` kết thúc failure với 5/6 job đạt. Forecast/font/secret scan đã qua; desktop full-flow đạt nhưng bước admin browser 428/429. Candidate focus P11/P22 đã commit `8e9add55`, final review duyệt 9,5/10 không blocker, red-on-base 2/2 rồi focused green 4/4, lint/typecheck/build admin exit 0; **full `pnpm test:admin-browser` đang chạy**, CI trên HEAD tiếp theo còn mở. Các phần dưới giữ lịch sử từng lượt theo nguồn.

## Phạm vi đã chốt

User yêu cầu "ok cook tiếp tục" sau báo cáo tiến độ và thứ tự QA theme → tích hợp hai bản sửa CI → CI xanh → nghiệm thu staging. Tiếp tục kế hoạch 05b đã chọn A và đã review; không mở lại quyết định A/B/C. Root `main` bắt đầu ở `c51dc608`, hơn remote `eb40207f` hai commit đã review. Giữ mọi thay đổi docs/plans đang có; theme ở worktree `F:/wtt-wt/v5-p05b`, gốc `9193c5aa`.

## Công việc

- [x] Đọc lại plan, review, Git, hướng dẫn Next.js và các bằng chứng đã giữ.
- [x] Giao tester, reviewer và debugger độc lập theo ck-cook; tester sở hữu DB test/Redis và cổng runtime.
- [x] Hoàn tất QA theme trước merge: `run20-final` unit/API/production browser/axe/Lighthouse/print đạt; đã kiểm ảnh và CLS.
- [x] Sửa nguyên nhân M2 trước merge, reviewer duyệt source và kiểm hồi quy đỏ/xanh đúng phạm vi; không thay assertion.
- [x] Đồng bộ toàn bộ phase, docs và journal trước merge (`b5176df0`, `366c88c2`); lượt follow-up hiện tại có PM riêng.
- [x] Commit theme `6a14e852`, tích hợp với hai bản sửa CI và gộp/push `main` `ed743f1f`; theo CI 48362898708 đến kết luận **failure**.
- [x] Hoàn tất QA production-local bản sửa forecast/font qua `run04` + `run05-tail`; tester/reviewer xác nhận cùng hash source, review 9,5/10. Run04 dừng ở config diagnostic, tail hoàn tất phần còn lại, không ghi riêng run04 là runner xanh toàn bộ.
- [x] Commit source follow-up `6384f46a` (fixture forecast) và `a92000d9` (font NATIONAL), giữ đúng hash đã QA/review.
- [ ] Theo CI tích hợp trên HEAD phát hành gồm source follow-up và tài liệu đồng bộ; chưa có CI mới xanh.
- [ ] Nghiệm thu staging sau khi có target/quyền truy cập; thiết bị thật và các quyết định vận hành chưa có bằng chứng giữ mở.

## Điểm cần xác minh

Bằng chứng cũ: core theme 10/10 và axe NATIONAL đã đạt. Print có một ca dùng renderer đồng bộ sau khi TierBadge trở thành async; test helper đã có sửa nhưng cần xác minh. Lighthouse trang giải 83 < 85, CLS khoảng 0,266; cần so CLASSIC/NATIONAL và tìm đúng nguyên nhân. Worker mới chưa activate khi response điều hướng cũ còn stream; debugger kiểm lifecycle trước khi sửa hoặc kết luận.

Không hạ ngưỡng, bỏ test hoặc đổi mặc định CLASSIC để qua gate. Không cộng focused rerun vào full run lỗi thành một lượt xanh. Log/ảnh trong `test-results` không commit; report theo phase giữ dưới `reports`.

## Cập nhật QA và kế hoạch sửa M2

- Print CLASSIC mới: 9/9 (run09). Core mở rộng: 14/14 (run13), gồm ảnh đủ bốn route vi/en ở 390/1440 và bản in NATIONAL A4/A3 thật. CLASSIC không tải file font NATIONAL.
- Runtime mới: 6/6 (run11), gồm POINT live vi/en và hai ca worker đổi cache, offline/recovery trên cùng browser context. Đóng/mở document theo lifecycle browser; không thay sản phẩm để ép takeover.
- Axe NATIONAL đã có 72 trang, 0 vi phạm (run07).
- M2 được xác nhận: CLASSIC cold CLS = 0; NATIONAL khoảng 0,267. Font fallback làm hàng badge/title đổi số dòng; hero kéo nội dung lên 31 px. Arial 100% chỉ sửa overview, vẫn lỗi compact hero tại 412 px; không áp bản sửa thiếu này.
- Reviewer đã duyệt kế hoạch NATIONAL riêng cho màn hình dưới 768 px: overview hai cột với trạng thái ở hàng riêng; compact hero xếp tier và tên theo cột; giới hạn item/track chống tràn. Dùng media screen, giữ font options và bản in. Tester đang mô phỏng trước khi sửa CSS sản phẩm, kiểm vi/en 390/412, breakpoint/desktop và nhãn dài, sau đó chạy Lighthouse thật.

## Điều kiện môi trường ngoài

Tài liệu triển khai chưa có target/domain/credential staging. Local preflight 47 migration và backup/restore đã có bằng chứng; không thay cho staging, SMTP domain, backup off-site/RPO hoặc PWA/QR/chấm điểm trên máy thật.

## Lượt nghiệm thu cuối trên source thật

User tiếp tục xác nhận "tiếp tục phần QA và tích hợp" và "continue". Giữ phạm vi QA, tích hợp và CI; không chờ target staging để thực hiện các bước này.

CSS đã áp dụng sau mô phỏng và review 9,5/10: NATIONAL trên màn hình dưới 768 px dùng grid `minmax(0, 1fr) fit-content(40%)` cho badge, trạng thái ở hàng riêng và compact title xếp dọc. Không đổi font options. Hồi quy đã đỏ trên source cũ với độ dịch 31 px ở overview và 29,796875 px ở compact; fixture dùng tên cố định.

Runner `run20-final` đã hoàn tất trên DB `_test` riêng và được tester độc lập kiểm raw artifact: unit 40/40, API 12/12, build 8/8, Playwright 37 passed + 1 opt-in skip, axe 4/4, print 9/9. Lighthouse có 9 report đạt 85/90/95, NATIONAL CLS lớn nhất 0,0012659687; long-title 0,000175907. Đây là bằng chứng local trước merge.

## Tích hợp và CI ngày 10/12

Theme commit `6a14e852`, docs `366c88c2`, plan `b5176df0`; gộp/push `main` `ed743f1f`. [CI 48362898708](https://github.com/nhonhoatran/wtt/actions/runs/48362898708) trên SHA này kết thúc **failure**. Image builds, secret scan, admin full-flow desktop/mobile đạt; `build-test` và `client-e2e` lỗi riêng ở dưới. Không dùng local pass để đổi kết luận CI.

- Forecast fixture phụ thuộc giờ thực tại TP.HCM khi qua nửa đêm. Bản sửa Date được đặt trước khi tạo fixture, tại `2099-05-01T04:00:00Z`; ca khác ngày dùng 30/04 và cleanup khôi phục thời gian trong `finally`. Targeted ban đầu 7/7; QA cuối trên diff hiện tại đạt 17/17 qua ba spec liên quan, không thay luật forecast sản phẩm.
- Font Linux: actual trace replay tái hiện nội dung 388 → 372 px ở 390 và +4 px ở 412. Candidate `min-height:40px` bị loại. Bản thay thế NATIONAL mobile dùng hero `line-height:1.5`, metadata cột; replay đạt 0 px ở cả hai chiều rộng và nhãn dài không cắt. QA ứng dụng production thật trên source cuối có 16/16 ca font delta 0 px; reviewer duyệt 9,5/10.

QA cuối có API/client typecheck/lint exit 0, build 8/8, unit 40/40, browser 37 đạt + 1 skip Lighthouse trùng có chủ ý, diagnostic 8/8, 72 axe audit không vi phạm, print 9/9 và 9 Lighthouse report performance 95–99, accessibility/SEO 100. `run04` đạt phần sản phẩm rồi dừng vì config diagnostic bị nạp CommonJS (`completed: false`); `run05-tail` sửa ngữ cảnh runner và đạt các bước còn lại trên cùng source hash, không rebuild/đổi sản phẩm. Tester độc lập đã kiểm raw JSON/log và hash; không có chênh lệch cần chạy lại suite.

[Tester cuối](tester-261210-ci-fixes.md), [review follow-up](code-reviewer-261210-ci-fixes.md), [chẩn đoán](debugger-261210-ci-fixes.md), [PM hiện tại](pm-261210-ci-follow-up.md). QA/review local đã đóng, source đã commit `6384f46a`/`a92000d9`; CI tích hợp trên HEAD phát hành còn mở. Staging/thiết bị thật giữ gate riêng.

## CI trên `6ec619ac` và focus follow-up P11/P22

[CI 48498637257](https://github.com/nhonhoatran/wtt/actions/runs/48498637257) đạt `build-test`, `client-e2e`, `secret-scan`, Docker và mobile full-flow. Job desktop full-flow thất bại ở bước admin browser tiếp theo; bản thân luồng đầy đủ desktop đạt. Browser có 428/429 ca đạt, lỗi operator-amend escalation tại 1440 px.

Debugger tái hiện deterministically trên source cũ ở 390/1440: khi người dùng đã focus/select ô thứ hai, callback opening focus 80 ms chuyển lại ô đầu và khiến dữ liệu nhập sai ô. Candidate giữ active element đã ở trong score grid, vẫn autofocus ô đầu khi chưa có focus trong grid; không đổi quyền operator, draft analysis, API, schema hoặc ngưỡng test. Kế hoạch được review 9,5/10.

Regression mới đỏ 2/2 trên baseline `6ec619ac`; bản sửa cùng test cũ/new xanh 4/4 ở cả hai width, 0 retry/skip. Admin lint/typecheck/build exit 0, source hai file khớp `test-results/ci-fixes-261210/admin-reopen/green-source-start.json`. [Final review](code-reviewer-261210-admin-focus-ci.md) đã duyệt 9,5/10 không blocker; source đã commit `8e9add55`. Bộ `pnpm test:admin-browser` đầy đủ vẫn đang chạy; chỉ bổ sung số tổng khi tester bàn giao receipt cuối. CI đúng HEAD phát hành tiếp theo còn mở. Checklist phase và staging/thiết bị thật/owner giữ nguyên.
