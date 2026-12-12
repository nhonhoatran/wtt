# App VTTF — người xem và trọng tài trên dev

> Ngày 11/12/2026. Nguồn nghiệp vụ: `sep-thuan.txt`, các quyết định VTTF và API công khai hiện có. Mã nguồn tại `apps/mobile`; kế hoạch [app VTTF](../plans/261211-1040-vttf-mobile-app/plan.md).

App dùng Expo SDK 58, React Native và Expo Router, cùng kho mã với web. M1 cho người xem và M2 cho trọng tài nằm ở workspace `apps/mobile`, nhánh phát triển `feat/mobile-dev-continuation`. Các kiểu dữ liệu dùng `import type` từ `@kamito/shared`; xác thực, phân quyền, truy vấn và luật ghi kết quả tiếp tục do backend hiện có kiểm tra. Bộ chấm điểm dùng chung `@kamito/competition-engine`, không sao chép luật sang màn hình.

Màn người xem không yêu cầu đăng nhập. Tab **Trọng tài** dùng tài khoản nhân sự do ban tổ chức cấp; đây chưa phải tài khoản VĐV/hội viên M3. Nhánh dev đã push và mở [draft PR #1](https://github.com/nhonhoatran/wtt/pull/1), chưa merge `main`; chưa có bản cài ký hoặc nghiệm thu native/staging.

## M1 — người xem

- Tên VTTF, icon lấy từ bộ nhận diện hiện có; Việt/Anh, lưu lựa chọn ngôn ngữ trên máy.
- Trang chủ, tìm/lọc/phân trang giải đấu, chi tiết giải, lịch theo phiên/bàn.
- Trận đang đấu/sắp đấu/có kết quả; chi tiết trận, điểm từng ván và link livestream.
- Nhánh loại trực tiếp theo vòng, vòng loại/vòng chính, trận hạng ba; vòng bảng và suất tốt nhất.
- BXH công khai, danh sách và hồ sơ VĐV, lịch sử đơn vị và trận đấu.
- Tin nổi bật có bản tóm tắt; bài đầy đủ mở bằng trình duyệt hệ thống.
- Kéo làm mới, nút thử lại, lỗi mạng có thông báo; khi mất kết nối sau một lần đọc thành công, giữ dữ liệu trong bộ nhớ kèm cảnh báo chưa cập nhật. Không lưu hồ sơ/tỷ số để xem offline qua lần khởi động mới.

Chi tiết trận tải lại tối đa mỗi 30 giây khi chưa kết thúc. Trận LIVE hỏi tỷ số mỗi 3 giây qua cổng live riêng; lùi nhịp khi lỗi/429, tuân thủ `Retry-After`, hủy request khi rời màn hình hoặc app xuống nền. Tỷ số lưu trong bộ nhớ được ghi rõ là chưa cập nhật nếu kết nối lỗi.

## Cổng đọc mobile

`GET /api/mobile/v1/[...parts]` nằm trên website Next.js, gọi lại các reader công khai đang có. Khóa SSR chỉ tồn tại trên server, không được gửi vào app. API backend `/api/v1/public` vẫn yêu cầu khóa nội bộ như trước. Không có migration.

| Nhóm | Route sau `/api/mobile/v1` | Query |
|---|---|---|
| Cấu hình/trang chủ | `/site`, `/home` | Không |
| Giải | `/events`, `/events/:slug` | Danh sách: `q`, `page`, `status` |
| Lịch/trận | `/events/:slug/schedule`, `/events/:slug/matches` | Lịch: `session`, `table`; trận: `state`, `q`, `page`, `sub`, `date` |
| Chi tiết/live | `/events/:slug/matches/:number`, đường dẫn thêm `/live` | Không |
| Nhánh/bảng | `/events/:slug/draws/:code`, `/events/:slug/groups/:code` | Nhánh: `kind=main/qualifying` |
| BXH | `/rankings`, `/rankings/:code` | Chi tiết: `page`, `q` |
| VĐV | `/players`, `/players/:slug`, `/players/:slug/results` | Danh sách: `page`, `q`; lịch sử: `page` |
| Tin | `/articles`, `/articles/:slug` | Danh sách: `page`, `q` |

Route/query dùng allowlist; không cho chuyển tiếp URL tùy ý, route tài khoản hay admin. Hồ sơ đã gộp được giải quyết trên server, có giới hạn và phát hiện vòng lặp. API chỉ trả các serializer công khai, không có CCCD hoặc dữ liệu hội viên riêng. Response `no-store`, không cookie, CORS không credentials. Giới hạn trang/tìm kiếm dùng limiter chia sẻ hiện có; live dùng limiter riêng theo instance (giới hạn này vẫn cần nghiệm thu khi chạy nhiều instance).

## M2 — trọng tài

Luồng trên dev: mở tab **Trọng tài** → đăng nhập → đổi mật khẩu tạm nếu có → danh sách trận → bắt đầu/nhập điểm → lưu và kết thúc thi đấu → kiểm tra → xác nhận kết quả. Bốn tab công khai vẫn mở khi chưa đăng nhập.

- Danh sách lọc trận chưa chốt/đã chốt, tìm số trận hoặc tên VĐV, phân trang và hiển thị giờ theo múi giờ sự kiện. UMPIRE chỉ thấy trận được phân trực tiếp hoặc theo bàn; vai trò điều hành có phạm vi tất cả theo quyền hiện hành.
- GAME có nút bắt đầu, nhập/sửa điểm từng ván và lưu tạm với `expectedVersion`. Bản đang sửa không bị polling ghi đè; khi phiên bản máy chủ đổi, app giữ bản sửa và yêu cầu đối chiếu/tải lại có xác nhận. Bản sửa GAME chỉ nằm trong bộ nhớ, chưa lưu bền qua đóng app hoặc đăng xuất; màn rời có cảnh báo.
- POINT có hai nút điểm lớn theo đúng bên 1/2, hoàn tác và sửa ván hiện tại. Thao tác được lưu trên máy trước khi gửi; điểm trên màn có trạng thái đang chờ, đang gửi, chưa cập nhật hoặc đang giữ để đối soát.
- **Kết thúc trận** ghi nhận ngừng thi đấu; **Xác nhận kết quả** là bước riêng, có phần kiểm tra hai bên, tỷ số các ván và bên thắng. Kết quả thường phải đủ ván thắng. Bỏ cuộc sau khi đã đấu cần điểm đã chơi và chọn bên thắng; server kiểm lại quyền và luật. Trận OFFICIAL chỉ xem; trận đồng đội cần nhập từng trận con trên màn điều hành hiện có.
- Chưa cho chốt khi còn điểm chờ gửi, đang gửi, xung đột hoặc phiên chưa xác minh. Hủy kết thúc có xác nhận riêng; điểm bị giữ do `MATCH_FINISHED` được đối soát trước khi tiếp tục gửi. Lỗi phản hồi không rõ sau một thao tác ghi yêu cầu đọc lại máy chủ trước khi thử tiếp.

### Phiên đăng nhập và cổng nhân sự

App gọi cổng allowlist `/api/mobile/staff/v1/[...parts]` trên website; cổng chỉ chuyển tới `/api/v1/mobile` của backend. Cổng đọc M1 không mở thêm quyền ghi. Mọi route nhân sự dùng `no-store`, không gửi cookie trình duyệt hoặc khóa SSR; bearer là giá trị session đã có chữ ký, được kiểm bằng các guard phiên/RBAC hiện hành. Token thô trong DB không được chấp nhận. API tái đọc trạng thái tài khoản, vai trò, idle/absolute expiry và phân công; thao tác ghi kiểm lại phân công trong transaction.

| Method | Route sau `/api/mobile/staff/v1` | Chức năng |
|---|---|---|
| POST | `/auth/sign-in` | Email/mật khẩu được cấp, chưa có bearer |
| GET | `/auth/me` | Kiểm lại phiên và quyền hiện tại |
| POST | `/auth/change-password`, `/auth/sign-out` | Đổi mật khẩu cấp token mới/thu hồi phiên; dùng được khi mật khẩu tạm còn chờ |
| GET | `/umpire/matches` | `page`, `pageSize`, `q`, `status`, `eventId`; phạm vi do API quyết định |
| GET | `/umpire/matches/:id`, thêm `/live` | Chi tiết và snapshot điểm/mode/sequence |
| POST | `/umpire/matches/:id/start`, thêm `/save-progress` hoặc `/confirm` | Bắt đầu, lưu điểm các ván, chốt kết quả; dùng version hiện hành |
| POST | `/umpire/matches/:id/points` | Batch POINT/SET/UNDO có `clientKey` và `expectedSeq` |
| POST/DELETE | `/umpire/matches/:id/finish` | Kết thúc/hủy kết thúc thi đấu |

Native lưu duy nhất token trong Expo SecureStore, tách theo origin; web preview chỉ giữ token trong bộ nhớ trang. Không lưu mật khẩu. Khởi động hoặc trở lại foreground phải xác minh `/auth/me` trước khi mở thao tác; lỗi mạng giữ token để thử lại nhưng không tự coi phiên hợp lệ. Mật khẩu tạm chặn nhập trận cho đến khi đổi thành công. Đăng xuất chặn công việc local ngay; nếu mất mạng, app báo chưa xác nhận được thu hồi phiên trên server.

### Hàng đợi POINT khi mất mạng

AsyncStorage giữ thao tác theo **origin + tài khoản + trận**, cùng snapshot server cuối. Mỗi thao tác có khóa idempotency; gửi tuần tự theo batch và đối chiếu `recentKeys` trước khi gửi lại nếu mất phản hồi. Không cộng lại điểm đã nhận, không đổi sequence để ép gửi một hàng đợi xung đột. Retry lùi nhịp và tôn trọng `Retry-After`.

Rời màn, xuống nền, hết phiên và đăng xuất dừng request/poll. Mở lại đúng tài khoản/trận đối soát hàng đợi; tài khoản khác không nhìn hoặc gửi thao tác của người trước. Khi xung đột, mất phân công, tỷ số không hợp lệ hoặc trận bị kết thúc, app giữ thao tác để kiểm tra; nút bỏ thao tác yêu cầu xác nhận và chỉ bỏ dữ liệu local chưa đối soát. Lỗi lưu thiết bị chặn cả nhập và gửi, tránh chỉ hiện điểm trong RAM.

Offline POINT được dùng sau khi đã xác minh phiên và có snapshot của trận; app không hỗ trợ đăng nhập hoặc xác minh phiên lần đầu khi mất mạng. Chức năng này không cung cấp toàn bộ dữ liệu người xem offline và không thay nghiệm thu lưu trữ native trên thiết bị thật.

## Chạy thử

Từ thư mục gốc worktree đang chứa source app:

```powershell
pnpm install --frozen-lockfile
pnpm exec turbo run build --filter='./packages/*'
if (!(Test-Path apps/mobile/.env.local)) { Copy-Item apps/mobile/.env.example apps/mobile/.env.local }
```

Sửa `EXPO_PUBLIC_SITE_URL` thành origin website có cổng mobile, ví dụ `http://192.168.0.152:3101` khi chạy local. Điện thoại dùng địa chỉ LAN của máy dev; `localhost` trên điện thoại trỏ về chính điện thoại. Chỉ dùng origin HTTPS cho bản phát hành.

```powershell
pnpm --filter @kamito/mobile start
pnpm --filter @kamito/mobile web
```

`start` mở Metro ở cổng 8082. API, PostgreSQL, Redis và website phải chạy với cấu hình cùng môi trường. Cổng đọc và cổng nhân sự mobile cần chạy cùng website trước khi cho app kết nối. Trọng tài dùng tài khoản nhân sự được cấp, quyền UMPIRE và phân công trận/bàn đã có; không dùng tài khoản người xem để đăng nhập tab này. Môi trường kiểm tự động M2 dùng DB/Redis test riêng, không trỏ browser ghi điểm vào dữ liệu demo hoặc giải thật.

```powershell
pnpm --filter @kamito/mobile lint
pnpm --filter @kamito/mobile typecheck
pnpm --filter @kamito/mobile test
pnpm --filter @kamito/mobile build
node apps/mobile/tests/smoke.mjs
node apps/mobile/tests/umpire-smoke.mjs
```

Smoke M1 cần bản preview ở `http://localhost:8082`, website ở `http://localhost:3101` và dữ liệu giải đã công bố; đổi bằng `MOBILE_PREVIEW_URL`/`MOBILE_SITE_URL`. Smoke này chỉ đọc dữ liệu đang có; ca live POINT giả lập response để kiểm poll. Smoke trọng tài chặn private API bằng fixture Playwright, kiểm trạng thái và lỗi mạng qua giao diện; receipt ghi rõ **simulated**, không ghi DB. Kiểm UI với API/DB thật có báo cáo riêng.

Build xuất bundle JS/Hermes Web/iOS/Android. Đây chưa phải APK/IPA đã ký. Chưa cấu hình tài khoản store, bundle/package identifier chính thức, EAS project hoặc gửi xét duyệt.

### Kiểm browser với backend thật

`pnpm test:mobile-browser` ở root tự mở Expo web preview rồi chạy probe Vitest riêng. Probe mở Next gateway/Nest, tạo tài khoản và trận test, thao tác GAME/POINT qua UI rồi kiểm kết quả trong PostgreSQL. Không cần khởi động preview/API/website thủ công cho lệnh này.

Chuẩn bị PostgreSQL/Redis test riêng và nạp cấu hình test vào môi trường tiến trình trước các lệnh chuẩn bị. DB phải ở loopback, tên kết thúc `_test`; `MIGRATE_CONFIRM_TARGET` phải khớp chính xác `host:port/database`. Bắt buộc `APP_ENV=test`, `QUEUE_PREFIX=kamito-tt:test`, Redis loopback và đủ cấu hình API theo [biến môi trường](./deployment-env-reference.md). Dùng secret test riêng theo từng mục đích, không dùng dữ liệu giải hoặc secret production. Giữ cấu hình riêng ở file local bị Git bỏ qua; không sửa `.env` dùng chung hoặc in toàn bộ env ra log.

Với các biến test đã có trong shell:

```powershell
pnpm db:print-target
pnpm --filter @kamito/db exec prisma migrate deploy
pnpm exec turbo run build --filter='./packages/*'
pnpm --filter @kamito/db seed:config
pnpm --filter @kamito/client exec playwright install chromium
pnpm test:mobile-browser
```

Xác nhận target in ra trước khi migrate/seed. Runner không tự migrate hoặc seed. Nếu dùng file cấu hình test riêng, lệnh chạy tương đương là `node --env-file=.env.mobile-browser.local scripts/mobile-browser.mjs`; các bước chuẩn bị cũng cần cùng cấu hình test.

Mặc định runner sở hữu preview `localhost:8082`, site `localhost:3101`, API `127.0.0.1:35431`. Có thể đổi bằng `MOBILE_PREVIEW_URL`, `MOBILE_SITE_URL`, `MOBILE_API_PORT`, nhưng cả ba phải là cổng loopback riêng và đang trống. Runner từ chối target/cổng sai trước khi mở tiến trình; chờ có giới hạn và dừng đúng cây tiến trình của lượt chạy khi hoàn tất, lỗi hoặc bị ngắt. Metro nhận env OS tối thiểu và origin HTTP dev do runner đặt; không nhận cấu hình DB/server hoặc đọc dotenv của app.

Receipt/log runner nằm ở `test-results/mobile-browser-<uuid>/`; GAME/POINT receipt và ảnh của probe ở `test-results/mobile-m2-real-<uuid>/`. Cả hai được Git bỏ qua. Dữ liệu fixture và Redis namespace của probe được dọn sau chạy; giữ DB/Redis test để dùng tiếp. Chromium cùng backend thật kiểm được transport/DB/offline trình duyệt, chưa xác minh SecureStore, đóng/mở app hoặc mạng native.

### CI của app

Root lint/typecheck/test/build đã nhận workspace mobile. Job `build-test` chạy mobile unit cùng các package khác và export Web/iOS/Android với origin HTTPS mẫu `https://mobile-ci.example.test`, không phải địa chỉ phát hành. `scripts/check-mobile-export.mjs` yêu cầu origin đó có trong web JS và quét mọi file export theo giá trị cấu hình server đang có trong env; lỗi chỉ ghi tên biến/path, không in giá trị. Đây là kiểm rò giá trị theo cấu hình của lượt chạy, không thay quét bí mật toàn lịch sử.

Job `mobile-browser` riêng dùng Linux/Node 24.15, PostgreSQL/Redis riêng job, migrate/seed rồi gọi runner ở trên; receipt/log/ảnh được lưu qua artifact kể cả khi lỗi. Smoke fixture mô phỏng, browser/backend thật và nghiệm thu native có phạm vi riêng. Workflow chạy khi có PR hoặc push `main`; push feature đơn thuần không tạo CI.

Source CI `63291803` đã push; bản sửa môi trường và route audit được commit/push thành `aefe9523`. [Lượt đầu `48808890114`](https://github.com/nhonhoatran/wtt/actions/runs/48808890114) thất bại ở `mobile-browser` và `build-test`: runner thiếu biến timeout/cache nên API sự kiện công khai trả 503; permission audit chưa nhận diện đúng route đăng nhập mobile là public. Bản sửa bổ sung giá trị mặc định test nhưng giữ override, chỉ cho phép chính xác route sign-in đó trong audit. Kiểm contract **2/2**, API quyền/đăng nhập/trọng tài **30/30**, browser/backend thật **1/1 (16 bước)** đạt; review không có phát hiện chặn.

[Lượt CI `48919519835`](https://github.com/nhonhoatran/wtt/actions/runs/48919519835) trên `aefe9523` đạt `mobile-browser`, Docker, secret-scan, client E2E và admin mobile. `build-test` thất bại ở `pnpm audit --audit-level high` do advisory GHSA-2756-j7rr-9464 trong `unzipper` phiên bản ≤0.12.4 do ExcelJS dùng. Cập nhật override và lockfile lên 0.12.5; kiểm audit local không còn high/critical, ExcelJS worker test **4/4**, review độc lập đạt. Diff chỉ gồm `pnpm-workspace.yaml` và `pnpm-lock.yaml`, hiện chưa commit/push nên CI chạy lại còn chờ; admin desktop vẫn chạy ở lần kiểm gần nhất. Giữ gate CI mở và đối chiếu SHA mới; CI web hoặc kết quả local không thay thế được. Nghiệm thu native, HTTPS/staging, bản cài ký và M3/M4 vẫn mở.

## Phiên bản và giới hạn

Expo `58.1.2`, React Native `0.88.2`, React/React DOM `19.3.0` theo ma trận Expo; web/admin tiếp tục dùng React `19.3.1`. App không nhập UI React của web; package competition-engine dùng lại luật tính điểm hiện có. `expo-font` khai trực tiếp để autolink font icon trong bản native. Kiểm `expo install --check`, peer dependency và Expo Doctor đã đạt (20/20). Các package mới được ghim phiên bản trong lockfile.

Expo/Expo Router, React Native, React Native Web, safe-area, screens, AsyncStorage và vector-icons sử dụng giấy phép MIT; React cũng MIT. Nguồn chính thức: [monorepo Expo](https://docs.expo.dev/guides/monorepos/), [cài Expo Router](https://docs.expo.dev/router/installation/). SDK 58 đang được bảo trì, có bản vá tháng 12/2026. Các package mới được ghim bản chính xác trong lockfile.

## Kiểm chứng dev và phần còn mở

Snapshot ngày 11/12/2026: unit mobile **86/86**, cổng mobile **130/130**, API liên quan **98/98** (33 mobile/privacy + 65 hồi quy web), toàn client **629/629 trong 91 file**; lint/typecheck mobile/API, lint và production build client đạt. Kiểm Chromium có fixture trọng tài **16/16** tại 390×844 và 820×1180, gồm GAME/POINT, giữ draft khi đổi mode, mất phản hồi, reload offline, đổi tài khoản, blur, xung đột, đổi phân công và held/unfinish. Các số này có phạm vi riêng, không cộng số lần chạy lặp vào số ca duy nhất.

Browser với API/DB/Redis thật đạt **1/1 integration, 16 bước UI** (GAME 8 + POINT 8), 0 page error, 25,41 giây. Probe mở public giải/chi tiết/lịch khi chưa đăng nhập với 0 request staff; kiểm đổi mật khẩu, GAME start/lưu/finish/unfinish/review/confirm, POINT/UNDO/sửa điểm và tắt/bật mạng browser để đồng bộ thao tác thật. Sau UI đọc DB xác nhận OFFICIAL, bên thắng, số ván, trọng tài và khóa POINT duy nhất; dữ liệu fixture và Redis namespace được dọn sạch. Chi tiết/lệnh chạy tại [báo cáo API + browser thật](../plans/261211-1040-vttf-mobile-app/reports/tester-api-m2-dev.md#browser-qua-backend-thật-chạy-lại-được).

M1 trước đó có receipt **12/12** preview; probe thật M2 mới hồi quy public giải/chi tiết/lịch, chưa chạy lại đủ 12 bước M1 cũ. Export Web/iOS/Android, API build và `expo install --check` đạt local; việc export là bundle JS/Hermes, chưa phải APK/IPA ký. Audit 0 high/critical, còn 4 moderate và 1 low; kiểm ký tự ẩn đạt. Review độc lập **9,5/10**, không còn lỗi critical/important trong phạm vi dev.

Lượt bổ sung CI/runner local đạt **74 root script test**, một ca POSIX được bỏ qua có chủ ý trên Windows; contract 2/2 nằm trong số đó. Runner được track đạt **1/1 backend thật, 16 bước**, export ba nền và checker **79 file** đạt; DB trở về baseline, cổng được giải phóng, `.env` dùng chung không đổi. Sau lỗi CI đầu, contract **2/2**, API quyền/đăng nhập/trọng tài **30/30** và browser/backend thật **1/1 (16 bước)** đạt trên bản sửa local. Bản sửa audit hiện dùng `unzipper` 0.12.5; audit không còn high/critical, ExcelJS worker test **4/4**, review đạt. Các thay đổi dependency chưa commit, nên remote rerun chưa có. [Tester CI local](../plans/261211-1040-vttf-mobile-app/reports/tester-261211-mobile-ci.md), [review CI](../plans/261211-1040-vttf-mobile-app/reports/code-reviewer-261211-mobile-ci.md), [follow-up](../plans/261211-1040-vttf-mobile-app/reports/debugger-261211-mobile-ci-follow-up.md).

- Chưa cài/nghiệm thu Android/iPhone/iPad thật: SecureStore, restart/kill app, safe area, screen reader, phông lớn, bàn phím, deep link, pin/hiệu năng và mạng thực tế còn mở.
- Chưa có identifier chính thức, EAS project, tài khoản/chứng chỉ, APK/IPA ký, TestFlight/internal track hoặc publish store.
- Cổng HTTPS dev/staging, vận hành nhiều instance và nghiệm thu staging/production còn mở.
- M3 tài khoản VĐV/hội viên/QR, push notification, đăng ký/thu phí trong app chưa triển khai. M2 chỉ xác thực nhân sự được cấp.

Tham chiếu: [M1](../plans/261211-1040-vttf-mobile-app/reports/implementation-and-validation.md), [API M2](../plans/261211-1040-vttf-mobile-app/reports/tester-api-m2-dev.md), [queue/gateway/fixture UI](../plans/261211-1040-vttf-mobile-app/reports/tester-debugger-m2-dev.md), [GAME/result](../plans/261211-1040-vttf-mobile-app/reports/ui-implementation-game-result-m2.md), [review cuối](../plans/261211-1040-vttf-mobile-app/reports/code-reviewer-m2-dev.md).
