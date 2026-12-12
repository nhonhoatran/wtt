# M3a — tài khoản VĐV đã xác minh, nhận hồ sơ và QR hội viên

Status: **pending implementation — thiết kế đã duyệt 9,5/10, 1/13 checklist chỉ ở bước review; chưa triển khai** (12/12/2026). [Review lại](reports/code-reviewer-261212-m3-plan.md) đã đóng ba Important ở mức thiết kế. Còn **9 mục dev và 3 cổng ngoài local**, phụ thuộc nền M2/root cuối được kiểm chứng; không đóng toàn bộ M3/M4. Nền `feat/mobile-dev-continuation`.

## Context và phụ thuộc

- [App VTTF](plan.md), [PM tiếp tục cook](reports/project-manager-261212-cook-resume.md), [quyết định VTTF D3/01c](../261204-1108-vttf-boss-feedback-priorities/decisions.md), [hội viên](../../docs/membership-fees.md), [tài khoản web](../261128-1036-public-account-mvp/plan.md), [claim](../261129-1018-player-claim-and-online-registration/plan.md).
- M1/M2 và cổng sửa CI là nền; nghiệm thu/đóng gói M3a cần M2 root cuối và CI source tương ứng đạt. Không sửa source khi tester M2 còn giữ lease/source hash; dùng worktree M3 riêng sau khi nền được đóng gói.
- Đã rà các plan chưa hoàn tất: auth/claim/hội viên cần dùng output đã có trên nhánh; không chờ nghiệm thu toàn bộ web mới viết adapter. Không sửa frontmatter plan khác vì nhiệm vụ chỉ lập phase; PM tích hợp quan hệ sau review.
- `sep-thuan.txt` không có trong inventory root/worktree; dùng yêu cầu đã ghi ở plan app. Chưa có căn cứ thêm quy trình Liên đoàn cấp tài khoản VĐV.

## Phạm vi và mục tiêu

Người có **tài khoản public đã xác minh email** đăng nhập trong app → xem yêu cầu nhận hồ sơ của mình → tìm hồ sơ công khai và gửi claim → BTC duyệt qua màn sẵn có → xem hội viên và xin mã/QR cho VĐV đã liên kết. Giao diện Việt/Anh; thêm lối **Tài khoản** từ trang chủ, giữ năm tab hiện có.

M3a chỉ có sign-in/me/sign-out; tạo tài khoản, xác minh/resend/reset, chỉnh tên, hồ sơ mới, đăng ký thi đấu/biên lai và chuyển thông báo vào app cần phase sau. Có thể hướng người dùng tới website HTTPS cố định cho khôi phục tài khoản; phiên browser độc lập, quay lại app phải đăng nhập. Không tạo WebView, deep-link token handoff hoặc tự tạo tài khoản demo.

## Công tắc và dữ liệu

| Nguồn hiện có | Hành vi M3a |
|---|---|
| `publicAccounts.enabled`, mặc định **true**, `/settings` có audit | UI lấy `PublicSiteConfig.publicAccountsEnabled`; API guard là nguồn quyết định mỗi request. Tắt → `403 PUBLIC_ACCOUNTS_CLOSED`, giữ token dormant, xóa dữ liệu tài khoản khỏi màn/RAM, chặn ghi; sign-out vẫn được phép. Bật lại → `/me` xác minh lại trước dùng. |
| `membership.feeVnd`, ngân hàng `payments.*`, năm/cửa sổ giải | Hiển thị đúng `PublicMembershipView`; không hard-code phí, năm, tiền tố hoặc suy `membership.requiredForEntry` là công tắc ẩn hội viên. |
| `Public*` auth/session/claim/membership hiện có | Không migration, không sửa API guards/quy chế/thuật toán. DTO public và ownership service giữ quyền quyết định; staff M2 không xác thực M3a. |

UI cấu hình lỗi hiển thị chưa kết nối, không tự tuyên bố công tắc đã mở. Cổng đọc M1 `/site` hiện chỉ trả tên/logo/tagline; thêm duy nhất `publicAccountsEnabled` vào whitelist hiện có, không trả toàn bộ settings.

