# Project Changelog — Kamito

> Cập nhật: 2026-11-29. Mục mới nhất ở trên. Trạng thái commit ghi theo lịch sử git tại ngày cập nhật. Dòng "chưa commit" trong các mục cũ là trạng thái tại thời điểm mục đó được viết.
> Lộ trình và trạng thái phase: [development-roadmap.md](./development-roadmap.md).

## 2026-11-29 — Liên kết VĐV và đăng ký trực tuyến: đã triển khai, chưa commit, chưa deploy

Plan: `plans/261129-1018-player-claim-and-online-registration/`. Người xem đã đăng nhập xin nhận hồ sơ VĐV có sẵn hoặc gửi hồ sơ VĐV mới, rồi đăng ký thi đấu trực tuyến trong cửa sổ đăng ký của giải. BTC duyệt mọi yêu cầu. Chi tiết: [online-registration](./online-registration.md).

### Thêm
- Schema: `PlayerClaim` (`kind` CLAIM_EXISTING | NEW_PROFILE, `proposed*`), `Registration`, cột `registrationOpensAt`/`registrationClosesAt` trên `Event`.
- API người xem: 8 route `/api/v1/public/account/*`. API admin: `/admin/player-claims/*`, `/admin/registrations/*`, `registrationWindow` trong `PATCH /admin/events/:id`.
- Hồ sơ VĐV mới: BTC duyệt bằng cách liên kết VĐV có sẵn hoặc tạo VĐV riêng tư (`noindex`) qua đường tạo của admin.
- Worker: thư quyết định (job chỉ có id) và job lặp `account-notice-redrive` mỗi 15 phút.
- Client: component tra cứu VĐV, hồ sơ mới, đăng ký, CTA giải. Admin: tab "Đăng ký trực tuyến" trong event hub, mục hồ sơ VĐV, thẻ trên dashboard.
- Setting: `publicAccount.lookup.userMaxRequests` (60), `publicAccount.write.userMaxRequests` (20).
- Tài liệu: `online-registration.md` (mới), cập nhật auth-and-rbac, public-site, draws-and-groups, system-architecture, deployment-guide, code-standards, cache-revalidation, development-roadmap.

### Breaking và lưu ý cấu hình
- Ba migration theo thứ tự: `20261129110000_add_player_claims_and_registrations`, `20261129110100_add_account_link_constraints`, `20261129120000_registration_entry_non_unique`. Không đổi dữ liệu có sẵn. Migration thứ ba chỉ bỏ unique `Registration.entryId`.
- `prisma migrate dev` có thể đề xuất `DROP INDEX` cho `PlayerClaim_player_approved_key` và `PlayerClaim_user_player_active_key`. Không áp migration sinh ra từ đề xuất đó.
- Không có env mới. Worker phải chạy để thư đi.
- Client đã gắn trang `/account/register/[eventSlug]`, các section tài khoản và CTA trang giải (noindex, đăng nhập qua `next`). CTA chỉ hiện theo cửa sổ đăng ký.

