---
date: 2026-12-12
role: planner
scope: m3a-public-account-claims-membership-planning
status: revised-three-important-findings-awaiting-review
branch: feat/mobile-dev-continuation
---

# Kế hoạch M3a — tài khoản VĐV và hội viên

Đã tạo và sửa [phase M3a](../phase-m3-athlete-account-and-membership.md) theo ba Important của [review vòng 1](code-reviewer-261212-m3-plan.md), chờ review lại; chưa triển khai. Chỉ chỉnh phase/report được giao; không sửa plan.md, checklist hiện hữu, source, dependency, Git hoặc DB. Không chạy test/build trong lúc tester M2 dùng máy/dịch vụ. Áp dụng `ck-plan` và `ck-project-organization` ở chế độ lập kế hoạch/advisory; plan nằm trong kế hoạch app hiện hữu.

## Bằng chứng từ source

| Phần đã có | Hệ quả kế hoạch |
|---|---|
| `PublicAuthController` có SSR guard + master switch; `PublicSessionGuard` dùng instance public riêng và bắt buộc `emailVerified` | Không cho staff token xác thực public, không sửa guard hiện có hoặc đưa SSR secret vào Expo. |
| `createPublicAuth`: public tables/secret/cookie riêng, 30 ngày không refresh, không cookie-cache, reset-password cấu hình thu hồi phiên; sign-in trả cookie có chữ ký | Giữ config hiện có và regression; gateway chuyển signed cookie sang bearer rồi backend resolve. `PublicSessionGuard.getSession` trả object không relay Set-Cookie nội bộ, nên không claim quan sát mọi rotation. |
| `PublicAuthService.signOut` không kiểm call.status; Better Auth có thể clear cookie/200 khi DB thất bại | Logout là best effort; khóa local/xóa public storage ngay, 200 không chứng minh revoked. Probe `/me`: 401 invalid-at-check, 200 still-valid, closed403/503/network unknown; không xác nhận xóa DB từ probe. |
| `public-auth-response.ts.sessionCookiePair`, client `relay-set-cookie.ts.parseSetCookie`, `callInternalPublicApi` encode cookie | Chỉ extract exact `PUBLIC_SESSION_COOKIE`, decode một lần/encode một lần; parser web match prefix chưa đủ để lấy mobile token. Cần chứng minh `%`/`+`/`/`/`=`/duplicate/expired/clear bằng response API thực. |
| `PublicClaimsController`, `PlayerLookupService`, `PlayerClaimsService`, claim serializer | Lookup theo public alias, claim pending cap và ownership/audit đã có. UI APPROVED khác PENDING; không thêm quyền tự nhận hồ sơ hay CCCD. |
| `AccountMembershipsService`, `membership-view.ts` | Sẵn năm từ cửa sổ giải, owned-player checks/locks, idempotent code, audit, trạng thái và VietQR payload. Giữ phí/bank/canRequestCode ở server. |
| Mobile-read `/site` chỉ whitelist tên/logo/tagline | Cần thêm riêng `publicAccountsEnabled` cho UI; guard backend vẫn là nguồn quyết định. |
| `apps/client` có lean-qr 2.7.4 MIT và PNG node export; membership list không có take, PNG encode đồng bộ | Chọn route QR playerId+năm, chỉ một generation/request, không eager PNG list. Payload256B/module57/260px/PNG32KiB/dataURL44KiB/response1MiB có caps; explicit opaque trắng, nullable QR và text fallback. Node export không vào Expo. |
| `PublicAuthCall` hiện chỉ timeout, không caller signal, trả raw Response/manual redirect | Sửa helper optional `callerSignal` tương thích ngược và compose abort; gateway bounded stream trước JSON, từ chối3xx/nonJSON, schema/whitelist safe DTO/status/error. Web caller không signal có regression. |
| Mobile M2 có SecureStore staff + memory web, explicit-bearer gateway và browser flow thật | Dùng pattern kỹ thuật, public provider/key riêng; kiểm không ảnh hưởng token/queue staff. |

Đã đọc local docs của Next Route Handlers theo `apps/client/AGENTS.md`, contract auth/account/membership, API service/controller, server action/loader web, mobile session/API/layout và docs nghiệp vụ. `sep-thuan.txt` không tìm thấy bằng `rg --files --hidden` ở root/worktree; các yêu cầu được ràng theo plan app và quyết định VTTF hiện hữu. Không tự suy Liên đoàn có luồng cấp tài khoản VĐV khác.

## Phạm vi đã thu nhỏ

Lát cắt M3a: **verified-account sign-in/me/out → lookup/claim hồ sơ đã có → BTC duyệt qua luồng sẵn có → membership/code/QR**. Lối vào Tài khoản từ home, không thêm tab thứ sáu; Việt/Anh, switch/error/lifecycle/ownership đầy đủ. New-profile, chỉnh tên, sign-up/email tokens, đăng ký/biên lai, deep links và thông báo được tách sang phase sau. Vì thế M3a hoàn tất cũng không có nghĩa toàn M3 xong.

