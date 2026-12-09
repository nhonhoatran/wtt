# Site công khai: dữ liệu, cache, proxy, SEO, in ấn và CSP

> Tách từ [Site công khai](./public-site.md) ngày 2026-12-07 (nội dung giữ nguyên). Gồm luồng đọc dữ liệu và cache theo tag, proxy và rate limit, metadata/sitemap/robots, bản in và Content-Security-Policy. Tổng quan route và nội dung trang xem [Site công khai](./public-site.md).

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
- Sáu trang tài khoản người xem có thêm bucket `auth` riêng cho POST, cố định trong code. Xem [Tài khoản người xem](./public-site-account-viewer.md#tài-khoản-người-xem).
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

Sitemap xuất riêng URL `vi` và `en` cho mỗi nội dung, cùng alternate `vi`, `en`, `x-default`. Phạm vi gồm các trang tổng quan tĩnh, giải và tab khả dụng (`info`, `matches`, nhánh chính/vòng loại, bảng, danh sách đăng ký theo nội dung), trận `OFFICIAL` công khai chưa void/không BYE, tin, video, trang tĩnh CMS và bảng xếp hạng đang bật. Không sinh route tab chỉ để chuyển hướng. API kiểm trạng thái công bố và trả khả năng hiển thị từng tab; `getSitemap` đọc với `policy: 'matchday'` và tag `events`, `articles`, `videos`, `pages`, `rankings`, `settings` (phase 40d, đã merge vào `main`): chỉ số sitemap và mọi chunk dùng chung một bản cache trong một TTL matchday, và tag revalidate vẫn làm mới khi công bố. Trước đó mỗi chunk tải lại toàn bộ dữ liệu. Dữ liệu bảng xếp hạng vẫn dùng loader/cache riêng.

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

## Site cài được như ứng dụng (V5, 05c)

Hai setting nhóm "Hiển thị site công khai" (`/settings`): `site.pwa.enabled` (mặc định **tắt**) và `site.pwa.shortName` (tối đa 12 ký tự, trống = dùng tên site). `GET /site` trả `pwa: { enabled, shortName }` (ngoài `display`). Tắt thì site giống hệt trước, trừ hai directive CSP mới.

- **Bật:** `<link rel="manifest">`, `theme-color` (màu `ink` của theme đang chọn; CLASSIC là `tokens.color.ink`), meta `apple-mobile-web-app-*`, đăng ký worker `/sw.js` (chỉ bản production), nút "Cài ứng dụng" ở chân trang. Manifest là route `/manifest.webmanifest` (404 khi tắt, vì `app/manifest.ts` luôn được Next gắn link nên không tắt được). Biểu tượng `apps/client/public/pwa/*` do `scripts/generate-brand-icons.mjs` sinh, `--check` kiểm; Dockerfile client copy `public/`.
- **CSP:** thêm `worker-src 'self'` và `manifest-src 'self'` vô điều kiện (`strict-dynamic` làm `worker-src` bỏ qua `'self'` nếu không khai báo riêng).
- **Proxy:** `sw.js`, `manifest.webmanifest`, `offline.html`, `pwa/` nằm ngoài matcher (không chuyển hướng locale, không tính rate limit).
- **Worker chỉ lưu danh sách cho phép:** `/_next/static/*` (có hash) vào cache `vttf-static` (tối đa 200, cache-first); `/offline.html` và biểu tượng không hash (`/icon.svg`, `/pwa/*`, `/apple-icon.png`) vào `vttf-offline-<hash>` (đổi theo phiên bản worker, không bị cắt bớt, biểu tượng mới đến cùng worker mới). Điều hướng trang: mạng trước, chỉ lỗi mạng mới hiện trang ngoại tuyến (4xx/5xx/429 đi qua nguyên vẹn); không lưu trang. `/api/*` (gồm tỷ số trực tiếp), RSC, prefetch, POST, tài khoản, thanh toán, origin khác không bị chặn. Hàm quyết định `pwaRequestPolicy` được kiểm bằng unit test và nhúng nguyên văn vào worker.
- **Cập nhật:** `skipWaiting` + `clients.claim`, `updateViaCache: 'none'`, `/sw.js` là `no-cache`, kiểm tra cập nhật khi quay lại tab (tối đa 30 phút một lần). Worker mới vẫn phải đợi công việc của worker cũ hoàn tất; một response điều hướng HTML đang stream có thể giữ worker mới ở trạng thái chờ. Đóng/mở lại trang trong cùng trình duyệt cho phép hoàn tất lần cập nhật mà không xóa dữ liệu ứng dụng hoặc ép tải lại tab.
- **Theme (05b):** `site.theme` chọn CLASSIC/NATIONAL, mặc định CLASSIC. Manifest và HTML ngoại tuyến đọc cùng palette; hash của cache offline thay đổi theo HTML đã sinh nên theme mới có phiên bản cache riêng. Manifest có `max-age=300`; đổi setting không bảo đảm mọi tab hoặc ứng dụng đã cài nhận màu mới tức thì. Chính sách cache không mở rộng sang nội dung giải, tỷ số live hoặc tài khoản. Trạng thái QA/phát hành: [Giao diện Quốc gia](./public-site.md#giao-diện-quốc-gia-05b).
- **Gỡ:** tắt setting thì `/sw.js` trả worker tự gỡ (xóa cache `vttf-*`, `unregister`, không tải lại các tab đang mở), và `PwaRegistrar` cũng gỡ. API không trả lời được = trạng thái `unknown`: không làm gì, `/sw.js` và manifest trả 503, worker đã cài được giữ.
- **Vận hành:** bật `site.pwa.enabled` trên staging, mở bằng Android Chrome (nút "Cài ứng dụng" hoặc menu trình duyệt), iPhone Safari: Chia sẻ → Thêm vào MH chính; tắt máy mạng kiểm trang ngoại tuyến; đặt `site.pwa.shortName` = "VTTF". Hoàn tác: tắt setting, chờ ít nhất 2 tuần rồi mới revert code (revert sớm khiến `/sw.js` bị proxy chuyển hướng, trình duyệt giữ worker cũ). Umpire/admin chưa có manifest (5c-2 hoãn). Runbook ngắn: [public-site.md](./public-site.md#site-cài-được-như-ứng-dụng-v5-05c).
