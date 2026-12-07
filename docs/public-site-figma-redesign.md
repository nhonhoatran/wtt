# Site công khai: giao diện theo Figma (2026-11-25)

> Tách từ [Site công khai](./public-site.md) ngày 2026-12-07 (nội dung giữ nguyên). Ghi lại các chỗ giao diện lệch Figma có lý do và kết quả kiểm chứng đợt redesign C1–C11. Tổng quan route và trạng thái chung xem [Site công khai](./public-site.md).

## Giao diện theo Figma (2026-11-25)

Nguồn: hai file Figma "Kamito Tournament – Admin/Client" (chỉ có ảnh mockup, màu và khoảng cách đọc bằng mắt). Phase C1–C11 trong [plan](../plans/261125-0951-figma-ui-redesign-admin-client/plan.md). Mọi con số trong ảnh là dữ liệu mẫu; trang chỉ hiện dữ liệu thật từ API, mục nào chưa có dữ liệu thì ẩn.

### Lệch Figma có lý do

| Figma | Thực tế | Lý do |
|---|---|---|
| Vòng bảng nằm ngay dưới nhánh | Tab "Bảng đấu" riêng, có link "Xem vòng bảng" trên nhánh và "Xem nhánh đấu" trên bảng | Không lặp dữ liệu; mỗi tab có URL, metadata và tag cache riêng |
| Ô "Tìm VĐV trong nhánh" | Không có | Ctrl+F đủ trên desktop; YAGNI |
| Nhãn trận "Tứ kết 1" | "Trận #N" | Số trận là định danh công khai và e2e dùng |
| Tên VĐV đầy đủ trong ô nhánh | Desktop cắt "…" (đủ ở trang trận và `aria-label` của link "Chi tiết"); mobile đủ chỗ | Giữ ô nhánh gọn như Figma |
| Chọn nội dung bằng select (mobile 1-34) | Pill cuộn ngang | Không cần nút gửi form |
| Lọc: select "Trạng thái" cùng pill | Chỉ pill; giữ ô tìm `q` và lọc loại giải | Trùng chức năng; `q`/loại giải là dữ liệu thật mà Figma thiếu |
| Nhóm tháng "· 2 giải" | Chỉ tên tháng | Số sai khi tháng bị cắt giữa hai trang |
| Thẻ giải: số VĐV, thưởng, hạn đăng ký | Số nội dung; ẩn thưởng và hạn đăng ký | API chưa có dữ liệu (Q4) |
| "Trận hôm nay" ở trang chủ | "Trận đang đấu và sắp đấu" | Đúng dữ liệu live + upcoming |
| Ban tổ chức, Tổng trọng tài, trọng tài trận | Ẩn | Chưa có dữ liệu (Q6) |
| Hồ sơ: năm sinh, kiểu cầm vợt, lối đánh | Ẩn | Năm sinh theo luật riêng tư; cầm vợt/lối đánh chưa có dữ liệu (Q7) |
| Hồ sơ: trận sắp tới, thành tích nổi bật, phong độ 10 trận | Ẩn | Cần API mới (Q8); phong độ lặp bảng kết quả |
| Trang trận: ảnh VĐV, hạng và điểm, "Diễn biến trận đấu" | Ẩn | Cần API mới, không bịa dữ liệu |
| "Cách tính điểm →" | Link tới trang tĩnh theo setting `ranking.pointsGuidePageSlug`; ẩn khi trống hoặc trang chưa công bố | Nội dung do BTC viết trong CMS (Q9) |
| Thẻ "Vòng sau" cuối nhánh (mobile 1-34) | Có, chỉ ≤ 640 px: "Vòng sau: Bán kết · 15/03" là link `?round=` tới vòng kế; ẩn ở vòng cuối | Tên vòng và ngày lấy từ trận thật; ngày bỏ khi vòng chưa có giờ |

### Kiểm chứng C11 (2026-11-25)

Lượt kiểm cuối dùng DB `localhost:5433/kamito_tt_phase12_test`, API đã build cổng 3421, Next production cổng 3422, CSP `enforce`, workers 1, retries 0. Lượt Next dev trước đó (cổng 3413/3414) đạt 113/21; số sau đây là lượt production riêng, không cộng trùng.