### Quyết định và giới hạn
- Hồ sơ mới cần ngày sinh đủ ngày/tháng/năm; tối đa 5 yêu cầu chờ mỗi người. Giới tính và ngày sinh bị xóa khi có quyết định. Tên và CLB đề xuất còn giữ.
- Giờ mở và đóng đăng ký nhập theo giờ treo tường của `Event.timezone`, đổi sang UTC khi lưu.
- Đăng ký của người khác trùng VĐV đang chờ vẫn được nhận, gắn cờ `DUPLICATE_PENDING` (ẩn với người xem).
- Gộp VĐV chỉ chuyển đăng ký `PENDING`. Thu hồi không gửi thư. Không có thanh toán.
- Hai người mới không liên quan không ghép đôi được trực tuyến. Lookup dùng `contains`, chấp nhận ở quy mô hiện tại. Audit `player.create` có ngày sinh như admin tạo tay. Xem [giới hạn đã biết](./online-registration.md#giới-hạn-đã-biết).

### Sửa sau code review
- M1: đăng ký trùng của người khác không bị 409 nữa, nhận và gắn cờ `DUPLICATE_PENDING`.
- I1: `Registration.entryId` không unique. Duyệt lại sau khi BTC rút entry không còn lỗi P2002.
- I2: `needsReview` của người xem chỉ tính cờ không liên quan VĐV đối tác. Không lộ tuổi hay giới tính của đối tác.
- I3: thêm job lặp gửi lại thông báo chưa gửi.
- M2, M3: duyệt đăng ký khóa claim APPROVED của người đăng ký (`FOR SHARE`), chặn đua với thu hồi.
- M4, M5, N3: sửa mã 401 khi mất phiên giữa chừng, đối tác của giải chưa công bố trả 404, lookup nhận input không phải object.

### Kiểm chứng
- W1 (spec phase 04–08) đạt.
- Gate 1 (root `pnpm test`): 13/13 task. API 882/882, chạy trước khi sửa sau review.
- Sau sửa, chạy đích: API 111/111, worker 93, client 286, shared 151.
- Gate cuối (P15): typecheck 14/14, lint 9/9. `pnpm test` (root) xanh: api 902/902 (148 file), client 286, worker 93, shared 151, competition-engine 230, ranking-engine 36, ui-tokens 10, admin 126, scripts 18 + 1 bỏ qua. Admin browser 47/47. Build client và admin đạt. Playwright `E2E_NEXT_MODE=start`: 148 đạt, 22 bỏ qua, 0 lỗi (online-registration 14/14, accessibility 8/8, public-account 10/10). Diff `apps/api/src/modules/auth` rỗng.
- Lỗi `ranking-date-context` của admin browser trước đó do `NODE_ENV=production` trong file env test; khi đặt lại `test` (hoặc unset) thì 47/47.

## 2026-11-28 — Tài khoản người xem (public-account MVP): đã triển khai, chưa commit, chưa deploy

Tài khoản email và mật khẩu cho khách truy cập site công khai: đăng ký, xác minh email bắt buộc, đăng nhập và đăng xuất, gửi lại xác minh, quên và đặt lại mật khẩu, `/account`. Kế hoạch: [public-account-mvp](../plans/261128-1036-public-account-mvp/plan.md). Trạng thái: đã có trong working tree, chưa commit, chưa áp migration ở môi trường nào.

### Thêm
- Better Auth 1.7.21 thứ hai cho người xem (`apps/api/src/modules/public-auth/`): secret `PUBLIC_AUTH_SECRET`, cookie `__Secure-kamito-public.session_token`, bảng `PublicUser`, `PublicSession`, `PublicAccount`, `PublicVerification` và outbox `PublicAuthMail`. Migration `20261128130000_add_public_auth` chỉ thêm bảng và enum.
- Chín route `/api/v1/public-auth/*` (sign-up, sign-in, sign-out, verify-email, resend-verification, forgot-password, reset-password, `me` GET và PATCH), đều qua `SsrInternalGuard`. Không mount Better Auth lên Express.
- Giới hạn tốc độ trong Redis dùng chung, bốn bucket, và năm setting `publicAuth.*` trong nhóm "Tài khoản người xem" của `/settings`.
- Worker `public-mail` (`apps/worker/src/public-mail-worker.ts`, `public-mail/`): gửi thư bằng nodemailer qua SMTP. Job chỉ mang `{ mailId }`.
- Client: sáu trang tài khoản, server actions và `getPublicSession()` (`apps/client/src/lib/public-auth/`), components (`components/auth/`), nút tài khoản ở header, checkbox quyền riêng tư, `noindex` và chặn trong `robots.txt` cho sáu trang, bucket `auth` ở proxy.
- Dev: Mailpit `axllent/mailpit:v1.34.0` trong `docker-compose.dev.yml` (SMTP 1025, giao diện 8025). CI job `build-test` có service Mailpit.

### Breaking và lưu ý cấu hình
- **Biến mới bắt buộc, phải có trước khi api và worker boot.** API: `PUBLIC_AUTH_SECRET`, khác bốn secret còn lại. Worker: `SMTP_HOST`, `SMTP_PORT`, `MAIL_FROM`, `PUBLIC_SITE_URL`. `SMTP_USER` và `SMTP_PASSWORD` phải đặt cùng lúc hoặc không đặt. Cập nhật `.env` local và biến Dokploy trước khi deploy. Chi tiết: [biến môi trường](./deployment-guide.md#biến-môi-trường-theo-service).
- Kiểm trùng secret của api nay đếm năm giá trị (trước đây bốn).
- Migration `20261128130000_add_public_auth` chỉ thêm 5 bảng và 1 enum; `20261128140000_public_auth_expiry_indexes` chỉ thêm index `expiresAt`. Không đụng bảng admin. Revert code thì bảng để lại không được dùng.
- Admin không đổi API, quyền, cookie hay bảng.
- Trước khi mở đăng ký ra công chúng: BTC công bố trang `chinh-sach-bao-mat` (vi và en), SMTP production có SPF, DKIM, DMARC. Xem [cổng tài khoản người xem](./deployment-guide.md#cổng-tài-khoản-người-xem).

### Quyết định và giới hạn
- Quyền riêng tư (Nghị định 13/2023): checkbox bắt buộc khi đăng ký, `privacyAcceptedAt` do server ghi.
- Chống liệt kê email: đăng ký, gửi lại và quên mật khẩu luôn trả 202 cùng một body.
- Redis tắt: đăng ký, gửi lại và quên mật khẩu trả 503. Đăng nhập, xác minh và đặt lại fail open.
- Chưa có: SMTP production, SPF/DKIM/DMARC, dọn tài khoản chưa xác minh, CAPTCHA, xóa tài khoản, liên kết VĐV, CI cho Playwright tài khoản người xem. Chi tiết: [giới hạn](./auth-and-rbac.md#giới-hạn-tài-khoản-người-xem).

### Sửa sau code review
- Lỗi tra cứu phiên trả 503 `SERVICE_UNAVAILABLE` thay vì 401, nên DB lỗi không còn hiện như đã đăng xuất.
- `public-auth-retention` (hằng giờ) xóa dòng hết hạn của `PublicAuthMail`, `PublicSession`, `PublicVerification`; thêm index `expiresAt`.
- IPv6 gom theo `/64` ở limiter API và client. Hàm dùng chung `@kamito/shared/rate-limit-key`.
- Thư không chứa tên hiển thị (lời chào chung). Lỗi SMTP chỉ mang mã đã lọc, không lộ người nhận vào BullMQ hay bull-board.
- Cookie relay luôn `HttpOnly`, `Secure`, `SameSite=Lax`, host-only.
- Ba server action thành `async` (sửa lỗi build). `use-auth-action` rethrow lỗi redirect, nên trạng thái lỗi không còn thoáng hiện khi chuyển trang.
- Trường form có `label htmlFor`, gợi ý và lỗi nằm trong `aria-describedby`.
- Giới hạn còn lại: [auth-and-rbac](./auth-and-rbac.md#giới-hạn-tài-khoản-người-xem). Báo cáo review: [code-review](../plans/261128-1036-public-account-mvp/reports/code-review-261128-public-account-w0-w1.md).

### Kiểm chứng
- Lượt chạy đầy đủ ([báo cáo tester](../plans/261128-1036-public-account-mvp/reports/tester-261128-public-account-full-run.md)): typecheck 18/18 và lint đạt (turbo, không cache); shared 134/134; worker 68/68; client unit 227/227; API 800/800 (135 file); `scripts` 18 đạt, 1 bỏ qua (win32, có chủ đích); build client đạt.
- Playwright với `E2E_NEXT_MODE=start`: 130 đạt, 22 bỏ qua theo thiết kế, 0 lỗi. CSP `CSP_MODE=enforce`: 6/6 đạt.
- Playwright mặc định (`next dev`): 5 ca desktop lỗi ở spec có sẵn (`accessibility` `/vi` và `/en`, `content-contact`, `content-home`, `content-pages`). Không tái hiện dưới `next start`. Không phải hồi quy: chạy lại cùng 4 spec ở dev mode đạt 11/11 trên HEAD và 11/11 trên bản có thay đổi; cả project desktop đạt 62/62. Là chập chờn của `next dev` đã ghi nhận trước đây, nguyên nhân chưa chứng minh. Cổng phát hành dùng `E2E_NEXT_MODE=start`. Báo cáo [debugger](../plans/261128-1036-public-account-mvp/reports/debugger-261128-dev-mode-e2e-failures.md).

## 2026-11-27 — Trả nợ ngày xếp hạng, mobile import, tracker, màu và search

[Plan hiện tại](../plans/261127-debt-closure/plan.md) đạt 7/9 workstream, đã đóng H/L5; E/F rộng và hai mục C11 còn mở. Các số bên dưới là kiểm có phạm vi, không phải nghiệm thu staging.

- API xếp hạng kiểm ngày quy tắc không hồi tố và điểm/kỳ chốt không ở tương lai, gồm bản nháp cũ khi publish. Admin dùng context ngày từ API theo `event.defaultTimezone`, refresh khi mở và mỗi phút, hiển thị date-only ổn định. Đã thêm hồi quy API/service và nhãn ngày admin; bỏ dòng nợ "chỉ admin chặn" khỏi quy ước hiện hành.
- E4: chỉ completed có `snapshotId` của đúng job mới thành công; lỗi worker/HTTP/network, 404 và thiếu result giữ hiện, có hỏi lại cùng job/lịch sử. Node 7/7, browser React 9/9, hai đối chứng HEAD rớt đúng hành vi cũ. [Báo cáo](../plans/reports/tester-261127-debt-closure-client.md).
- E2: popup chọn VĐV độc lập với cột bảng rộng, giới hạn viewport/480 px, tên đầy đủ xuống dòng, mục chạm mobile ≥44 px. Browser thật 320/390/1440 đạt 3/3, trước sửa mobile rớt geometry; đã kiểm pointer/bàn phím và mở ảnh. [Báo cáo](../plans/reports/tester-261127-import-colors-runner.md).
- G/L3: `Discipline.colorHex` nullable, API chuẩn hóa RGB, admin chọn/xóa màu; danh sách/chi tiết trận có metadata nội dung hiện tại, lịch có viền/chú giải và fallback trung tính, giữ cảnh báo. Migration 19 chỉ áp test DB đã xác nhận; API 5/5, DTO 6/6, helper 2/2, browser 2/2 đạt. [Hợp đồng](./scheduling.md#màu-theo-nội-dung).
- I: `/vi/search`, `/en/search` tìm giải và VĐV qua SSR/public serializers hiện có, không cache, rate limit cũ, noindex; header desktop/menu mobile có lối vào. Unit 8/8 và review đạt; production browser ghi riêng sau gate E. [Chi tiết](./public-site.md#tìm-kiếm), [review](../plans/reports/code-review-261127-debt-closure-search-runner.md).
- D: runner full-flow và helper chuyển vào `scripts/`, có command root, guard DB/port/lease, log/exit record, abort và cleanup sở hữu. Sau bổ sung metadata runtime/thời gian/mã thoát Windows: 14 đạt/1 POSIX-only skip; Linux container trước đó 14/14 là lượt riêng. T2 chưa tái hiện, không coi diagnostics hoặc hai lượt E2E sạch là sửa native crash. [Runbook](./deployment-guide.md#admin-full-flow-có-runner-trong-git), [điều tra T2](../plans/reports/debugger-261127-native-windows-t2.md).
- H/L5: preview/cancel/apply lịch tự động giữ ba trận xếp tay, kiểm phiên bản và áp dụng atomic; desktop/mobile mới đều đạt 8/8 bước và 60 kiểm cập nhật công khai, worker exit 0, cleanup sạch, `.env` không đổi. Desktop thêm 33 trận, mobile thêm 31. [Báo cáo E2E](../plans/reports/tester-261127-admin-full-flow-continuation.md).
- G1/G2/consent: người dùng duyệt G1 và cơ chế G2, BTC lưu bằng chứng consent ngoài ứng dụng. Seed rule mới dùng KEEP; hồ sơ mới mặc định ẩn ở schema/API/admin/import, giữ noindex. Migration20 chỉ ALTER DEFAULT, đã áp DB test; không backfill. API 61/61, worker 46/46, browser component 22/22, lint/typecheck API/worker/admin 6/6 và build 9/9 đạt. Mobile dùng default mới, desktop chạy trước đó. Còn bảng điểm chính thức và bằng chứng từng VĐV. [Quyết định](../plans/261127-debt-closure/btc-consent-decisions.md).
- Rà trước commit: sửa thêm modal ngày mở lại sau nửa đêm và lỗi tải/thử lại; đợi lần tải thành công của từng lần mở, giữ giá trị người dùng khi refresh nền lỗi. Tám ca browser route thật ở 390/1440 đạt sau các đối chứng đỏ. Toàn bộ API sau thay đổi default hồ sơ đạt 129 file/773 test trong 645,67 giây; các lượt full-stack phía trên có trước bản sửa hook cuối. [Review](../plans/reports/code-review-261127-admin-e2e-t2.md).
- C7: kiểm in 9/9, audit 8 PDF/40 trang và mở đủ mosaic/ảnh; sửa hai lỗi harness QA thay vì đổi sản phẩm. Sweep redesign 22 phase: 158 checked/2 open, cả hai thuộc C11 cuối. S1/S2/staging, bằng chứng consent thật, D1/D2 và T2 giữ mở.

## 2026-11-26 — Admin-full-flow sau redesign; dọn dòng nợ cũ

Chưa commit. Đổi helper test, tài liệu và một chỗ trong API (E1 bên dưới).

- Admin-full-flow tám bước trên `localhost:5433/kamito_tt_phase12_test`, bản dựng production, cổng 3371–3373: desktop đạt 8/8 một lượt (60 lần làm mới trang công khai, chậm nhất 1380 ms), mobile đạt 8/8 hai lượt (chậm nhất 796 ms). Đóng backlog L4 và ô E2E của A8, A9, A10, C11. [Báo cáo](../plans/reports/tester-261126-1620-admin-full-flow-after-redesign.md).
- Sửa helper `apps/client/tests/admin-full-flow` (mức thấp, chỉ ảnh hưởng test): `pickOption` chờ option tải xong rồi mới dò bằng bàn phím, và chờ dropdown trượt xong rồi mới bấm; `amendResult` chờ ô điểm đầu được focus rồi mới gõ; `fillWin` giới hạn thời gian mỗi lần gõ. Bốn lượt ngày 2026-11-25 rớt vì các lỗi đua thời điểm này.
- Sáu lượt rớt còn lại không do redesign: worker Vitest thoát `0xC0000409` (T2), server mất kết nối hai lần (chưa rõ nguyên nhân), và API trạng thái tác vụ xếp hạng trả `completed` kèm `result: null` (E1).
- Sửa E1 (mức trung bình): `GET /admin/ranking/jobs/:id` đọc job trước, trạng thái sau bằng hai lệnh Redis; tác vụ xong giữa hai lần đọc thì admin báo dựng xong nhưng không mở được bản nháp vừa tạo. Nay đọc trạng thái trước (`ranking-enqueue.service.ts:73-74`); trường hợp xấu nhất còn lại là "chưa xong nhưng đã có kết quả", admin tự hỏi lại. Test hồi quy `ranking-enqueue.service.test.ts` rớt trước khi sửa, đạt sau khi sửa; API typecheck, lint, build exit 0.
- Chạy lại trên bản có sửa E1 và helper cuối: desktop 8/8 (chậm nhất 851 ms), mobile 8/8 (chậm nhất 913 ms). Đóng E1 và E3. Ghi nợ mới E4: admin coi 404 từ API trạng thái tác vụ là xong mà không có `snapshotId` (`snapshot-jobs-tracker.tsx:50-59`), có sẵn từ trước.
- Ghi nợ mới E2: dropdown chọn VĐV ở bước xem trước nhập Excel rộng 667 px trên màn 390 px.
- Roadmap và `scheduling.md`: gạch các dòng nợ đã xong từ trước (phase 09/10 đã commit `723c30b`, `a5d0128`, `92fe3c9`; năm mục UI phase 07 đã sửa, có dẫn file và dòng).

## 2026-11-25 — C11: kiểm lại production và dọn chuỗi dịch còn sót

- Form liên hệ lấy thông báo validation/429 từ dictionary vi/en, tái dùng success/error hiện có. Nhãn trang tin, trang video và ảnh thay thế thẻ tin dùng khóa dictionary. Không đổi locale coercion, giới hạn đầu vào, honeypot hoặc xử lý API.
- Hai màu hex cũ ở form liên hệ/nút phát video được thay bằng token có sẵn; giữ ngưỡng kiểm chất lượng C11.
- Root `pnpm build` đạt 9/9 task (8 cache; client build mới). Lượt production API dist 3421 / Next start 3422, CSP enforce, DB test riêng: 119 đạt/15 bỏ qua theo điều kiện môi trường/viewport/0 lỗi/0 flaky trong 134 ca liệt kê; 229,031 giây. Sáu ca CSP enforce đã chạy, không cộng số này vào lượt Next dev 113/21 bên dưới.
- Axe production 72 lượt không có violation mọi mức; target-size được kiểm cả 72 lượt. Kiểm tiếp sau sửa: client unit 188/188, kiểm in 9/9, root typecheck 14/14 và lint 9/9 task đạt; mọi exit 0.
- Lighthouse r01: bốn route bắt buộc đạt (home/BXH Performance 98, giải/nhánh 100; Accessibility/SEO 100). Danh sách giải tham khảo 99/100/100; trang trận 100/100/92 thiếu `meta-description`, runner sáu route chưa đạt. Giữ nguyên ngưỡng và bằng chứng lỗi.
- Đã bổ sung description/OG/Twitter trang trận từ dictionary vi/en và dữ liệu công khai, TBD khi chưa biết người đấu; regression trước sửa 3 lỗi/12 đạt, sau sửa + parity 16/16 đạt. Client typecheck/lint/build exit 0. Focused hai spec trên build cuối 56/12 đạt, 0 lỗi/flaky; full 119/15 và unit 188 là trước sửa metadata.
- Lighthouse cuối bốn route bắt buộc đều 100/100/100; danh sách giải và trang trận tham khảo 99/100/100, cả sáu `runtimeError=null`. Log focused vẫn có assertion native Windows `UV_HANDLE_CLOSING` dù Playwright exit 0; giữ T2 mở, không gọi log sạch.
- A8 L1/L2 đạt trên Chromium/Firefox/WebKit và sáu bàn thật ở 1280 px; các lượt harness thất bại được giữ trong [báo cáo](../plans/reports/tester-261125-a8-browser-gates.md). Đã lưu 28 ảnh client; mới đối chiếu 7 ảnh chính với 10 frame Figma. Chưa chạy admin-full-flow sau redesign, chưa mở đủ ảnh/PDF. [Báo cáo C11](../plans/261125-0951-figma-ui-redesign-admin-client/reports/tester-261125-client-figma-regression.md); [nhật ký](./journals/261125-client-final-gates.md).

## 2026-11-25 — Redesign theo Figma, đợt 2: admin A2, A7–A9, bảng nháp đổi chỗ; site công khai C6–C10; C11 rà mobile và cổng kiểm

Plan: [261125-0951-figma-ui-redesign-admin-client](../plans/261125-0951-figma-ui-redesign-admin-client/plan.md). Commit: `4a23d31` (API và shared), `66cc931` (admin), `1ca5582` (client), `136b10b` (báo cáo, review, tài liệu). Báo cáo từng phase và hai vòng review (3 và 4) ở `plans/reports/*-261125-*`.

- **Admin**
  - A2 Tổng quan: số giải đang diễn ra, trận chờ hôm nay và quá giờ, VĐV đang hoạt động, bảng trận chờ có phân trang server, hoạt động gần đây (`GET /admin/dashboard/summary`, `GET /admin/dashboard/pending-matches`). Trang `/settings` có thêm trình sửa cho setting hai ngôn ngữ, menu và mạng xã hội.
  - A7 Bốc thăm: "Đổi chỗ" hai VĐV trong bảng nháp (`POST /admin/draws/:id/swap-group-members`, audit `draw.swapGroupMembers`, hoán cả trận vòng bảng đã sinh); cảnh báo cùng CLB gợi ý dùng nút này.
  - A8 Lịch thi đấu và A9 Nhập kết quả theo Figma; tên bàn dùng `displayName`, chỉ khi rỗng mới ghi "Bàn {mã}".
- **Site công khai**
  - C6 Trang giải: hero đầy đủ ở Tổng quan, hero gọn ở các tab còn lại; thẻ trận, nội dung thi đấu, lịch theo ngày.
  - C7 Nhánh đấu: ô trận có CLB, điểm từng ván, bàn · giờ, trạng thái, link "Chi tiết", dòng "Thắng → …"; tiêu đề vòng kèm ngày; cột "Vô địch"; chú thích; trên điện thoại chỉ hiện một vòng theo `?round=N` (nhiều nhánh con dùng `round<nhánh>`), kèm thẻ "Vòng sau". Bảng đấu dạng thẻ mỗi bảng.
  - C8 Trang trận: bảng điểm hai bên, thông tin bàn/ca/giờ, tóm tắt, "Đường đến trận này", cột bên (trận tiếp theo, trận cùng vòng/bảng); tab Trận dạng bảng từ 1024 px.
  - C9 Hồ sơ VĐV: hero tối, thắng–thua, bảng kết quả (từ 768 px), giải đã tham dự. Không hiện năm sinh (luật riêng tư).
  - C10 Bảng xếp hạng: mỗi dòng là một `<details>` có chi tiết điểm theo giải, nhãn "Sắp hết hạn", chọn bảng theo tab.
- **Setting mới** (sửa trên `/settings`, có mặc định, có audit): `dashboard.liveEventLimit` (5), `dashboard.recentActivityLimit` (6; 0 ẩn khối), `public.matchRelatedLimit` (4, 1–12), `ranking.pointsGuidePageSlug` (rỗng thì ẩn link "Cách tính điểm"). `event.defaultTimezone` được dùng thêm làm múi giờ "hôm nay" của site công khai. Cache tag: không thêm tag mới ở đợt này; `round`, `ranking` không vào khóa cache và không vào canonical.
- **C11 (client)**
  - Thẻ "Vòng sau: Bán kết · 15/03" cuối nhánh trên điện thoại (dữ liệu thật: tên vòng kế và ngày sớm nhất của vòng đó; ẩn ở vòng cuối).
  - Hero gọn không còn đặt huy hiệu hạng giải trong `<h1>` (tên truy cập của `<h1>` bị dính "Hệ thống giải KamitoTên giải").
  - Điểm trong dòng xếp hạng bọc `<strong>` lại (test seed API đọc `<strong>137</strong>`).
  - Test e2e: axe quét 18 route × vi/en × hai viewport; kiểm 390 px không tràn ngang cho 10 route; canonical bỏ `round`, `ranking`; ca nhánh chạy theo viewport (điện thoại mở `?round=3`).
- **Kiểm chứng** (DB test `kamito_tt_phase12_test`, Next dev + API chạy từ mã nguồn, cổng 3413/3414, workers 1, retries 0)
  - Playwright toàn bộ: **113 đạt, 21 bỏ qua theo viewport (desktop 54 đạt/13 bỏ qua; mobile 59 đạt/8 bỏ qua), 0 lỗi, 0 flaky**.
  - Axe: 72 lượt quét (18 route × vi/en × desktop/mobile), 0 vi phạm ở mọi mức.
  - Client: typecheck, lint sạch; unit 188/188; `test:print` 9/9. Root `pnpm typecheck` 14/14, `pnpm lint` 9/9.
  - Chưa chạy: build production, Lighthouse, `admin-full-flow` (cần bản dựng và cổng riêng 3371–3373).

## 2026-11-25 — Redesign theo Figma, đợt 1: admin A1–A6, A10–A11; site công khai C1–C5

Plan: [261125-0951-figma-ui-redesign-admin-client](../plans/261125-0951-figma-ui-redesign-admin-client/plan.md). Báo cáo từng phase và hai lượt review ở `plans/reports/*-261125-*`.

- **Admin**
  - Shell mới: sider tối có icon, header trắng với breadcrumb và thông tin người dùng. Tên trên sider đọc từ setting `site.name`.
  - Danh sách giải có tab vòng đời kèm số đếm từ server (`GET /admin/events/lifecycle-counts`), chip lọc đang áp dụng và cột số lượt đăng ký.
  - Trang giải có header với các thao tác, thanh "Tiến độ chuẩn bị" 5 bước (`GET /admin/events/:id/progress`), tab đổi tên và pill nội dung.
  - Tab Nội dung thi đấu theo dạng bảng có số đăng ký và số hạt giống.
  - Tab Danh sách đăng ký: nhập Excel 3 bước ngay trong tab, `?import=` giữ lượt nhập khi tải lại trang, gợi ý cách sửa cho từng dòng lỗi. Tìm kiếm thêm theo mã VĐV và CLB.
  - Quy tắc điểm: báo lỗi ngay tại ô, mỗi ô đã sửa hiện "trước: n", thanh thay đổi chưa lưu dính đáy, card thời hạn theo từng BXH.
  - Bảng xếp hạng mới ở `/rankings`: KPI, so sánh với kỳ trước (`GET /admin/ranking-snapshots/:id/summary`), lọc "có thay đổi", chốt kỳ có xác nhận và step-up.
  - "Kỳ trước" thống nhất là bản đã chốt mới nhất khác bản đang xem. Với bản đã chốt, chỉ tính các bản chốt trước nó. Một BXH được chốt nhiều kỳ trong cùng một ngày.
- **Site công khai**
  - Token màu mới và primitive dùng chung (StatusPill, SectionHeading, InitialsAvatar, PillNav dạng tab).
  - Header có menu lấy từ setting `site.nav.items` và nút đăng ký (ẩn khi chưa có URL). Wordmark header và footer hiển thị tên site từ setting.
  - Ticker kết quả dạng thẻ, không tự chạy; footer có giới thiệu ngắn và mạng xã hội (ẩn khi trống).
  - Trang chủ mới: hero, trận đang và sắp diễn ra, giải sắp tới, tin tức, top VĐV. Số mục mỗi khối lấy từ setting.
  - Danh sách giải nhóm theo tháng, lọc trạng thái bằng pill, lịch tháng. Nút "Xem lịch & kết quả" chỉ hiện khi giải đã có trận công khai (`hasPublicMatches`).
- **API công khai và setting**
  - Khối `display` trong `/public/site`.
  - Setting mới, sửa được trên `/settings`: `site.nav.items`, `site.socialLinks`, `site.tagline`, `site.registrationUrl`; `site.name` giờ cũng sửa được ở đây.
  - Khối `display` thêm `rankingPointsGuideSlug` (`ranking.pointsGuidePageSlug`), `matchRelatedLimit` (`public.matchRelatedLimit`) và `timezone` (dùng lại `event.defaultTimezone`).
  - Cache tag bổ sung:
    - Đổi tên hoặc mã buổi thi đấu thì làm mới mọi trang trận trong buổi.
    - Sửa bàn thì làm mới trang VĐV của hai bên (chỉ trận thuộc giải đã công bố).
    - Publish và unpublish bốc thăm thì làm mới danh sách giải.
  - Chi tiết ở [cache-revalidation.md](./cache-revalidation.md) và [public-site.md](./public-site.md).
- **Kiểm chứng**
  - typecheck 14/14, lint 9/9.
  - Unit test: ui-tokens 8, shared 116, admin 71, client 135.
  - API unit và e2e chạy trên DB test `kamito_tt_phase12_test`.
  - Kiểm trên trình duyệt ở 1440 và 390: không tràn ngang, axe 0 lỗi.
- **Còn mở**
  - A2, A7–A9 và C6–C11.
  - Playwright e2e và Lighthouse chưa chạy lại.
  - Q5: worker chưa trả mã lỗi import, gợi ý cách sửa đang dựa trên câu chữ của thông báo.

## 2026-11-25 — Trả nợ admin UI, kiểm trang chưa audit, T1 (chưa commit)

- Focus admin đổi sang xanh navy `#0F285D` thay cho đỏ thương hiệu (ô nhập, Select, DatePicker, nút; viền 2 px) để không lẫn với trạng thái lỗi (`packages/ui-tokens/src/antd-theme.ts`).
- Lịch thi đấu kéo thả được bằng bàn phím: Space nhấc trận, phím mũi tên chuyển sang ô gần nhất theo hướng, Space/Enter thả, Esc hủy. Enter vẫn giữ cách chọn trận rồi chọn ô (`schedule-keyboard-drag.ts`).
- Trang Cài đặt: tab có thay đổi chưa lưu hiện chấm cam, cạnh nút Lưu ghi "Có thay đổi chưa lưu"; rời trang thì hỏi "Ở lại / Bỏ thay đổi", đổi tab thì không hỏi. `useUnsavedGuard` thêm tùy chọn `allowSamePath`.
- Trang tạo/sửa: thay nút mũi tên (quay lại lịch sử trình duyệt) bằng link "← <tên danh sách>" về đúng danh sách (`components/crud-page.tsx`, `back-link.tsx`). Nút tạo thống nhất icon + và chữ "Thêm …" ("Tạo giải" → "Thêm giải", "Viết bài" → "Thêm bài viết").
- Drawer menu mobile tự đóng khi màn hình rộng qua breakpoint lg, có `aria-label`.
- Hết 4 loại cảnh báo console: `ColorPicker disabledAlpha`; Refine `useForm` edit thiếu `id`; antd "useForm not connected" (search form của `useTable` và form trang sửa lúc đang tải — gắn qua `FormInstanceHost`); "There may be circular references" khi mở modal thêm buổi (`setFieldValue` → `setFieldsValue`). Kiểm 17 route: 0 cảnh báo theo dõi.
- Hộp thư liên hệ: bảng dùng `useTableScroll`, cột tin nhắn có độ rộng cố định.
- `turbo.json`: task `test` khai `passThroughEnv`, gọi `turbo run test` trực tiếp không còn bị lọc `DATABASE_URL`/`REDIS_URL`/`S3_*`.
- Test admin-full-flow: selector drawer `.ant-drawer:visible` → `.ant-drawer-open`.
- Kiểm trên trình duyệt với `localhost:5433/kamito_tt_phase12_test` (dữ liệu thử gắn tag, đã dọn): kéo nhà tài trợ bằng chuột + bàn phím; trang sửa bài viết/video/trang tĩnh/nhà tài trợ và drawer liên hệ ở 1440/390; toàn bộ admin dưới `RESULTS_OPERATOR`; bull-board (ADMIN 200, ẩn danh 401, operator 403); không còn nhảy layout khi mở modal.
- Sau code review: Cài đặt so giá trị không phụ thuộc thứ tự key và lấy lại giá trị API đã lưu (trim) nên dấu "chưa lưu" không kẹt sau khi lưu (kiểm trên trình duyệt); kéo lịch bằng bàn phím chỉ thả vào ô đang đè lên, Tab là hủy (test 8/8); `ColorHexField` cắt alpha về `#RRGGBB`; trang sửa bỏ nút "Danh sách" trùng với link quay lại; `turbo.json` thêm 7 biến env còn thiếu (`APP_ENV`/`NODE_ENV` đã có trong `globalEnv`, dry-run xác nhận). Còn lại cho đợt làm lại giao diện theo Figma: focus sáng trên sider tối, kiểm kéo lịch bằng bàn phím trên trình duyệt.
- Kiểm: admin typecheck/lint/build, test 37/37; ui-tokens test 4/4; toàn repo typecheck 14/14, lint 9/9.

Bằng chứng: [nợ còn mở](../plans/261111-1512-kamito-table-tennis-tournament-platform/open-debts-backlog.md), [code review](../plans/reports/code-reviewer-261125-open-debts-admin.md).

## 2026-11-24 — CI, audit admin 1440/390, nợ phase 07

- GitHub Actions đạt lần đầu cả 3 job: run `45337885843` (commit `0f9bba3`). Lượt trước đó lộ thêm 3 lỗi chỉ có trên Linux, đã sửa: guard zip bomb đẩy khối 64 KiB nên fflate nở 64 MiB một lần (giảm còn 256 byte; đo trong container node:24 alpine, RSS tăng 128 MiB → 7 MiB); fixture tên công khai phụ thuộc collation DB; smoke admin thiếu `UPLOAD_MAX_IMAGE_BYTES`/`IMPORT_MAX_FILE_BYTES`.

- CI: test chạy `turbo --env-mode=loose` (strict mode lọc mất `DATABASE_URL`/`REDIS_URL`); DB CI đổi thành `kamito_tt_ci_test` + `MIGRATE_CONFIRM_TARGET` để qua chốt an toàn e2e; thêm bước build `@kamito/db` + `seed:config` sau `migrate deploy` (seed import `dist/`, không commit).
- CI: `next build` của client dùng `tsconfig.build.json` (loại `tests/`), image client không còn type-check fixture import `packages/db/dist`. `pnpm typecheck` vẫn kiểm cả test.
- Test: `public-rate-limit.test.ts` cố định đường in-memory khi có `REDIS_URL`; `imports-commit-guards` khớp log đã ẩn message lỗi (`safeErrorSummary`, phase 12).
- Admin 390: menu thành Drawer có nút "Mở menu" trên header, tự đóng khi chọn; desktop menu sticky. Trang nhập tỷ số gom một cột tóm tắt dưới `sm`. Bảng dùng `useTableScroll` (`max-content` dưới md) cho 28 bảng. Menu nội dung xếp chồng giới hạn 40vh, hiện mã nội dung. Cài đặt chia tab theo nhóm (`?group=`). Bộ lọc list lấp hàng trên điện thoại. Trận chưa xếp lịch ghi "Chưa xếp lịch". Nội dung cùng `order` sắp theo mã có số tự nhiên (MS-2 trước MS-10).
- Đổi chữ "session" thành "buổi thi đấu"/"buổi" theo trang công khai: nhãn admin, thông báo lỗi API (sessions, scheduling), cột Excel xuất lịch, nhãn setting; kéo nhà tài trợ giữ trục dọc, không bị khung cuộn che; `InputNumber addonAfter` → `suffix`.
- Test mới: `match-reopen-group-winner-through-bye.e2e-spec.ts` — nhất bảng qua BYE vào R2, mở lại trận bảng gỡ cả BYE lẫn R2 rồi xếp lại. Đường Q → BYE không xảy ra được vì engine cấm suất vòng loại cạnh BYE (`knockout-generator.ts:66`, `derive-matches.ts:133`).
- Kiểm (DB CI tạm `localhost:55432/kamito_tt_ci_test`, không `.env`): API 113 file / 678 test đạt (chia 4 shard; shard 3–4 lần đầu dính crash native Windows `0xC0000409`, chạy lại đạt); client 100, worker 44, shared 104, engine 230; lint 9/9, typecheck 14/14; build image client Docker đạt. Audit trình duyệt kiểm lại 64 route × 1440/390: tràn trang 0, gãy chữ 0, request lỗi 0.
- DB dev local: áp 2 migration CMS (`20261119090000_add_content_cms`, `20261119151407_add_content_english_fields`) sau khi được xác nhận.

Bằng chứng: [audit UI](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/ui-audit-261124-admin-1440-390.md), [checklist hạ tầng](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/infra-preflight-checklist-261124.md), [code review](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/code-reviewer-261124-ci-and-admin-mobile.md).

## 2026-11-24 — Phase 12: E2E tám bước đạt, sửa admin mobile (commit 53828a7, 2d810a7)

- Fix: tab Danh sách hiện nhiều ô "Thêm VĐV" sau re-render do `AddEntryForm` và `EntryTable` trùng React key (`entries-tab.tsx`).
- Fix: admin tràn ngang ở 390 px — thêm `scroll={{ x: true }}` cho 29 file bảng antd còn thiếu.
- Fix: tab Danh sách/Bốc thăm/Lịch xếp side panel lên trên nội dung dưới breakpoint md (`side-menu-layout.tsx`); desktop giữ hai cột, panel lịch vẫn sticky.
- Kiểm: admin typecheck/lint/build, test 29/29; Playwright luồng tám bước trên dịch vụ local thật đạt desktop + mobile cùng build cuối, cleanup về 0.

Bằng chứng: [full UI flow](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/tester-261120-full-ui-flow.md).

## 2026-11-20 — Phase 08–12: kiểm dịch vụ thật và sửa accessibility (chưa commit)

- Sau khi được xác nhận DB riêng `localhost:5433/kamito_tt_phase12_test`, kiểm migration hiện có đủ **18**, seed danh mục test, giữ credentials hoạt động trong process và chạy các suite tuần tự theo lease. Không query/seed/migrate DB dev hoặc thay `.env`; runner API và vertical-slice có hash trước/sau khớp.
- API thật: **132 ca duy nhất/21 spec** đạt, gồm **5 publishing/sweep/retention**. Một batch gộp bị native Windows `0xC0000409`; giữ log lỗi, chuyển mỗi spec thành một process tuần tự. Không tính lại 7 ca rerun artifact vào tổng; chưa chứng minh cleanup toàn bộ fixture dở của batch crash. Hai spec legacy từng ghi đè JSON generated/ignored cũ; đã thêm `API_TEST_ARTIFACT_DIR` và chạy lại output riêng, không tuyên bố khôi phục nội dung lịch sử không có backup.
- Public production local API 3313/Next 3314: sau rebuild hai bản sửa accessibility, toàn bộ **10 spec / 104 ca liệt kê: 96 đạt, 8 skip theo viewport, 0 lỗi/0 flaky**, workers 1, retries 0. Axe **36 scan** trên chín route × vi/en × 1440/390 có **0 critical/serious/moderate/minor/unknown**. Chỉ tài liệu iframe YouTube bên ngoài sau click dùng fixture; dữ liệu CMS/API/DB/Redis thật. Probes công bố BXH → BullMQ → SSR đạt desktop **209 ms**, mobile **218 ms**, dưới ngưỡng 10 giây.
- Axe baseline trước sửa phát hiện tương phản nhãn Play **4,39:1** và `aria-label` không hợp lệ trên generic span. Sửa hẹp nền sang token `primary-strong`, chuyển nhãn biến động thứ hạng sang text `visually-hidden` cạnh glyph `aria-hidden`; gate mới chặn cả serious và critical, không tắt rule hoặc exclude node. Review độc lập không có Critical/P1/P2 trong delta này.
- Lighthouse r01 chưa đạt: ba core page SEO **92** vì thiếu `meta-description`, route BXH native crash không có LHR. Sửa home description và fallback event trong dictionary vi/en, giữ authored summary/canonical/hreflang và generic helper. Client unit **83/83**, metadata regression **12/12**, typecheck/lint/build đạt. Browser build metadata cuối focused SEO/chrome/axe **32 ca: 27 đạt/5 skip, 0 lỗi/flaky**, regression bốn core × vi/en × hai viewport đạt, 36 axe scan mọi mức 0. Full-03 96/8 ở trên thuộc build trước metadata; retained-world hash không đổi. Lighthouse đo lại riêng, giữ nguyên r01 fail và ngưỡng 85/90/95.
- Lát cắt mới `vertical-slice-refresh.seed.ts`: ADMIN API tạo/công bố giải MS knockout và bốn entry, RESULTS_OPERATOR confirm một trận; production revalidation processor trong worker UUID làm SSR nhánh/trận đã cache đổi sau **133 ms**, job completed +1, PTTL trước chốt **29.978/29.947 ms**, giới hạn 5 giây. Lượt đầu chức năng đạt nhưng sót 10 BullMQ key UUID; đã sửa cleanup toàn bộ QueueName trong đúng UUID, kiểm không có worker khác, chạy lại và hậu kiểm event/player/response keys/UUID queue keys đều 0. Không phải full UI tám bước hoặc staging M1.
- Lighthouse **r02 PASS**, giữ ngưỡng **85/90/95**: home **100/100/100**, event **99/100/100**, draw và BXH **100/100/100** (Performance/Accessibility/SEO). Reviewer đọc summary và đủ bốn LHR: Lighthouse **13.6.0**, mobile/simulated throttling, mọi runtimeError null và meta-description audit đạt. Raw JSON/HTML tại `apps/client/test-results/261120-real-lighthouse/r02/`, r01 fail giữ nguyên. Tải nhẹ có packet riêng. G1/G2, consent, CSP enforce, staging/M1/M2, full tournament UI và rollback/restore tiếp tục mở; không đóng cổng từ điểm local trên fixture.
- Smoke k6 local sau Lighthouse, image sẵn `grafana/k6:2.4.0`, không pull/cài: **600 request/600 iteration/600 check HTTP 200**, 0 failed/5xx/dropped, bốn threshold pass, exit 0. Cấu hình 5 arrivals/s × 120 s; raw aggregate rate **4,659093/s**, p95 **14,125 ms**, p99 **30,986 ms**, max **79,964 ms**. Wrapper 131.997 ms, `.env` không đổi, container riêng đã gỡ. Chỉ GET HTML trang giải có cache qua WSL gateway tới local Next; không phải browser assets/hydration, tải production hoặc staging. [Báo cáo smoke](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/tester-261120-real-smoke.md).
- Cleanup retained world: seed 1/1 đạt, exact fixture IDs trước/sau xác nhận mọi count về 0; stop đúng API/client owned PID 10388/23360, cổng 3313/3314 trống, world file gỡ, `.env` hash khớp đầu lượt. PostgreSQL/Redis giữ nguyên, không xóa residue không rõ chủ của lượt native crash. PM đếm đủ 12 phase vẫn **134/163, 29 mở**, không đổi checkbox từ local QA. [PM cuối](../plans/reports/pm-261120-real-services-sync.md).

Bằng chứng: [API thật](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/tester-261120-real-api.md), [public/axe](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/tester-261120-real-public-and-axe.md), [lát cắt local](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/tester-261120-local-vertical-slice.md), [review độc lập](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/code-reviewer-261120-real-services.md).

Báo cáo đo sản phẩm: [Lighthouse local](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/tester-261120-real-lighthouse.md).

## 2026-11-20 — Phase 08–12: print64, unit ranking và công cụ nghiệm thu (giai đoạn đầu, chưa commit)

Snapshot trước khi được cấp quyền chạy DB test riêng trong ngày; kết quả dịch vụ thật ở mục ngay trên thay cho các trạng thái “chưa chạy” của giai đoạn này.

- Phase 08: sửa cắt tên dài khi in nhánh 64; chia phần in riêng, lặp ngữ cảnh mỗi tờ, giữ grid màn hình và số trận. Bộ offline React/CSS/font thật đạt **9/9**; tám PDF A4/A3 vi/en đơn/đôi đều năm trang ngang, đủ 63 trận và toàn bộ tên qua trình đọc PDF độc lập. Đã mở ảnh trang; desktop Playwright đổi 1440×900, mobile giữ 390×844; sửa guard tránh bỏ nhầm test desktop.
- Phase 09: tách logic state ma trận điểm dùng chung, thêm **18 unit** thực thi code production; module đạt 100% line/branch/function coverage. Admin **29 ca duy nhất** đạt (24 Windows, 5 WSL), ranking-engine **36/36**, typecheck/lint/build admin đạt. G2 và quy tắc mẫu giữ nguyên; không thay feature phase 10.
- Phase 11: suite publishing hiện có năm ca enqueue/cancel, processor/sweep, retry idempotent và retention động; mới typecheck/liệt kê, **chưa chạy DB tích hợp trong lượt này**.
- Phase 12: chuẩn bị axe trên chín route × vi/en × 1440/390 (bốn ca mới liệt kê) và runner Lighthouse có URL/ngưỡng/output rõ ràng. Self-check runner không phải số đo sản phẩm; axe/Lighthouse/load và full E2E giải tám bước vẫn mở.
- Hồi quy không truy vấn PostgreSQL: API `src` **182**, shared **104**, worker **44**, client **72** đạt sau bật riêng Redis local. Lượt client trước Redis chưa bật lỗi kết nối được giữ trong báo cáo, không thay bằng mock. Không query/seed/migrate PostgreSQL, không sửa `.env`, không commit/push.
- Hardening phát sinh: audit mới bắt Effect 3.20.0 qua `@prisma/config`; override riêng lên **3.22.1**. Audit cuối **0 high/critical, 2 moderate**, vẫn exit 1 vì moderate. Sau phục hồi symlink Windows/WSL và frozen install: Prisma validate/generate/DB build, client build, API/worker typecheck/build đạt; API **182**, client **72**, admin **29**, shared **104**, worker **44** chạy lại đạt. [Review dependency](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/code-reviewer-261120-phases08-12.md).
- Sweep đủ 12 phase giữ **134/163 checkbox (82,2 %), 29 mở**; không thêm checkbox hoàn tất từ test component/công cụ mới. G1/G2, M1/M2, pilot, consent, target DB, staging và ra mắt tiếp tục mở.

Bằng chứng: [print64](../plans/reports/tester-261120-phase08-print64-desktop1440.md), [ranking admin](../plans/reports/tester-261120-phase09-admin-unit.md), [kiểm độc lập](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/tester-261120-local-checks.md), [PM sweep](../plans/reports/pm-261120-phases-08-12-sync.md).

## 2026-11-19 — Phase 12: tiếng Anh, SEO và hardening local (chưa commit)

- Bổ sung `Article.categoryEn`, `Video.durationTextEn`, `StaticPage.footerGroupEn` từ schema đến admin, API whitelist và public SSR; nhãn chuyên mục dùng setting động `news.categoryLabelsEn`, bỏ key ngoài cấu hình và chống đọc prototype. Migration `20261119151407_add_content_english_fields` chỉ thêm ba cột TEXT nullable.
- Sitemap runtime tự chia index/chunk theo giới hạn URL và byte UTF-8 thực tế, giữ đủ URL công khai vi/en, kiểm scope và route chunk/rate budget; không truncate. Bổ sung Twitter metadata, `SportsEvent` JSON-LD, alt theo locale và kiểm key i18n. Hồ sơ VĐV vẫn không vào sitemap/`Person` khi chưa chốt consent.
- Helmet trước raw auth/bull-board, header client/API và CORP media public; CSP vẫn report-only. HTTP/error log dùng allowlist, Better Auth/worker bỏ dữ liệu lỗi thô, Prisma mặc định `log: []`, CSP collector bỏ credentials/path/query. Probe SQL lỗi chỉ đọc có negative control xác nhận mặc định không rò sentinel.
- Override có phạm vi cho `@ant-design/pro-layout>path-to-regexp` lên 8.4.2; audit còn 2 moderate (uuid/minimatch), 0 high/critical. Kịch bản k6 đã chuẩn bị và inspect, chưa chạy tải staging.
- Kiểm nguồn cuối: API **182/32 file**, shared **104/23 file**, worker **44/8 file**, client **72/19 file**, admin **11/11** đạt; typecheck/lint/build liên quan đạt, worker production build cuối exit 0. Tách từng suite, không cộng với snapshot cũ hoặc lượt chạy lặp.
- API tích hợp thật **32 ca duy nhất/7 file** đạt ở các batch cuối. Public Playwright production local **55 đạt/5 bỏ qua viewport/0 lỗi/0 flaky**, không retry; ADMIN → BullMQ → SSR đã có cache cập nhật sau **212 ms**. API/client test cổng 3313/3314 đã dừng sau teardown. Chỉ iframe YouTube dùng fixture; PostgreSQL/Redis thật và storage local.
- Đợt này tạo DB riêng `localhost:5433/kamito_tt_phase12_test`, áp dụng đủ **18 migration** và seed ở đúng DB test; không áp dụng migration mới hoặc seed DB dev/staging. Root `.env` không được lệnh kiểm thử sửa; không có baseline hash để tuyên bố so sánh byte. Guard fixture yêu cầu PostgreSQL local `_test`, exact `MIGRATE_CONFIRM_TARGET`, process-only override và queue test.
- PM rà đủ 12 phase: **134/163 (82,2 %), 29 mở**, phase 12 **7/14**, giữ `in-progress`. Còn UI toàn site, SEO validator/container/dữ liệu phát hành, CSP enforce, Lighthouse/axe/load, full 8-step tournament UI E2E, staging/Dokploy và rollback/restore; G1/G2, M1/M2, pilot và consent không được đóng bằng test local.

Bằng chứng: [API thật và lịch sử lỗi môi trường](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/tester-261119-phase-12-real-api.md), [client/public E2E](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/tester-261119-2234-phase-12-bilingual-public-e2e.md), [review](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/code-reviewer-261119-phase-12-hardening.md), [PM sync](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/pm-261119-phase-12-sync.md).

## 2026-11-17 — Phase 10: xếp hạng và hồ sơ VĐV công khai (chưa commit)

### Thêm

- Bốn route SSR vi/en: `/rankings`, `/rankings/:listCode`, `/players`, `/players/:slug`. Lọc, tìm, sắp xếp và phân trang tại server. Tổng quan có tab đơn/đôi, nhóm giới tính/nhóm tuổi; top N lấy từ `ranking.overviewTopN` (giá trị mẫu 10, admin đổi được).
- API nội bộ có `SsrInternalGuard` cho bảng, VĐV, kết quả VĐV và điểm theo vòng của giải. Kỳ `PUBLISHED` mới nhất là nguồn hạng/biến động/điểm; chi tiết từ breakdown snapshot, hiển thị native `<details>` không cần JavaScript.
- Hồ sơ có thông tin, hạng từng bảng, tiểu sử vi/en, giải đã đăng ký và kết quả `OFFICIAL` phân trang, bỏ BYE/void và giải/draw chưa công khai. Phần hồ sơ dùng 3 SQL reads; kết quả là endpoint riêng.
- Tab Thông tin của giải có bảng điểm theo vòng cho nội dung gắn bảng đang bật, chọn quy tắc hiệu lực tại `endDate`. Link hồ sơ cá nhân có trên nhánh, trận, đăng ký, bảng đấu, lịch và dải kết quả.

### Quyền riêng tư và tương thích

- URL chuẩn `p-<UUID>` dùng chung ở serializer, resolver, canonical và revalidate; không xuất slug cũ sinh từ tên thật. Có alias thì che tên thật vi/en và tìm theo `normalizedPublicName`. Hồ sơ ẩn/ngừng hoạt động không có link/ảnh, API trả 200 null để trang Next trả 404.
- Slug cũ/đã gộp chuyển 301 tới định danh chuẩn khi đích công khai. Trên RSC prefetch bỏ qua proxy, fallback của Next dùng 308; đây là giới hạn khác với HTTP GET/HEAD thông thường.
- Breakdown nội bộ mới giữ `eventId` ổn định để kiểm đúng giải nguồn; tên và điểm vẫn là giá trị đã chốt, link dùng slug hiện tại của cùng id. Snapshot cũ thiếu id che nhãn/link nhưng giữ điểm/ngày, tránh tin slug bị giải khác tái sử dụng. Public contract không xuất id, không thêm schema hay migration; không sửa kỳ đã công bố.

### Cache và dung lượng

- Tag đọc gồm tag riêng của bảng/hồ sơ và tag chung `rankings`, `players`, `events`, `settings`. Loader cho trận/nhánh/entry/import/công bố kỳ gửi cả slug cũ và định danh chuẩn. Sửa ảnh/nhóm tuổi làm mới bảng/hồ sơ; `rankingRules.write` làm mới tab điểm giải sau khi lưu ma trận.
- Overview không tải breakdown không dùng. Trang bảng giữ đủ chi tiết; `sendPublicJson` gzip bằng Node, SSR yêu cầu gzip. Ngân sách 80 KiB được làm rõ là body HTTP đã nén. Fixture 50 dòng × 20 khoản = 1.000 khoản: JSON thô 377.129 byte, gzip 9.307 byte; raw vượt mốc, gzip đạt, không cắt khoản điểm. Bằng chứng: `apps/api/test-results/public-ranking-payload-budget.json` và `public-ranking-payload.e2e-spec.ts`.
- Next.js 16.4.3 → 16.4.5, đồng bộ lockfile; bản 16.4.5 vá [GHSA-mfr8-8qww-v76h của Next.js](https://github.com/vercel/next.js/security/advisories/GHSA-mfr8-8qww-v76h). Lượt build cuối của API, worker và client đều exit 0.

### Kiểm chứng và việc còn mở

- API tích hợp: 111 test duy nhất đạt trên 15 file, gồm rankings 16, players 14, payload 1, snapshot 11 và hồi quy 69; API unit revalidation đạt 16/16. Ranking-engine 36/36, worker 39/39, client unit 45/45, shared 101/101 trên 22 file (gồm 2 unit test định danh VĐV công khai mới). Không suy từ các lượt này thành toàn bộ test suite của monorepo.
- Playwright sau sửa phạm vi snapshot F4: 24/24 trên desktop và mobile, không bỏ qua test. Lượt kết hợp trang giải trước F4 đạt 40/40 là bằng chứng hồi quy bổ sung, không thay cho lượt cuối. Typecheck/lint và build API/worker/client đạt.
- Thử công bố thật qua admin → BullMQ worker → HTML SSR đã làm nóng: cập nhật kỳ/điểm sau 644 ms, 1 job revalidate hoàn tất, dưới mốc 10 giây. Bằng chứng: `apps/api/test-results/public-ranking-publish-refresh.json`.
- Lệnh, log, ảnh desktop/mobile và giới hạn kiểm chứng: [báo cáo QA phase 10](../plans/reports/tester-261117-phase-10-public-rankings-players.md).
- Chưa commit, chưa deploy staging do cổng hạ tầng phase 01. G2 và đồng ý công khai hồ sơ vẫn mở; thống kê thắng–thua theo mùa ngoài phạm vi.

## 2026-11-16 — Phase 09: màn admin xếp hạng (chưa commit)

Phần này nằm trong working tree, chưa commit. Lõi phase 09 (`packages/ranking-engine`, migration `20261113091254_add_ranking_lists_and_rules`, `20261113091336_add_ranking_ledger_and_snapshots`, API nền) đã có trong git từ `b59fffb`..`478ad88`. Mục này chỉ ghi phần admin và thay đổi API nhỏ thêm vào.

### Thêm
- **Nhóm menu Xếp hạng** (resource `rankings`, bốn màn):

| Màn | Đường dẫn | Nội dung |
|---|---|---|
| Bảng xếp hạng | `/ranking-lists` | Tạo, sửa, lọc, ẩn/hiện. Để trống thời hạn thì dùng `ranking.defaultValidityDays` |
| Quy tắc điểm | `/ranking-rules` | Ma trận điểm theo nội dung và vòng. Lưu thành phiên bản có ngày áp dụng. Xem phiên bản cũ ở chế độ chỉ đọc. Sao chép cột. Xem ảnh hưởng trước khi lưu. Chặn rời trang khi còn thay đổi chưa lưu |
| Sổ điểm | `/ranking-points` | Lọc theo bảng, VĐV, giải, nguồn, hiệu lực. Thêm và xóa điểm thủ công (cần step-up) |
| Kỳ chốt | `/ranking-snapshots`, `/ranking-snapshots/:id` | Tạo bản nháp, xem trước (bảng hạng, biến động, chi tiết điểm), tính lại, xóa nháp, công bố (cần step-up, không sửa được sau khi công bố) |

- **Tab Nội dung thi đấu:** cột và ô "Bảng xếp hạng" trong form sửa và tạo hàng loạt. Tự điền khi chỉ có đúng một bảng khớp giới tính và nhóm tuổi của nội dung.
- **Wizard bốc thăm, bước Hạt giống:** nút "Gợi ý theo BXH" mở modal xem trước hạt giống theo bảng đã công bố. Nút tắt khi nội dung chưa gắn bảng, và tắt ở vòng loại vì gợi ý chỉ áp cho nhánh chính.

### API
- Response thêm field, field cũ giữ nguyên:
  - Nội dung thi đấu: `rankingList: { id, code, name } | null`. `discipline` có thêm `competitorKind`, `genderRule`.
  - Bảng xếp hạng: `category: { id, code, name } | null`.
  - Sổ điểm: `subEvent: { id, code, name } | null` (dòng thủ công là `null`).
  - Kỳ chốt (list và detail): `publishedBy: { id, name } | null`. `publishedById` giữ nguyên. Người dùng đã bị xóa thì `null`.
- Audit danh mục: update ghi quan hệ ở cả `before` và `after` cùng dạng (ví dụ `before.tier = {id, code}` ở `eventType.update`, `category` ở `ranking.list.update`). `remove()` đọc `existing` với cùng `include`.
- "Hôm nay" của xếp hạng lấy từ `rankingToday()` (`apps/api/src/modules/ranking-jobs/ranking-today.ts`), theo `event.defaultTimezone`, không theo UTC của server. Dùng cho `asOf` mặc định của ma trận, ngày ghi nhận mặc định của điểm thủ công, lọc còn hạn của sổ điểm, và `asOfDate` mặc định khi dựng bản nháp.
- Hằng dùng chung trong `@kamito/shared` (`ranking-limits.ts`): `RANKING_REASON_MIN_LENGTH` (3), `RANKING_REASON_MAX_LENGTH` (500), `RANKING_NOTE_MAX_LENGTH` (500). API DTO và form admin cùng dùng.

### Quyết định
- Không tạo phiên bản quy tắc có ngày áp dụng trước hôm nay. Admin chặn ở ô ngày. API hiện chưa chặn (xem Còn mở).
- Không ghi nhận điểm thủ công hay chốt kỳ chốt với ngày tương lai. Admin chặn ở form điểm và hộp dựng bản nháp. API hiện chưa chặn.
- "Tính lại ngay" ở trang xem trước dựng lại bản nháp qua `POST /admin/ranking-snapshots/drafts`, không gọi `POST /admin/ranking/recompute`. Endpoint đó cần `subEventId` hoặc `eventTypeId`, còn chi tiết kỳ chốt chỉ trả số nội dung chưa tính lại, không trả id.
- Admin không dùng `useBlocker` vì app dùng `BrowserRouter`. Chặn rời trang nằm trong `ranking-rules-unsaved-guard.ts`. Nút Back của trình duyệt chưa chặn được.

### Kiểm chứng
- API unit và e2e: 91 file, 571/571 test, exit 0, trên DB dev local (`localhost:5433/kamito_tt_dev`). Chạy lại toàn bộ sau vòng sửa review và browser test (2026-11-16 17:3x): 91/91 file, 571/571 test, exit 0.
- `packages/ranking-engine`: 36/36 test. Statements, functions, lines 100%. Branches 98,09%.
- Typecheck và lint đạt: api, admin, worker, ranking-engine.
- Admin chưa có unit test. Màn mới kiểm bằng typecheck, lint và trình duyệt (7 luồng, không có lỗi runtime ở trang mới). Chưa thử gợi ý hạt giống ở wizard vòng loại trên trình duyệt.
- Sửa theo code review: H1 và M1–M5, M7, L9 đã có trong code; M6 mới sửa phía API và nút "Hiện hành" (phần còn lại xem Còn mở).
- Sửa theo browser test: B1 (Enter trong hộp lưu quy tắc không còn lưu luôn, bỏ `Form onFinish`), B4 (breakdown điểm thủ công ở kỳ chốt có nhãn "Điểm thủ công"), B6 (form điểm thủ công điền sẵn bảng đang lọc).
- Báo cáo: `plans/reports/tester-261116-phase-09-ui-and-api-changes.md`, `code-reviewer-261116-phase-09-ui.md`, `ui-browser-test-261116-phase-09-ranking.md`, `ui-verifier-261116-phase-09-pages.md`, `ui-verifier-261116-phase-09-calibration.md`.

### Còn mở
- **Ràng buộc ngày chỉ có ở admin:** API chưa kiểm `effectiveFrom`, `earnedAt`, `asOfDate`. Cần thêm kiểm ở API trước khi coi là quy tắc.
- **Múi giờ phía admin (review M6):** ngày mặc định của điểm thủ công và kỳ chốt, cùng tag "Hết hạn" ở sổ điểm, vẫn dùng `dayjs()` theo máy. Nút "Hiện hành" và chế độ sửa đã không còn dựa vào ngày máy.
- **Nhãn và hiển thị (phần lớn có từ trước):** toast Refine ra `ranking-lists.ranking-lists` (`apps/admin/src/i18n/vi.ts:43`, ảnh hưởng mọi danh mục); để trống "Thứ tự hiển thị" thì lưu `0` và bảng xếp đầu danh sách; ở 375px nút menu đè tiêu đề và link quay lại.
- **Kiểm thử:** admin chưa có unit test. Chưa có test cho user đã xóa trong `publishedBy` và cho nội dung bị xóa trong sổ điểm. `packages/ranking-engine` còn 2 nhánh chưa phủ (`src/stage-code-rows.ts:19`, `src/stage-reached.ts:19`). Lần chạy full đầu tiên bị dừng giữa chừng, nguyên nhân chưa rõ, lần chạy lại sạch.
- **Chờ:** G2 (BTC trả lời quy chế điểm) và deploy staging. Xem [development-roadmap](./development-roadmap.md).

## 2026-11-15 — Phase 08: hoàn tất nợ code còn lại (đã commit)

Commit triển khai: `a26f833` — `feat(public): complete schedules and resolve public site review debts`.

- Sửa timezone/DST bằng SQL phía server trước phân trang; chuẩn hóa tên công khai và sort đơn/cặp theo tên hiển thị. Migration `20261115032757_add_player_public_name_key` đã review/áp dụng DB dev local, 16/16 migration; staging chưa.
- Bộ lọc ngày dùng input có min/max, bỏ giới hạn 62 ngày; trạng thái trận tự chọn nhóm có dữ liệu. Home typed status và tách contract sự kiện/thi đấu, giữ tương thích import.
- Cache JSON/tag và rate limit Redis chung, generation fence; API settings đọc DB, không còn RAM riêng. Hai Next production local đã kiểm invalidation và hạn mức dùng chung.
- Kiểm local cuối: 41 unit client; full Playwright 51 đạt/7 bỏ qua; 6 ca mới chạy production JavaScript bật đạt; build/typecheck/lint đạt, API tổng hợp 50 ca/8 file đạt. Ghi rõ lượt focused dev từng navigation lặp, chưa khẳng định nguyên nhân; không thay thế bằng test tắt JavaScript.
- Còn staging/M1/M2 và preflight/header trust trên hạ tầng thật. Báo cáo `plans/reports/tester-261115-phase08-remaining-debts.md` và các báo cáo chuyên phần liên kết trong đó.

## 2026-11-15 — Phase 08: rà ghi nợ review cũ (chưa commit; trạng thái tại lượt rà trước)

- Đối chiếu review lát cắt và đợt 1–3 với code hiện tại. Nguồn mới: `plans/reports/reviewer-261115-phase08-review-debt-audit.md`; giữ các báo cáo cũ làm lịch sử.
- Sửa chuẩn hóa IP, bộ đếm theo IP, redirect locale, payload CSP sai kiểu; cô lập settings trong test. Nav có trạng thái hiện tại, 404 theo locale, badge LIVE dùng chung, canonical năm lịch và nhãn cột điểm đúng; bỏ query stage mặc định khỏi cached fetch.
- Không gộp toàn bộ ô nhánh/thẻ trận; giữ select GET, timeout env bootstrap và hằng bảo vệ có lý do. Đối chiếu tương phản nút vé đạt cho cỡ chữ lớn hiện tại.
- Còn mở: timezone/DST, tìm/sort tên công khai, bộ lọc tối đa 62 ngày, staging/edge và nhiều replica. Kết quả kiểm chứng cuối nằm trong báo cáo; không tuyên bố đã đóng mọi ghi nợ.
- Kiểm chứng cuối: unit client 20/20; toàn bộ Playwright 45 đạt/7 bỏ qua theo viewport/0 lỗi, có rate limit HTTP thật; client build/typecheck/lint src/tests/config đạt. Validator mã URL shared 2 ca và API parser 6 ca đạt. Báo cáo `plans/reports/tester-261115-phase08-review-debts.md`.

## 2026-11-15 — Phase 08: lịch công khai theo session/bàn và bản in lịch (đã commit `a26f833`)

- Thêm `GET /public/events/:slug/schedule?session&table`, hợp đồng `PublicSchedule` dùng chung. Chỉ hiển thị trận thuộc giải và draw công khai; bỏ BYE và ô không có trận công khai. Bộ lọc dùng mã session/bàn, không dùng ID nội bộ.
- Tab Thông tin có lịch SSR vi/en, form GET, giờ theo múi giờ giải, tên VĐV/CLB, trạng thái/kết quả và liên kết trang trận. Tab vẫn có lịch khi không có rich text.
- Bản in dùng lịch đang lọc: mỗi session/bàn mở trang dọc riêng, lặp ngữ cảnh trong đầu bảng khi dài, xuống dòng tên VĐV. Nút in chỉ mở hộp thoại trình duyệt.
- Cache lịch gắn tag `schedule-<slug>` và `event-<slug>`; không đổi schema/migration.
- Kiểm chứng: typecheck và lint client đạt; API typecheck đạt. API tích hợp đạt: 24 ca hồi quy, 18 ca lịch/cache và 11 ca sau cập nhật mutation map; Playwright lịch 5 đạt/1 bỏ qua PDF mobile; client build/typecheck/lint đạt. Lỗi kết nối local ban đầu đã xử lý bằng cách bật dịch vụ dev. Chưa deploy staging, M1/M2 còn mở. Chi tiết và cập nhật kiểm chứng tiếp theo: [public-site](./public-site.md).
- Review 9,5/10, không còn critical/high/medium sau sửa tag đổi tên bàn và địa điểm riêng session. PDF thường 1 trang, lịch dài 3 trang đều giữ ngữ cảnh. Lượt toàn bộ có 2 lỗi locator mới, đã sửa và chạy lại riêng lịch đạt; chưa báo toàn bộ suite xanh sau sửa. Báo cáo: `plans/reports/{reviewer,tester}-261115-phase08-public-schedule.md`.

## 2026-11-14 — Đóng ghi nợ review (c449c75..608d948)

Commit trong ngày, từ `c449c75` đến `608d948` (6 commit): `c449c75`, `a7bc837`, `c966728`, `a80dfb2`, `865ff1e`, `608d948`.

### Sửa
- **Tag revalidate cho nhánh** (`a80dfb2`): `draw.publish`, `draw.unpublish`, `draw.postPublishEdit` gửi thêm tag `match-*` của trận trong nhánh. Rút và thay entry sau công bố gửi thêm tag `player-*` của VĐV cũ và mới. `place-qualifiers` và `place-group-qualifiers` trên nhánh MAIN đã công bố gửi `draw.placeQualifiers` (trước đó nhãn coverage ghi `none`, sai với code).
- **Thể thức thống nhất** (`a80dfb2`): `pickMatchFormat` là nguồn duy nhất cho `confirm`, thời lượng xếp lịch và BXH bảng (L8). Engine `scoreMatch` nhận thể thức theo từng trận.
- **Kiểm draw khi import** (`c966728`): `assertNoLockedDraw` chạy lại trong transaction của từng lô, dưới khóa SubEvent (L6 phase 05 và 06). Draw công bố giữa hai lô thì lô sau bị từ chối, lô trước vẫn giữ.
- **URL revalidate** (`c966728`): `revalidateUrl()` giữ path con của `CLIENT_INTERNAL_URL` (L11).
- **BXH bảng, ván dở cuối** (`c449c75`): ván dở cuối của `RETIRED` và `DISQUALIFIED` không tính là ván thắng, khớp `validateMatchScore`.
- **Picker giải tìm kiếm phía server** (`608d948`): ô tìm giải gửi `q` lên API thay vì lấy 100 giải rồi lọc ở client (L13). Dùng chung hook debounce `SEARCH_DEBOUNCE_MS`.

### Giữ cứng có chủ đích
- L12: timeout enqueue, số lần thử và backoff của revalidate được định nghĩa một lần trong `packages/shared/src/revalidate-job-options.ts` (`a7bc837`). `MATCH_WRITE_TIMEOUT_MS`, `SCHEDULE_TX_TIMEOUT_MS` và `SEARCH_DEBOUNCE_MS` giữ cứng, có comment ghi lý do: đây là hằng độ tin cậy nội bộ, không phải tham số nghiệp vụ hay vận hành, nên không đưa lên `/settings`.

### Kiểm thử (`865ff1e`)
- E2e mới: RETIRED có ván dở và Redis tắt trả 200 kèm `PUBLIC_REFRESH_DELAYED` (`match-retired-format-and-redis-down.e2e-spec.ts`); draw công bố giữa lúc import (`imports-worker.e2e-spec.ts`); tag khi công bố, thay và rút entry (`draw-publish-edit-tags.e2e-spec.ts`).
- Các spec đọc hàng đợi revalidate dùng `apps/api/test/support/revalidate-queue-probe.ts`: chỉ đọc 300 job mới nhất của mỗi trạng thái, và xóa job do chính spec tạo.
- Số liệu chạy đầy đủ (đã dừng dev worker): API e2e 67/67 file, 420 test; API unit 125; engine 230; worker 39; shared 97; typecheck + lint 18/18. Một lần crash native `0xC0000409` trên Windows làm rớt một chunk vitest, đã chạy lại chunk đó.
- E2e phải chạy khi đã dừng dev worker, vì worker dev sẽ lấy job import của test.

### Chưa làm và còn mở
- Deploy staging và đo; G1b; file xlsx do Excel thật lưu; mục thiết kế UI (màu focus, chữ "session", nhảy 76 px khi mở hộp thoại, cảm biến bàn phím cho kéo thả); e2e chuỗi Q → BYE → R2 khi reopen (hiện chỉ unit).
- `CHECK_DEBOUNCE_MS` (400 ms, ô kiểm slug, `apps/admin/src/components/slug-input.tsx`): giữ cố định, có comment lý do (chi tiết cảm giác gõ của một ô nhập, không phải tham số nghiệp vụ/vận hành).

## 2026-11-14 — Phase 07 đợt 2: lịch, session, sửa và mở lại tỷ số, revalidate mọi route ghi (đã commit)

Commit trong ngày, từ `4cdfa23` đến `00eb3e3` (16 commit): `4cdfa23`, `dba2f2f`, `fc73052`, `6a91d27`, `2244f18`, `4c7124b`, `3e068d8`, `a356255`, `f3c78ce`, `4fb7505`, `07f2500`, `3853154`, `8173f28`, `856cac9`, `d0b8e8a`, `00eb3e3`.

### Thêm
- **Lịch thi đấu** (`4c7124b`, `f3c78ce`, `856cac9`): model `EventSession` và `EventSessionTable`, cột lịch của `Match` (`sessionId`, `tableId`, `orderInSession`, `scheduledAt`, `scheduleVersion`). Migration `20261114064027_add_sessions_and_match_scheduling`, `20261114071907_add_match_schedule_indexes`. API: CRUD session, `PATCH /admin/matches/:id/schedule`, `GET /admin/events/:eventId/match-sheets`, `GET /admin/exports/schedule` và `GET /admin/exports/results` (xlsx). Chi tiết: [scheduling](./scheduling.md).
- **Sửa và mở lại tỷ số** (`3853154`, `4fb7505`, `3e068d8`): `un-start`, `save-progress`, `amend-scores`, `reopen-preview`, `reopen` (có step-up; `force` chỉ ADMIN và cần `expectedBlockingIds`). Hàm thuần `computeReopenImpact` và `validateProgressGames` trong `@kamito/competition-engine`. Audit: `match.unStart`, `match.saveProgress`, `match.amend`, `match.reopen`, `match.forceReopen`, `match.resetByReopen`. Chi tiết: [match-results](./match-results.md).
- **Revalidate cho mọi route ghi** (`4cdfa23`, `dba2f2f`, `fc73052`, `07f2500`, `2244f18`): `ROUTE_TAG_RULES` (`route-tag-coverage.ts`) có 93 dòng, mỗi route ghi `/admin` một dòng. Test `cache-tags-coverage.e2e-spec.ts` kiểm. Import worker gửi tag sau commit. `POST /admin/events/:id/revalidate` cho nút "Làm mới trang công khai". Job chia lô 200 tag. Chi tiết: [cache-revalidation](./cache-revalidation.md).
- **Cảnh báo ghi ở admin** (`6a91d27`): `apps/admin/src/api/write-warnings.ts` (`showWarnings`, `warningsOf`).
- **Shared** (`a356255`, `4cdfa23`): `MATCH_REASON_MIN_LENGTH` (3), `MATCH_REASON_MAX_LENGTH` (500); setting `schedule.minRestMinutes` (20) và `schedule.sessionMatchCap` (500); `revalidateTagsJob`, `revalidateTagsJobs`, `REVALIDATE_ENQUEUE_TIMEOUT_MS`, `withTimeout`, `entryChangeTags`.
- **Admin** (`856cac9`, `3853154`): tab "Lịch & kết quả" (session, lưới xếp lịch bằng hai cú bấm hoặc kéo thả, panel trận chưa xếp), trang in phiếu trận `/events/:id/print/match-sheets`. Màn nhập tỷ số có nút "Hủy bắt đầu", "Lưu tạm", modal sửa tỷ số và modal xem trước mở lại, nhớ lựa chọn session, bàn và trạng thái. Dùng chung: `components/sortable-list-field.tsx`, `components/use-debounced-value.ts`.
- **Lỗi tranh chấp** (`4fb7505`): Prisma `P2034`, Postgres `40P01` và `40001` đổi thành 409 `CONCURRENT_UPDATE_RETRY` trong filter lỗi chung.

### Thay đổi
- Filter lỗi giữ thêm hai khóa chi tiết: `preview`, `dirtySubEvents` (`DETAIL_KEYS`).
- Mở lại trận bảng gỡ mọi suất của bảng đó khỏi nhánh chính. Đây là chủ ý, và xem trước nêu rõ điều này.
- Khóa "đã xếp vào nhánh" theo từng bảng (`isGroupPlaced`, `groups-placed-guard.ts`): mở lại một bảng không mở khóa các bảng khác.
- Ô nhánh đã có VĐV giữ `sourceRef` (`draw-position-io.ts`), để nhãn suất vòng loại hoặc bảng gốc vẫn hiện.
- `AuthGate` của admin: chỉ 401 mới đăng xuất, lỗi khác hiện nút "Thử lại" (`8173f28`).
- Danh sách tiêu chí xếp hạng dùng chung `SortableListField` (`856cac9`).
- Sửa theo lần kiểm: nhóm bốc thăm không còn crash khi bốc (`8173f28`), session giữ lại khi server lỗi, step-up hiện trên dialog; căn lại nhãn và form danh mục (`d0b8e8a`).

### Breaking và lưu ý cấu hình
- Không có biến môi trường mới. Không có breaking change với phase 06.
- Migration chỉ thêm bảng, cột và index.
- Route mở lại tỷ số cần nhập lại mật khẩu trong `auth.stepUp.ttlMinutes` (mặc định 5 phút).
- Mọi route ghi `/admin` mới phải có dòng trong `ROUTE_TAG_RULES`, nếu không test e2e rớt.

### Chưa xong
- Lịch công khai (`GET /public/events/:slug/schedule`) và bản in lịch cho khách: thuộc phase 08.
- `place-qualifiers` và `place-group-qualifiers` không gửi tag. Nhãn coverage ghi "draft only", nhưng code cho chạy trên nhánh MAIN đã công bố. Xem [cache-revalidation](./cache-revalidation.md#khe-hở-đã-biết).
- Các mục giao diện trong `plans/reports/ui-verifier-261114-phase-07.md`: nhãn session thiếu ngày, panel chưa xếp báo "đã xếp hết" khi đang lọc, kéo thả chưa có bàn phím, trang in chưa có nút thử lại.
- Chưa chạy trình duyệt với API thật (cỡ lưới, A4, focus, tương phản).
- Chưa deploy staging.

### Sửa theo review
- Review lịch `plans/reports/reviewer-261114-phase07-scheduling.md` (14:14, viết trước các sửa): 7/10, 0 Critical, 2 High, 6 Medium, 7 Low. Đối chiếu code lúc viết mục này, các mục H1, H2, M1 đến M6 đã có trong code: bỏ xếp không bị chặn bởi trạng thái nhánh, giải phóng ô khi void, bỏ công bố và dựng lại; tính lại giờ bằng một câu UPDATE, timeout 30 giây; tag `draw-*` và `groups-*` khi đổi lịch; `40P01` đổi thành 409; `expectedOccupantId`; quy đổi session khi đổi múi giờ. Chưa có báo cáo review sau sửa.

### Kiểm chứng
- Lần cập nhật docs này chưa chạy lại test. Số liệu test lấy từ báo cáo `plans/reports/reviewer-261114-phase07-scheduling.md` (chạy trước sửa): `tsc` pass; 26/26 test lịch trên Postgres local.
- Báo cáo UI `plans/reports/ui-verifier-261114-phase-07.md` đọc code, không chạy trình duyệt.
- Tài liệu: đối chiếu từng route, DTO, mã lỗi, quyền và setting với code (nguồn ghi trong từng doc). Link nội bộ của các doc đã sửa được kiểm bằng script.

---

## 2026-11-14 — Phase 08: site công khai, đợt 1 đến 3 (đã commit)

### Thêm
- API public: `events`, `events/calendar`, `events/:slug`, `events/:slug/info`, `events/:slug/matches`, `events/:slug/matches/:matchNo`, `events/:slug/groups/:subEventCode`, `events/:slug/entries/:subEventCode`, `results/strip`, `site`, `sitemap`. Module `public-events` và `public-competition`. Chi tiết: [public-site](./public-site.md#api-công-khai).
- Client: danh sách giải, lịch giải, trang giải 6 tab (`EventShell`), trang trận, trang chủ tạm, header, footer, dải kết quả, chọn ngôn ngữ, `proxy.ts` (chuyển hướng locale, chặn `/api/revalidate` theo Host, rate limit).
- Client: `lib/public-query.ts`, `lib/page-metadata.ts`, `lib/public-data.ts`, `lib/public-rate-limit.ts`, `lib/site-name.ts`, `app/sitemap.ts`, `app/robots.ts`, `app/api/csp-report/route.ts`.
- In: `@media print` toàn site; `@page bracket` (khổ ngang) cho nhánh đấu.
- Setting mới: `header.resultsStrip.limit` (10), `public.listPageSize` (24), nhóm "Truy cập site công khai" với `public.rateLimit.windowSeconds` (60), `maxRequests` (600), `searchMaxRequests` (60), `maxTrackedIps` (100 000).
- CSP `Content-Security-Policy-Report-Only` (`apps/client/next.config.ts`), báo cáo gửi về `/api/csp-report` (tối đa 8 KB mỗi báo cáo, 30 log mỗi phút).
- Playwright: `apps/client/playwright.config.ts`, `tests/e2e/` (`event-pages.spec.ts`, `site-chrome-and-seo.spec.ts`, global setup và teardown), seed `apps/api/test/playwright/` dùng `setupPublicWorld`.

### Thay đổi
- Tên site lấy từ `GET /public/site`, fallback về default của registry khi API lỗi. Trước đó chỉ dùng default.
- Rate limit công khai đặt ở `proxy.ts` của client (bộ đếm trong bộ nhớ, một instance). API không có rate limit công khai.
- Sitemap và robots sinh lúc chạy (`force-dynamic`), không lúc build.
- Cache công khai: query lạ không đi vào URL gọi API có cache. Trang có `q` dùng policy `none`.
- Theme thêm `lineStrong`, `textMuted`, `textSubtle`. Màu xám viết tay trong `components/bracket`, `components/events`, `components/common` đã thay bằng token.
- Chuyển hướng `/` theo locale nằm ở `proxy.ts`. Đã bỏ redirect `/` trong `next.config.ts`.
- Tài liệu: `system-architecture.md` rút phần site công khai, chi tiết chuyển sang `public-site.md`.

### Chưa xong
- Lịch theo session và bàn, bản in lịch: chờ `EventSession` của phase 07.
- Mốc M1 (deploy staging) và M2 chưa đạt.
- Tag `events` chưa được mutation nào gửi. Bỏ công bố giải, hủy giải, sửa entry hoặc VĐV chưa có tag riêng. `group-qualifier.service` chưa kiểm có gửi tag khi sửa nhánh MAIN đã công bố.
- Rate limit và cache theo instance. Cần cache handler dùng chung và bộ đếm dùng chung trước khi scale.
- Traefik: `forwardedHeaders` và quy tắc chặn `/api/revalidate` chưa kiểm trên staging.
- Chưa chốt: render `infoBody` công khai (API đã sanitize lại khi trả; client chưa sanitize).
- `API_FETCH_TIMEOUT_MS` còn ở env, chưa ở `/settings`.
- Nav chính chưa có `aria-current`. Tab Trận chọn nội dung bằng `<select>`. Nút "Mua vé" tương phản khoảng 4,4:1 (ghi nhận đợt 2, chưa đo lại).

### Kiểm chứng
- Đợt 1 (số liệu từ phase file): e2e mới `public-events`, `public-matches`, `public-groups-entries`, `public-results-strip`, cộng `public-bracket` và `permission-coverage` 44/44; toàn API 66 file 429/429; shared 90/90; worker 34/34; client typecheck, lint, build sạch. Review 8/10: `plans/reports/code-reviewer-261114-phase-08-batch-1-public-api.md`.
- Đợt 2: client typecheck, lint, build sạch. Chạy local `/vi`, `/vi/events`, `/en/events/calendar` (kể cả tham số lạ) trả 200. Review 8/10: `plans/reports/code-reviewer-261114-phase-08-batch-2-public-pages.md`. Giao diện 2 vòng: `plans/reports/ui-verifier-261114-phase-08-batch-2.md`.
- Đợt 3: API `public-site.e2e-spec.ts` 8 test; toàn API 67 file 436/436 (trước khi thêm `maxTrackedIps`; sau đó `public-site`, `public-events`, `permission-coverage` chạy lại 20/20); shared 90/90; Playwright 34 passed + 4 skipped có chủ đích (desktop 1280 + mobile 390); client typecheck, lint, build sạch. Review 7.5/10: `plans/reports/code-reviewer-261114-phase-08-batch-3.md`; Playwright: `plans/reports/tester-261114-phase-08-batch-3-playwright.md`.

---

## 2026-11-13 — Phase 08 lát cắt: site công khai và trang nhánh đấu (đã commit)

### Thêm
- API công khai `GET /api/v1/public/events/:slug/draws/:subEventCode?kind=main|qualifying`. Module `public-competition`, guard `SsrInternalGuard` (header `x-internal-secret`), `publicScope` (`modules/public-scope/`), serializer whitelist `toPublicBracket`. Chi tiết: [system-architecture](./system-architecture.md#site-công-khai-phase-08).
- `@kamito/shared`: `public-api.ts` (`API_GLOBAL_PREFIX`, `PUBLIC_API_SEGMENT`, `SSR_SECRET_HEADER`, `REVALIDATE_SECRET_HEADER`, `REVALIDATE_MAX_TAGS`), `public-bracket-contract.ts` (`PUBLIC_DRAW_KINDS`, kiểu `PublicBracket`).
- Client: trang `/[locale]/events/[slug]/draws/[subEventCode]` (vi, en), `lib/`, `i18n/` (`vi.json`, `en.json`), `components/bracket/`, `components/layout/`, `error.tsx`, `not-found.tsx`, `proxy.ts`.
- Client: route `POST /api/revalidate` (kiểm Host, secret, body, gọi `revalidateTag` với `expire: 0`). Route này là phần còn thiếu của phase 07.
- Env mới cho client: `REVALIDATE_ALLOWED_HOSTS`, `API_FETCH_TIMEOUT_MS`. Đã khai trong compose và `.env.example`.
- Tag mới trong `CACHE_TAGS`: `draw.unpublish`, `draw.postPublishEdit` (dùng `drawTags`, ngữ cảnh lấy qua `loadDrawTagContext`, dùng chung với `draw.publish`).

### Thay đổi
- API công khai trả `200 {data: null}` cho nội dung không công khai, thay vì 404. Lý do: Next chỉ cache response 200.
- Client gọi API bằng header `x-internal-secret` (hằng `SSR_SECRET_HEADER`). Worker gọi client bằng `x-revalidate-secret` (hằng `REVALIDATE_SECRET_HEADER`, trước là chuỗi lặp lại).
- `API_GLOBAL_PREFIX` chuyển sang `@kamito/shared`. `bootstrap-app.ts` chỉ re-export.
- Worker: payload vượt `REVALIDATE_MAX_TAGS` (200) là lỗi vĩnh viễn, không retry.
- Tên site trên header và footer lấy từ `appSettingRegistry` (giá trị mặc định), không còn từ điển cứng.

### Sửa theo review
Review `plans/reports/code-review-and-test-261113-phase-08-slice.md` (7/10, không có Critical). Đã sửa:

| Mục | Vấn đề | Cách sửa |
|---|---|---|
| H1 | Next không cache 404, nên trang đã gỡ vẫn hiện. Bỏ công bố không gửi tag | API trả 200 `{data: null}`. Bỏ công bố, thay VĐV, rút VĐV gửi tag. Có test |
| M1 | Tên site cứng, lệch AppSetting `site.name` | Lấy từ `appSettingRegistry` |
| M2 | `/api/v1/public` cứng ở client | `API_GLOBAL_PREFIX` và `PUBLIC_API_SEGMENT` dùng chung |
| M3 | Fetch không timeout, không có `error.tsx` | `API_FETCH_TIMEOUT_MS`, `error.tsx`, `cache()` của React cho metadata và trang |
| M4 | Slug rác không cache được | Hết nhờ H1 |
| L1 | `kind` có thể là mảng | Kiểm `typeof === 'string'`, có test |
| L4, L5 | Header và giới hạn tag lặp ở nhiều nơi | Đưa vào shared, worker coi vượt giới hạn là lỗi vĩnh viễn |
| L6 | Test whitelist không phủ QUALIFIER, GROUP_PLACE | Thêm unit test `toPublicSource` |
| L7 | `availableKinds.sort()` dựa thứ tự chữ cái | Theo thứ tự `PUBLIC_DRAW_KINDS` |
| L9 | Link MAIN có hai URL | Link MAIN không kèm query |
| L10 | Đếm tag trùng | Đã sửa |

Ghi chú, chưa đổi code: L2 (kiểm Host chỉ là lớp phụ, ghi rõ trong comment), L3 (`REVALIDATE_ALLOWED_HOSTS` phải khớp `CLIENT_INTERNAL_URL`, ghi trong compose). L8 (màu xám cứng trong `bracket.module.css`) chưa sửa: token chưa có màu chữ phụ, làm cùng đợt `ui-consistency` của site công khai.

### Sửa trong lúc smoke local
- Secret SSR lọt vào log: log request API in nguyên văn secret. Header SSR trong working tree có tên không nằm trong `LOG_REDACT_PATHS`. Sửa: header đặt là `x-internal-secret` (tên đã có trong danh sách che từ phase 01), đường che lấy từ `SSR_SECRET_HEADER`. Sau sửa, log hiện `***`. Lỗi chỉ có trong working tree, chưa commit.
- Test chập chờn `draws.e2e-spec.ts` (đặt suất vòng loại, có từ phase 06): test tính kết quả mong đợi bằng `${randomSeed}:qualifiers`, còn service dùng `placementSeed` ngẫu nhiên riêng (`draw-edit.service.ts:78`). Với 2 suất thì đúng 50%. Sửa: test đọc `placementSeed` từ audit. Mục này ghi "chưa sửa" trong changelog phase 07, nay đã sửa.

### Chưa xong
- Playwright `vertical-slice.spec.ts` chưa có (repo chưa có Playwright). Deploy staging chưa làm, nên mốc M1 chưa đạt.
- Chưa có trang giải, lịch, bảng xếp hạng, VĐV hay tin công khai.
- Bỏ công bố hoặc hủy giải (cấp event) chưa gửi tag. Xếp suất vòng loại và nhất/nhì bảng chưa gửi tag. Chưa kiểm `group-qualifier.service` có sửa nhánh MAIN đã công bố mà không gửi tag hay không.
- Cache Next nằm riêng từng instance client. Cần cache handler dùng chung trước khi scale.
- `API_BASE_PATH` trong `.env.example` không được API đọc (chỉ admin dùng).

### Kiểm chứng
- Số liệu lấy từ báo cáo `plans/reports/code-review-and-test-261113-phase-08-slice.md` (tester và code-reviewer chạy). Agent tài liệu không chạy lại test.
- Bản cuối: shared 86/86; API 330/330 (47 file, exit 0); `public-bracket.e2e-spec.ts` 8/8; `draws.e2e-spec.ts` 6/6 lượt xanh sau sửa; worker 34/34; client typecheck, lint, build sạch.
- Một lượt chạy chồng (script seed vô tình gộp `include`, chạy song song với tester) rớt 4 test, không ghi tên test. Hai lượt chạy riêng sau đó đều xanh, nên theo báo cáo đây là do hai lượt giẫm DB và Redis của nhau.
- Smoke local trên DB dev cục bộ (`localhost:5433`, dữ liệu thử đã dọn): trang nhánh MS và `/en` đúng nội dung; URL sai, `..`, `?draw=bad` → 404; API thiếu secret → 403; `/api/revalidate` đúng và sai theo bảng ở [system-architecture](./system-architecture.md#route-apirevalidate-ở-client-phase-08); cache: đổi DB chưa revalidate thì còn bản cũ, sau revalidate thì bản mới.
- Trình duyệt ở 390 px: `scrollWidth` 375, chỉ khung nhánh cuộn ngang. Ảnh: `plans/reports/screenshots-261113-phase-08-slice/`.

---

## 2026-11-13 — Phase 07 lát cắt: nhập tỷ số và revalidate cache (đã commit)

### Thêm
- `@kamito/competition-engine`: `validateMatchScore`, `checkGame`, `gamesToWin` (`match-score-validator.ts`). Hàm thuần, có test.
- `@kamito/shared`: `publicCacheTags`, `isValidCacheTag`, `CACHE_TAG_MAX_LENGTH`, `REVALIDATE_TAGS_JOB` (`public-cache-tags.ts`). Thêm `QueueName.Revalidate`.
- API `/api/v1/admin`: `GET /events/:eventId/matches`, `GET /matches/:id`, `POST /matches/:id/start`, `POST /matches/:id/confirm`. Chi tiết: [match-results](./match-results.md#api).
- Module `match-results` (chốt trận, khóa `Match`, đẩy người thắng vào nhánh) và module `revalidation` (`RevalidationEnqueueService` dạng global, `cache-tags.ts`).
- Worker: queue `revalidate`, `revalidate-worker.ts`, `processors/revalidate-processor.ts`. Biến mới: `CLIENT_INTERNAL_URL` và `REVALIDATE_SECRET` (bắt buộc), `REVALIDATE_TIMEOUT_MS` (mặc định 5000), `REVALIDATE_WORKER_CONCURRENCY` (mặc định 2). Compose khai hai biến bắt buộc cho worker.
- Admin: trang **Nhập tỷ số** `/results` (mục menu, quyền `matches.list`). RESULTS_OPERATOR vào thẳng trang này. Drawer nhập ván, modal "Không đến / Bỏ cuộc".
- `POST /draws/:id/publish` đưa tag `draw.publish` vào queue sau commit, có thể trả `warnings`.
- Không có migration mới. Dùng cột `Match` và bảng `Game` có từ phase 06.

### Thay đổi
- Trận chuyển sang `OFFICIAL` không còn chỉ do BYE hoặc walkover: chốt kết quả nhập tay cũng được (phase 06 ghi khác).
- Trận BYE và trận đã hủy (`isVoided`) không nhập được (409 `MATCH_STATE_INVALID`). Walkover treo chờ đối thủ không nhập được (409 `MATCH_NOT_READY`).

### Sửa theo review
Review `plans/reports/code-review-and-test-261113-phase-07-slice.md` (7,5/10, không có Critical). Đã sửa:

| Mục | Vấn đề | Cách sửa |
|---|---|---|
| H2 | Trận vòng bảng đã `isVoided` vẫn bắt đầu và chốt được | Chặn trong `assertReady` và `isReadyForResult`, bỏ khỏi danh sách nhập. Có e2e |
| M3 | Comment `cache-tags.ts` nhắc test phủ chưa có | Sửa comment; test phủ để lại cho phần còn lại của phase 07 |
| M4 | Drawer mất tỷ số đang gõ sau "Bắt đầu" | Key drawer theo `match.id`, không theo `version` |
| M5 | Lỗi từ modal "Không đến / Bỏ cuộc" bị che | Đóng modal khi gửi, lỗi hiện ở drawer. Modal mount lại nên state được reset (L14) |
| M6 | Một tag sai làm rớt cả lô | Lọc từng tag, vẫn gửi phần còn lại, trả `PUBLIC_REFRESH_DELAYED` |
| L7 | `winBy = 1` nhận tỷ số 22–21 | Chặn. Có test |

Chưa sửa (ghi nợ):
- H1: route `/api/revalidate` của client chưa có. Chờ chủ repo quyết định giữ phase 08 hay kéo lên.
- Thao tác nhánh sau công bố (xếp suất vòng loại, nhất và nhì bảng, bỏ công bố, thay và rút VĐV) chưa revalidate.
- L8: `confirm` lấy thể thức theo `round ?? draw ?? subEvent`, còn `GroupStandingsService.compute` bỏ qua `round`.
- L10: `settleDeferredWalkover` không tăng `version` của trận được điền (có từ phase 06).
- L11: `new URL('/api/revalidate', ...)` bỏ path con của `CLIENT_INTERNAL_URL`.
- L12: hằng vận hành viết cứng (timeout enqueue 2 giây, 5 lần thử, backoff 2 giây, page size 100). Theo luật `/settings`, cần chuyển thành setting hoặc nêu lý do.
- L13: picker giải lấy 100 giải rồi lọc ở client.
- L15: thiếu tag cho `match.start` (VĐV), cho VĐV thua walkover trong cascade, và `draw.publish` không có tag `match-*`. Chưa có test phủ `cache-tags`.
- Thiếu e2e: chốt đồng thời hai trận cùng bảng, cascade walkover khi đẩy nhánh, RETIRED có ván dở.

### Chưa xong
- Lịch thi đấu, session, bàn; lưu tiến độ ván dở (`save-progress`); hủy bắt đầu (`un-start`); sửa, mở lại và cưỡng chế tỷ số. Các mục này chưa có endpoint.
- Đã commit. Chưa deploy staging.
- Màn nhập tỷ số chưa thử trên trình duyệt, chưa thử ở 1024 px. Chưa chạy `ui-consistency:finding-patterns` và `verifying`.

### Kiểm chứng
- Số liệu lấy từ báo cáo tester trong `plans/reports/code-review-and-test-261113-phase-07-slice.md`, agent tài liệu không chạy lại test: typecheck, lint, build pass (chunk admin trên 500 kB chỉ là cảnh báo). ui-tokens 3/3, shared 86/86, competition-engine 209/209, api 320/320 (e2e trên Postgres local), admin 5/5, scripts 4/4.
- Worker: lần đầu rớt 2 test `media-worker.test.ts` (fixture thiếu hai biến mới), đã sửa fixture, 34/34.
- Sau sửa review: `match-results.e2e-spec.ts` 11/11, revalidation unit 3/3.
- Lỗi có sẵn, không do lát cắt: `apps/api/test/draws.e2e-spec.ts:325` đậu rớt ngẫu nhiên (test đoán hạt giống, còn service dùng `randomBytes`, `draw-edit.service.ts:78`). Chưa sửa.

---

## 2026-11-13 — Phase 06: bốc thăm, hạt giống, vòng bảng, sinh nhánh (đã commit)

### Thêm
- Package `@kamito/competition-engine`: hàm thuần, RNG có hạt. Sinh loại trực tiếp, vòng loại, vòng bảng (chia pot, lịch vòng tròn), BXH và phá hòa, xếp nhất/nhì bảng vào nhánh chính, kế hoạch rút lui. Chi tiết: [draws-and-groups](./draws-and-groups.md#engine-kamitocompetition-engine).
- Migration: `20261113030544_add_draws_rounds_matches_games` (`Draw`, `BracketPosition`, `Round`, `Match`, `Game`, `EventMatchCounter`), `20261113030600_add_groups_and_standings` (`Group`, `GroupMember`, `GroupStanding`). Chỉ thêm bảng, cột nullable và FK.
- API `/api/v1/admin`: xem trước và sinh nháp, bracket và groups, swap, publish, xóa nháp, xếp vòng loại và bảng vào MAIN, unpublish, thay và rút VĐV (có `dryRun`), sửa thể thức vòng, nhập hạng tay và tính lại BXH bảng. `suggest-seeds` trả rỗng tới phase 09. Bảng API: [draws-and-groups](./draws-and-groups.md#api).
- Admin: tab **Bốc thăm** trong hub giải (wizard sinh nhánh, bảng sơ đồ, vòng bảng, modal thao tác sau công bố có xem trước).
- Bốn setting trong nhóm `draw` trên `/settings`: `draw.defaultSeedPercent` (25 %), `draw.defaultGroupSize` (4), `draw.defaultAdvancePerGroup` (2), `draw.defaultQualifierCount` (4).
- `@kamito/shared`: `DRAW_REASON_MIN_LENGTH` (3), `DRAW_REASON_MAX_LENGTH` (500) cho lý do thao tác sau công bố.
- Chặn đổi stage hoặc rút VĐV đang nằm trong nhánh đã công bố (409 `ENTRY_IN_PUBLISHED_DRAW`), cả đơn lẻ và hàng loạt.
- Chặn import khi nội dung đã có bốc thăm (`subEventsWithLockedDraw`). Import có `override` vẫn chạy.
- Gộp VĐV: xem trước đếm số trận (trước đây trả 0).

### Thay đổi
- Mã 409 phiên bản: `DRAW_VERSION_CONFLICT` kèm `currentVersion`. Filter lỗi giữ các khóa chi tiết trong whitelist `DETAIL_KEYS`.
- `matchNo` theo giải không lùi khi sinh lại nháp, nên có khoảng trống. Đây là chủ ý.
- Trận chỉ chuyển `OFFICIAL` do BYE hoặc walkover. Nhập tỷ số là phase 07.
- Số suất vòng loại mặc định lấy từ setting `draw.defaultQualifierCount`, không còn hằng số `1` trong code.
- Không có breaking change với phase 05. Migration chỉ thêm.

### Sửa theo review
Review `plans/reports/code-reviewer-261113-phase-06-draws.md` (7/10 trước khi sửa, không có Critical). Các mục đã sửa, đối chiếu lại trong code:

| Mục | Vấn đề | Cách sửa |
|---|---|---|
| H1 | Rút VĐV vòng loại sau khi đã thắng hoặc đã vào MAIN làm đối thủ kẹt | Rút ở QUALIFYING cascade walkover sang MAIN trong cùng transaction (`cascadeToMain`). Người thắng đã rút vẫn được xếp, trận đầu thành walkover |
| H2 | Công bố nháp có VĐV đã rút hoặc thiếu VĐV mới | `assertNoStaleEntries`: 409 `DRAW_STALE_ENTRIES` kèm `withdrawnEntryIds`, `missingEntryIds` |
| H3 | BXH vẫn đánh dấu `qualified` cho VĐV đã rút | Calculator bỏ qua VĐV đã rút khi gán suất đi tiếp. Suất dồn người kế tiếp |
| H4 | `ROUND_STARTED` bỏ lọt trận LIVE có `resultType` NULL | Điều kiện đổi thành `OR [resultType null, resultType not BYE]` |
| M1 | Đổi stage VĐV đã nằm trong nhánh công bố | `guardStageChange` cho cả đơn lẻ và `setStage` hàng loạt |
| M2 | Sinh lại nháp không gửi `expectedVersion` thì ghi đè nháp của người khác | Thiếu version khi đã có nháp → 409 `DRAW_VERSION_CONFLICT` |
| M3 | Nhập hạng tay sau khi bảng đã xếp vào MAIN | `assertGroupsNotPlaced` → 409 `GROUPS_ALREADY_PLACED` |
| M4 | `randomSeed` lộ cho role chỉ đọc | `randomSeed` chỉ trả khi caller có `tournaments.update` (`canSeeSeed`) |
| M5 | Walkover treo còn sót sau bỏ công bố và đổi chỗ | Đồng bộ lại nhánh reset walkover chưa `OFFICIAL`, walkover treo theo đúng VĐV đã rút (`draw-derived-sync.ts`) |
| L1 | Số suất vòng loại mặc định bị cứng | Chuyển thành setting `draw.defaultQualifierCount` |
| L3 | Comment `matchNo` ghi "liên tục" là sai | Sửa comment theo hành vi thật (bộ đếm không lùi) |
| L9 | Giới hạn độ dài lý do lặp ở UI và server | Dùng chung `@kamito/shared` |

Chưa sửa hoặc chưa đối chiếu lại trong lần ghi tài liệu này:
- L2: `seedCount` hiển thị với nhánh MAIN lấy từ bảng bị chặn ở `size/2`. Chỉ lệch dữ liệu hiển thị và audit. Chưa đối chiếu lại.
- L4: `byStrength` chưa xáo trộn thứ tự VĐV cùng seed NULL và cùng điểm. Thứ tự đang theo id từ DB, không theo RNG. Mở.
- L6: `assertNoLockedDraw` của import đọc ngoài transaction commit (TOCTOU). Mở.
- L5, L7: chấp nhận và ghi nợ (chi phí đọc theo bảng; chưa có cache công khai để revalidate).

### Chưa xong
- Đã commit. Chưa deploy staging. Chưa chạy migration phase 06 trên staging.
- Gate G1a (vị trí hạt giống) và G1b (chia bảng, phá hòa, rút lui giữa bảng) chưa được BTC xác nhận.
- Mở, cần chủ giải chốt: khi người thắng vòng loại đã rút, hiện tự walkover ở MAIN. Có dùng lucky loser (người thua chung kết section thay vào) hay không.

### Kiểm chứng
- Tester `plans/reports/tester-261113-phase-06-full-suite.md`: `typecheck`, `lint`, `build` đều pass. `prisma migrate status` báo khớp (11 migration). `pnpm test`: 601/601 pass (engine 178, api 298). Bốn spec phase 06 (41 test) pass khi chạy riêng. Độ phủ dòng engine 99.57%.
- Cảnh báo không chặn: chunk `@kamito/admin` trên 500 kB. Một lần `imports-worker.e2e-spec.ts` không tái hiện được lỗi (chạy một lần, không có bằng chứng flake).

---

## 2026-11-12 — Phase 05: VĐV, đăng ký, import Excel (đã commit)

### Thêm
- Bốn migration: `20261112074412_add_players_pairs_competitors` (`Player`, `Pair`, `Competitor`, sequence `player_code_seq`, CHECK), `20261112074503_add_entries` (`Entry`), `20261112074532_add_import_jobs` (`ImportJob`, `ImportRow`), `20261112074553_add_player_merge` (`Player.mergedAt`, gộp VĐV).
- VĐV: `/api/v1/admin/players` (list, lookup, get, create, update). Mã VĐV = tiền tố + số từ sequence. Slug có hậu tố khi trùng.
- Cặp đôi: `/api/v1/admin/pairs` (chỉ đọc). Cặp được tạo khi đăng ký đôi.
- Đăng ký: `/api/v1/admin/sub-events/:id/entries` (thêm đơn, đôi), `PATCH /api/v1/admin/entries/:id`, `POST /api/v1/admin/entries/bulk` (rút, đổi vòng, đổi suất), `GET /api/v1/admin/events/:eventId/entry-counts`. Kiểm đăng ký (giới, tuổi theo hai cách, cặp nam nữ, sức chứa) trả 422 `ENTRY_INELIGIBLE` kèm `issues`. Ghi đè bằng lý do (ADMIN).
- Import Excel: `/api/v1/admin/imports` (tạo, tải file, xác nhận tải, kiểm tra, nhập, xem dòng, quyết định dòng `NEEDS_CONFIRM`), `GET /api/v1/admin/imports/template`. Queue `import` với hai job `validate-import` và `commit-import`, dọn file định kỳ.
- Export: `GET /api/v1/admin/exports/entries` (xlsx, stream đồng bộ).
- Gộp VĐV: `GET /api/v1/admin/players/merge/preview` và `POST /api/v1/admin/players/merge` (lý do 5 đến 500 ký tự).
- Thư viện: `exceljs` 4.4.0 (đọc và ghi xlsx) và `fflate` 0.8.3 (giải nén thử, dựng lại zip tạm). Kiểm giấy phép và bảo trì trước khi thêm, xem [code-standards](./code-standards.md#thư-viện-mới).
- Sáu setting mới trên `/settings` (nhóm players): `player.codePrefix`, `player.codeDigits`, `player.defaultCountryCode`, `player.showAge`, `entry.maxBulkItems`, `category.ageCalculation`. Bốn setting import: `import.maxFileMegabytes`, `import.maxRows`, `import.retentionDays`, `import.uploadTtlHours`.
- Admin: menu Vận động viên (Danh sách VĐV, Cặp đôi, Lịch sử import). Hub giải có tab **Danh sách** (menu dọc chọn nội dung, bảng đăng ký, thêm nhanh, hàng loạt). Modal gộp VĐV. Wizard import ba bước với chỉ báo tiến độ.
- Helper dùng chung: `@kamito/db` (`src/domain/`) và `@kamito/shared` (`normalizePersonName`, `stripDiacritics`, `ageOnEvent`, `checkEntryEligibility`, `ENTRY_IMPORT_COLUMNS`).

### Thay đổi
- Đăng ký chuyển sang `Competitor`. Entry không trỏ thẳng vào Player hay Pair.
- Thứ tự khóa cố định: advisory lock, `SubEvent` theo id, `Player` theo id. Áp dụng cho ghi entry, commit import và gộp VĐV.
- Import hai bước: validate ghi kết quả xem trước (dòng `VALID`, `ERROR`, `NEEDS_CONFIRM`). Commit đọc lại dữ liệu và khớp lại dưới khóa. Dòng `COMMITTED` không nhập lại. Lượt `FAILED` có dữ liệu được "Thử lại".
- Đổi lại file (revalidate) xóa `fileSha256`, nên lượt lỗi không thể nhập bản xem trước cũ.
- Worker commit kiểm `attemptNo` trong payload. Job cũ bị bỏ qua.
- Admin: `players.update` là quyền xem SĐT, email, ngày sinh. `RESULTS_OPERATOR` không thấy các trường này.

### Bảo mật
- **Zip bomb:** kiểm chữ ký zip, giải nén thử theo khối và đếm byte thật (`assertSafeXlsx`). Trần `IMPORT_MAX_UNZIPPED_BYTES` (chỉ env). Sau review 2, `worksheetsLast` cộng dồn kích thước khai báo của mọi entry trong central directory, nên entry chồng lấn không lọt qua (N1).
- **Ẩn PII theo vai trò:** SĐT, email, ngày sinh chỉ trả khi có `players.update`. Dòng import và export không chứa các trường này.
- **Step-up khi gộp VĐV:** `POST /admin/players/merge` có `@RequireStepUp()`. Gộp cần `players.manage`. Mọi lần gộp ghi audit `player.merge` kèm lý do.
- **Giới hạn file:** dung lượng (`import.maxFileMegabytes` kẹp theo env), số dòng (`import.maxRows`), trần giải nén, bộ nhớ worker (`WORKER_MAX_OLD_SPACE_MB`, `WORKER_MEM_LIMIT`). File tạm xóa trong `finally`.
- **Lưu giữ:** file xóa sau `import.retentionDays`. Lượt chưa tải file hết hạn sau `import.uploadTtlHours`.

### Sửa theo review
- Review đầu (H1 đến H3, M1 đến M6, L1 đến L10): đã sửa, review 2 xác nhận.
- Review 2 (N1, N2, N3): đã có trong code, đọc code ngày 2026-11-12. N1 zip bomb qua central directory chồng lấn. N2 `attemptNo` cũ có thể chạy song song. N3 "Thử lại" nhập bản xem trước cũ sau khi kiểm lại bị lỗi.

### Breaking và lưu ý cấu hình
- Bốn biến `IMPORT_MAX_FILE_BYTES`, `IMPORT_MAX_UNZIPPED_BYTES`, `IMPORT_MAX_ROWS` là bắt buộc khi boot (api và worker). Compose dùng `:?`. Thiếu thì dừng.
- `IMPORT_RETENTION_DAYS` đã bỏ. Dùng setting `import.retentionDays`.
- Compose thêm: `IMPORT_WORKER_CONCURRENCY` (1), `IMPORT_CLEANUP_INTERVAL_MINUTES` (60), `WORKER_MAX_OLD_SPACE_MB` (384), `WORKER_MEM_LIMIT` (512m).
- Nginx admin giới hạn `2m` cho route upload import. File trên 2 MB bị 413. Chưa sửa (xem [deployment-guide](./deployment-guide.md#giới-hạn-import-excel)).
- Migration chỉ thêm bảng, cột và index. Chưa áp dụng lên staging.

### Kiểm chứng
- Báo cáo tester `plans/reports/tester-261112-1436-phase-05-test-run-2.md` (chạy trên code trước các sửa N1 đến N3, báo cáo ghi prod code không đổi): build `db` và `shared` OK. Test shared 80, worker 30, admin 4/4, admin build OK. API 254/254 ở 3 lần chạy đầy đủ, một lần crash native `0xC0000409` (1/6). Turbo typecheck và lint 14/14.
- Review 2 (`plans/reports/code-reviewer-261112-1436-phase-05-review-2.md`): điểm 8/10, kèm N1 đến N3.
- Sau sửa N1–N3: worker 30/30; 2 file e2e import 31/31 (có test riêng cho từng sửa, gỡ sửa thì test rớt); API đầy đủ 37 file 257/257 (một lần chạy). Nginx admin có location riêng cho upload import theo `IMPORT_MAX_FILE_BYTES`; admin test 5/5.

### Chưa xong
- Đã commit. Chưa deploy staging. Chưa chạy migration phase 05 trên staging.
- Chưa có `cache-tags.ts` (phase 07). Hook chặn rút và import khi draw đã công bố còn trả rỗng (phase 06). Số trận trong xem trước gộp còn 0 (phase 06 và 07). Chuyển hướng 301 (phase 10).
- Chưa thử file xlsx do Excel thật tạo.
- Crash native `0xC0000409` trong test API chưa rõ nguyên nhân.
- Các việc tiếp theo: xem [development-roadmap](./development-roadmap.md).

## 2026-11-12 — Phase 04: dữ liệu gốc giải đấu, cấu hình, upload ảnh (đã commit)

### Thêm
- Ba migration: `20261112061544_add_tournament_master_data` (8 danh mục, `Event`, `SubEvent`, `Venue`, `VenueTable`), `20261112061630_add_media_assets` (`MediaAsset`), `20261112070130_add_single_default_partial_indexes` (partial unique index cho `MatchFormat` và `GroupScoringRule`). Chỉ thêm bảng và index.
- Danh mục CRUD: nhóm giải, hạng giải, nội dung chuẩn, nhóm tuổi/trình độ, thể thức trận, luật vòng bảng, địa điểm (kèm bàn, tạo nhanh nhiều bàn). Xóa khi đang dùng trả 409 `IN_USE` kèm số phụ thuộc. Ẩn bằng `isActive`.
- Giải: `/api/v1/admin/events` gồm CRUD, slug (gợi ý khi trùng), publish, unpublish, cancel, uncancel, lọc theo lifecycle, năm, loại giải, trạng thái công bố. Lifecycle suy ra từ ngày, không lưu cột.
- Nội dung thi đấu: `/api/v1/admin/events/:eventId/sub-events` gồm CRUD và tạo hàng loạt tối đa 50 mục.
- Ảnh: `/api/v1/admin/media` (intent, nội dung, complete, GET, PATCH alt text) và `/api/v1/media/public/*`. Worker xử lý queue `media` (sharp, WebP) và job dọn định kỳ. Chi tiết: [system-architecture](./system-architecture.md#upload-ảnh-phase-04).
- Rich text: sanitizer `sanitize-html` với allowlist cho `infoBody`/`infoBodyEn`. URL: `httpsUrlSchema` cho `mapUrl` và `ticketUrl`.
- Tám setting mới trên `/settings`: `event.defaultTimezone`, `event.defaultDurationDays`, `venue.tablePrefix`, `header.resultsStrip.enabled`, `home.featuredEventId`, `media.maxImageMegabytes`, `media.intentTtlMinutes`, `media.processingTimeoutMinutes`.
- Quyền `media` (chỉ ADMIN). Quyền `tournaments` cho danh mục, địa điểm và giải.
- Seed danh mục mặc định: `pnpm --filter @kamito/db seed:config`, idempotent.
- `@kamito/shared`: `slugify-vietnamese`, `lifecycle-from-dates`, `tiebreak-criteria`, `https-url` (có test).
- Nền dùng chung cho api: `common/crud/prisma-list-query.ts`, `catalog-crud.ts`, `delete-guard.ts`.
- Admin: menu Giải đấu và Cấu hình (danh mục), hub giải với tab **Thông tin** và **Nội dung thi đấu**, ô tải ảnh, ô rich text (TipTap), ô slug, hộp xác nhận hành động nguy hiểm.

### Thay đổi
- Worker: từ "chưa có processor" sang media worker dùng BullMQ (queue `media`). Worker vẫn chưa kiểm migration lúc boot.
- Admin nginx: route `/api/v1/admin/media/<id>/content` có `client_max_body_size` lấy từ `UPLOAD_MAX_IMAGE_BYTES`. Route `/api/v1/media/*` được proxy tới api. Body JSON thường giới hạn `2m`.
- Container admin yêu cầu `UPLOAD_MAX_IMAGE_BYTES`. Thiếu thì thoát khi start.
- Body JSON của api giới hạn theo `MAX_INFO_BODY` (`json-body-limit.ts`), thay vì 100 kB mặc định của Express.
- `S3_*` bắt buộc khi `STORAGE_DRIVER=s3` (mặc định). `STORAGE_DRIVER=local` dùng cho dev. `S3_INCOMING_BUCKET` là tùy chọn cho ảnh gốc.

### Breaking và lưu ý cấu hình
- `MEDIA_INTENT_TTL_MINUTES` đã bỏ. Thay bằng setting `media.intentTtlMinutes` (mặc định 15 phút).
- `S3_PRESIGN_ENDPOINT` và `S3_PUBLIC_BASE_URL` không còn được code dùng. Vẫn còn trong env schema, compose và `.env.example`.
- Slug trùng trả 422 `SLUG_TAKEN` (không phải 409), kèm `suggestion`. URL không phải https trả 422 `VALIDATION_FAILED`. Tài liệu theo quy ước 422 cho dữ liệu sai. Báo cáo tester F2 ghi spec gốc là 400; đây là quyết định cần chủ repo xác nhận.
- Migration không xóa hay đổi cột cũ. Chưa áp dụng lên staging.

### Kiểm chứng
- Theo báo cáo tester 13:29 (`plans/reports/tester-261112-1329-phase-04-test-report.md`): typecheck 10/10, lint 7/7, build 7/7. `prisma migrate status` trên DB dev: up to date. Drift check: rỗng. Unit: shared 50, worker 18, ui-tokens 3, admin 2. API: 169/169 ở hai lần chạy, một lần crash native (F1).
- Code đã đổi sau báo cáo 13:29 (nhánh sửa lỗi review). Cần chạy lại kiểm tra trước khi commit.
- Review 13:29 (`plans/reports/code-reviewer-261112-1329-phase-04-review.md`), điểm 7.5/10, không có mục Critical. Đối chiếu lại trong code (`plans/reports/project-manager-261112-1347-phase-04-sync.md`): H1, H2, M1 đến M5 đã có bằng chứng trong code. M6 còn một phần. Mục L chưa đối chiếu.

### Chưa xong
- Đã commit. Chưa deploy staging.
- Chưa kiểm sharp trên image Alpine. Chưa thử `STORAGE_DRIVER=s3` với bucket thật.
- Chưa có `cache-tags.ts` (phase 07).
- Các việc tiếp theo: xem [development-roadmap](./development-roadmap.md).

## 2026-11-12 — Phase 03: đăng nhập admin, RBAC, users, /settings, nhật ký, khung admin (đã commit)

### Thêm
- Đăng nhập bằng email và mật khẩu qua Better Auth 1.7.21. Đăng ký tắt. Không dùng plugin admin. Raw handler chỉ nhận `POST /sign-in/email` và `POST /sign-out` (`apps/api/src/modules/auth/auth-raw-handler.ts`).
- Bốn guard toàn cục, deny-by-default: session, mật khẩu tạm, quyền, step-up. Decorator `@Public`, `@RequireSession`, `@RequirePermission`, `@AllowPendingPasswordChange`, `@RequireStepUp`.
- Ma trận quyền `packages/shared/src/permissions.ts`, dùng chung cho api và admin UI. Vai trò `ADMIN`, `RESULTS_OPERATOR`.
- Chống dò mật khẩu: giới hạn theo IP, khóa tạm theo tài khoản (thời gian khóa nhân đôi), cân thời gian phản hồi. Ngưỡng nằm ở `/settings`.
- Mật khẩu tạm có hạn. Đổi mật khẩu có khóa và audit. Step-up (nhập lại mật khẩu).
- API `/api/v1/admin/users`: list, get, create, update, reset-password, revoke-sessions. Có ràng buộc ADMIN cuối và không tự khóa, tự hạ quyền chính mình.
- API `/api/v1/admin/audit-logs`: chỉ đọc, lọc theo actor, entity, action, khoảng thời gian.
- API `/api/v1/admin/settings`: GET, PUT, DELETE. 11 key sửa được, lưu bảng `AppSetting`.
- bull-board tại `/api/v1/admin/queues`, chỉ ADMIN, guard theo phiên, quyền, và Origin.
- CLI `pnpm --filter @kamito/api create-admin`: tạo hoặc khôi phục ADMIN đầu tiên.
- Migration `20261112042429_add_users_and_auth_sessions`: bảng `User`, `Session`, `Account`, `Verification`, enum `UserRole`.
- Admin (`apps/admin`): đăng nhập, đổi mật khẩu, danh sách và form người dùng, nhật ký thao tác, `/settings`, menu theo quyền, modal step-up, modal mật khẩu tạm.

### Thay đổi
- `pageSize` mặc định lấy từ setting `list.defaultPageSize` (20, khoảng 5–100). Admin đọc giá trị này từ `/auth/me`, không còn fix cứng 20.
- `page` tối đa 10 000.

### Đã sửa theo review phase 03 (2026-11-12)
- Đổi mật khẩu có khóa và audit khi sai (H1).
- Polling bull-board không làm mới phiên (M1).
- Cân thời gian phản hồi khi tài khoản bị khóa, vô hiệu, hoặc mật khẩu tạm hết hạn (M2).
- Phân trang lấy từ `/settings` (M4).
- Chặn `\` trong redirect sau đăng nhập (L6).

### Breaking và lưu ý cấu hình
- `PAGINATION_DEFAULT_PAGE_SIZE` đã bỏ khỏi `env-schema.ts`. Nếu Dokploy có khai biến này thì nó bị bỏ qua. Page size mặc định đổi ở `/settings`.
- `PAGINATION_MAX_PAGE_SIZE` và `QUERY_MAX_LENGTH` vẫn là env, đã có trong `docker-compose.yml` với mặc định 100.

### Chưa xong
- Chưa deploy staging, chưa chạy migration `20261112042429` trên staging.
- Kiểm chứng 2026-11-12: turbo typecheck/lint/build 18/18; test API 18 file / 87 (gồm 13 file e2e trên Postgres + Redis dev local), shared 20, worker 4, ui-tokens 3.
- Còn mở các mục review (M3 một phần, L2–L5, L7–L10, `@RequireStepUp` chưa gắn route). Danh sách và trạng thái: [auth-and-rbac.md](./auth-and-rbac.md#giới-hạn-đã-biết).

## 2026-11-12 — Phase 02: spike Refine, Better Auth, Next revalidate

Commits: `412ec4e`, `730b35b`, `ecfdb2f`.

- Spike B (Refine + antd), C (Better Auth + Nest), E (Next.js revalidate) đạt ở môi trường cục bộ. Spike D (phát hành Dokploy) chờ staging.
- Kết quả ghi trong `plans/reports/spike-{b,c,e}-261112-1007-*.md`.
- `730b35b`: chuyển thiết lập auth vận hành sang trang `/settings` và ghi lại quyết định auth.
- `ecfdb2f`: thêm prototype spike cho Refine, Better Auth và Next revalidate.

## 2026-11-12 — Phase 01: khung monorepo, compose, health, audit

Commits: `f030184`, `c572b16`, `ec4d782`.

- Khung monorepo pnpm + Turborepo: `apps/api`, `apps/worker`, `apps/client`, `apps/admin`, packages `db`, `shared`, `ui-tokens`, `config`.
- Docker: 4 Dockerfile, `docker-compose.yml` cho staging và production, `docker-compose.dev.yml` cho dev.
- Health endpoint (`live`, `ready`) cho api, health cho worker, client và admin.
- Migration `20261112015704_init_app_settings_audit_log`: bảng `AppSetting`, `AuditLog`.
- Chưa dựng staging trên Dokploy. Cổng ra phase 01 chưa đạt theo plan.