Scope >8 file do cần tách Next transport/cookie boundary, native session, UI và các test thật; không thêm backend service/class/schema. Các file và thứ tự sáu bước được liệt kê trong phase. Không chỉnh cross-plan frontmatter vì lead giao PM làm sau review; phụ thuộc source auth/claim đã có, gate final M2 và CI vẫn phải có bằng chứng riêng.

## Quyết định cần review

| Lựa chọn | Đề xuất và hệ quả |
|---|---|
| **A: Next account gateway → SSR API** | **Khuyến nghị** cho M3a; ít diff, giữ backend auth/CSRF/ownership. Signed bearer có quyền như cookie public; exact-name/encoding/expiry/rotation/revocation và no ambient credentials là điều kiện chặn review. Không dùng regex thay xác thực: backend `/me` resolve public session. |
| B: bearer public trực tiếp Nest | Hữu ích khi muốn mobile độc lập website; thêm endpoints/guard/audit và phạm vi test, cần plan khác trước code. |
| C: cookie browser/WebView | Không thỏa native storage, đổi CSRF/ambient credential boundary; không chọn cho lát cắt này. |

IP sign-in lấy theo trusted proxy helper, unknown từ chối; caller header không được tự trở thành SSR/verified IP/origin. Giữ Better Auth Origin/CSRF hiện có; POST gateway thêm ceiling auth vì `/api/*` bỏ qua page limiter. Sign-out khi switch tắt vẫn chạy, switch không thu hồi token dormant. Preview giữ token chỉ trong RAM, không tạo cookie/session handoff với browser hệ thống.

## Đáp ứng ba Important của reviewer

| Finding | Sửa trong kế hoạch, chưa phải bằng chứng implementation |
|---|---|
| I1 logout/rotation | Local logout ngay, capture token tạm cho attempt+probe rồi bỏ, không restore storage. DTO revocation `invalid-at-check`/`still-valid`/`unknown`; closed403 không chứng minh revoked; 200/clear-cookie không chứng minh DB deletion. Clear-cookie sign-out là ngoại lệ hợp lệ; chỉ bắt mutation nhìn thấy ở outer response, giữ no-refresh/no-cookie-cache và test success-envelope thất bại/race. |
| I2 QR workload/DTO | `GET memberships/:playerId/qr?year=YYYY`, một authenticated memberships read rồi chọn record, tối đa1generate/1PNG encode. List/payment-code chỉ DTO chữ, QRnull. PrintableASCII≤256B, correctionM/version≤10/module≤57/pad4/scale4/dimension≤260/pixel≤67.600, PNG≤32KiB/dataURL≤44KiB; stream+response≤1MiB. Không truncate list; vượt bound upstream là safe502; encode lỗi có đúng record chữ+QRnull. Opaque on/off explicit, API payload không do caller cung cấp. |
| I3 abort/response | `PublicAuthCall.callerSignal?:AbortSignal`, helper any(caller,timeout), gateway signal tổng25s xuyên cả chain; giữ default web headers/cookie/cache/manual redirect. Gateway từ chối3xx/nonJSON/oversized/shape sai, chỉ safe typed DTO/code/fieldkeys/headers; boundedbody trước JSON. Regression no-signal/callerabort/bodyabort/timeout và không relay credentials. |

Route QR chịu search limiter tại gateway, không fan-out mọi card, không cache/persistent image. Transfer mobile chỉ bankName/bin/accountNumber/accountName; payload nội bộ giữ ở server. Logout probe không thay chính sách auth backend; muốn bảo đảm thu hồi mạnh hơn cần phase riêng.

## Kiểm chứng và bước tiếp theo

Phase có **10 checklist dev + 3 gate ngoài local**, tất cả chưa tick. Gồm unit boundary/race, API thật qua gateway, browser app với claim duyệt/membership idempotency/isolation, regression M1/M2, lint/typecheck/build/export/secret checker và CI đúng SHA. Native SecureStore/lifecycle/accessibility, quét QR app ngân hàng và HTTPS staging được giữ riêng; không dùng browser làm chứng nhận native hoặc tự so generator thành scan pass.

Lead gửi reviewer độc lập **review lại** ba Important trước code; PM gắn link/nhãn M3a pending vào plan app, giữ tổng M1/M2 cũ riêng. Chờ tester M2 kết thúc, đóng gói nền rồi tạo worktree M3. Cook dự kiến sau review: `ck:cook F:/wtt/.worktrees/mobile-dev/plans/261211-1040-vttf-mobile-app/phase-m3-athlete-account-and-membership.md --auto` (thực thi tại worktree M3 từ nền đã kiểm).

Câu hỏi còn mở thuộc quyết định transport cho lead/reviewer, không cần hỏi lại người dùng trong phạm vi `--auto`. Việc enrollment Liên đoàn, native email links và loại thông báo chưa đủ yêu cầu để coi đã thiết kế/triển khai.