| Hạng mục | Kết quả |
|---|---|
| Build production | Root `pnpm build`: 9/9 task đạt, 8 task cache, client build mới; 18,372 giây |
| Playwright toàn bộ (desktop 1440 + mobile 390) | 134 ca liệt kê: 119 đạt, 15 bỏ qua theo điều kiện môi trường/viewport, 0 lỗi, 0 flaky; 229,031 giây (desktop 57 đạt/10 bỏ qua, mobile 62 đạt/5 bỏ qua). Sáu ca CSP enforce được thực thi ở production |
| Axe (`accessibility.spec.ts`) | 18 route × vi/en × 2 viewport = 72 lượt, 0 vi phạm ở mọi mức. Route: trang chủ, danh sách giải (có và không `q`), lịch, giải, tab trận, nhánh (có `?round=2`), bảng đấu, hai trang trận (nhánh, bảng), `/rankings`, bảng xếp hạng, hồ sơ VĐV, tin, video, trang tĩnh, liên hệ |
| 390 px không tràn ngang | 10 route: danh sách giải, giải, tab trận, nhánh, nhánh có `?round=2`, bảng đấu, trận, `/rankings`, bảng xếp hạng, hồ sơ VĐV |
| Canonical | `?round=…` và `?ranking=…` không có trong canonical |
| Client unit / in | 188/188; `test:print` 9/9 |
| Root typecheck / lint | 14/14 và 9/9 task đạt; lượt kiểm tiếp sau dọn i18n/token, exit 0 |
| Lighthouse r01 (Performance/Accessibility/SEO) | Home 98/100/100; giải 100/100/100; nhánh 100/100/100; BXH 98/100/100. Bốn route bắt buộc đạt ngưỡng 85/90/95. Danh sách giải tham khảo 99/100/100; trang trận tham khảo 100/100/92, thiếu `meta-description` nên runner sáu route chưa đạt |
| Sau sửa metadata trang trận | Regression mới: trước sửa 3 lỗi/12 đạt; sau sửa metadata + i18n parity 16/16 đạt. Client typecheck/lint/build exit 0, build mới `9vBGS8wTDm5ESGhYCFyEg` |
| Focused trên build cuối | Hai spec `event-pages`, `site-chrome-and-seo`, hai viewport: 68 ca liệt kê, 56 đạt/12 bỏ qua theo điều kiện môi trường/viewport/0 lỗi/0 flaky; 44,023 giây. Có kiểm description/OG/Twitter trang trận vi/en |
| Lighthouse cuối | Home, giải, nhánh, BXH đều 100/100/100; danh sách giải và trang trận tham khảo 99/100/100. Cả sáu đạt ngưỡng 85/90/95, `runtimeError=null` |

Thông báo validation và lỗi gửi liên hệ lấy từ dictionary vi/en; nhãn tin/video dùng lại khóa hiện có. Hai màu cứng cũ của form liên hệ và nút phát video đã đổi sang token. Giữ nguyên kiểm locale, validation, honeypot và luồng gọi API.

Raw: `test-results/261125-c11-public-bedb9d04-2764-4475-8884-842af5e96167/{playwright.log,qa-summary.json}`, `test-results/261125-c11-production-build.log`, `test-results/261125-c11-{client-unit,client-print,root-typecheck,root-lint}.log`. Báo cáo cuối: [tester C11](../plans/261125-0951-figma-ui-redesign-admin-client/reports/tester-261125-client-figma-regression.md). Axe có mục incomplete cần kiểm tay, không phải chứng nhận WCAG đầy đủ.

Trang trận đã bổ sung mô tả theo dictionary từ tên công khai, giải, nội dung, vòng và trạng thái; giữ TBD khi chưa có người đấu, canonical và luồng đọc API. Full suite 119/15 và unit 188 là trên build trước sửa metadata; sau sửa chỉ chạy tập trung như bảng, không gọi đó là full suite mới. Lighthouse 13.6.0 mobile/simulated; raw r01 ở artifact đầu, lượt cuối tại `test-results/261125-c11-public-07f833ec-9bb3-4401-8e02-abcb6df3b3fe/{playwright-results.json,lighthouse/summary.json}`.

Log focused có assertion native Windows `UV_HANDLE_CLOSING` sau test cuối; Playwright exit 0, JSON không có errors/flaky nhưng chưa xác định tiến trình con gây ra. Không gọi log sạch; tiếp tục theo dõi T2. Đã có 28 ảnh 1440/390 tại `reports/screenshots-client/`; mới mở đối chiếu 7 ảnh chính với 10 frame Figma, chưa mở riêng mọi ảnh/PDF. A8 kéo bàn phím/lưới 6 bàn đã đạt ([báo cáo](../plans/reports/tester-261125-a8-browser-gates.md)); `admin-full-flow` sau redesign đạt ngày 2026-11-26 (desktop 8/8 một lượt, mobile 8/8 hai lượt; [báo cáo](../plans/reports/tester-261126-1620-admin-full-flow-after-redesign.md)). C11 giữ `in-progress` vì còn đối chiếu ảnh/PDF và review diff cuối.
