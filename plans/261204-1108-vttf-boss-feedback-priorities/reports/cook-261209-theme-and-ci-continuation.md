---
date: 2026-12-09
scope: phase-05b-runtime-qa-and-final-ci
status: in-progress
---

# Tiếp tục theme A và cổng CI

## Phạm vi đã chốt

User yêu cầu "ok cook tiếp tục" sau báo cáo tiến độ và thứ tự QA theme → tích hợp hai bản sửa CI → CI xanh → nghiệm thu staging. Tiếp tục kế hoạch 05b đã chọn A và đã review; không mở lại quyết định A/B/C. Root `main` bắt đầu ở `c51dc608`, hơn remote `eb40207f` hai commit đã review. Giữ mọi thay đổi docs/plans đang có; theme ở worktree `F:/wtt-wt/v5-p05b`, gốc `9193c5aa`.

## Công việc

- [x] Đọc lại plan, review, Git, hướng dẫn Next.js và các bằng chứng đã giữ.
- [x] Giao tester, reviewer và debugger độc lập theo ck-cook; tester sở hữu DB test/Redis và cổng runtime.
- [ ] Hoàn tất print, theme runtime/PWA, axe, ảnh vi/en 390/1440, Lighthouse và so CLS với CLASSIC.
- [ ] Sửa nguyên nhân đã chứng minh nếu có; reviewer duyệt trước thay đổi sản phẩm, QA lại đúng phạm vi.
- [ ] Đồng bộ toàn bộ phase của kế hoạch, docs và journal theo bằng chứng.
- [ ] Commit theme, tích hợp với hai bản sửa CI, push HEAD cuối và theo CI thực tế đến kết luận.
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

Runner `run20-final` đã thực thi trên DB `_test` riêng. Các bước migrate 47, seed, client unit 40/40, typecheck, lint, build API/worker/client và API public-site 12/12 đã đạt. Browser, Lighthouse, axe và print còn đang chạy tại thời điểm ghi mục này. Tester độc lập kiểm raw artifacts; không diễn giải bằng chứng trước sửa thành kết luận sau sửa.
