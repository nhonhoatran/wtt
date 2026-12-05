# Site công khai — Kamito (phase 08, 10–12)

> Bổ sung 2026-12-03 (W7, P34a `a26b465`, P34b `14ca4e9`): tên đội trên mọi trang, trang trận đồng đội có trận con và đội hình (chỉ khi đã bắt đầu), trang đội `/events/:slug/teams/:teamSlug`. Xem [mục W7](#đội-và-trận-đồng-đội-w7-p34b).
> Bổ sung 2026-12-02 (W5, P27e): bảng suất tốt nhất ở cuối trang bảng đấu, trận tranh hạng Ba dưới chung kết trên nhánh (điện thoại: chip riêng; khi in: cùng tờ chung kết), nhãn đường đi của trận và copy vi/en. Xem [mục Bảng suất tốt nhất và trận tranh hạng Ba (W5, P27e)](#bảng-suất-tốt-nhất-và-trận-tranh-hạng-ba-w5-p27e).
> Bổ sung 2026-12-01 (W3, P19–P20): trận kế tiếp và theo dõi VĐV trên hồ sơ và `/players`; lịch thi đấu của tôi và báo đổi giờ/bàn trên `/account`; giờ tiếng Việt in `dd/MM HH:mm`. Xem [mục Trận kế tiếp và theo dõi](#trận-kế-tiếp-và-theo-dõi-vđv-w3-p19) và [mục Tài khoản: trận của tôi](#tài-khoản-trận-của-tôi-và-báo-đổi-lịch-w3-p20).
> Bổ sung 2026-12-01 (W3, P18): tự làm mới trang giải đang diễn ra, bảng TV `/events/:slug/board`, Refresh khi bị giới hạn tốc độ; xem [mục Tự làm mới và bảng TV](#tự-làm-mới-và-bảng-tv-w3-p18). Dải kết quả làm mới khi bắt đầu/lưu/hủy trận (W3, P16).
> Bổ sung 2026-11-28 (phase 09): tài khoản người xem và sáu trang tài khoản, xem [mục Tài khoản người xem](#tài-khoản-người-xem). Cập nhật: 2026-11-20 · Target DB test riêng đã xác nhận: 132 API test/21 spec; full public trước sửa metadata 96 đạt/8 skip, focused SEO/axe trên build cuối 27 đạt/5 skip và 36 axe scan không violation. Lát cắt ADMIN API → operator confirm → BullMQ → SSR đã cache đạt 133 ms. Lighthouse mobile bốn route đạt Performance 99–100, Accessibility/SEO 100; tải nhẹ có packet riêng. Đủ 18 migration trên `localhost:5433/kamito_tt_phase12_test`, không áp migration mới vào dev/staging. Staging, M1/M2 và hạ tầng phát hành chưa được nghiệm thu. Kết quả theo đợt ở [changelog](./project-changelog.md).
> Bổ sung phase 12: metadata Twitter, JSON-LD `SportsEvent` và header bảo mật đã có trong mã nguồn. CSP vẫn là report-only; chưa có báo cáo vi phạm staging để nghiệm thu chuyển sang enforce.
> Nguồn đối chiếu: `apps/client/src/app/[locale]/`, `apps/client/src/lib/`, `apps/client/src/proxy.ts`, `apps/client/next.config.ts`, `apps/api/src/modules/{public-events,public-competition,public-rankings,public-players,public-content}/`, `apps/client/tests/e2e/`.
> Kiến trúc chung xem [system-architecture.md](./architecture-competition-and-public.md#site-công-khai-phase-08). Biến môi trường và chạy Playwright xem [deployment-guide.md](./deployment-guide.md#playwright-e2e-client). Kế hoạch: `plans/261111-1512-kamito-table-tennis-tournament-platform/phase-08-public-site-shell-event-pages-and-bracket-ui.md`.

## Contents
- [Tổng quan](#tổng-quan)
- [Trạng thái](#trạng-thái)
- [Route](#route)
- [Tìm kiếm](#tìm-kiếm)
- [API công khai](#api-công-khai)
- [Nội dung công khai (phase 11)](#nội-dung-công-khai-phase-11)
- [Nhãn vòng trên site (phase 05)](#nhãn-vòng-trên-site-phase-05)
- [Tổng số ván trên site (nhóm C)](#tổng-số-ván-trên-site-nhóm-c)
- [Xếp hạng và hồ sơ VĐV (phase 10)](#xếp-hạng-và-hồ-sơ-vđv-phase-10)
- [Tài khoản người xem](#tài-khoản-người-xem)
- [Tự làm mới và bảng TV (W3, P18)](#tự-làm-mới-và-bảng-tv-w3-p18)
- [Trận kế tiếp và theo dõi VĐV (W3, P19)](#trận-kế-tiếp-và-theo-dõi-vđv-w3-p19)
- [Tài khoản: trận của tôi và báo đổi lịch (W3, P20)](#tài-khoản-trận-của-tôi-và-báo-đổi-lịch-w3-p20)
- [Bảng suất tốt nhất và trận tranh hạng Ba (W5, P27e)](#bảng-suất-tốt-nhất-và-trận-tranh-hạng-ba-w5-p27e)
- [Tổng trọng tài trong thông tin giải (W6, P30f)](#tổng-trọng-tài-trong-thông-tin-giải-w6-p30f)
- [Đội và trận đồng đội (W7, P34b)](#đội-và-trận-đồng-đội-w7-p34b)
- [Thương hiệu VTTF (V1, P01b)](#thương-hiệu-vttf-v1-p01b)
- [Dữ liệu và cache](#dữ-liệu-và-cache)
- [Proxy: locale, chặn revalidate, rate limit](#proxy-locale-chặn-revalidate-rate-limit)
- [SEO: metadata, sitemap, robots](#seo-metadata-sitemap-robots)
- [In ấn](#in-ấn)
- [Content-Security-Policy](#content-security-policy)
- [Việc còn mở](#việc-còn-mở)

## Tổng quan

Site công khai gồm danh sách và lịch giải, trang giải (6 tab), trận, nhánh và bảng đấu, bảng xếp hạng, danh sách và hồ sơ VĐV, tin, video, trang tĩnh và form liên hệ. Toàn bộ trang là Server Component trong Next.js (App Router), render HTML ở server. Dữ liệu đọc qua API `/api/v1/public/*` bằng secret nội bộ; trình duyệt không gọi API trực tiếp.

Nguyên tắc:
- Lọc, tìm kiếm, phân trang đều do server xử lý. Lọc là `<form method="get">`, phân trang là link thật. Không tải toàn bộ danh sách về trình duyệt.
- Tab là route con (`/events/:slug/draws/...`), không phải query. Mỗi tab có URL, metadata và tag cache riêng.
- Tab không có dữ liệu thì ẩn (không có vòng bảng thì không có tab Bảng đấu).
- Hai ngôn ngữ `vi` (mặc định) và `en`. Dữ liệu dùng `xxxEn ?? xxx`, thiếu bản en thì hiện bản vi.

## Trạng thái

| Hạng mục | Đợt | Trạng thái |
|---|---|---|
| API public: events, calendar, event, info, matches, match, groups, entries, results/strip; draws; site, sitemap; schedule | 1, 3, bổ sung 2026-11-15 | Đã triển khai; API lịch dùng whitelist `PublicSchedule`, phạm vi công khai và bộ lọc phía server |
| i18n vi/en, chuyển hướng locale, `proxy.ts` | 1 | Xong |
| Header, footer, dải kết quả, locale switcher | 2 | Xong |
| Danh sách giải, lịch giải (theo tháng) | 2 | Xong |
| Trang giải: `EventShell` (hero + tab) và 6 tab | 2 | Xong. Tab Thông tin hiện lịch session/bàn và `infoBody` khi có; lịch vẫn hiện khi không có rich text |
| Trang trận | 2 | Xong. Đứng ngoài `EventShell` |
| Trang chủ (giải nổi bật, đang và sắp diễn ra) | 2 và phase 11 | Đã thay bản tạm bằng các khối CMS, xếp hạng và tài trợ có cấu hình. Khối trận đang và sắp diễn ra dùng chung `loadNowAndNext` với trang giải (phase 40d, chờ merge) |
| Bản in nhánh (`@media print`, `@page bracket`) | 3 | Xong |
| Metadata, canonical, hreflang, OG, sitemap, robots | 3; bổ sung phase 12 | Đã triển khai; Twitter card và JSON-LD `SportsEvent` bổ sung trong phase 12. Phạm vi sitemap và các mục còn mở xem mục SEO |
| Rate limit công khai, CSP report-only | 3 + bổ sung | Redis atomic dùng chung; bộ đếm cục bộ dự phòng khi Redis lỗi |
| Playwright e2e | 2026-11-20, production local | Full-03 trước sửa metadata: 104 ca, 96 đạt/8 skip. Build metadata cuối: focused SEO/axe 32 ca, 27 đạt/5 skip. Cả hai 0 lỗi/0 flaky, desktop 1440×900 và mobile 390×844, workers 1, retries 0 |
| Lịch theo session/bàn, bản in lịch | Bổ sung 2026-11-15 | Đã triển khai trên dữ liệu phase 07. API tích hợp 24 test/3 spec đạt; Playwright lịch 5 đạt/1 bỏ qua có chủ đích (PDF mobile) ([scheduling](./scheduling.md)) |
| Bảng xếp hạng, danh sách và hồ sơ VĐV | Phase 10, 2026-11-17 | Đã triển khai SSR, lọc/phân trang ở server, chi tiết điểm native `<details>`, URL hồ sơ không chứa tên thật |
| Điểm xếp hạng theo vòng ở tab Thông tin | Phase 10, 2026-11-17 | Lấy phiên bản quy tắc có hiệu lực tại ngày kết thúc giải, chỉ cho nội dung gắn bảng đang bật |
| Tin, video, trang tĩnh, liên hệ, tài trợ và các khối trang chủ | Phase 11, 2026-11-19–20 | Mã nguồn và kiểm local thật đạt trong phạm vi báo cáo; 18 migration chỉ áp dụng DB test, chưa áp hai migration CMS mới vào dev/staging |
| API thật phase 08–12 | 2026-11-20 | 132 ca duy nhất/21 spec đạt, gồm 5 publishing/sweep/retention; chưa phải toàn bộ API hoặc ma trận CMS |
| Axe public | 2026-11-20, build sau sửa accessibility | 36 scan: chín route × vi/en × hai viewport; 0 critical/serious/moderate/minor/unknown, vẫn lưu incomplete rules để kiểm thủ công |
| Lighthouse mobile | 2026-11-20, build metadata cuối | Bốn core route đạt ngưỡng 85/90/95; Performance 99–100, Accessibility/SEO 100; production local, chưa phải staging |
| Smoke trang giải | 2026-11-20, local qua WSL gateway | Cấu hình 5 arrival/s × 120 s: 600 HTTP 200, 0 failed/5xx/drop; raw rate 4,659/s, p95 14,125 ms. Chỉ GET HTML trang giải có cache |
| Lát cắt local API → BullMQ → SSR | 2026-11-20 | ADMIN tạo/công bố giải và bốn entry, operator chốt trận; SSR nhánh/trận cập nhật 133 ms. Không phải full UI tám bước hoặc staging M1 |
| UI công khai Phase 11 với API mẫu | 2026-11-19 | 7 route × 2 viewport (1440/390): 14/14 lượt trang và các tương tác đạt, không có `pageerror`; đã mở ảnh kiểm trực quan ([báo cáo](../plans/reports/tester-261119-phase-11-cms-mock-ui.md)) |
| UI admin Phase 11 với API/media mẫu | 2026-11-19 | 8/8 ca browser đạt; kiểm thêm payload lưu/nạp form 4/4 đạt, không có `pageerror` ([báo cáo](../plans/reports/tester-261119-phase-11-admin-mock-ui.md)) |
| Redesign theo Figma (C1–C11) | 2026-11-25 | Build production đạt; full public 119/15 trước sửa metadata, focused sau sửa 56/12, cả hai 0 lỗi/0 flaky. Axe 72 lượt 0 vi phạm; Lighthouse cuối bốn route bắt buộc 100/100/100. Admin-full-flow đạt 2026-11-26; C11 còn kiểm ảnh/PDF đầy đủ. Xem mục [Giao diện theo Figma](#giao-diện-theo-figma-2026-11-25) |
| Bảng suất tốt nhất trên trang bảng đấu, trận tranh hạng Ba trên nhánh, đường đi của trận (W5, P27e) | 2026-12-02 | Đã commit (`0289ca3`), có trên `main`. Cổng W5 chưa chạy, chưa có kết quả xanh. Xem [mục W5](#bảng-suất-tốt-nhất-và-trận-tranh-hạng-ba-w5-p27e) |
| Mốc M1 (deploy staging, Playwright trên staging) | — | Chưa làm |

Bằng chứng mới: [API thật](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/tester-261120-real-api.md), [public E2E/axe](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/tester-261120-real-public-and-axe.md), [lát cắt 5 giây](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/tester-261120-local-vertical-slice.md), [review độc lập](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/code-reviewer-261120-real-services.md). Browser dùng API/DB/Redis thật; chỉ tài liệu iframe YouTube sau click được fixture để không phụ thuộc bên thứ ba. Không suy kết quả này thành toàn site/admin hoặc nghiệm thu staging.

Lighthouse r01 phát hiện thiếu mô tả SEO ở home và giải/nhánh không có summary, nên SEO 92 chưa đạt ngưỡng 95. Đã thêm copy home/template event trong dictionary vi/en; event giữ summary đã biên tập, EN trống fallback VI, cả hai null/rỗng/whitespace mới sinh mô tả theo title/tên giải. Generic metadata/canonical/hreflang giữ nguyên. Client unit sau sửa **83/83**, metadata riêng **12/12**; browser focused sau build **27/5 skip**, mô tả standard/OG/Twitter và 36 axe scan đạt. Đây là lượt focused, không cộng trùng với full-03.

Lighthouse **13.6.0**, lượt **r02**, `formFactor=mobile`, `throttlingMethod=simulate`, production local cổng 3314; giữ ngưỡng **85/90/95**, exit 0 và mọi `runtimeError=null`:

| Route | Performance | Accessibility | SEO |
|---|---:|---:|---:|
| `/vi` | 100 | 100 | 100 |
| `/vi/events/<fixture>` | 99 | 100 | 100 |
| `/vi/events/<fixture>/draws/MS` | 100 | 100 | 100 |
| `/vi/rankings/<fixture>` | 100 | 100 | 100 |

Raw JSON/HTML và summary tại `apps/client/test-results/261120-real-lighthouse/r02/`; r01 vẫn giữ ba kết quả SEO 92 và native crash route BXH không có LHR. Không suy điểm local trên fixture thành dữ liệu phát hành hoặc network/container staging.

Lệnh, cấu hình mobile và lịch sử trước/sau sửa: [Lighthouse local](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/tester-261120-real-lighthouse.md).

Smoke k6 sau Lighthouse dùng image có sẵn, không pull/cài thêm, GET trang giải local qua WSL gateway. Bốn threshold đạt: 600 request/iteration, 600 check HTTP 200; 0 request failed, 0 phản hồi 5xx, 0 dropped iteration. **5/s trong 120 s là cấu hình scenario**, raw aggregate rate **4,659093/s**; p95 **14,125 ms**, p99 **30,986 ms**, max **79,964 ms**. Không đo font/ảnh/script/hydration hoặc dữ liệu staging. [Báo cáo smoke](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/tester-261120-real-smoke.md).

Đóng lượt kiểm: exact retained fixture IDs được đối chiếu trước/sau, mọi count về 0; API/client tạm dừng theo identity, cổng 3313/3314 không còn listener, world file đã gỡ và `.env` hash khớp đầu lượt. PostgreSQL/Redis giữ nguyên. Việc này không chứng minh đã dọn mọi fixture dở của batch native crash; không xóa dữ liệu không xác định chủ sở hữu. Artifact cleanup trong báo cáo public/axe.

## Route

Thư mục `apps/client/src/app/[locale]/`. Mọi route nhận `[locale]` là `vi` hoặc `en`.

| Route | Tham số query | Hàm dữ liệu (`lib/public-data.ts`) | Ghi chú |
|---|---|---|---|
| `/` | `ranking` (mã bảng của khối top VĐV) | `getHomeContent`, `getSiteName` | Các khối bật/tắt bằng setting; top xếp hạng nằm trong payload trang chủ. `ranking` chỉ chọn tab hiển thị, mã lạ hoặc lặp thì về bảng đầu; không vào canonical hay khóa cache |
| `/events` | `q`, `tier`, `type`, `year`, `status`, `page` | `getEventList` | `q` có → không cache |
| `/search` | `q` | `getEventList`, `getPlayerList` | Tìm song song giải/VĐV, không cache; rỗng không gọi API, metadata `noindex` |
| `/events/calendar` | `year`, `tier` | `getEventCalendar` | Nhóm theo tháng |
| `/events/:slug` | — | `getEvent` | Tab Tổng quan |
| `/events/:slug/info` | `session`, `table` (mã công khai) | `getEventInfo`, `getSchedule`, `getEventRankingPoints` | Lịch và điểm theo vòng; vẫn mở khi chỉ có bảng điểm |
| `/events/:slug/board` | `session` (mã session của giải) | `getSchedule` | Bảng TV công khai, `noindex`, luôn tự làm mới. Xem [Tự làm mới và bảng TV](#tự-làm-mới-và-bảng-tv-w3-p18) |
| `/events/:slug/matches` | `state` (live, completed, upcoming), `sub`, `date`, `q`, `page` | `getMatches` | `q` có → không cache |
| `/events/:slug/matches/:matchNo` | — | `getMatch` | Trang trận |
| Dải kết quả (header, mọi trang) | — | `getResultsStrip` | `GET /results/strip` |
| `/events/:slug/draws/:subEventCode` | `draw` (`main`, `qualifying`), `round` (một nhánh) hoặc `round<nhánh>` (nhiều nhánh) | `getBracket` | Gọi API với `kind=`. `round` chỉ chọn vòng hiện trên điện thoại (≤ 640 px: chip vòng, thẻ "Vòng sau"); desktop và bản in luôn đủ vòng; giá trị sai thì về vòng mặc định (vòng đầu còn trận chưa xong). Không vào canonical hay khóa cache |
| `/events/:slug/draws` | — | — | Chỉ chuyển hướng tới nội dung đầu tiên có nhánh |
| `/events/:slug/groups/:subEventCode` | — | `getGroups` | Bảng đấu; bảng suất tốt nhất ở cuối lưới khi có dòng (W5) |
| `/events/:slug/groups` | — | — | Chỉ chuyển hướng |
| `/events/:slug/players/:subEventCode` | `stage`, `page` | `getEntries` | Danh sách VĐV |
| `/events/:slug/players` | — | — | Chỉ chuyển hướng |
| `/events/:slug/teams/:teamSlug` | — | `getTeam` | Trang đội (W7). Xem [Đội và trận đồng đội](#đội-và-trận-đồng-đội-w7-p34b) |
| `/rankings` | `kind` (`singles`, `doubles`) | `getRankings` | Top N theo bảng đang bật, N lấy từ setting |
| `/rankings/:listCode` | `q`, `club`, `page` | `getRankingList` | Kỳ đã công bố mới nhất, giữ hạng gốc khi lọc; `q` có → không cache |
| `/players` | `q`, `gender`, `club`, `page`, `sort=name|rank` | `getPlayerList` | Chỉ hồ sơ đang hoạt động, công khai và chưa gộp; `q` có → không cache. Đầu trang có chip VĐV đang theo dõi (theo trình duyệt) |
| `/players/:slug` | `page` (kết quả) | `getPlayerProfile`, `getPlayerResults`, `getPlayerUpcoming` | URL chuẩn `p-<UUID>`; slug cũ/đã gộp chuyển 301 tới hồ sơ đích công khai. Có mục "Trận kế tiếp" và nút theo dõi |
| `/news` | `category`, `page` | `getArticles` | Lọc và phân trang SSR; khi lọc chuyên mục thì không cache |
| `/news/:slug` | — | `getArticle` | Nội dung rich text đã sanitize |
| `/videos` | `page` | `getVideos` | Phân trang SSR |
| `/videos/:slug` | — | `getVideo` | Iframe chỉ tải sau khi người dùng bấm phát |
| `/pages/:slug` | — | `getStaticPage` | Trang tĩnh đã công bố |
| `/account` | — | `getPublicSession` (`lib/public-auth/public-session.ts`), `getMyMatches` (`lib/public-account/account-loaders.ts`) | Cần đăng nhập; không có phiên thì chuyển về `sign-in`. Không cache, `noindex`. Có mục "Lịch thi đấu của tôi" |
| `/account/register/:eventSlug` | — | `getRegistrationContext` (`lib/public-account/account-loaders.ts`) | Cần đăng nhập; không có phiên thì chuyển `sign-in?next=`. Slug không có giải thì 404. `noindex`, không cache |
| `/sign-in`, `/sign-up`, `/forgot-password` | — | Server Action (`lib/public-auth/`) | Form tài khoản người xem. `noindex`, không cache |
| `/verify-email`, `/reset-password` | — | Server Action, token đọc từ `#token=` | Token nằm ở fragment. `noindex`, không cache |
| `/contact` | — | Server Action → API | Next proxy trả HTTP 429 khi vượt hạn mức theo IP; API kiểm tra bổ sung |
| `not-found.tsx`, `error.tsx` | — | — | Trang lỗi theo locale. Chữ lấy từ `i18n/boundary-copy.ts`, không tải cả dictionary vào trình duyệt (phase 40d) |

Quy tắc chung:
- Tham số URL đi qua `toQuery` (`lib/public-query.ts`) trước khi gọi API. Giá trị không hợp lệ bị bỏ, không gửi đi. Nhờ vậy URL rác không tạo ra mục cache mới.
- Slug và mã nội dung qua `PUBLIC_URL_PART_PATTERN` (1–128 ký tự chữ, số, `_`, `-`). Sai thì 404 trước khi gọi API.
- Slug `calendar` là slug dành riêng (API chặn tạo giải có slug này).
- Trang không có dữ liệu hoặc chưa công bố thì `notFound()`.
- Tab Trận tự chọn trạng thái có dữ liệu: giải đang diễn ra thử live → upcoming → completed, dừng ngay khi có trận; URL chọn state rõ ràng được giữ kể cả rỗng. Bộ lọc ngày là date input có min/max theo giải, server bỏ ngày sai/lặp/ngoài biên trước khi tạo cached query; không còn giới hạn 62 ngày. Nội dung chỉ có vòng loại thì mở thẳng vòng loại.

## Tìm kiếm

`/vi/search` và `/en/search` mở từ biểu tượng tìm kiếm header desktop hoặc menu mobile. Form GET nhận `q`, trim và giới hạn bằng `PUBLIC_SEARCH_MAX_LENGTH`; tham số lặp hoặc không được khai báo bị bỏ. Không có từ khóa thì hiện hướng dẫn, không gọi API liệt kê giải hay VĐV.

Có từ khóa: SSR gọi `getEventList(query, true)` và `getPlayerList(query, true)` song song, dùng whitelist/phạm vi công khai sẵn có. Hai khối giữ tổng kết quả và link "xem tất cả" tới danh sách tương ứng với cùng `q`; phân trang tiếp ở các trang danh sách. Một nguồn lỗi thì khối còn lại vẫn hoạt động, khối lỗi có thông báo theo locale. Không thêm tìm tin hoặc API full-text.

Dữ liệu tìm dùng `policy: none`/`cache: no-store`, chịu bucket search hiện có trong proxy; canonical/alternates không chứa từ khóa và metadata `noindex, follow`. Quyền riêng tư hồ sơ VĐV, tên công khai và cổng consent giữ theo serializer đang dùng. Unit route 8/8 và review độc lập đạt; kiểm production browser mới được ghi riêng trong [plan hiện tại](../plans/261127-debt-closure/plan.md), không suy từ unit mock. [Review](../plans/reports/code-review-261127-debt-closure-search-runner.md).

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

## API công khai

Tiền tố `/api/v1/public`. Các API đọc nội dung dùng `GET`, `@Public()`, kiểm secret bằng `SsrInternalGuard`; gửi form liên hệ dùng `POST` với cùng guard. Controller nằm trong các module `public-events`, `public-competition`, `public-rankings`, `public-players`, `public-content`.

| Đường dẫn | Ghi chú |
|---|---|
| `events` | Danh sách thẻ gọn. Cỡ trang lấy từ `public.listPageSize` (mặc định 24, admin đổi được). Giải sắp tới xếp ngày tăng; các danh sách khác ngày giảm |
| `events/calendar` | Nhóm theo tháng |
| `events/:slug` | Giải, nội dung, tab khả dụng, nhà vô địch, số trận đã đấu, `days` (ngày có trận công khai kèm các buổi), `venue.address`, `venue.mapUrl` |
| `events/:slug/info` | `infoBody` đã sanitize lại khi trả |
| `events/:slug/schedule` | `session`, `table`; session → bàn → trận. Chỉ trả ô đủ session + bàn + giờ, trận công khai, không BYE; mã lạ hợp lệ cho danh sách rỗng |
| `events/:slug/matches` | Lọc `state`, `sub`, `date`, `q`. Không trả trận BYE |
| `events/:slug/matches/:matchNo` | Chi tiết trận |
| `events/:slug/draws/:subEventCode` | `kind=main` (mặc định) hoặc `qualifying` |
| `events/:slug/groups/:subEventCode` | Bảng, BXH, trận bảng |
| `events/:slug/entries/:subEventCode` | `stage`, `page`. Không trả SĐT, email, ngày sinh |
| `results/strip` | Trận `LIVE` và `OFFICIAL` gần nhất của giải đang diễn ra |
| `site` | Tên site (`site.name`), cấu hình rate limit và `display` (menu, mạng xã hội, giới thiệu ngắn, link đăng ký, ngưỡng "sắp hết hạn"). Cache theo tag `settings` |
| `sitemap` | Dữ liệu slug/ngày sửa của giải, tin, video và trang tĩnh đã công bố; tab/nội dung giải khả dụng và trận `OFFICIAL` chưa void thuộc phạm vi công khai. Client dựng URL sitemap từ payload này |
| `rankings` | Bảng đang bật và top N của kỳ `PUBLISHED` mới nhất; overview không tải breakdown |
| `rankings/:listCode` | `page`, `pageSize` (trần kỹ thuật 100), `q`, `club`; trả đủ breakdown của các dòng trong trang |
| `players` | `q`, `gender`, `club`, `page`, `sort=name|rank`; tìm, sắp xếp trước phân trang ở PostgreSQL |
| `players/:slug` | Hồ sơ và hạng hiện tại; slug cũ/đã gộp trả `{redirectTo}` là slug chuẩn |
| `players/:slug/results` | `page`; chỉ trận `OFFICIAL`, không BYE, không void, trong giải và draw công khai |
| `players/:slug/upcoming` | Tối đa 3 trận, LIVE trước; `data` là `null` khi VĐV không có hồ sơ công khai. Xem [Trận kế tiếp](#trận-kế-tiếp-và-theo-dõi-vđv-w3-p19) |
| `events/:slug/ranking-points` | Quy tắc điểm theo vòng có `effectiveFrom <= endDate`, chọn phiên bản mới nhất cho từng ô |
| `articles`, `articles/:slug` | Lọc chuyên mục, phân trang server; chỉ trả bài `PUBLISHED` đã tới giờ đăng |
| `videos`, `videos/:slug` | Phân trang server; dữ liệu video dùng provider và mã nhúng đã kiểm tra phía API |
| `pages/:slug`, `footer`, `sponsors`, `home`, `events/:slug/content` | Trang tĩnh, footer, tài trợ, khối trang chủ và tin/video/tài trợ liên quan giải |
| `contact` (POST) | Honeypot, validation, rate limit theo IP đã xác minh; lưu hash IP có salt, không lưu IP thô |

### Trường bổ sung cho giao diện mới

- `events` (thẻ giải): `subEvents` theo thứ tự hiển thị (mã và tên). Lấy bằng select lồng, không thêm query theo từng giải. Chi tiết giải: mỗi `subEvents[]` có `competitorKind` (`SINGLES` hoặc `DOUBLES`).
- Thẻ trận và trận trên nhánh: `table` (`code`, `displayName` có thể `null`), `null` khi trận chưa xếp bàn. Chi tiết trận có thêm `session` (`code`, `name`, `nameEn` có thể `null`).
- `events/:slug`: `venue.address`; `venue.mapUrl` chỉ trả khi là URL https, ngược lại `null`. `days` gồm các ngày có ít nhất một trận công khai, theo lịch của giải.
- `home`: `heroEventSlug` theo thứ tự giải ghim (`home.featuredEventId`, phải là giải công khai) rồi giải nổi bật còn diễn ra đầu tiên rồi giải còn diễn ra đầu tiên; `null` khi khối hero tắt hoặc không có giải phù hợp.
- `players/:slug`: `record` (`wins`, `losses`) tính trên đúng tập trận của danh sách kết quả.
- Nhánh đấu `events/:slug/draws/:subEventCode` (W5, P27a/P29c): `sections[].thirdPlace` là vòng 3P hoặc `null` khi không có trận tranh hạng Ba. Vòng này không nằm trong `sections[].rounds`, nên chung kết vẫn là phần tử cuối của `rounds`. Cấu trúc: [draws-and-groups](./draws-and-groups.md#trận-tranh-hạng-ba).
- Bảng đấu `events/:slug/groups/:subEventCode` (W5): trường `bestPlaced` là `null` khi không có suất tốt nhất. Khi có, `rows` chỉ hiện khi mọi bảng đã có ứng viên (không có mã VĐV, chỉ có `side`); `qualified` và `byLot` chỉ bật khi đã chốt. Giao diện đọc trường này từ P27e, xem [mục W5](#bảng-suất-tốt-nhất-và-trận-tranh-hạng-ba-w5-p27e). Quy tắc: [draws-and-groups](./draws-and-groups.md#xếp-hạng-suất-tốt-nhất-q4-q5).
- Cả hai trường luôn có mặt trong payload. Client đọc bằng `?? null` (`groups/[subEventCode]/page.tsx`, `bracket-board.tsx`) vì bản cache cũ có thể chưa có trường.

Setting hiển thị (nhóm `display` trên `/settings`, trả qua `site.display`): `site.nav.items` (key menu không trùng, nhãn tuỳ chọn), `site.socialLinks` (nền tảng trong danh sách cố định, URL https), `site.tagline` (hai ngôn ngữ, `null` thì ẩn), `site.registrationUrl` (https, rỗng thì ẩn nút). Ngưỡng nhãn "sắp hết hạn" là `ranking.expiringSoonDays` (nhóm `ranking`, 0 đến 365, 0 là tắt). `site.display` còn trả `rankingPointsGuideSlug` (từ `ranking.pointsGuidePageSlug`; `null` thì ẩn link "Cách tính điểm" ở trang xếp hạng, có slug nhưng trang chưa công bố thì cũng ẩn), `matchRelatedLimit` (từ `public.matchRelatedLimit`, 1 đến 12, số trận liên quan ở cột bên trang trận) và `timezone` (dùng lại `event.defaultTimezone`; site công khai tính "hôm nay" theo múi giờ này, ví dụ nhãn "sắp hết hạn"). Hai công tắc ở trang trận (nhóm `display`): `public.match.showSummary` (mặc định tắt, dòng "Tóm tắt" dưới bảng điểm bị ẩn) và `public.match.showPath` (mặc định bật, mục "Đường đến trận này"); `site.display` trả `showMatchSummary` và `showMatchPath`, trang trận đọc qua `loadMatchContext`, mất kết nối API thì dùng mặc định; thành phần vẫn giữ, chỉ ẩn khi hiển thị. Mọi giá trị mặc định chỉ là ví dụ; các setting này đi qua `settings.update` nên có audit và làm mới tag `settings`.

Quy tắc phạm vi và trả về:
- Các query giải và thi đấu đi qua predicate dùng chung `publicScope` (`modules/public-scope/public-scope.ts`): giải `PUBLISHED` và không hủy, draw `PUBLISHED`, entry `CONFIRMED`, trận thuộc draw đã công bố. CMS dùng trạng thái công bố và thời điểm đăng riêng.
- Số liệu và danh sách trận dùng `isRealMatch`, `isPlayedMatch` (`packages/shared/src/match-predicates.ts`).
- Không công khai: 200 `{data: null}` (giải nháp/hủy, slug lạ, draw chưa công bố, hồ sơ ẩn). `publicGet` lưu cả kết quả null trong cache chung; trang Next chuyển thành HTTP 404, nên trạng thái gỡ nội dung thay được bản đã cache.
- Serializer là whitelist. Test snapshot toàn bộ tên trường của mỗi endpoint. Thêm trường phải sửa snapshot có chủ đích.
- Tra cứu theo slug và mã công khai. VĐV dùng namespace `p-<UUID>` được kiểm bởi helper dùng chung; không xuất `Player.slug` có thể chứa tên thật.
- Tham số URL sai ở API được bỏ qua (`public-query-params.ts`), không trả 400.
- Trận hủy kết quả (`isVoided`) có cờ `voided` ở tab trận và bảng đấu, không vào dải kết quả.
- Tìm VĐV theo `normalizedPublicName`, tương ứng `publicDisplayName ?? fullName`. Khi có tên thay thế, tên thật và tên thật tiếng Anh không xuất hiện trong dữ liệu hoặc khóa tìm kiếm công khai.

## Nội dung công khai (phase 11)

- Danh sách tin và video phân trang ở API; chuyên mục tin và số tin mỗi trang lấy từ `/settings`. HTML bài viết/trang tĩnh được sanitize khi ghi và sanitize lần nữa khi hiển thị.
- Màn soạn tin admin chia hai cột, có tab Tiếng Việt/English và cảnh báo bản dịch thiếu. Bản nháp lưu thủ công; `Đăng ngay` có xác nhận; menu cạnh nút mở lịch đăng. Rời trang khi có thay đổi hoặc ảnh đang tải phải xác nhận.
- Ảnh dán từ clipboard đi qua upload intent → tải tệp → xác nhận hoàn tất → xử lý ảnh. Editor chỉ chèn URL HTTPS sau khi media ở trạng thái `READY`; HTML dán không nhập ảnh từ bên ngoài hoặc `data:` URL. Môi trường local cần `MEDIA_PUBLIC_BASE_URL` là URL HTTPS công khai để chèn ảnh vào rich text; URL tương đối hoặc HTTP bị từ chối.
- Bài viết và trang tĩnh có trường vi/en; giao diện chọn bản tiếng Anh khi có, nếu thiếu thì dùng tiếng Việt. Trang footer và nhà tài trợ site-wide lấy nội dung đã công bố/đang bật.
- Phase 12 thêm `Article.categoryEn`, `Video.durationTextEn` và `StaticPage.footerGroupEn` xuyên suốt schema, admin, DTO, public whitelist và SSR. Nhãn bộ lọc chuyên mục lấy từ setting động `news.categoryLabelsEn`; chỉ xuất nhãn chuỗi của mã chuyên mục đang cấu hình, kiểm own-property để không đọc giá trị kế thừa như `__proto__`/`constructor`. Mã chuyên mục dùng để lọc không đổi; tóm tắt chỉ có tiếng Anh vẫn hiển thị ở locale `en`.
- Video chỉ nhận URL HTTPS từ nhà cung cấp được parser cho phép. Thẻ xem trước tải ảnh thu nhỏ trước; iframe YouTube privacy-enhanced hoặc Facebook chỉ được tạo sau thao tác phát, có `sandbox` và `referrerpolicy`.
- Trang chủ có thứ tự khối cố định. `home.sections` bật/tắt khối; `home.itemsPerSection` điều chỉnh số mục. Dải giải lọc giải đã kết thúc và sắp các giải còn diễn ra theo múi giờ riêng của giải.
- Form liên hệ dùng Next Server Action rồi gọi API nội bộ. Next proxy áp dụng `contact.rateWindowSeconds`/`contact.rateMaxRequests` cho POST tới route liên hệ và trả HTTP 429 kèm `Retry-After` khi vượt hạn mức. API kiểm tra IP đã xác minh và hạn mức bổ sung; DB chỉ lưu hash có salt. Worker dọn thư theo `contact.retentionDays`.
- Tab tài trợ của giải gửi `POST /admin/sponsors/reorder` theo phạm vi giải hoặc site-wide. Đổi thứ tự và audit metadata nằm trong cùng transaction; cảnh báo làm mới cache được trả sau commit, không làm mất thứ tự đã lưu.

Kiểm giao diện công khai ngày 2026-11-19 chạy Next production với HTTP API mẫu, không kết nối PostgreSQL/Redis: 7 route ở 1440 và 390 px đều trả HTTP 200, không tràn ngang và không có `pageerror`. Đã kiểm lọc chuyên mục phía server; iframe chỉ xuất hiện sau click với `sandbox`/`referrerpolicy`; cấu hình mẫu bật/tắt khối trang chủ. Với hạn mức mẫu 3 lượt, liên hệ gửi ba lần đầu thành công, lần thứ tư cùng IP trả HTTP 429 và lỗi trong form; đổi IP mẫu gửi lại thành công. Đã mở ảnh kiểm trực quan và sửa tỷ lệ ảnh, grid trang chủ, bộ lọc tin và thumbnail video lặp.

Admin chạy ứng dụng thật với API/media mẫu: 8/8 ca browser đạt, gồm xác nhận hủy/chấp nhận Back/Forward/menu, giữ nội dung vi/en và không cảnh báo thừa sau lưu, lấy đúng ID ở route cũ, nạp đủ form sửa video/trang tĩnh/tài trợ, chọn giải không gửi filter `isActive` ngoài hợp đồng. Dán ảnh đã kiểm đủ intent → PUT → complete → `READY`: khóa lưu/đăng khi đang xử lý, chỉ chèn HTTPS và từ chối URL tương đối. Kiểm thêm payload lưu/nạp form 4/4 đạt; xem [báo cáo admin với API mẫu](../plans/reports/tester-261119-phase-11-admin-mock-ui.md).

Sáu package shared, DB, API, worker, admin và client đều typecheck/lint/build đạt. Admin có 6 kiểm tra Windows (3 image policy, 3 hồi quy TipTap thật) và 5 kiểm tra WSL entrypoint, nằm trong tổng 383 kiểm tra mã nguồn/script ở trên. Các lượt browser dùng dữ liệu mẫu được tính riêng.

Các lượt mock ở trên là bằng chứng lịch sử về giao diện. Đợt phase 12 tiếp theo đã chạy API tích hợp thật **32 ca duy nhất/7 file** và ba suite Playwright công khai thật **55 đạt/5 bỏ qua có chủ đích theo viewport/0 lỗi** với Next production, API dist, PostgreSQL/Redis local và storage local. Chỉ iframe nhà cung cấp YouTube được thay bằng fixture. Đã kiểm nhãn tiếng Anh, canonical/hreflang, Twitter/JSON-LD, sitemap, header và CSP report-only. Không suy kết quả này thành toàn bộ ma trận CMS, worker hẹn giờ, storage/CDN S3 thật, nhiều replica, IP qua Traefik/CDN hoặc staging. Xem [API thật](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/tester-261119-phase-12-real-api.md), [Playwright thật](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/tester-261119-2234-phase-12-bilingual-public-e2e.md) và [UI mock lịch sử](../plans/reports/tester-261119-phase-11-cms-mock-ui.md).

## Nhãn vòng trên site (phase 05)

- Mọi nhãn vòng đi qua `roundLabel(t, code, number)` (`apps/client/src/i18n/render-bracket-labels.ts`), dựa trên `describeRoundCode` của `@kamito/competition-engine`. Dùng ở nhánh, thẻ trận, dải kết quả, đường đi của trận, sidebar và tóm tắt trận. Bảng nhãn theo mã: [draws-and-groups](./draws-and-groups.md#nhãn-vòng-phase-05).
- Client truyền `round.number` của trận. Vì vậy `QF-k` trên thẻ trận hiện "Lượt {số thứ tự trong mục}".
- Mã không khớp parser (`R8`, `R24`…) rơi về `rounds.R` ("Vòng {n}" hoặc "Round of {n}"). Mã lạ hoàn toàn được hiện nguyên.
- **Giới hạn đã biết (ghi cho W8):** bảng xếp hạng dùng `rankingStageLabel` (`apps/client/src/i18n/ranking-stage-label.ts`) đọc mã qua `describeRoundCode` (phase 40d), nhưng bảng QF-3 vẫn là "Lượt 3" còn thẻ trận cùng vòng là "Lượt 1". Hai nơi không khớp nhau; đổi chữ là quyết định của chủ dự án.

## Tổng số ván trên site (nhóm C)

Áp dụng cho thẻ trận, chi tiết trận, lịch, bảng đấu, nhánh và dải kết quả. Hàm tính: `publicGameTotals` và `publicMatchFormat` (`apps/api/src/modules/public-competition/public-live-games.ts`).

| Trạng thái | `games1` / `games2` trên site |
|---|---|
| `LIVE` | Số ván đã thắng, tính từ ván đã đấu xong theo luật engine (`checkGame`, `gamesToWin`). Ván đang dở không được tính. Ván sau khi một bên đã đủ số ván thắng không được tính. Chưa có ván xong thì là `0 – 0` thật |
| `OFFICIAL` | Giá trị đã lưu lúc chốt. Walkover rút VĐV nhóm lưu `null` |
| `SCHEDULED` | `null` |

- Thể thức để tính là thể thức của vòng, rồi nhánh, rồi nội dung, giống admin. Có tính ghi đè theo vòng.
- `null` hiện là `–` (en dash, `NO_VALUE` trong `apps/client/src/lib/match-display.ts`), không hiện `0 – 0` giả.
- Lưu tạm không ghi `games1` và `games2`. Chúng chỉ được ghi khi chốt hoặc sửa. Trước khi chốt, tổng hiển thị đến từ tính toán trên ván đã lưu.
- Không có trường mới trong API. `matchFormat` chỉ dùng để tính, không được trả ra.
- Chi phí truy vấn: thẻ trận đi từ 11 lên 14 câu SQL, do thêm một `IN` cho format của vòng, nhánh và nội dung. Số câu không tăng theo số dòng. Theo dõi bằng k6 ở W3.

## Xếp hạng và hồ sơ VĐV (phase 10)

- **Đơn vị trên hồ sơ (V2 nhóm A, 02a):** dòng đơn vị thay CLB dưới tên khi VĐV có đơn vị; mục "Lịch sử đơn vị" hiện `MM/YYYY – MM/YYYY` hoặc `MM/YYYY – nay`. Chi tiết: [đơn vị thi đấu](./architecture-players-and-imports.md#hiển-thị-công-khai).
- **Kỳ công bố là nguồn điểm:** hạng, biến động, số kết quả tính và breakdown lấy từ `RankingSnapshotRow` của kỳ `PUBLISHED` mới nhất theo `asOfDate`, rồi `publishedAt`. Sửa sổ điểm sống không đổi dữ liệu của kỳ đang công khai. Bảng bị tắt không hiện.
- **Top N là cấu hình:** `ranking.overviewTopN` trong `/settings`, mặc định mẫu 10, cho phép 1–100. Danh sách dùng `public.listPageSize`, tách biệt cỡ trang quản trị. `<details>` chứa đủ điểm trong HTML nên mở được khi tắt JavaScript; không fetch mỗi dòng.
- **Giữ phạm vi:** breakdown nội bộ mới lưu thêm `eventId` ổn định để kiểm đúng giải nguồn; tên và điểm vẫn là giá trị đã chốt, link dùng slug công khai hiện tại của chính id đó. Giải ẩn/hủy hoặc snapshot cũ thiếu `eventId` thì che tên, URL, mã hạng giải; điểm và ngày vẫn hiện. Không dùng slug cũ để cấp quyền vì slug có thể được giải khác dùng lại. Không trả `eventId`, `ledgerId`, ghi chú nội bộ hay entity thô; không sửa snapshot đã công bố, cần kỳ mới để có đủ nhãn cho dữ liệu cũ.
- **Riêng tư hồ sơ:** serializer whitelist không trả SĐT, email, ngày/năm sinh hoặc `Player.slug`. Link công khai là `p-<UUID>` từ `publicPlayerSlug()`. Hồ sơ ẩn, ngừng hoạt động hoặc đã gộp vẫn có thể hiện tên trên bảng/nhánh nhưng không có link hay ảnh hồ sơ. Slug cũ và chuỗi gộp chuyển 301 tới định danh chuẩn khi đích còn công khai; đích ẩn trả 404.
- **Quyết định consent 2026-11-27:** người dùng duyệt BTC lưu bằng chứng ngoài ứng dụng, hồ sơ mới mặc định ẩn và chỉ bật sau xác nhận đúng phạm vi; `player.showAge=false`, `noindex=true`, không Person/sitemap. Source API/admin/schema/import đã đổi default; migration chỉ `ALTER DEFAULT`, kiểm và rollout DB ghi riêng. Không backfill row cũ hoặc suy cờ public/noindex thành consent. Tên trong kết quả có phạm vi riêng; noindex không ẩn trang. [Quyết định và checklist vận hành](../plans/261127-debt-closure/btc-consent-decisions.md).
- **Thông tin tổng hợp:** hồ sơ đọc thông tin + setting, hạng hiện tại và giải đã đăng ký bằng 3 truy vấn SQL; lịch sử kết quả là endpoint phân trang riêng. `sort=rank` của danh sách dùng hạng tốt nhất trong các kỳ mới nhất của bảng đang bật, chưa có hạng ở cuối. Tuổi chỉ hiện khi `player.showAge` bật, tính từ ngày sinh, thiếu thì dùng năm sinh, theo múi giờ cấu hình.
- **Bảng điểm giải:** tab Thông tin dùng quy tắc mới nhất cho mỗi `(competitorKind, drawKind, stageCode)` có hiệu lực tại `endDate`; chỉ nội dung gắn bảng đang bật mới hiện. Tab vẫn có khi chưa có rich text hoặc lịch.
- **Ngân sách truyền tải:** mốc 80 KiB là số byte body HTTP đã gzip, không phải JSON thô. `sendPublicJson` dùng gzip của Node cho `/rankings` và `/rankings/:listCode` khi client chấp nhận; SSR gửi `Accept-Encoding: gzip`. Kiểm HTTP thật 50 dòng × 20 khoản = 1.000 khoản giữ đầy đủ: JSON 377.129 byte, gzip 9.307 byte. JSON thô vượt mốc 80 KiB; không cắt điểm để đạt mốc. Bằng chứng: `apps/api/test-results/public-ranking-payload-budget.json`, suite `public-ranking-payload.e2e-spec.ts`.

## Tài khoản người xem

Sáu trang của tài khoản người xem (phase 09) nằm dưới `app/[locale]/`: `account`, `sign-in`, `sign-up`, `verify-email`, `forgot-password`, `reset-password`. Quy tắc API, phiên và giới hạn tốc độ: [auth-and-rbac](./auth-and-rbac.md#tài-khoản-người-xem-public). Nguồn: `apps/client/src/lib/public-auth/`, `apps/client/src/components/auth/`.

### Luồng

| Trang | Người dùng làm gì | Server Action | API (`/public-auth`) |
|---|---|---|---|
| `sign-up` | Nhập tên, email, mật khẩu, tick checkbox quyền riêng tư | `signUpAction` (`auth-actions.ts`) | `POST sign-up`, trả 202 |
| `verify-email` | Mở link trong thư, bấm nút xác minh | `verifyEmailAction` (`email-token-actions.ts`) | `POST verify-email`, nhận cookie và tự đăng nhập |
| `sign-in` | Email và mật khẩu. Chưa xác minh thì có nút gửi lại thư | `signInAction`, `resendVerificationAction` | `POST sign-in`, `POST resend-verification` |
| `account` | Xem email và tên, sửa tên, đăng xuất | `updateNameAction` (`account-actions.ts`), `signOutAction` | `GET me`, `PATCH me`, `POST sign-out` |
| `forgot-password` | Nhập email | `forgotPasswordAction` | `POST forgot-password`, trả 202 |
| `reset-password` | Mở link, đặt mật khẩu mới | `resetPasswordAction` | `POST reset-password` |

Quy tắc:
- **Chỉ Server Action, trình duyệt không gọi API.** Mỗi action gọi `callPublicAuth()` (`public-auth-api.ts`) trên server, kèm secret nội bộ và IP đã xác minh. Không dùng `publicGet()`, không đưa dữ liệu tài khoản vào cache công khai.
- **Đọc phiên.** `getPublicSession()` (`public-session.ts`) lấy cookie `__Secure-kamito-public.session_token` của request và gọi `GET me` chỉ với cookie đó, `no-store`. Memo trong một request bằng `React.cache`. API lỗi thì trang báo lỗi, không coi là đã đăng xuất.
- **Cookie.** API trả Set-Cookie. Action chuyển cho trình duyệt qua `relaySetCookies()` (`relay-set-cookie.ts`). Cookie là host-only.
- **Nút tài khoản trên header.** Hiện "Đăng nhập" hoặc "Tài khoản" theo sự có mặt của cookie, không gọi API mỗi trang (`site-header.tsx`). Cookie cũ không hợp lệ thì `/account` chuyển về `sign-in`.
- **Token trong link.** `useFragmentToken()` đọc `#token=` một lần sau khi mount, rồi xóa khỏi thanh địa chỉ bằng `history.replaceState`. Trang xác minh chỉ gửi khi người dùng bấm nút, không tự submit, để trình quét thư không xác minh thay người dùng.
- **Honeypot.** `HoneypotField` là ô `website` ẩn. Có giá trị thì API trả 202 và bỏ qua.
- **Thông báo.** Action trả `AuthActionState` (`auth-action-state.ts`), có mã field và chuỗi i18n `vi`/`en`. Lỗi mạng hoặc 5xx hiện thông báo chung. Form đăng ký và quên mật khẩu không xác nhận email có tồn tại.

### Công tắc tổng `publicAccounts.enabled`

Setting boolean, nhóm `publicAccounts`, mặc định **bật** (không đổi gì khi triển khai). Tắt ở `/settings` thì mọi tính năng của tài khoản người xem đóng cùng lúc. VĐV do BTC tạo, hộp thư duyệt hồ sơ và đăng ký của BTC, trang kết quả công khai và "theo dõi VĐV" trên trình duyệt không bị ảnh hưởng.

| Phía | Khi tắt |
|---|---|
| API | Mọi route khách trả `403 { code: "PUBLIC_ACCOUNTS_CLOSED" }`: đăng ký, đăng nhập, xác minh email, gửi lại, quên và đặt lại mật khẩu, `me`, tìm VĐV, yêu cầu nhận hồ sơ, hồ sơ mới, đăng ký thi đấu (ngữ cảnh, danh sách, gửi, hủy), tải ảnh chuyển khoản, trận của tôi. Kiểm tra `PublicAccountsOpenGuard` chạy **trước** khi đọc phiên, kiểm tra dữ liệu gửi lên và gọi thư viện đăng nhập (JSON hỏng vẫn bị 400 từ bộ đọc nội dung). `sign-out` luôn được phép. |
| Phiên đang có | **Giữ nguyên, không thu hồi**: bị chặn trong lúc tắt, bật lại thì dùng tiếp đến khi hết hạn bình thường (`PUBLIC_SESSION_SECONDS`). Không xóa dữ liệu nào. |
| Client | `GET /site` trả `publicAccountsEnabled`. Header không còn "Đăng nhập"/"Tài khoản"; trang giải ẩn nút đăng ký thi đấu; bảy trang (`sign-up`, `sign-in`, `verify-email`, `forgot-password`, `reset-password`, `account`, `account/register/[eventSlug]`) hiện thông báo "Tài khoản người xem đang tạm đóng" (HTTP 200, vẫn noindex), kèm nút "Đăng xuất" nếu trình duyệt còn cookie phiên. |

Quy tắc vận hành: **chỉ tắt khi không còn đăng ký trực tuyến nào đang chờ chuyển khoản.** Tải ảnh chuyển khoản cũng bị đóng (không có ngoại lệ), nên người đã đăng ký nhưng chưa nộp ảnh sẽ không nộp được; BTC xử lý các đăng ký đó ở hộp thư đăng ký của admin hoặc tắt sau khi hết hạn đăng ký. Hoàn tác: bật lại (hoặc xóa giá trị để về mặc định). Mỗi request khách đọc thêm một dòng setting theo khóa chính.

### Index, robots và sitemap

| Thành phần | Quy tắc |
|---|---|
| `X-Robots-Tag: noindex, nofollow` | `proxy.ts` gắn cho GET và HEAD của sáu trang, cả `vi` và `en` |
| `Cache-Control` | `private, no-store` (trang theo từng khách) |
| `robots.txt` | `app/robots.ts` chặn `/{locale}/{account,sign-in,…}` cho cả hai locale, cùng `/api` |
| Sitemap | Không có sáu trang tài khoản |

### Giới hạn ở proxy

- Bucket `auth` (`PUBLIC_AUTH_PAGE_POST_LIMIT`): tối đa 30 POST mỗi IP trong 60 giây tới sáu trang tài khoản. Dùng `contactRateLimitRetryAfter()` (`lib/public-contact-rate-limit.ts`) với Redis dùng chung, fallback cục bộ khi Redis lỗi. Vượt ngưỡng thì 429 kèm `Retry-After`; `/vi` có thông báo tiếng Việt.
- Đây là trần kỹ thuật của trang, không phải setting. Giới hạn nghiệp vụ theo IP và theo địa chỉ email nằm ở API, xem [auth-and-rbac](./auth-and-rbac.md#giới-hạn-tốc-độ).

### Liên kết VĐV và đăng ký (phase 16)

Quy tắc API và dữ liệu: [online-registration](./online-registration.md). Thành phần nằm trong `apps/client/src/components/account/` và `components/events/event-registration-cta.tsx`.

| Thành phần | Vai trò |
|---|---|
| `PlayerLookupForm` | Tìm VĐV công khai theo tên, chọn để xin nhận hồ sơ hoặc chọn bạn đánh đôi |
| `MyPlayersSection` | VĐV đã liên kết và yêu cầu nhận hồ sơ, theo trạng thái |
| `NewProfileRequestForm` | Gửi hồ sơ VĐV mới: họ tên, giới tính, ngày sinh đủ (`YYYY-MM-DD`), CLB không bắt buộc |
| `registration-form.tsx` | Chọn nội dung và 1 hoặc 2 VĐV để đăng ký |
| `MyRegistrationsSection` | Đăng ký của tôi, nút hủy khi còn `PENDING` |
| `EventRegistrationCta` | Nút đăng ký trên trang giải |

Quy tắc:
- **Hồ sơ mới chỉ hiện giá trị của chính người gửi.** Không có trường ghi chú tự do.
- **Tìm VĐV chỉ thấy người đã công khai.** Kết quả gồm `id`, tên, CLB. Không có giới tính hay năm sinh.
- **Thông báo không nói về tư cách.** Người xem chỉ thấy trạng thái "cần BTC xem xét", không thấy lý do đủ tuổi hay trùng.
- **CTA theo cửa sổ đăng ký** (`registrationCtaState`, `shared/registration-window.ts`). Không có cửa sổ hoặc `DISABLED`: ẩn. Chưa mở: hiện giờ mở. Đã đóng: hiện đã đóng. Đang mở: chỉ hiện khi có nội dung còn nhận đăng ký (chưa có nhánh hoặc bảng công bố). Tính trên payload đã cache, không gọi API theo phiên.
- **Trang đăng ký** `/{locale}/account/register/{slug}`: đăng nhập rồi quay lại theo `next`. `safeRegisterNext` (`lib/public-account/safe-next-path.ts`) chỉ cho đường dẫn đăng ký cùng locale, còn lại trả `null`. Form đăng nhập giữ `next` qua trường ẩn; sau khi đăng nhập, action redirect về `next` đã kiểm, không có thì về `/account`. Trang đăng ký có `noindex` trong metadata và header.
- **Proxy:** đường dẫn đăng ký khớp `AUTH_PAGE_PATH` nên có `X-Robots-Tag: noindex, nofollow`, `Cache-Control: private, no-store`, và POST bị giới hạn bucket `auth` như các trang tài khoản.
- **Header** vẫn đọc `site.registrationUrl` (link ngoài, mở tab mới). Không liên quan tới trang đăng ký trực tuyến.

Trạng thái tại 2026-11-29: đã gắn vào trang. `account/page.tsx` có `MyPlayersSection` và `MyRegistrationsSection` dưới `AccountPanel`. `account/register/[eventSlug]/page.tsx` dựng `RegistrationForm`. `EventRegistrationCta` nằm trên trang giải, sau `SubEventCards`.

### Thanh toán đăng ký (W4, P24a)

Thẻ thanh toán nằm dưới mỗi đăng ký có lệ phí trong `MyRegistrationsSection` (`components/account/registration-payment-panel.tsx`). Đăng ký miễn phí không có khối này. Quy tắc API và trạng thái: [registration-payments](./registration-payments.md#giao-diện-người-xem-p24a).

**Nội dung theo trạng thái** (`payment.state`, và `cancelReason`):

| Trạng thái | Hiển thị |
|---|---|
| Mọi đăng ký có lệ phí | "Lệ phí: {số tiền}" kèm nhãn: Chờ chuyển khoản, Đã thanh toán, Chờ hoàn tiền, Đã hoàn tiền |
| `AWAITING`, còn hạn | "Chuyển khoản trước {giờ}", khối chuyển khoản, mã QR, form ảnh biên lai. "Đã gửi ảnh lúc {giờ}" nếu đã gửi |
| `AWAITING`, quá hạn, chưa gửi ảnh | "Đã hết hạn chuyển khoản." |
| `AWAITING`, quá hạn, đã gửi ảnh | "Đã gửi ảnh lúc {giờ}. BTC sẽ đối chiếu và xác nhận." |
| `AWAITING`, không có `transfer` | "Chưa có thông tin chuyển khoản. Hãy liên hệ ban tổ chức." |
| `PAID` | "Đã thanh toán lúc {giờ}" |
| `REFUND_NEEDED` | "BTC sẽ hoàn lại {số tiền}." |
| `REFUNDED` | "BTC đã hoàn tiền." |
| `cancelReason` = `PAYMENT_EXPIRED` | "Đã hủy vì hết hạn chuyển khoản." |

"Quá hạn" được tính trên màn hình theo `dueAt` và giờ hiện tại, cùng với cờ của API, nên hai đồng hồ không lệch nhau.

**Khối chuyển khoản:** `<dl>` gồm Ngân hàng, Số tài khoản, Chủ tài khoản và Nội dung chuyển khoản. Số tài khoản và nội dung có nút "Sao chép". Bấm thì thử Clipboard API trước, rồi `execCommand('copy')` trên một textarea tạm. Thành công hiện "Đã sao chép" trong 3 giây. Cả hai cách đều lỗi thì hiện cảnh báo "Không sao chép được. Hãy sao chép thủ công.".

**Mã QR:** VietQR được vẽ trên server bằng `lean-qr` (phiên bản pin chính xác, `apps/client/package.json`), thành SVG nội tuyến. Không gọi dịch vụ ảnh bên ngoài. Dưới 768 px có gợi ý "Chụp màn hình mã QR rồi mở trong ứng dụng ngân hàng."; từ 768 px QR nằm cạnh phần chi tiết và gợi ý được ẩn.

**Form biên lai:** "Ảnh chuyển khoản (không bắt buộc)", chỉ JPEG, PNG hoặc WEBP. Nút "Gửi ảnh" tắt tới khi chọn ảnh. Trình duyệt vẽ lại ảnh trước khi gửi:
- cạnh dài tối đa 1600 px, JPEG chất lượng 0,82; nếu vẫn trên 900 000 byte thì thử 1280 px và chất lượng 0,70;
- xoay theo hướng ảnh (EXIF) và bỏ hết EXIF, kể cả vị trí chụp;
- ảnh không giải mã được (ví dụ HEIC) thì báo lỗi, không gửi.

Ảnh được gửi một lần, `Content-Length` do trình duyệt đặt. Ảnh mới thay ảnh cũ. Sau khi gửi thành công, form được xóa và trang làm mới. Gợi ý dưới ô chọn ảnh: "Chỉ BTC xem ảnh này. Gửi ảnh trước hạn để giữ đăng ký trong lúc BTC đối chiếu."

**Hộp xác nhận hủy:** đã thanh toán thì cảnh báo BTC sẽ hoàn tiền sau. Đã gửi ảnh (còn `AWAITING`) thì hướng dẫn liên hệ BTC để được hoàn tiền. Còn lại là hộp thường.

**Dòng lệ phí trong form đăng ký:** "Lệ phí: {số tiền} / VĐV" hoặc "/ cặp", kèm "chuyển khoản trong {giờ} giờ". Chỉ hiện khi nội dung đã chọn có phí. Giải không hiện lệ phí ở trang công khai.

**Thẻ yêu cầu nhận hồ sơ** ghi các giá trị đã gửi dưới dạng `<dl>`, giống khối thanh toán.

### Đối tác tự nhập và câu hỏi đăng ký (W4, P25b, P26b)

Quy tắc API và quyết định của BTC: [online-registration](./online-registration.md#giao-diện-đối-tác-và-quyết-định-p25b) và [giao diện câu hỏi](./online-registration.md#giao-diện-câu-hỏi-và-xuất-excel-p26b). Thành phần nằm trong `components/account/` (`new-partner-fields.tsx`, `registration-question-fields.tsx`, `registration-form.tsx`, `my-registrations-section.tsx`).

| Vị trí | Hiển thị |
|---|---|
| Form đăng ký, nội dung đôi | Mục "Đồng đội chưa có hồ sơ? Gửi thông tin đồng đội" (`<details>`), mở ra là bốn trường hồ sơ mới, dòng riêng tư và ô tick đồng ý |
| Form đăng ký, sau đồng đội | Câu hỏi của giải, theo thứ tự BTC đặt. Câu không bắt buộc ghi "(không bắt buộc)" |
| `/account`, thẻ đăng ký `PENDING` | Tên đối tác tự nhập: "{tên} (chờ BTC tạo hồ sơ)" (chỉ người gửi thấy) |
| `/account`, thẻ đăng ký | Khối "Câu trả lời" dạng `<dl>`: "Có" / "Không" cho ô tick, xuống dòng giữ nguyên. Chỉ người đăng ký thấy |

Quy tắc:
- **Đối tác tự nhập không lộ ra ngoài.** Chỉ người gửi và BTC thấy. Không vào trang công khai, tìm VĐV hay thư.
- **Gửi sai thì giữ dữ liệu đã nhập.** Ô tick và các trường không mất khi API từ chối. Lỗi đối tác hiện một dòng dưới mục; lỗi đáp án hiện đúng ô.
- **Đáp án bị từ chối làm mới trang đúng một lần**, để lấy câu hỏi hiện hành (BTC có thể vừa đổi câu hỏi). Đây là hành vi có chủ đích.
- **Câu bắt buộc còn trống** chỉ tắt nút gửi, không hiện lỗi cho tới khi gửi hoặc gõ.
- **Nội dung chỉ nam hoặc chỉ nữ** khóa giới tính của đối tác theo nội dung.

## Tự làm mới và bảng TV (W3, P18)

Nguồn: `apps/client/src/components/common/auto-refresh.tsx`, `apps/client/src/components/events/event-shell.tsx`, `apps/client/src/app/[locale]/events/[slug]/board/page.tsx`, `apps/client/src/components/schedule/venue-board.tsx`, `apps/client/src/components/schedule/venue-board-model.ts`, `apps/client/src/app/[locale]/global.css`.

### Tự làm mới trang giải

`AutoRefresh` chạy trên trang giải khi giải `ONGOING` (`EventShell`), và trên trang trận khi giải `ONGOING` và trận chưa `OFFICIAL`.

| Quy tắc | Giá trị |
|---|---|
| Chu kỳ | `MATCHDAY_REVALIDATE_SECONDS`, lệch ±20 % để các tab cùng venue không làm mới đồng loạt |
| Lỗi liên tiếp | Chu kỳ nhân đôi mỗi lần lỗi, tối đa 300 giây |
| Tab ẩn | Tạm dừng; hiện lại thì làm mới |
| Mạng | Sự kiện `online` làm mới ngay |
| Điều kiện mỗi lần | `navigator.onLine` và `GET /api/health` phải thành công. `/api/health` của client không bị giới hạn tốc độ và trả `Cache-Control: no-store` |

Trang lỗi `error.tsx` của trang giải tự thử lại theo cùng điều kiện. Trong một chuỗi lỗi chỉ báo lỗi đầu tiên.

### Bảng TV `/events/:slug/board`

Bảng TV công khai cho một session trên một lưới: mỗi bàn một làn, gồm mọi trận `LIVE` của bàn, trận kế tiếp và kết quả gần nhất. Trang không có liên kết trong site, `noindex`, cache như trang công khai và luôn tự làm mới (kể cả khi giải chưa `ONGOING`).

| Mục | Quy định |
|---|---|
| Chọn session | Theo thứ tự: session đang đấu → session kế tiếp hôm nay → session gần nhất hôm nay → session kế tiếp sắp tới → session gần nhất. `session` trong URL chỉ được nhận khi giải có session đó; mã lạ thì dùng quy tắc trên |
| Bố cục | `roomy` khi ≤ 4 bàn, `compact` khi nhiều hơn. Theo số liệu W3, 8 bàn vừa trên màn 1920×1080 |
| Chế độ kiosk | `main` có `data-kiosk`. CSS ẩn link bỏ qua, header, dải kết quả và footer khi `body:has([data-kiosk])`. Cần Chromium ≥ 105 hoặc Safari ≥ 15.4 (`:has`) |

Trình duyệt cũ không hỗ trợ `:has` sẽ vẫn thấy header và footer. Không có lỗi dữ liệu, chỉ là bố cục khác.

Vận hành (giới hạn tốc độ, tải lại TV, preflight): [matchday-runbook](./matchday-runbook.md).

## Trận kế tiếp và theo dõi VĐV (W3, P19)

Nguồn: `apps/api/src/modules/public-players/public-player-upcoming.query.ts`, `apps/client/src/components/players/{player-upcoming-section,follow-player-button,followed-players-chips}.tsx`, `apps/client/src/lib/followed-players.ts`. Test: `apps/api/test/public-player-upcoming.e2e-spec.ts`, `apps/client/tests/e2e/player-next-match-and-follow.spec.ts`, `apps/client/tests/unit/followed-players.test.ts`.

### Trận kế tiếp

| Mục | Quy định |
|---|---|
| API | `GET /public/players/:slug/upcoming`, kiểm `SsrInternalGuard`. Trả `{ data: { items } }`, hoặc `{ data: null }` khi VĐV không có hồ sơ công khai (không hoạt động, ẩn, đã gộp, hoặc không tồn tại) |
| Phạm vi | Trận công khai, không void, không BYE. Chỉ tính phía có entry `CONFIRMED` của VĐV, nên VĐV đã rút không thấy trận |
| Thứ tự và số lượng | LIVE trước, rồi `scheduledAt` tăng dần (không có giờ xuống cuối). Tối đa 3 trận |
| Ngày | Trận `SCHEDULED` chỉ hiện khi `endDate` của giải không trước hôm qua (theo UTC). Trận `LIVE` luôn hiện |
| Loader | `getPlayerUpcoming` (`lib/public-data.ts`), tag `player(slug)`, `players`, `events`, `settings`, policy `matchday` |
| Hiển thị | Mục "Trận kế tiếp" trên hồ sơ, trước phần kết quả. Không có trận thì hiện `matches.empty.upcoming` |
| Lỗi | Lỗi đọc thì mục này hiện trống; kết quả và các mục khác vẫn hiện |
| Tự làm mới | `AutoRefresh` chỉ khi có trận LIVE, hoặc trận dự kiến hôm nay theo múi giờ của giải |

### Theo dõi (không cần đăng nhập)

| Mục | Quy định |
|---|---|
| Nơi lưu | `localStorage`, khóa `kamito.followedPlayers`: mảng `{ slug, name }`, mới nhất trước, tối đa 20. Chỉ ở trình duyệt đó; không cookie, không server |
| Nút | "Theo dõi" trên hồ sơ, nhãn không đổi. Trạng thái theo `aria-pressed` và kiểu tô đậm; đang theo dõi thì có dấu ✓ |
| Tên | Tên lưu được làm mới mỗi lần mở hồ sơ. Sau khi VĐV đổi tên, chip chỉ đổi khi có người mở hồ sơ đó |
| Đồng bộ | Các tab cùng trình duyệt cập nhật qua sự kiện `storage` |
| Chip | "VĐV đang theo dõi" đầu `/players`, và dưới "Lịch thi đấu của tôi" trên `/account`. Danh sách rỗng thì không hiện gì |
| Lưu lỗi | Storage bị chặn hoặc đầy thì nút giữ trạng thái cũ, không báo lỗi |

## Tài khoản: trận của tôi và báo đổi lịch (W3, P20)

Nguồn: `apps/api/src/modules/public-account/matches/`, `apps/client/src/components/account/{my-matches-section,schedule-change-notes}.tsx`, `apps/client/src/lib/public-account/seen-schedule.ts`, `apps/client/src/lib/format-date-time.ts`. Test: `apps/api/test/public-account-matches.e2e-spec.ts`, `apps/client/tests/e2e/account-my-matches.spec.ts`, `apps/client/tests/unit/seen-schedule.test.ts`.

Thứ tự trên `/account`: AccountPanel → VĐV của tôi → **Lịch thi đấu của tôi** → Đăng ký của tôi.

### Lịch thi đấu của tôi

| Mục | Quy định |
|---|---|
| API | `GET /public/account/matches`, `SsrInternalGuard` và `PublicSessionGuard`, `Cache-Control: no-store`. Chi tiết: [online-registration](./online-registration.md#api-người-xem) |
| VĐV | Chỉ VĐV có claim `APPROVED` của người đang đăng nhập. VĐV ẩn hồ sơ vẫn hiện, vì chỉ người claim thấy |
| Danh sách | Tối đa 10 trận LIVE/SCHEDULED (SCHEDULED: như mục trận kế tiếp, và entry `CONFIRMED`), rồi tối đa 5 trận OFFICIAL trong 7 ngày gần nhất. Trùng id trận được gộp; `forPlayerIds` cho biết VĐV nào của tôi đang trong trận |
| Hiển thị | Lưới thẻ trận. Tên giải dẫn tới trang giải. Dưới lưới là chip VĐV đang theo dõi |
| Lỗi đọc | Chỉ mục này hiện `account.matches.error`; VĐV, đăng ký và hủy đăng ký vẫn chạy |
| Làm mới | Không tự làm mới trên `/account` |

Trên `/account`, liên kết hồ sơ VĐV đã liên kết dùng `profileSlug` (`p-<UUID>`). Trường này chỉ có khi claim `APPROVED` và VĐV đang hoạt động, công khai, chưa gộp; còn lại tên không có link.

### Báo đổi giờ và bàn

| Mục | Quy định |
|---|---|
| Nơi lưu | `localStorage`, khóa `kamito.seenSchedule`: giờ và bàn của từng trận lần xem trước trong trình duyệt, tối đa 200 trận mới nhất. Không gửi lên server, không email |
| Khi nào | Chỉ trận `SCHEDULED` có giờ hoặc bàn khác lần xem trước. Cần có giá trị cũ và mới thì mới tính là đổi. Lần đầu không có ghi chú |
| Hiển thị | "Đổi giờ: 10:40 → 11:10" nếu hai giờ cùng ngày (chỉ giờ); khác ngày thì ghi cả ngày và giờ. "Đổi bàn: …" theo tên bàn như trên thẻ |
| Lưu | Ghi lại ngay sau khi hiện. Ghi chú còn đến khi tải lại trang |
| Đăng xuất | Không xóa khóa này (mã không đụng tới khi đăng xuất) |

### Định dạng giờ trận (`formatMatchTime`)

Tiếng Việt in `dd/MM HH:mm` (trước đây `HH:mm dd-MM`). Tiếng Anh giữ kiểu của locale. Giờ theo múi giờ của giải, không theo máy chủ. Áp dụng cho thẻ trận, bảng trận, sidebar và dòng meta, ô nhánh (chỉ khi khác ngày đang xem), lịch theo session và bảng TV. Ô trong cùng ngày chỉ in giờ (`formatClock`).

## Bảng suất tốt nhất và trận tranh hạng Ba (W5, P27e)

Trạng thái: đã commit `0289ca3`, có trên `main`. Cổng W5 chưa chạy, chưa có kết quả xanh. Quy tắc xếp hạng, gán suất và công tắc 3P: [draws-and-groups](./draws-and-groups.md#thể-thức-đi-tiếp-và-trận-tranh-hạng-ba-w5).

Nguồn: `apps/client/src/components/groups/{best-placed-standings,standings-row-cells,group-standings}.tsx`, `apps/client/src/components/bracket/{bracket-board,bracket-round-column,bracket-round-chips,bracket-next-round-card,bracket-print-sheets,bracket-third-place.module.css}`, `apps/client/src/components/matches/match-path.tsx`, `apps/client/src/lib/load-match-context.ts`.

### Bảng suất tốt nhất trên trang bảng đấu

Nhãn "Bốc thăm" (V2 nhóm A, 02d) chỉ hiện khi bảng đã đấu xong: trên bảng đấu ở dòng xếp bằng bốc thăm kèm chú thích, trên bảng suất tốt nhất chỉ khi đã chốt (`final`). Bảng tạm không có nhãn. Chi tiết: [draws-and-groups](./draws-and-groups.md#truất-quyền-bốc-thăm-tự-động-và-xếp-tay-v2-02d).

Bảng nằm sau các thẻ bảng, trong cùng lưới `/events/:slug/groups/:subEventCode`. Không hiện khi `bestPlaced` là `null` hoặc không có dòng nào.

| Điều kiện | Hiển thị |
|---|---|
| Chưa chốt (`final` là `false`) | Chú thích “Xếp hạng chốt khi tất cả các bảng đấu xong.” đặt trên thẻ bảng. Không có dấu “Đi tiếp” |
| Đã chốt | Dòng được chọn có dấu “Đi tiếp” (cùng kiểu với bảng từng bảng). Chú thích “Bằng chỉ số, xếp bằng bốc thăm.” chỉ hiện khi đã chốt và có dòng xếp bằng bốc thăm |
| Bảng có số VĐV khác nhau | Chú thích “Bảng có số VĐV khác nhau được so theo điểm và tỷ lệ trên mỗi trận.”, hiện cả khi chưa chốt |

- Tiêu đề: “Nhì bảng tốt nhất” khi suất là nhì bảng, “Hạng {n} tốt nhất” với các hạng khác. Đầu thẻ ghi “{n} suất đi tiếp”.
- Cột “Bảng” đứng sau tên VĐV, hiện từ 641 px. Trên điện thoại (≤ 640 px) cột này ẩn, còn mã bảng (“Bảng A”) nằm dưới tên VĐV trong ô tên. Các cột thống kê theo quy tắc `.wide`/`.narrow` của bảng từng bảng.
- Chú thích “Xếp hạng chốt…” nằm trên thẻ, các chú thích còn lại nằm dưới thẻ.
- Chú thích “Đi tiếp” trong chú giải chung của trang hiện khi có dòng đã chốt đi tiếp (bảng từng bảng hoặc bảng suất tốt nhất đã chốt).

### Trận tranh hạng Ba trên nhánh

Vòng 3P không nằm trong `sections[].rounds`, nên chung kết vẫn là vòng cuối của dãy vòng (xem [API công khai](#api-công-khai)). Giao diện đặt vòng này như một `li` riêng sau cột vô địch.

| Màn hình | Cách hiện |
|---|---|
| Rộng (> 640 px) | Nằm trong cột của chung kết, ngay dưới thẻ chung kết (đặt tuyệt đối, căn giữa cột, không có đường nối). Tiêu đề vòng theo `roundLabel`: “Tranh hạng Ba” (vi) hoặc “Third-place match” (en) |
| Điện thoại (≤ 640 px) | Chip riêng sau “Chung kết”, chọn bằng `?round=<số vòng 3P>`. Chip không có “n/total”: tóm tắt “Vòng n/total” chỉ đếm vòng thật. Thẻ “Vòng sau” không hiện ở chung kết và ở vòng 3P |
| Khi in | Trận 3P luôn nằm trên tờ cuối, tờ có chung kết. Trên khổ giấy hẹp, `@media print` vẫn hiện trận 3P |

- Chip và `?round=` của vòng 3P được `pickRound` chấp nhận, chỉ khi nhánh có vòng 3P.
- Vòng mặc định (`defaultRound`) không tính trận 3P. Trang không có `?round=` mở vòng đầu còn trận chưa xong trong dãy vòng thật, kể cả khi trận 3P còn mở (giới hạn M4 bên dưới).
- Đường nối ra (`.round:has(~ .round)`) chỉ vẽ cho vòng có vòng sau. Chung kết không có đường nối ra, còn `li` của vòng 3P không mang class `.round`, nên không có đường nối nào.
- Thẻ vô địch không đổi: không hiện người hạng Ba.

### Đường đi của trận (trang trận)

Khối “Đường đi” (`match.path.title`) đọc nguồn của từng bên trong `MatchPath`:

| Nguồn của bên | Nhãn giai đoạn | Nội dung |
|---|---|---|
| `BEST_PLACED` | “Vòng bảng” (`match.path.groupStage`) | “Nhì bảng tốt nhất #{index}” hoặc “Hạng {place} tốt nhất #{index}” |
| `LOSER_OF` | Tên vòng của trận đã thua (ví dụ “Bán kết”) | “Thua trận #{matchNo}” |

- `loadMatchContext` thêm vòng 3P vào danh sách vòng chỉ khi chính trận đang xem nằm trong vòng 3P. Nhờ đó đường đi tìm được hai bán kết.
- Khi một người thua đã vào trận 3P, ô nguồn của bên đó bị xóa (`draw-derived-sync.ts`), nên khối đường đi của bên đó không còn. Khi cả hai đã vào, trang trận 3P không hiện khối “Đường đi”.
- Dòng đấu chưa có người (`match-scoreboard.tsx`, `match-table.tsx`) hiện “Thua trận #{matchNo}”. Dòng đã có người hiện tên, không hiện nguồn.
- Trang trận bán kết không thêm dòng “Thua → Tranh hạng Ba”.

### Copy vi/en

| Khóa | Tiếng Việt | Tiếng Anh |
|---|---|---|
| `groups.bestPlaced.titleSecond` | Nhì bảng tốt nhất | Best runners-up |
| `groups.bestPlaced.titleN` | Hạng {place} tốt nhất | Best place-{place} finishers |
| `groups.bestPlaced.slots` | {n} suất đi tiếp | {n} qualifying spots |
| `groups.bestPlaced.group` | Bảng | Group |
| `groups.bestPlaced.provisional` | Xếp hạng chốt khi tất cả các bảng đấu xong. | Final once every group has finished. |
| `groups.bestPlaced.mixedSizes` | Bảng có số VĐV khác nhau được so theo điểm và tỷ lệ trên mỗi trận. | Groups with a different number of players are compared by points and ratio per match. |
| `groups.bestPlaced.byLot` | Bằng chỉ số, xếp bằng bốc thăm. | Equal on every figure, ranked by lot. |
| `bracket.rounds.THIRD` | Tranh hạng Ba | Third-place match |
| `bracket.source.LOSER_OF` | Thua trận #{matchNo} | Loser of match {matchNo} |
| `match.path.groupStage` | Vòng bảng | Group stage |

Các khóa khác đang dùng: `groups.group` (“Bảng {code}”), `groups.qualified` (“Đi tiếp”), `bracket.source.BEST_PLACED_2`, `bracket.source.BEST_PLACED_N`.

### Giới hạn đã biết (P27e)

- Trang trận 3P, khi cả hai người thua đã vào, không có khối “Đường đi”. Chấp nhận theo quyết định của lead (M1 trong báo cáo review).
- Điện thoại không có `?round=` thì vòng mặc định không tính trận 3P (M4). Người dùng vẫn chọn được chip 3P.
- Chú thích “Bằng chỉ số, xếp bằng bốc thăm.” hiện khi có bất kỳ hòa nào được bốc (M9).
- Chưa kiểm: nhánh 16 trận sau sửa vị trí 3P, nhánh nhiều phần có 3P, bàn phím, tương phản, giấy thật, nhánh điện thoại bằng tiếng Anh. Chi tiết ở [Việc còn mở](#việc-còn-mở).

## Tổng trọng tài trong thông tin giải (W6, P30f)

- Trường `Event.chiefRefereeName` (chữ tự do, do BTC nhập ở form giải, mục "Tổng trọng tài", không bắt buộc, hiện trên trang công khai).
- Hiện trong khối thông tin nhanh của trang giải (`event-quick-info.tsx`), nhãn "Tổng trọng tài" (vi) và "Referee" (en). Chỉ hiện khi có tên. Để trống thì ẩn cả dòng.
- Chỉ có tên. Không có e-mail, không có liên kết tài khoản. Không chọn từ danh sách người dùng.
- Trọng tài (`UMPIRE`) không bao giờ hiện trên site công khai. Không module công khai nào đọc trường trọng tài của trận hay bàn.
- Admin nhập ở form giải. Nguồn: `apps/api/src/modules/public-events/public-event-detail.query.ts`, `apps/client/src/components/events/event-quick-info.tsx`.

## Đội và trận đồng đội (W7, P34b)

API (P34a, `a26b465`): `apps/api/src/modules/public-competition/` (`public-tie-detail.ts`, `public-team-page.query.ts`, `toSide`). Client (P34b, `14ca4e9`): `components/matches/{tie-rubbers-table,tie-lineups}.tsx`, `components/teams/`, route `events/[slug]/teams/[teamSlug]`. Nghiệp vụ: [match-results](./match-results.md#trận-đồng-đội-w7).
- **Tên đội ở mọi nơi.** `PublicSide.team` (`slug`, `name`, `nameEn`, `club`) có giá trị cho bên là đội, và `players` rỗng. Nhánh, thẻ trận, bảng trận, BXH bảng, danh sách đăng ký, scoreboard (một avatar chữ đầu của đội), dải kết quả và bảng TV chỉ in tên đội, không in danh sách thành viên (tab đăng ký in thêm dòng thành viên khi bật `public.entries.showTeamRoster`, mặc định tắt). Ô nhánh, thẻ, bảng trận, BXH và danh sách đăng ký link tới trang đội.
- **Tỷ số:** `games1/games2` của trận đồng đội là số trận con thắng. Khi `LIVE`, tính từ trận con `OFFICIAL`. Trận đồng đội không có ván (`games: []`). Chú thích "Tính theo số trận thắng".
- **Trang trận đồng đội** (`/events/:slug/matches/:matchNo`): `PublicMatchDetail.tie` (`null` với trận đơn, đôi). Bảng "Các trận": mỗi trận con theo thể thức (ô chữ `A – X`, đôi là "Đôi"), VĐV, tỷ số, người thắng; trận con không đấu sau khi đã đủ đa số ghi "Không thi đấu". Mục "Thứ tự thi đấu" liệt kê đội hình hai bên.
- **Đội hình chỉ công khai khi trận đã bắt đầu**, tức khi có ít nhất một trận con rời `SCHEDULED`. Trước đó API trả `lineups: null` và mọi trận con có `side1Players`/`side2Players` rỗng; trận xử thắng cả đội (không trận con nào đấu) cũng vậy. Client có lớp chặn thứ hai: chỉ in VĐV trận con khi `lineups` khác `null`. API chỉ giữ dòng đội hình của người còn là thành viên đội.
- **Tên VĐV** trong trận con, đội hình và danh sách đội theo cùng quy tắc tên công khai như các bên (tên hiển thị, link hồ sơ chỉ khi hồ sơ công khai). Không có năm sinh, SĐT, e-mail.
- **Trang đội** (`GET /public/events/:slug/teams/:teamSlug` → `PublicTeamPage`): tên đội và nội dung, CLB, bảng thành viên có đánh dấu "Đội trưởng", "Các trận đồng đội" (thẻ trận công khai của đội theo lịch). Đội của giải chưa công bố, của giải khác hoặc không ở trạng thái xác nhận: `{data: null}`, client trả 404. Tag: `event-<slug>` và `schedule-<slug>` (`PUBLIC_TEAM_PAGE_TAGS`, `getTeam` dùng đúng hai tag này), policy `matchday`, không tự làm mới.
- **BXH bảng** có cột "Trận con" (`rubbersFor`/`rubbersAgainst`), tiêu đề cột tên là "Đội". **Tab đăng ký** của nội dung đồng đội liệt kê đội (sắp theo tên đội), đếm "{n} đội". Thẻ nội dung và tổng quan đếm đội. Tìm trận theo tên đội (không theo tên thành viên).
- **Không có:** trang hay số trận riêng cho trận con, trận con trong hồ sơ VĐV, suất tốt nhất cho nội dung đồng đội.
- **Cache:** đổi tên đội gửi `team.update` (thêm `schedule-<slug>`, `match-<slug>-<n>` của các trận của đội và `results-strip`); thành viên và đội trưởng gửi `entry.update`; lưu trận con làm mới `schedule-<slug>`, nên trang đội cũng mới. Chi tiết: [cache-revalidation](./cache-revalidation.md#mutation-và-tag).
- **W8 đã làm:** link đội trên lịch theo bàn (38a); sắp và tìm tên đội không phân biệt dấu khi bật `teams.accentInsensitiveNames` (mặc định tắt, 38d); dòng thành viên dưới tên đội trên tab đăng ký khi bật `public.entries.showTeamRoster` (mặc định tắt, 38d). Đội hình trận đồng đội chỉ được đọc khi trận đã bắt đầu (38a).
- **W8 còn mở:** link đội ở hộp vô địch và tổng quan; trang đội đã rút (hiện 404 dù nhánh còn link).

## Thương hiệu VTTF (V1, P01b)

| Setting | Mặc định | Tác dụng |
|---|---|---|
| `site.name` (có sẵn) | giữ nguyên | Tên site vi/en ở header, chân trang, metadata, sider admin, tiêu đề tab admin. |
| `site.logoStyle` | `WORDMARK` | `WORDMARK`: header hiện logo chữ VTTF (SVG, `BRAND_WORDMARK` trong `packages/ui-tokens/src/brand-mark.ts`). `TEXT`: trả lại header cũ (tên site dạng chữ + vạch đỏ). Sider admin dùng biểu tượng SVG khi `WORDMARK`, chữ cái đầu của tên site khi `TEXT`. |
| `site.logoMediaId` | trống | Ảnh logo tải lên (mục đích media `site-logo`). Có giá trị thì header hiện ảnh (alt = tên site), bỏ qua `logoStyle`. Chỉ nhận ảnh đã xử lý xong (READY), sai thì 422 trên trường `value`. Ảnh lỗi hoặc bị xóa sau đó: `display.logo` về null, header quay lại `logoStyle`. |

`GET /site` trả thêm `display.logo` (`PublicImage | null`, biến thể rộng ≥ 320 px) và `display.logoStyle`; `GET /auth/me` trả thêm `logoStyle` cho sider admin.

**Biểu tượng.** Một nguồn: `brandIconSvg()` (ô vuông `tokens.color.primary`, chữ trắng). Monogram "VT/TF" 2x2 cho cỡ từ 32 px, một chữ "V" cho favicon 16 px. `node scripts/generate-brand-icons.mjs` (cần build `packages/*` trước) ghi `apps/client/src/app/{icon.svg,apple-icon.png,favicon.ico}` và `apps/admin/public/favicon.svg`; `--check` so sánh và thoát 1 nếu lệch (SVG so từng byte, PNG/ICO so điểm ảnh). Next gắn `<link rel="icon">` và `apple-touch-icon` từ các file ở gốc `app/` cho mọi trang `[locale]`; `proxy.ts` loại `icon.svg` và `apple-icon.png` khỏi matcher (nếu không sẽ bị chuyển hướng 307 sang `/vi/...`).

**Tên nội bộ `kamito` giữ nguyên** (`@kamito/*`, tên app và tiền tố cookie Better Auth `__Secure-kamito-public.session_token`, khóa localStorage `kamito.*`, `QUEUE_PREFIX` `kamito-tt:<env>`, tên DB, tiền tố mã `KMT`). Người dùng không thấy các tên này; đổi sẽ đăng xuất mọi khách, bỏ rơi job đang chờ và trạng thái trình duyệt đã lưu, và sửa hàng nghìn dòng import mà không có giá trị gì với người dùng.

**Đổi tên site (vận hành, không cần deploy).** `/settings` → nhóm "Hiển thị site công khai" → đặt tên site tiếng Việt và tiếng Anh là "VTTF" (setting `site.name`). Logo thật: tải ảnh ở "Logo site". Về header cũ: đặt "Kiểu logo đầu trang" = "Tên site (chữ)" và xóa ảnh logo. Hoàn tác: xóa ảnh, khôi phục mặc định; các file icon là file tĩnh.

## Dữ liệu và cache

Luồng:

```
Trình duyệt ──> proxy.ts (locale, rate limit, chặn /api/revalidate)
             ──> trang Server Component (SSR)
                   └─ publicGet()  (lib/api-client.ts, chỉ server)
                        header x-internal-secret, Redis response cache + tag versions
                   ──> api: /api/v1/public/* (API_INTERNAL_URL)
```

`publicGet()` là điểm đọc API công khai. Nó dùng Redis response cache với tag và TTL theo `policy`; request upstream đặt `cache: 'no-store'` và timeout trực tiếp, không còn stale revalidation do Next bỏ signal. Server Action liên hệ là luồng ghi riêng, không cache:

| `policy` | TTL | Dùng cho |
|---|---|---|
| `standard` | `PUBLIC_REVALIDATE_SECONDS` | Danh sách, lịch, thông tin, VĐV, site; loader bảng xếp hạng trong sitemap vẫn dùng cache riêng |
| `matchday` | `MATCHDAY_REVALIDATE_SECONDS` | Trang giải đang đấu: trang giải, trận, nhánh, bảng, dải kết quả; lịch theo session/bàn; sitemap (phase 40d) |
| `none` | không cache | Trang có `q` (tìm kiếm tự do) |

TTL chỉ là dự phòng. Làm mới chính là revalidate theo tag khi có thay đổi (xem [system-architecture](./cache-revalidation.md)).

Tag (`packages/shared/src/public-cache-tags.ts`, không dùng wildcard):

| Tag | Trang dùng | Mutation gửi tag (api) |
|---|---|---|
| `events` | Danh sách giải, lịch giải, sitemap | `event.*`, và đổi thông tin hiển thị trên thẻ giải: `tier.write`, `eventType.write`, `venue.write`, `media.update`, `discipline.write`, `category.write` |
| `settings` | Danh sách, dải kết quả, VĐV, site | `settings.update` |
| `event-<slug>` | Tổng quan, thông tin, VĐV | Hầu hết mutation có ngữ cảnh giải: `event.*`, `subEvent.*`, nhánh, trận, lịch, đăng ký |
| `schedule-<slug>` | Danh sách trận, lịch | Trận, lịch (`schedule.update`, `session.*`), nhánh, giải |
| `draw-<slug>-<code>` | Nhánh | Trận, nhánh, lịch, đăng ký của nội dung |
| `groups-<slug>-<code>` | Bảng đấu | Trận bảng, nhánh có bảng, `group.standings`, đăng ký |
| `match-<slug>-<matchNo>` | Trang trận | Trận, lịch (trận có giờ đổi), `event.refresh` |
| `results-strip` | Dải kết quả | `match.start`, `match.unStart`, `match.saveProgress` (W3, P16), `match.confirm`, `match.amend`, `match.reopen`, `event.publish`, `event.unpublish`, `event.cancel`, `event.uncancel`, `event.refresh` |
| `players`, `player-<slug>` | Danh sách VĐV, hồ sơ, tên/link trên nhánh và trận | `player.*`, `ranking.publish`; trận/nhánh/entry gửi tag hồ sơ liên quan. Import cũng gửi khi có VĐV mới |
| `players-list` | Danh sách VĐV `/players` (cùng `players`) | `player.create` và import có VĐV mới (W3, P16) |
| `rankings`, `ranking-<code>` | Tổng quan, từng bảng, hạng hiện tại trong danh sách/hồ sơ, sitemap bảng | Công bố kỳ, đổi bảng, sửa/gộp VĐV; đổi ảnh/nhóm tuổi cũng làm mới |
| `articles`, `article-<slug>`, `videos`, `video-<slug>`, `pages`, `page-<slug>`, `sponsors`, `home` | CMS, trang chủ, footer và nội dung liên quan giải | `content.write`; worker đăng bài gửi lại tag tin và trang chủ |

Bảng này tóm tắt. Mutation đầy đủ và route không gửi tag: [cache-revalidation](./cache-revalidation.md#mutation-và-tag). Thay đổi nào chưa có tag thì chỉ hiện trên trang sau khi cache hết TTL. Tính đến 2026-11-14, xếp suất vòng loại và nhất, nhì bảng đã có tag.

Cache JSON dùng chung Redis (`public-response-cache.ts`), khóa có `QUEUE_PREFIX`. Lua kiểm phiên bản tag và generation nguyên tử để phản hồi tải trước invalidation không ghi dữ liệu cũ trở lại. Redis lỗi thì đọc thẳng API; route invalidation trả 503 để worker thử lại. Hai tiến trình Next production local đã kiểm cùng cache và invalidation; không suy ra đã deploy production.

Lịch đọc `getSchedule(slug, query)` có cả tag `schedule-<slug>` và `event-<slug>`: thay lịch/kết quả, tên địa điểm hoặc thông tin entry đều làm mới dữ liệu. Đổi tên/mã bàn gửi lại tag lịch + giải; đổi tên địa điểm chỉ dùng riêng cho session cũng tìm đúng giải để vô hiệu cache. Danh sách mã lọc chỉ gồm session/bàn có trận công khai; query cache chỉ giữ các mã thuộc danh sách này.

Bảng xếp hạng và hồ sơ dùng thêm các tag chung `players`, `rankings`, `events`, `settings` phù hợp với dữ liệu: gỡ giải làm mới phần breakdown, ẩn VĐV gỡ link/ảnh, sửa setting làm mới tuổi và top N. Loader tag của trận, nhánh, entry, import và công bố kỳ gửi cả slug cũ lẫn `p-<UUID>`. `rankingRules.write` sau khi lưu ma trận gửi `events` và tag các giải bị ảnh hưởng để tab Thông tin đổi ngay, không chờ TTL.

## Proxy: locale, chặn revalidate, rate limit

File `apps/client/src/proxy.ts`. Thứ tự xử lý:

1. Path `/api/revalidate`: nếu `Host` không nằm trong `REVALIDATE_ALLOWED_HOSTS` thì trả 404. Đây là lớp thứ hai, lớp chính là quy tắc Traefik (chưa kiểm trên staging).
2. Locale: nếu thiếu `vi` hoặc `en` thì chuyển 307 theo cookie `locale`, header `Accept-Language`, mặc định `vi`.
3. Rate limit trang theo IP; bỏ qua route framework/API và request prefetch theo matcher trong code.
4. Route hồ sơ đọc kết quả tra cứu an toàn; khi API trả `redirectTo`, proxy gửi 301, `Cache-Control: private, no-store`, giữ locale và query. RSC navigation có fallback `permanentRedirect` của Next (308).

### Rate limit

Cơ chế (`apps/client/src/lib/public-rate-limit.ts`):

| Mục | Quy định |
|---|---|
| Bộ đếm | Cửa sổ cố định, Lua atomic trong Redis dùng chung; fallback RAM cục bộ khi Redis lỗi |
| Khóa | IP. IPv6 gom theo `/64` (một người dùng không đếm thành nhiều IP) |
| IP thật | Header `X-Real-Ip`; nếu không có thì phần tử cuối của `X-Forwarded-For` |
| Hai bucket | `page` (mọi trang) và `search` (thêm khi có `q`) |
| Vượt ngưỡng | 429, header `Retry-After` (giây), `Cache-Control: no-store`. Với GET trang, thêm `Refresh: <Retry-After>` để trang tự tải lại khi hết cửa sổ (W3, P18) |
| Bộ nhớ | Trần `maxTrackedIps` dùng chung; fallback cục bộ cũng có trần. Khi Redis lỗi fallback không bảo đảm tổng hạn mức toàn cụm |
| Cấu hình | Lấy từ `GET /public/site`, giữ trong bộ nhớ một chu kỳ `MATCHDAY_REVALIDATE_SECONDS` |

Thông số nằm ở `/settings`, nhóm **Truy cập site công khai** (`packages/shared/src/public-site-settings.ts`):

| Key | Mặc định | Khoảng hợp lệ |
|---|---|---|
| `public.rateLimit.windowSeconds` | 60 | 10 đến 3600 |
| `public.rateLimit.maxRequests` | 600 | 30 đến 100 000 |
| `public.rateLimit.searchMaxRequests` | 60 | 5 đến 10 000 |
| `public.rateLimit.maxTrackedIps` | 100 000 | 1 000 đến 1 000 000 |

Lưu ý:
- Sáu trang tài khoản người xem có thêm bucket `auth` riêng cho POST, cố định trong code. Xem [Tài khoản người xem](#tài-khoản-người-xem).
- Client đọc IP từ header do Traefik đặt. Nếu Traefik tin `X-Forwarded-For` do client gửi (`forwardedHeaders` trusted) thì client giả được IP. Chưa kiểm trên staging.
- Khi có CDN phía trước, phải kiểm lại chuỗi header.

## SEO: metadata, sitemap, robots

| Thành phần | Vị trí | Nội dung |
|---|---|---|
| `pageMetadata()` | `lib/page-metadata.ts` | Title, description, canonical, `alternates.languages` gồm `vi`, `en`, `x-default`, Open Graph và Twitter `summary_large_image` |
| `eventPageMetadata()` | `lib/page-metadata.ts` | Như trên, cho trang thuộc giải (dùng banner giải làm ảnh OG) |
| `metadataBase` | `app/[locale]/layout.tsx` | Lấy từ `PUBLIC_SITE_URL` |
| `app/sitemap.xml/route.ts`, `app/sitemap/[id]/route.ts` | Route | `dynamic = 'force-dynamic'`. Dữ liệu giải/tab/trận, tin, video và trang tĩnh từ `GET /public/sitemap`, bảng đang bật từ `GET /public/rankings`. Root trả URL set hoặc index khi cần chia file; không chứa URL hồ sơ VĐV |
| `app/robots.ts` | Route | `dynamic = 'force-dynamic'`. Cho phép `/`, chặn `/api` và `/api/`, trỏ tới `sitemap.xml` |
| JSON-LD | `lib/json-ld.ts`, trang giải/tin/video | Trang tổng quan giải dùng `SportsEvent`; trang tin có `NewsArticle`, trang video có `VideoObject`. Không sinh `Person` cho hồ sơ VĐV |

Sitemap xuất riêng URL `vi` và `en` cho mỗi nội dung, cùng alternate `vi`, `en`, `x-default`. Phạm vi gồm các trang tổng quan tĩnh, giải và tab khả dụng (`info`, `matches`, nhánh chính/vòng loại, bảng, danh sách đăng ký theo nội dung), trận `OFFICIAL` công khai chưa void/không BYE, tin, video, trang tĩnh CMS và bảng xếp hạng đang bật. Không sinh route tab chỉ để chuyển hướng. API kiểm trạng thái công bố và trả khả năng hiển thị từng tab; `getSitemap` đọc với `policy: 'matchday'` và tag `events`, `articles`, `videos`, `pages`, `rankings`, `settings` (phase 40d, chờ merge): chỉ số sitemap và mọi chunk dùng chung một bản cache trong một TTL matchday, và tag revalidate vẫn làm mới khi công bố. Trước đó mỗi chunk tải lại toàn bộ dữ liệu. Dữ liệu bảng xếp hạng vẫn dùng loader/cache riêng.

`lib/sitemap-xml.ts` sắp xếp URL ổn định, escape XML và chia theo hai giới hạn giao thức: tối đa 50.000 URL và 50 MiB XML UTF-8 chưa nén trong mỗi file, gồm cả wrapper/alternate. `/sitemap.xml` giữ nguyên URL đã khai trong robots: một file thì trả `urlset`, nhiều file thì trả `sitemapindex` trỏ tới `/sitemap/0.xml`, `/sitemap/1.xml`… Cả URL set lẫn index đều kiểm giới hạn; không cắt bỏ URL âm thầm. Response XML có `Cache-Control: no-store`. Chunk không tồn tại hoặc ID sai dạng nhận 404, không bị proxy chuyển sang locale hay tính vào hạn mức trang. Đây là giới hạn kỹ thuật của định dạng, không phải giá trị nghiệp vụ cấu hình trên admin.

`SportsEvent` lấy tên/tóm tắt theo locale, ngày bắt đầu/kết thúc từ dữ liệu giải, URL canonical theo `PUBLIC_SITE_URL`, banner, địa điểm và thành phố khi có. `pageMetadata()` chuyển cùng title/description/ảnh sang Twitter; trang video thay ảnh OG/Twitter bằng thumbnail công khai. Các script JSON-LD dùng component `StructuredData` để escape ký tự `<` trước khi nhúng vào HTML.

Quy ước: mọi trang hiển thị nội dung gọi `pageMetadata` hoặc `eventPageMetadata`. Trang chỉ chuyển hướng (`draws`, `groups`, `players` ở cấp giải) và `not-found` được miễn.

Tên site (`getSiteName`, `lib/site-name.ts`): lấy từ `GET /public/site`. Nếu API lỗi thì dùng default của `appSettingRegistry.siteName`. Logo chính thức chưa có, header dùng wordmark chữ theo token.

Metadata bảng có tên và ngày kỳ chốt. Hồ sơ lấy ảnh công khai làm OG, `noindex` quyết định `robots.index`; quy trình được duyệt ngày 2026-11-27 vẫn giữ noindex, không JSON-LD `Person` và không URL VĐV trong sitemap. Bằng chứng đồng ý từng người do BTC đối chiếu ngoài ứng dụng, tách biệt phê duyệt quy trình. Next.js đã ghim 16.4.5 trong phase 10; đây là bản vá được [advisory chính chủ GHSA-mfr8-8qww-v76h](https://github.com/vercel/next.js/security/advisories/GHSA-mfr8-8qww-v76h) chỉ định.

## In ấn

| Phạm vi | Vị trí | Nội dung |
|---|---|---|
| Toàn site | `app/[locale]/global.css`, `@media print` | Ẩn header, footer, nav, form. Giữ màu nền (`print-color-adjust: exact`) để bảng navy và điểm vẫn đọc được. `@page` lề 10 mm |
| Nhánh đấu | `components/bracket/bracket.module.css`, `print-bracket-pages.ts`, `@page bracket` | Khổ ngang; nhánh lớn chia phần in riêng, giữ nguyên grid màn hình. Tên đầy đủ xuống dòng; mỗi tờ nhắc lại giải/nội dung/loại/phần nhánh và giữ số trận gốc; trận 3P nằm trên tờ có chung kết |
| Lịch theo session/bàn | `components/schedule/session-table-schedule.module.css`, `@page schedule` | Khổ dọc; mỗi session/bàn bắt đầu trang mới. `thead` lặp tên giải, session, bàn, múi giờ khi bảng dài; tên VĐV xuống dòng. In lịch đang lọc, ẩn rich text và hero khi có lịch |

Nút `PrintScheduleButton` chỉ gọi `window.print()`; lịch và bộ lọc hoạt động bằng HTML server khi tắt JavaScript. Có thể dùng lệnh In của trình duyệt. Tên session/địa điểm có fallback vi/en; giờ hiển thị theo múi giờ của giải.

Kiểm bổ sung 2026-11-20: **9/9 test offline**, tám PDF nhánh 64 (đơn/đôi × vi/en × A4/A3), mỗi PDF năm trang ngang. Trình đọc `pypdf` xác nhận đủ 63 trận duy nhất, 64/128 tên và ngữ cảnh trên mọi trang; đã mở ảnh trang PDF. Bộ kiểm render React component/CSS/font thật nhưng không chạy API/DB, không thay staging hoặc kiểm toàn site. Chạy `pnpm --filter @kamito/client test:print` sau build; xem [hướng dẫn](../apps/client/tests/offline/README.md), [báo cáo](../plans/reports/tester-261120-phase08-print64-desktop1440.md).

Fixture cuối dùng `EventShell`/`EventHero` thật có đủ thông tin và tiêu đề nhánh/chooser. Đã tái hiện A4 bị đẩy thành sáu trang khi hero chiếm riêng một tờ; bản sửa cuối chỉ ẩn hero/tiêu đề dư khi in nhánh chia nhiều tờ. Screen và print nhánh nhỏ giữ hero/tiêu đề.

Kiểm chứng 2026-11-15: API tích hợp hồi quy 24 ca đạt; lịch/cache 18 ca đạt; sau cập nhật mutation map 11 ca đạt. Client build/typecheck/lint đạt. Playwright lịch với DB/API thật: 5 đạt/1 bỏ qua (PDF chỉ chạy desktop), kiểm SSR không JavaScript, form GET, vi/en, lịch rỗng, múi giờ, phạm vi riêng tư, 390/1280 px. PDF lịch thường 1 trang; lịch dài 3 trang đều lặp ngữ cảnh giải/buổi/bàn/múi giờ. Lượt toàn bộ trước sửa locator có 37 đạt/5 bỏ qua/2 lỗi mới; đã sửa locator và kiểm lại riêng lịch đạt, chưa chạy lại toàn bộ suite sau sửa. Báo cáo: [kiểm thử](../plans/reports/tester-261115-phase08-public-schedule.md), [review](../plans/reports/reviewer-261115-phase08-public-schedule.md) (9,5/10, không còn critical/high/medium).

## Content-Security-Policy

- Proxy sinh CSP theo request qua `src/lib/content-security-policy.ts`. `CSP_MODE=report-only` là mặc định; `enforce` xuất `Content-Security-Policy`, giá trị khác bị từ chối. Nonce CSPRNG 128-bit được chuyển vào request Next.js và JSON-LD; header CSP/nonce do người gọi gửi bị ghi đè.
- Production dùng nonce + `strict-dynamic`, không cho script `unsafe-inline` hoặc `unsafe-eval`; `script-src-attr 'none'`. Development giữ `unsafe-eval` cho công cụ phát triển. `style-src 'unsafe-inline'` còn được giữ cho màu tier/honeypot hiện hành; ảnh cho phép `'self'`, `data:` và HTTPS.
- Iframe origin được suy từ provider hợp lệ trong `VIDEO_EMBED_HOSTS`, hiện hỗ trợ YouTube nocookie và Facebook; không chèn raw host hoặc wildcard vào policy. Giữ `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`.
- Layout dùng `connection()` để HTML có nonce mới theo request; response trang là `private, no-store`. Dữ liệu API công khai vẫn dùng Redis `PublicResponseCache`, không chứa nonce trong key. Prefetch qua proxy để có CSP nhưng GET/HEAD prefetch không bị tính là lượt xem; POST contact vẫn bị giới hạn. `skipProxyUrlNormalize: true` giữ header prefetch của Next 16.4.5, đã kiểm lại canonical/RSC/locale/redirect.
- Báo cáo gửi về `POST /api/csp-report` (`app/api/csp-report/route.ts`): tối đa 8 KB mỗi báo cáo, tối đa 30 bản ghi log mỗi phút. Log chỉ giữ origin hoặc dấu loại scheme và directive trong allowlist; bỏ credentials, path, query và nội dung thô của báo cáo.
- Phase 12 đã thêm header cho mọi path qua `next.config.ts`: `Strict-Transport-Security: max-age=31536000`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`. Chưa bật `includeSubDomains` hoặc preload vì phạm vi TLS của các subdomain chưa được xác nhận.
- API giữ CORP `same-origin` mặc định của Helmet cho response thông thường; riêng ảnh đã tái mã hóa ở `/api/v1/media/public/*` xuất `Cross-Origin-Resource-Policy: cross-origin` để client khác origin vẫn nhúng được ảnh công khai. Route này tiếp tục chặn `incoming/`, giới hạn dạng đường dẫn và giữ `nosniff`.
- Enforce production local đã kiểm **104 ca đạt / 8 skip theo viewport / 0 lỗi**, gồm negative/positive nonce control, hydration, client navigation và 36 axe scan không violation. Cần rà báo cáo staging cùng media/CDN/proxy thực trước khi bật env enforce ở môi trường phát hành; local không thay cổng đó. `frame-ancestors` trong report-only không chặn nhúng; `X-Frame-Options: DENY` vẫn được xuất riêng. [Bằng chứng và giới hạn CSP](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/execution-261120-csp-local.md).

## Việc còn mở

Nguồn hiện tại sau rà ngày 2026-11-15: [đối chiếu nợ review](../plans/reports/reviewer-261115-phase08-review-debt-audit.md). Các báo cáo đợt 1–3 là lịch sử; chỉ mục còn mở trong bản đối chiếu mới được dùng để theo dõi. Những mục đã sửa hoặc quyết định giữ có lý do không tiếp tục ghi như lỗi chưa xử lý.

| Việc | Nguồn | Hướng xử lý |
|---|---|---|
| Kiểm lịch trên staging | Phase 08 mục 10, bổ sung 2026-11-15 | API tích hợp và Playwright lịch local đã đạt; tiếp tục kiểm trên staging |
| Mốc M1: deploy staging, chạy Playwright trên staging | Phase 08 bước 4 | Chờ staging (phase 01 và 02) |
| Traefik: quy tắc chặn `/api/revalidate` theo path và `forwardedHeaders` | Phase 08 Spike E | Kiểm trên staging. Rate limit và IP phụ thuộc vào đây |
| Áp migration CMS trên đích dev/staging và hoàn tất toàn bộ ma trận CMS | Phase 11 | 18 migration chỉ áp dụng trên DB local `_test`; API tích hợp và ba suite public thực tế đã đạt trong phạm vi nêu trên. Chưa áp dụng dev/staging hoặc nghiệm thu toàn bộ CMS |
| Xác minh luồng CMS vận hành và storage thật; deploy staging | Phase 11 | Public E2E local và 5 ca processor publishing/sweep/retention thật đạt ngày 2026-11-20; còn toàn bộ ma trận quản trị, scheduler/worker process tự chạy theo giờ, S3/CDN và staging |
| Nghiệm thu SEO runtime trên dữ liệu phát hành | Phase 12 | Chia file/index, giới hạn URL/byte và browser với API thật local đã đạt; còn validator, container và dữ liệu phát hành trên staging. Quy trình consent đã duyệt 2026-11-27 giữ hồ sơ VĐV ngoài sitemap/Person; bằng chứng từng người còn phải đối chiếu |
| CSP enforce, nguồn iframe/media động | Phase 12 | Nonce và opt-in enforce đã kiểm local; còn nghiệm thu asset/CDN/video/proxy và báo cáo vi phạm staging |
| Lighthouse, axe, tải nhẹ và E2E toàn luồng trên staging | Phase 12 | Chưa nghiệm thu. Mục tiêu mobile: Performance ≥ 85, Accessibility ≥ 90, SEO ≥ 95; axe không có critical; tải 5 req/s trong 2 phút không có 5xx và ghi p95 |
| Tài khoản người xem: SMTP thật, SPF/DKIM/DMARC, CAPTCHA, dọn tài khoản chưa xác minh, Playwright trên CI | Phase 09 | [Giới hạn tài khoản người xem](./auth-and-rbac.md#giới-hạn-tài-khoản-người-xem). Chưa kiểm trên staging |
| Bảng suất tốt nhất và trận 3P trên site: chưa kiểm | Phase 27e | Sau sửa vị trí 3P, chưa đo nhánh 16 trận (kiểm tự động chỉ đo nhánh 64 ở 1440 px); chưa kiểm bàn phím, tương phản, giấy thật, nhánh nhiều phần có 3P, giao diện tiếng Anh trên điện thoại. Xem [mục W5](#bảng-suất-tốt-nhất-và-trận-tranh-hạng-ba-w5-p27e) |

Đã sửa/đối chiếu: nav có `aria-current`; `LiveBadge` dùng chung ở 5 vị trí; 404 theo locale; canonical năm lịch chuẩn hóa; query `stage=main` dùng chung cache mặc định; nội dung không có draw bị chặn trước fetch. Nút vé hiện 20px/700, màu trắng/primary có tỷ lệ 4,3954:1, đạt ngưỡng chữ lớn 3:1.

Giữ có lý do: API sanitize HTML trước khi trả; `API_FETCH_TIMEOUT_MS` là cấu hình bootstrap ở env để giới hạn chính request đọc API/settings; `<select>` trong form GET phù hợp danh sách nội dung động; ô nhánh và thẻ trận dùng payload khác nhau nên không gộp toàn bộ. CSP có nonce, nhưng mặc định report-only trong khi chờ nghiệm thu staging. Wordmark KAMITO là nhận diện tạm theo plan.

Kiểm chứng đợt rà ghi nợ 2026-11-15: unit client 20/20; Playwright toàn bộ 45 đạt/7 bỏ qua theo viewport/0 lỗi, gồm nav, canonical năm, 404 tiếng Anh và nhãn cột điểm. Typecheck và lint src/tests đạt; test rate limit qua HTTP thật đạt. PDF lịch dài 3 trang giữ ngữ cảnh từng trang. Báo cáo: [tester](../plans/reports/tester-261115-phase08-review-debts.md). Lượt này thay cho giới hạn “chưa chạy lại toàn bộ suite” của lượt lịch trước đó.

Lượt hoàn tất sau đó đã đóng nợ timezone/DST, tìm/sort tên công khai, giới hạn ngày, trạng thái tự chọn, contract dài và cache nhiều replica. Migration `20261115032757_add_player_public_name_key` đã áp dụng DB dev local (16/16); staging chưa áp dụng. Bằng chứng: [timezone/DST](../plans/reports/reviewer-261115-phase08-timezone-and-dst.md), [tên công khai](../plans/reports/tester-261115-phase08-public-player-names.md), [runtime hai replica](../plans/reports/reviewer-261115-phase08-shared-public-runtime.md), [kiểm cuối](../plans/reports/tester-261115-phase08-remaining-debts.md). Kết quả cuối 51 đạt/7 bỏ qua thay cho số 45 của lượt rà trước.

Snapshot 2026-11-15 chạy toàn bộ trên Next production và API đã build, port cô lập, JavaScript bật: 51 đạt/7 bỏ qua, 31,3 giây, không retry. Ảnh date input mobile đã mở kiểm. Lượt dev từng navigation lặp và lượt API source mất kết nối được ghi trong báo cáo; không quy kết nguyên nhân khi chưa có bằng chứng.

## Liên quan

- [system-architecture.md](./system-architecture.md): thành phần, luồng mạng, revalidate, route `/api/revalidate` của client.
- [deployment-guide.md](./deployment-guide.md): biến môi trường client, Traefik, Playwright.
- [code-standards.md](./code-standards.md#frontend): quy ước frontend và kiểm thử.
- [auth-and-rbac.md](./auth-and-rbac.md#tài-khoản-người-xem-public): API, phiên, giới hạn tốc độ và thư của tài khoản người xem.
- [match-results.md](./match-results.md): nguồn dữ liệu trận và tag revalidate.
- [development-roadmap.md](./development-roadmap.md), [project-changelog.md](./project-changelog.md): trạng thái và lịch sử.