## Kiến trúc và hợp đồng route

App → **`/api/mobile/account/v1/[...parts]` trên Next** → `callPublicAuth`/`callPublicAccount` hiện có → Nest SSR-only + public switch + verified `PublicSessionGuard` + service hiện hữu. Chỉ gateway giữ `SSR_INTERNAL_SECRET`; chỉ public instance đọc `PUBLIC_AUTH_SECRET`. Không thêm endpoint trực tiếp Nest hoặc mở rộng bearer nhân sự.

| Mobile route | Upstream hiện có | Hợp đồng |
|---|---|---|
| `POST auth/sign-in` | `POST public-auth/sign-in` | Strict `{email,password,locale}`; không bearer/cookie đầu vào. Thành công trả `{data:{token,user}}`, user theo `PublicAccountUser`. |
| `GET auth/me`, `POST auth/sign-out` | `GET public-auth/me`, `POST public-auth/sign-out` | Explicit public bearer; sign-out được dùng khi master switch tắt. |
| `GET claims`, `POST claims` | `public/account/claims` | DTO `PublicClaimView[]`/`createClaimBody`; chỉ claim hồ sơ có sẵn. |
| `GET players/lookup?q=…&purpose=claim` | `public/account/players/lookup` | q theo shared 3–80, purpose cố định claim; không partner/subEventId, query lặp/ngoài danh sách bị từ chối. |
| `GET memberships`, `POST memberships/:playerId/payment-code` | Cùng path dưới `public/account` | DTO card và chuyển khoản dạng chữ, `qrImageDataUrl: null`; không eager tạo QR. POST UUID + strict `{year?}` theo shared; năm/ownership kiểm ở API. |
| `GET memberships/:playerId/qr?year=YYYY` | `GET public/account/memberships` | Đọc mới một lần theo public session, tìm đúng UUID+năm được API trả; không thấy → 404. Chỉ một record được chọn có thể tạo một PNG; không nhận payload/scale từ caller. |

`OPTIONS` chỉ preflight; method/path/query khác bị từ chối trước forwarding. Chặn ambient `Cookie` kể cả rỗng, token trong query, credential ngoài schema, callback/upstream tùy ý. Body đọc stream tối đa **32 KiB** và JSON media type chính xác; no-store hai chiều, `credentials: omit`, không relay Set-Cookie/Location/internal headers. Mọi response JSON/lỗi có CORS không credentials/no-store và chỉ `Retry-After` số hợp lệ; browser không có cookie fallback.

**Chốt sửa helper tương thích ngược:** thêm `callerSignal?: AbortSignal` vào `PublicAuthCall` trong `lib/public-auth/public-auth-api.ts`, kết hợp với `AbortSignal.timeout(serverEnv.apiTimeoutMs())` bằng `AbortSignal.any`; không có caller signal giữ nguyên hành vi web. Gateway tạo signal tổng `AbortSignal.any([request.signal, AbortSignal.timeout(25_000)])` và truyền qua mọi call (kể cả sign-in→me hoặc logout→me), không reset tổng deadline. Giữ SSR/cookie encode/cache/redirect-manual hiện có; gateway tự từ chối mọi 3xx, non-JSON và JSON shape sai thay vì relay raw Response. Kiểm signal trước/sau encode QR đồng bộ.

Đọc **stream upstream tối đa 1 MiB trước JSON**, không chỉ tin Content-Length; cancel reader khi vượt. Đầu ra JSON gateway tối đa **1 MiB**, vượt trả lỗi an toàn `502 INVALID_UPSTREAM_RESPONSE`; không truncate list rồi trình bày là đầy đủ. DTO allowlist theo route: auth chỉ fields `PublicAccountUser` (+token duy nhất lúc sign-in); lookup chỉ id/name/club; claim chỉ id/kind/status/player/profileSlug/note/createdAt/decidedAt (không `proposed` birth/gender); membership card chỉ player/year/status/amountVnd/paidAt/code/canRequestCode/transfer chữ và nullable QR. Transfer chữ chỉ bankName/bin/accountNumber/accountName, bỏ `qrPayload`. Validate kiểu/độ dài theo shared limits trước serialize. Lỗi chỉ code thuộc allowlist public/local và field keys được route chấp nhận; không message/stack/issues tùy ý từ upstream. Hợp đồng logout dưới đây là ngoại lệ DTO auth.

