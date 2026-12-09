# Chẩn đoán QA tiếp nối — Theme A

Ngày: 2026-12-09. Phạm vi: đọc source và raw log; không chạy thêm server, build, browser hoặc DB. QA giữ quyền dùng DB/ports. Worktree: `F:/wtt-wt/v5-p05b`, base `9193c5aa`.

## Kết luận

Không có bằng chứng worker sinh sai theme. Lỗi update là kỳ vọng E2E không tính lifecycle của navigation stream. Print là test renderer đồng bộ không hỗ trợ async Server Component. Event Lighthouse có hồi quy CLS thật cần chẩn đoán tiếp; không hạ ngưỡng hoặc gọi lượt cũ là xanh.

## Worker

- `run08-sw-lifecycle/worker-update-diagnostics-decoded.json`: CLASSIC active, NATIONAL waiting/installed; cache NATIONAL có đủ offline HTML + icons và hash khác CLASSIC.
- Sau khi đóng client đang bị control rồi mở probe cùng context: NATIONAL active, waiting rỗng, cache CLASSIC bị xóa.
- `sw-minimal-results.json`: các case none/pending-no-rsc/pending-rsc đều activate; chỉ navigation-stream giữ hai cache và worker waiting.
- Đây là điều kiện lifecycle: [W3C Try Activate](https://w3c.github.io/ServiceWorker/#try-activate) yêu cầu active worker hết pending events kể cả khi waiting worker đã đặt skipWaiting.
- Product hiện network-only cho navigation, bypass API/RSC/live; không có bằng chứng cache dữ liệu riêng tư hoặc điểm live.
- Đề xuất tối thiểu: E2E giữ browser context/storage, xác nhận worker mới installed, đóng controlled page rồi mở trang mới; kiểm controller mới, cache cũ bị xóa, nội dung offline NATIONAL và thử offline/online. Navigation sang offline.html không đủ bằng chứng đã giải phóng toàn bộ document cũ.
- Không thêm forced reload, buffer toàn bộ HTML hoặc ngắt luồng người dùng để ép assertion. Ghi rõ offline palette có thể đổi sau lifecycle của worker.

## Print

- `run07-axe-print/07-print.log`: 8/9 đạt, một lỗi renderToStaticMarkup khi TierBadge chuyển async.
- Source hiện đã đổi bracket-print sang `await renderServerMarkup(...)`; helper dùng renderToReadableStream + allReady và mock public-data CLASSIC ở đúng data boundary.
- Cần tester chạy lại 9/9; log sync cũ không mô tả source hiện tại. Không đổi production TierBadge chỉ vì test renderer legacy.

## Lighthouse / CLS

Raw: `run06-core/theme-browser/site-theme-NATIONAL-mobile-Lighthouse-release-audit-desktop/lighthouse/*.report.json`.

| Route | Performance | CLS | LCP ms |
|---|---:|---:|---:|
| home | 98 | 0.000300 | 768 |
| event | 83 | 0.265976 | 766 |
| draw | 88 | 0.185695 | 960 |
| rankings | 96 | 0.000432 | 841 |

Accessibility/SEO 100 trên cả bốn. Event không đạt ngưỡng 85; nguồn shift là `main#content > div.container`. Event report gợi ý webfont; draw cũng cùng container shift nhưng không ghi font cause. Filmstrip giữ lại cho thấy event hero đã có ở frame750ms, vị trí thay đổi tiếp ở frame1125ms; cần observer CLASSIC/NATIONAL và vị trí hero trước/sau để phân biệt font wrap với async hero streaming. Source font variable đã chứa Be Vietnam Pro Fallback có size-adjust; không kết luận thiếu fallback chỉ từ CLS.

Kết quả observer mới của tester (network150ms/200KBps, CPU4×): CLASSIC không shift; NATIONAL CLS0.2672. Hero đã tồn tại trước khi font tải; Arial có sẵn. Status pill ở fallback xuống hàng (x16,y162), sau khi font thật tải lại vừa cùng hàng (x296,y131); hero/container đi lên31px. Vì vậy nguyên nhân xác nhận là font fallback khác độ rộng gây wrap ở hàng badge, không phải async TierBadge stream hoặc thiếu Arial.

Kế hoạch sửa tối thiểu đang được reviewer đánh giá từ đo width/font fallback; giữ ngưỡng Lighthouse và không đổi CLASSIC. Debugger không sửa source hoặc chạy thêm runtime.

## Tích hợp CI fixes

- `1788dc64`: shared error-tracking + unit và API collector spec.
- `c51dc608`: Playwright config + fixture admin + isolation spec.
- Sáu file trên không giao với theme diff; content-settings không giao content-admin.
- So toàn bộ main fixes từ base: lock/workspace là giao duy nhất; `pnpm-workspace.yaml` và `pnpm-lock.yaml` ở root/theme hiện byte-identical (git diff --no-index exit0).
- Không thấy xung đột tích hợp từ source. CI mới sau integration vẫn bắt buộc; không kế thừa trạng thái CI từ targeted pass.

## Còn mở

Tester xác minh SW lifecycle test sau chỉnh, print9/9 và khắc phục font fallback gây wrap rồi chạy lại Lighthouse. Không có product edit hoặc thay dữ liệu ở lượt chẩn đoán này.

