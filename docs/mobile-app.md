# App VTTF — người xem và trọng tài trên dev

> Cập nhật 12/12/2026. Nguồn nghiệp vụ: `sep-thuan.txt`, các quyết định VTTF và API công khai hiện có. Mã nguồn tại `apps/mobile`; kế hoạch [app VTTF](../plans/261211-1040-vttf-mobile-app/plan.md).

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

Root lint/typecheck/test/build đã nhận workspace mobile. Job `build-test` chạy toàn bộ workspace unit và export Web/iOS/Android với origin HTTPS mẫu `https://mobile-ci.example.test`, không phải địa chỉ phát hành. `scripts/check-mobile-export.mjs` yêu cầu origin đó có trong web JS và quét mọi file export theo giá trị cấu hình server đang có trong env; lỗi chỉ ghi tên biến/path, không in giá trị. Đây là kiểm rò giá trị theo cấu hình của lượt chạy, không thay quét bí mật toàn lịch sử.

Job `mobile-browser` riêng dùng Linux/Node 24.15, PostgreSQL/Redis riêng job, migrate/seed rồi gọi runner ở trên; receipt/log/ảnh được lưu qua artifact kể cả khi lỗi. Smoke fixture mô phỏng, browser/backend thật và nghiệm thu native có phạm vi riêng. Workflow chạy khi có PR hoặc push `main`; push feature đơn thuần không tạo CI.