## Quyết định transport cần reviewer chốt

**Đề xuất A — gateway chuyển signed public cookie thành bearer.** Từ response sign-in chỉ lấy đúng tên `PUBLIC_SESSION_COOKIE`, không match prefix; từ chối nhiều cookie session, cookie bị xóa/hết hạn/malformed. Strict URI decode **một lần**, decode lỗi phải từ chối (không dùng fallback của `parseSetCookie` web); token tối đa **2048 ký tự**, không CR/LF/space/semicolon/comma. Xác minh bằng `/me` trước trả token. Lưu signed value đã decode; `callInternalPublicApi` encode lại đúng một lần khi dựng cookie. Không nhận raw token DB hoặc ký lại token tại Next.

Backend public vẫn resolve signed session, emailVerified và expiry; giữ **30 ngày, `disableSessionRefresh: true`, không bật cookie-cache**, cùng cấu hình reset-password revocation hiện có. Tráo staff/raw token phải 401. Mutation của session cookie nhìn thấy ở **response HTTP ngoài cùng** trên route khác sign-in/sign-out → fail an toàn, ngừng dùng token và yêu cầu đăng nhập lại; clear-cookie đúng tên ở sign-out là hành vi mong đợi, không lỗi rotation. Không tuyên bố quan sát mọi mutation: guard `getSession` trả object và không relay cookie từ lời gọi nội bộ. Regression khóa giả định không-refresh/không-cache và real revocation; đổi config cần review transport lại. Credential này có quyền như cookie web, chỉ HTTPS ngoài dev, không log body/header/token.

**Logout là best effort:** `PublicAuthService.signOut` và Better Auth có thể clear-cookie/trả 200 khi xóa DB lỗi. App khóa local/hủy epoch ngay, giữ token cũ chỉ tạm trong bộ nhớ cho attempt logout+probe rồi bỏ, xóa riêng public token/RAM, không khôi phục storage và không đụng staff token/queue. Gateway không suy revocation từ 200 hoặc clear-cookie; sau attempt, probe `/me` bằng chính token đó trong deadline: **401 → `invalid-at-check`**, **200 → `still-valid`**, **403 closed/503/network/timeout → `unknown`**. DTO `{data:{ok:true,revocation:'invalid-at-check'|'still-valid'|'unknown'}}` chỉ xác nhận gateway đã xử lý attempt và kết quả probe, không chứng nhận DB đã xóa hoặc storage app đã xóa thành công. Trạng thái local do provider/storage xác nhận riêng. Request/logout hỏng hoặc chưa nhận DTO cũng là unknown; UI báo chưa xác nhận thu hồi trên server ở still-valid/unknown. Switch đóng 403 không được coi là token revoked. Muốn cam kết server mạnh hơn cần phase backend riêng, ngoài M3a.

**B — adapter bearer trực tiếp Nest** cần thêm auth/account controllers/guard, audit permission và chia sẻ service; thuận lợi khi tách mobile khỏi website nhưng phạm vi lớn hơn. **C — dùng cookie browser** giảm adapter nhưng không hoàn tất native storage và đưa ambient credentials/CSRF vào luồng; không chọn cho M3a. Lead `--auto` có thể chốt A sau review; nếu reviewer không duyệt, sửa kế hoạch trước code.

