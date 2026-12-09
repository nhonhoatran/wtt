---
date: 2026-12-09
scope: phase-05b-docs-and-release-status
status: ready-for-integration
---

# Tài liệu theme A và trạng thái phát hành

## Phạm vi

Tiếp tục theo yêu cầu cook của user. Chỉ chỉnh README và `docs/**`; giữ nguyên các thay đổi tài liệu từ lượt wave 9, không sửa source, kế hoạch hoặc report của agent khác. Đã đọc ck-docs, ck-journal và ck-project-organization; báo cáo tại thư mục phase, journal tại `docs/journals`.

## Đã đối chiếu

- Shared registry: `site.theme`, enum CLASSIC/NATIONAL, mặc định CLASSIC; editor ADMIN hiện qua cơ chế setting có audit hiện có. Không migration hoặc biến môi trường mới.
- Client: theme thiếu/lạ hoặc API lỗi về CLASSIC; font tự host và class NATIONAL có điều kiện. Trạng thái nghiệm thu font/CLS vẫn chờ sửa M2, không gọi theme sẵn sàng phát hành.
- PWA: manifest cache 300 giây; palette dùng chung viewport/manifest/offline, hash worker theo nội dung offline; không đổi chính sách lưu trang/API/tài khoản.
- Lifecycle: worker mới có thể đợi response HTML đang stream của worker cũ; đóng/mở controlled page trong cùng context cho phép activate. Không mô tả cập nhật tức thì trên mọi tab.
- Git/CI: wave 9 đã vào main. CI `eb40207f` thất bại ở Sentry session và fixture login; hai bản sửa `1788dc64`, `c51dc608` đã có kiểm local nhưng cần CI trên HEAD cuối.

## Cập nhật trước nghiệm thu cuối

| File | Thay đổi |
|---|---|
| `docs/public-site.md` | Cửa sổ manifest 5 phút; worker chờ navigation stream và cách hoàn tất cập nhật; giữ QA theme mở |
| `docs/public-site-cache-seo-security.md` | Palette PWA theo theme, hash offline, lifecycle activation; giữ allowlist cache hiện có |
| `docs/development-roadmap.md` | Sửa câu trạng thái CI mới nhất và link tới heading owner ngày 09/12; giữ các block lịch sử có ngày |

Lead xác nhận `run20-final` exit 0: unit 40/40, API 12/12, build 8/8, Playwright 37 passed + 1 intentional mobile Lighthouse skip, axe 72 route/viewport không violation, print 9/9. Chín Lighthouse report đạt 85/90/95 (Performance 97–100, Accessibility/SEO 100), CLS lớn nhất 0,0012659687 và long-title 0,000175907; font-stability 16/16. Runtime POINT/PWA 6/6, core/bản in NATIONAL 14/14 và CLASSIC print 9/9 là các scope trước đó. QA theme đã đạt; theme vẫn chưa merge/push và CI trên HEAD tích hợp chưa chạy.

## Việc tiếp

- Đã nhận kết quả sửa CLS, NATIONAL print và QA cuối; cập nhật README, roadmap, changelog và public-site docs theo đúng phạm vi.
- Chỉ ghi theme đã merge/push và CI xanh khi lead xác nhận SHA/run thực tế.
- Viết journal ngắn về lỗi font fallback, lifecycle worker và bằng chứng trước/sau.
- Kiểm diff, link tài liệu và ký tự ẩn trên phạm vi đã sửa; không chạy test sản phẩm trong vai trò docs.

## Cổng chưa có bằng chứng

Staging chưa có target/domain/quyền truy cập từ cấu hình hoặc kết nối hiện có. Preflight local 47 migration không thay cho staging. SMTP production, backup off-site/mã hóa/RPO, PWA/QR/chấm điểm trên thiết bị thật và xác nhận tham số ELO vẫn thuộc các cổng vận hành còn mở.