**Cập nhật push 08:27:11 UTC ngày 12/12:** năm commit đã được đẩy tới nhánh mobile trong [PR nháp #1](https://github.com/nhonhoatran/wtt/pull/1), HEAD **`198df2ef6b49873abf53c4e15032f8ef3e5997db`**; cây mã sạch và `ls-remote` khớp sau push, quét secret không có finding. Bản sửa đã có full root local **4457 đạt/3 skip**, CI trên source mới **chưa có kết luận**; chưa merge hoặc deploy.

Snapshot remote **lịch sử 06:29 UTC**: main `aef8bb69` có [CI `48509719239`](https://github.com/nhonhoatran/wtt/actions/runs/48509719239) **6/6**; mobile `3bfffdf1` có [CI `48922324643`](https://github.com/nhonhoatran/wtt/actions/runs/48922324643) **6/7**. Lượt 6/7 đó không phải kết quả CI của candidate `198df2ef`.

Source CI `63291803` đã push; bản sửa môi trường và route audit được commit/push thành `aefe9523`. [Lượt đầu `48808890114`](https://github.com/nhonhoatran/wtt/actions/runs/48808890114) thất bại ở `mobile-browser` và `build-test`: runner thiếu biến timeout/cache nên API sự kiện công khai trả 503; permission audit chưa nhận diện đúng route đăng nhập mobile là public. Bản sửa bổ sung giá trị mặc định test nhưng giữ override, chỉ cho phép chính xác route sign-in đó trong audit. Kiểm contract **2/2**, API quyền/đăng nhập/trọng tài **30/30**, browser/backend thật **1/1 (16 bước)** đạt; review không có phát hiện chặn.

Bản vá override `exceljs>unzipper` lên 0.12.5 đã **commit và push trong `3bfffdf1`**; audit local không còn high/critical, ExcelJS worker test **4/4** và review độc lập đạt. [CI `48919519835`](https://github.com/nhonhoatran/wtt/actions/runs/48919519835) trước đó bị hủy khi nhánh có lượt mới, không còn là lượt CI hiện hành.

[CI `48922324643`](https://github.com/nhonhoatran/wtt/actions/runs/48922324643) trên đúng `3bfffdf1` đã kết thúc **6/7 job đạt**: mobile-browser, Docker, secret-scan, client E2E và admin full-flow cả desktop/mobile. `build-test` qua audit nhưng dừng ở hai test thời gian engine: một draw 26 bảng × 3 suất + 25 suất tốt nhất mất **1159,5 ms** so với ngân sách **1000 ms**; sweep BYE gồm **143 hình dạng × 40 seed** dùng chung một timeout **5000 ms**. Source engine không đổi so với main; cạnh tranh CPU giữa Turbo package và Vitest file là chẩn đoán hiện hành, chưa đo được đóng góp riêng từng lớp trên GitHub runner.

Bản sửa local theo [kế hoạch placement](../plans/261211-1040-vttf-mobile-app/phase-m2-ci-placement-stability.md) cho `pnpm test` chạy engine trước, các package còn lại sau, cuối cùng giữ Node script tests. Riêng engine đặt `fileParallelism: false`; sweep chuyển thành 143 test theo hình dạng, mỗi test vẫn đủ 40 seed, cùng **5720 draw** và điều kiện forced-BYE cũ. Giữ toàn bộ suite, fail-fast, budget từng draw **200/1000 ms**, timeout mặc định và source thuật toán. Số test báo cáo tăng do tách case, không tăng phạm vi thuật toán. [Review độc lập 9,5/10](../plans/261211-1040-vttf-mobile-app/reports/code-reviewer-261212-placement-ci.md) không có Critical/Important.

Lượt engine riêng sau sửa đã đạt **632/632 test trong 49 file**, không skip/retry: Vitest **25,13 giây**, cả lượt Turbo **30,641 giây**; [log engine-first](../test-results/placement-ci-261212/engine-first.log). Baseline trước sửa trên Windows mất **23,89 giây** khi tuần tự file so với **11,52 giây** mặc định; đây là đánh đổi lịch chạy, không phải phép so trực tiếp thời gian toàn root.

Lượt root đầu kết thúc **exit 1**: API **1877 đạt / 3 lỗi / 2 skip vốn có**, gồm một readiness trong `health.e2e-spec.ts` và hai trong `job-health.e2e-spec.ts`; Node script tests cuối chuỗi chưa chạy. RustFS local trả HTTP health tốt nhưng chưa có bucket, `HeadBucket` có xác thực trả 404 nên readiness báo storage `down`/503 đúng hợp đồng. Đã tạo đúng bucket test riêng, xác nhận `HeadBucket` 200 và chạy lại hai file gốc đạt **9/9, 0 fail/skip/retry**, không sửa code API hoặc assertion. [Chẩn đoán storage](../plans/261211-1040-vttf-mobile-app/reports/debugger-261212-job-health-readiness.md), [review tiếp tục 9,5/10](../plans/261211-1040-vttf-mobile-app/reports/code-reviewer-261212-cook-resume.md).

Hai lỗi fixture khác được sửa sau đó với regression riêng. `CCCD_LEAK_PATTERN` từng nhận đuôi 12 số của UUID là CCCD; sửa chỉ loại UUID hoàn chỉnh có delimiter, giữ hai boundary lowercase-hex ngoài và không thêm cờ regex. **43/43** ca shared đạt sau RED **11 lỗi / 32 đạt**, cùng test; CCCD độc lập, malformed UUID và CCCD cạnh UUID vẫn được bắt. Không đổi crypto, API, serializer hoặc assertion privacy của consumer. [Review source](../plans/261211-1040-vttf-mobile-app/reports/code-reviewer-261212-final-source.md).

Fixture retention worker từng lấy Player bất kỳ từ DB dùng chung rồi giữ FK sang Player của suite expiry. Giờ helper lấy `playerAId` từ registration owned, giữ cleanup/parallelism và mọi assertion nghiệp vụ; regression missing-owner **4 đạt / 1 lỗi** trên baseline rồi hai file đạt **12/12**, gồm kiểm claim đã lưu trỏ đúng owned Player. Source retention sản phẩm và FK không đổi. [Review fixture](../plans/261211-1040-vttf-mobile-app/reports/code-reviewer-261212-worker-fixture-final.md).

**Full root local cuối đã đạt:** nguyên lệnh `pnpm test` kết thúc **exit 0**, **06:41:53.694–07:07:56.274 UTC ngày 12/12** (26 phút 02,580 giây), Windows/Node **26.13.1**. Target `127.0.0.1:35433/kamito_tt_mobile_ci_final_verified_test`, Redis logical DB **4** trống trước readiness, prefix literal `kamito-tt:test`; migration/seed, `HeadBucket` và readiness đạt. Bảy hash source và ba file môi trường giữ nguyên suốt lượt; kiểm độc lập sau đó vẫn khớp. [Receipt root](../test-results/placement-ci-261212-final-verified/root-test.json), [tester cuối](../plans/261211-1040-vttf-mobile-app/reports/tester-261212-ci-final-validation.md).

| Suite trong cùng lượt cuối | Kết quả |
|---|---|
| competition-engine | **632/632**, 49 file, Vitest **24,14 giây** |
| shared / client / mobile | **483/483** / **629/629** / **86/86** |
| ranking-engine / ui-tokens | **89/89** / **40/40** |
| worker | **165/165**, 26 file, gồm retention **5/5** và expiry **7/7**, không lỗi teardown |
| admin unit | **379/379**, không skip |
| API | **1880 đạt / 2 skip / 0 lỗi**, 306 file đạt/1 file skip |
| Node script tail | **74 đạt / 1 skip / 0 lỗi**, đã thực sự chạy tới cuối |

Hai API skip là phép đo timing vốn opt-in bằng `API_TIMING=1`; một Node skip là POSIX process-group trên Windows. Không thêm skip/retry hoặc nới budget/timeout. Root lint **10/10 task**, full typecheck **15/15**, build **10/10** (gồm export Web/iOS/Android), audit high, kiểm ký tự ẩn và đồ thị suite đều đạt; audit còn **4 moderate/1 low**, không high/critical. Đồ thị xác nhận đủ 11 task test, engine chạy đúng một lần, cùng 143 shape/5720 draw. [Review cuối **9,5/10**, không Critical/Important](../plans/261211-1040-vttf-mobile-app/reports/code-reviewer-261212-ci-local-complete.md).

Targeted lint cũ exit 0 nhưng bỏ qua cả năm file do sai base path, nên không được tính là đạt. Tester kiểm lại đúng config/cwd cho đủ năm file: bốn file sạch, `cccd-format.ts:10:39` có một `no-useless-escape` tại normalizer **không đổi so với baseline `3bfffdf1`**; lint baseline sinh đúng lỗi đó, không có lỗi mới từ delta. Root lint đạt nhưng engine/shared không có script lint riêng; không gọi targeted lint hoàn toàn xanh.

Sau root còn **1 Player, 1 PublicUser, 5 AuditLog và 4178 Redis key** trên target riêng; không tuyên bố toàn fixture/Redis đã sạch. Các lượt resume/isolated lỗi trước giữ làm lịch sử, không ghép với focused pass thành root pass. Hướng dẫn [kiểm thử root](./deployment-e2e-testing.md#lịch-chạy-unit-ở-root) ghi rõ literal namespace, Redis riêng trống và bucket có xác thực. Chưa chạy lại browser/native trong lượt kiểm receipt cuối.

Giữ gate CI mở đến khi **7/7 trên đúng SHA mới**. Local pass và CI nền web không thay kết quả đó; native, HTTPS/staging, bản cài ký và M3/M4 tiếp tục mở. [Chẩn đoán và baseline](../plans/261211-1040-vttf-mobile-app/reports/debugger-261212-placement-ci.md).

### M3a — thiết kế đã duyệt, chưa triển khai

[Phase M3a](../plans/261211-1040-vttf-mobile-app/phase-m3-athlete-account-and-membership.md) được [review 9,5/10](../plans/261211-1040-vttf-mobile-app/reports/code-reviewer-261212-m3-plan.md), chỉ đóng bước thiết kế **1/13** tiêu chí; chưa có source chức năng. Lát cắt dự kiến là tài khoản public đã xác minh → nhận hồ sơ có sẵn → xem hội viên/QR, với session public tách staff M2 và công tắc `publicAccounts.enabled` hiện có. Chỉ bắt đầu implementation trên nền M2 ổn định và worktree riêng sau khi đóng gói; nghiệm thu vẫn cần CI đúng SHA.

Tạo/xác minh/khôi phục tài khoản, email deep link, hồ sơ mới, đăng ký/biên lai và thông báo cần phase M3 sau; danh tính/chứng chỉ/bản cài ký thuộc M4. Duyệt kế hoạch không xác nhận native/SecureStore, quét QR ngân hàng hay HTTPS staging.

## Phiên bản và giới hạn

Expo `58.1.2`, React Native `0.88.2`, React/React DOM `19.3.0` theo ma trận Expo; web/admin tiếp tục dùng React `19.3.1`. App không nhập UI React của web; package competition-engine dùng lại luật tính điểm hiện có. `expo-font` khai trực tiếp để autolink font icon trong bản native. Kiểm `expo install --check`, peer dependency và Expo Doctor đã đạt (20/20). Các package mới được ghim phiên bản trong lockfile.

Expo/Expo Router, React Native, React Native Web, safe-area, screens, AsyncStorage và vector-icons sử dụng giấy phép MIT; React cũng MIT. Nguồn chính thức: [monorepo Expo](https://docs.expo.dev/guides/monorepos/), [cài Expo Router](https://docs.expo.dev/router/installation/). SDK 58 đang được bảo trì, có bản vá tháng 12/2026. Các package mới được ghim bản chính xác trong lockfile.

## Kiểm chứng dev và phần còn mở

Snapshot ngày 11/12/2026: unit mobile **86/86**, cổng mobile **130/130**, API liên quan **98/98** (33 mobile/privacy + 65 hồi quy web), toàn client **629/629 trong 91 file**; lint/typecheck mobile/API, lint và production build client đạt. Kiểm Chromium có fixture trọng tài **16/16** tại 390×844 và 820×1180, gồm GAME/POINT, giữ draft khi đổi mode, mất phản hồi, reload offline, đổi tài khoản, blur, xung đột, đổi phân công và held/unfinish. Các số này có phạm vi riêng, không cộng số lần chạy lặp vào số ca duy nhất.

Browser với API/DB/Redis thật đạt **1/1 integration, 16 bước UI** (GAME 8 + POINT 8), 0 page error, 25,41 giây. Probe mở public giải/chi tiết/lịch khi chưa đăng nhập với 0 request staff; kiểm đổi mật khẩu, GAME start/lưu/finish/unfinish/review/confirm, POINT/UNDO/sửa điểm và tắt/bật mạng browser để đồng bộ thao tác thật. Sau UI đọc DB xác nhận OFFICIAL, bên thắng, số ván, trọng tài và khóa POINT duy nhất; dữ liệu fixture và Redis namespace được dọn sạch. Chi tiết/lệnh chạy tại [báo cáo API + browser thật](../plans/261211-1040-vttf-mobile-app/reports/tester-api-m2-dev.md#browser-qua-backend-thật-chạy-lại-được).

M1 trước đó có receipt **12/12** preview; probe thật M2 mới hồi quy public giải/chi tiết/lịch, chưa chạy lại đủ 12 bước M1 cũ. Export Web/iOS/Android, API build và `expo install --check` đạt local; việc export là bundle JS/Hermes, chưa phải APK/IPA ký. Audit 0 high/critical, còn 4 moderate và 1 low; kiểm ký tự ẩn đạt. Review độc lập **9,5/10**, không còn lỗi critical/important trong phạm vi dev.

Lượt bổ sung CI/runner local trước sửa placement đạt **74 root script test**, một ca POSIX được bỏ qua có chủ ý trên Windows; contract 2/2 nằm trong số đó. Runner được track đạt **1/1 backend thật, 16 bước**, export ba nền và checker **79 file** đạt; DB trở về baseline, cổng được giải phóng, `.env` dùng chung không đổi. Sau lỗi CI đầu, contract **2/2**, API quyền/đăng nhập/trọng tài **30/30** và browser/backend thật **1/1 (16 bước)** đạt trên bản sửa local. Dependency 0.12.5 đã push trong `3bfffdf1`; kết quả CI hiện hành và gate placement ghi ở trên. [Tester CI local](../plans/261211-1040-vttf-mobile-app/reports/tester-261211-mobile-ci.md), [review CI](../plans/261211-1040-vttf-mobile-app/reports/code-reviewer-261211-mobile-ci.md), [follow-up](../plans/261211-1040-vttf-mobile-app/reports/debugger-261211-mobile-ci-follow-up.md).

- Chưa cài/nghiệm thu Android/iPhone/iPad thật: SecureStore, restart/kill app, safe area, screen reader, phông lớn, bàn phím, deep link, pin/hiệu năng và mạng thực tế còn mở.
- Chưa có identifier chính thức, EAS project, tài khoản/chứng chỉ, APK/IPA ký, TestFlight/internal track hoặc publish store.
- Cổng HTTPS dev/staging, vận hành nhiều instance và nghiệm thu staging/production còn mở.
- M3 tài khoản VĐV/hội viên/QR, push notification, đăng ký/thu phí trong app chưa triển khai. M2 chỉ xác thực nhân sự được cấp.

Tham chiếu: [M1](../plans/261211-1040-vttf-mobile-app/reports/implementation-and-validation.md), [API M2](../plans/261211-1040-vttf-mobile-app/reports/tester-api-m2-dev.md), [queue/gateway/fixture UI](../plans/261211-1040-vttf-mobile-app/reports/tester-debugger-m2-dev.md), [GAME/result](../plans/261211-1040-vttf-mobile-app/reports/ui-implementation-game-result-m2.md), [review cuối](../plans/261211-1040-vttf-mobile-app/reports/code-reviewer-m2-dev.md).