Gateway bỏ qua mọi Origin/SSR/IP header caller khi dựng upstream; IP chỉ từ helper `clientIp` với proxy tin cậy, unknown thì từ chối sign-in. Dùng API `PublicAuthRateLimiter` (`sign-in`, `account-lookup`, `account-write`) và ceiling `PUBLIC_AUTH_PAGE_POST_LIMIT` qua bucket `auth` cho gateway POST vì `/api/*` không qua page proxy. Không tắt Origin/CSRF của Better Auth; wrapper tự tạo public origin như web. Browser web-preview gọi explicit bearer và JSON preflight, không mở route verify/reset/GET token trong M3a.

## Session và giao diện

- Provider public riêng, SecureStore key `vttf.public.<origin>` trên native, memory-only web; không dùng token store/session-controller staff. Có thể tách helper kỹ thuật nhỏ sau khi test M2 chứng minh không đổi hành vi; không tổng quát hóa RBAC staff thành public.
- Restore/foreground xác minh `/me`; network/503 giữ token để thử lại nhưng khóa write, 401 xóa token+RAM; switch closed giữ token dormant nhưng đóng UI. Epoch/AbortController bỏ response thuộc tài khoản cũ; logout dùng transport riêng với token đã capture sau khi provider khóa local, kết quả cũ không được thay phiên mới. Lỗi xóa/lưu SecureStore giữ luồng khóa; không hứa đã xóa token bền khi storage trả lỗi.
- Claim UI hiển thị PENDING/APPROVED/REJECTED/REVOKED/CANCELLED từ server; chỉ APPROVED là liên kết. Tìm kiếm tường minh/debounce có hủy, không cache hồ sơ riêng, không đoán ownership từ ID/profile công khai. Gửi claim lỗi phản hồi không rõ → đọc danh sách trước thử lại; API `CLAIM_EXISTS`/cap giữ nguyên.
- Hội viên theo từng VĐV/năm: NONE/PENDING/PAID/WAIVED, amount/code/paidAt, canRequestCode/transfer do API cung cấp. Không giả đã trả khi tạo mã; sau ghi đọc lại, không queue ghi offline hoặc retry mù. Refresh sau BTC quyết định, merge hoặc revoke ownership; không hiện QR cũ khi chưa xác minh phiên/dữ liệu mới.
- QR dùng **lean-qr 2.7.4, MIT** trên Next; list/payment-code không generate ảnh. Route QR chọn đúng một record playerId+năm từ memberships vừa đọc có xác thực, tối đa **1 lần generate + 1 lần PNG encode/request**. Payload từ API phải printable ASCII **≤256 byte** (lớn hơn TLV VietQR hiện có: BIN6, account≤19, amount≤13, memo≤25); đặt correction **M cố định**, `maxVersion: 10` (**≤57 module**), pad **4**, scale **4**, nên kích thước **≤260×260 px / 67.600 pixel**. `on:[0,0,0,255]`, `off:[255,255,255,255]` explicit opaque, không default trong suốt. PNG **≤32 KiB**, data URL **≤44 KiB**, response ≤1 MiB; kiểm trước/sau từng bước. Vượt trần/lỗi encode trả record chữ đúng ownership với **`qrImageDataUrl:null`**, xóa ảnh cũ, không retry generate ở request đó. Upstream list quá trần thì lỗi toàn request, không bịa record chữ từ cache.
- Native `Image` chỉ dùng data URL RAM; không đưa `node:zlib`/Buffer vào Expo, không QR service ngoài, không persistent cache/log ảnh/token/payload/bank. QR GET chịu budget search hiện có tại gateway trước khi gọi API; IP không rõ từ chối QR, lỗi limiter/config trả unavailable. UI xin QR theo record đang mở, không fan-out mọi dòng; cancel/đổi phiên/chọn năm phải bỏ ảnh cũ.
- Nút ≥48 px, label/error/focus phù hợp; hai ngôn ngữ dùng copy riêng. Phông lớn/bàn phím/reader native và quét QR bằng app ngân hàng thật là gate riêng.

## Nhóm file dự kiến

Mọi path dưới worktree M3 mới (nền hiện tại `F:/wtt/.worktrees/mobile-dev/`); **C** tạo, **M** sửa, không xóa. >8 file cần thiết vì tách transport/session/UI và chứng minh boundary; giữ từng source file <200 dòng.

| Nhóm | File cụ thể dự kiến |
|---|---|
| Shared DTO | **C** `packages/shared/src/mobile-account-contract.ts`; **M** `packages/shared/src/index.ts` (DTO gateway/QR, không đổi contract web). |
| Next transport | **C** `apps/client/src/app/api/mobile/account/v1/[...parts]/route.ts`, `apps/client/src/lib/mobile-account-{route,request,session,qr}.ts`; **M** `apps/client/src/lib/mobile-read-route.ts` whitelist site và `apps/client/src/lib/public-auth/public-auth-api.ts` optional callerSignal + abort-composition. Reuse caller/account/rate-limit code; strict mobile parser tách khỏi cookie relay web. |
| Native session | **C** `apps/mobile/src/features/account/{api,contracts,session-controller,token-store}.ts`, `token-store.web.ts`, `session.tsx`; **M** `apps/mobile/src/app/_layout.tsx` provider và route account. |
| UI | **C** `apps/mobile/src/app/account.tsx`, `apps/mobile/src/features/account/{account-screen,sign-in,claims,memberships,membership-qr}.tsx`, `copy.ts`; **M** `apps/mobile/src/app/(tabs)/index.tsx` CTA, dùng component/design token hiện có. |
| Tests | **C** `apps/client/tests/unit/mobile-account-{route,handler,session,qr}.test.ts`, `apps/client/tests/unit/public-auth-api-signal.test.ts`, `apps/mobile/src/features/account/{api,session-controller,account-state}.test.ts`, `apps/client/tests/integration/mobile-account-real.test.ts`, `apps/mobile/tests/account-{smoke,real-flow}.mjs`; **M** unit mobile-read whitelist liên quan. |
| Tài liệu | **C** `ui-consistency-checklist-m3a.md` dưới plan app và report tester/reviewer; **M** `docs/mobile-app.md`, plan app/phase theo PM sau review. Không sửa app manifest/store identifiers, worker/schema/admin. |

## Thứ tự triển khai và kiểm chứng

1. Reviewer duyệt A và scope sign-in có sẵn; UI designer ghi finding-patterns bằng component M1/M2. Tạo worktree M3 từ commit nền đã kiểm; xác nhận phiên tester M2 không bị đụng.
2. Viết transport/session regression trước UI: encode-once cookie thực, malformed/duplicate/expiry/staff/raw-token; no-store/CORS/header/IP/limiter/switch. Logout success-envelope nhưng `/me` 200, 401, 403 closed, 503/DB/network, expected clear và response race đều có assertion riêng. Helper không caller signal vẫn giữ web headers/cache; caller aborted/đang đọc body/timeout hủy fetch, 3xx/non-JSON/oversized/invalid DTO/lỗi chỉ trả whitelist. QR test giới hạn payload/module/pixel/PNG/dataURL/response, null fallback, opaque trắng và chỉ một generation cho record chọn (list không generate).
3. Nối provider/UI sign-in → claims → memberships/QR; giữ lifecycle, unknown-result reconciliation và empty/error states. Tách API/network layer khỏi component để test chuyển tài khoản/cancel/closed/401/503 có ý nghĩa.
4. Tester riêng chạy unit mới + regression M1/M2; typecheck/lint client/mobile/shared, production client build, Expo Web/iOS/Android export + `check-mobile-export` theo workflow. Test QR kiểm PNG đọc lại thành đúng payload bằng decoder độc lập đã có nếu có; nếu chưa có, ghi giới hạn và giữ gate máy thật, không coi self-compare generator là scan pass.
5. Browser thật theo pattern `mobile-umpire-real`: DB loopback `_test` mới, print-target, migration/seed, Redis prefix riêng; worker/Mailpit sẵn có để tạo+verify user bằng luồng auth web test, không đổi DB emailVerified thủ công. Qua app gửi claim, BTC duyệt bằng service/admin UI hiện có, xin mã hai lần khớp, kiểm DB/audit và isolation tài khoản B; dọn đúng ID owned. Lease dịch vụ độc quyền; fixture mock và browser thật ghi riêng.
6. UI verifier kiểm vi/en ở 390/820 px, bàn phím/landscape/closed/error/QR; code-review độc lập, tester receipt source hash, PM sync toàn plan, docs/journal/Git. Chạy CI trên đúng SHA M3a trước đóng gate dev; local không thay native/staging.

## Checklist nghiệm thu M3a — tất cả còn mở

- [x] Reviewer duyệt transport A, encoding/signature/revocation/origin/rate-limit và phạm vi từng route; [re-review 9,5/10](reports/code-reviewer-261212-m3-plan.md), 0 Critical/Important ở mức kế hoạch. Đây chỉ là duyệt thiết kế, chưa có implementation hoặc nghiệm thu.
- [ ] UI finding-patterns/checklist được ghi; tài khoản vào từ trang chủ, browsing và tab trọng tài không yêu cầu public login.
- [ ] Gateway allowlist/no-store/bearer-only/IP/rate-limit/cookie normalization, optional callerSignal tương thích web, bounded DTO/status/media type và hủy body được kiểm unit + API thật; không lộ SSR/server config.
- [ ] Public provider restore/foreground/storage/401/503/closed/logout best-effort probe và race đạt; success-envelope không giả revocation, staff/public không đọc/xóa token của nhau.
- [ ] Sign-in user đã verified; chưa verified/credential sai/expired bị xử lý đúng, không thêm enrollment hoặc native email-token route.
- [ ] Claim lookup/create/list và toàn status, pending cap/duplicate/unknown result/ownership/alias/privacy đạt; BTC duyệt là bước riêng.
- [ ] Membership NONE/PENDING/PAID/WAIVED, năm/fee/bank thiếu, code idempotent/revoke/merge; QR chỉ record chọn, đủ caps/null/text/opaque và không fan-out đạt.
- [ ] Unit/regression/typecheck/lint/build/export/secret checker đạt; mọi skip và phạm vi test được ghi rõ.
- [ ] Browser app → Next → Nest → PostgreSQL/Redis thật đạt, gồm isolation và cleanup; UI verifier/reviewer/dev CI đúng SHA có receipt.
- [ ] PM đồng bộ đầy đủ plan app, docs/journal và Git; vẫn ghi M3 phần enrollment/deep link/registration/notifications chưa triển khai.

## Gate ngoài local — chưa được đóng bằng browser

- [ ] App cài Android/iPhone/iPad: SecureStore tách staff/public, cold start/background/logout/network, reader/phông lớn/bàn phím đạt.
- [ ] QR trên thiết bị thật quét đúng ngân hàng/số tài khoản/số tiền/nội dung bằng app ngân hàng; chưa xác nhận chuyển tiền thật từ demo.
- [ ] HTTPS staging/proxy trusted IP, publicAccounts switch, kết nối thực và privacy/SMTP vận hành được nghiệm thu; signed build/store thuộc M4.

## Rủi ro và bước sau

Signed bearer mở thêm transport credential có quyền như cookie web: exact-name/encode-once/HTTPS/no-cache, session config và logout chưa rõ phải có test; regex không thay auth. Next thiếu secret/proxy IP sai fail an toàn. Membership upstream không có take, nên gateway đọc bounded và báo lỗi khi quá 1 MiB thay vì cắt danh sách; on-demand một QR cố định pixel/byte/work bảo vệ CPU/memory, không claim đã phân trang hoặc giới hạn số ownership backend. Per-request caps không thay rate-limit/staging load check.

Sau M3a: lập phase M3b cho sign-up/consent/verify/resend/forgot/reset và native deep-link với token one-time; M3c cho đăng ký/biên lai nếu được chốt; notification cần loại thông báo/consent/device-token/delivery riêng. Không có mobile push registry/delivery được chứng minh ở source hiện tại. M4 giữ danh tính/chứng chỉ/cửa hàng và nghiệm thu thiết bị riêng.
