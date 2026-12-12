---
date: 2026-12-12
role: code-reviewer
scope: m3a-pre-implementation-plan
status: revised-plan-approved-implementation-and-acceptance-pending
branch: feat/mobile-dev-continuation
---

# Review kế hoạch M3a — public account và hội viên

**RE-REVIEW APPROVED — 9,5/10; 0 Critical/Important còn mở ở mức kế hoạch.** Planner đã sửa đủ ba Important của vòng 1 (8,5/10), reviewer đọc lại toàn phase/report sửa và chốt transport **A** cho lát cắt M3a. Đây là duyệt thiết kế trước code, không phải nghiệm thu implementation. M2 full-root/nền ổn định, worktree M3 riêng và mọi gate kiểm chứng vẫn áp dụng; không sửa source khi tester giữ snapshot. Không cần thêm quyền/nghiệp vụ hoặc hỏi lại chủ repo trong `--auto`.

## Kiểm lại sau sửa

Source kế hoạch đã duyệt có SHA-256 **`233029cae66cd61689390339a57aa060edca1604896501c48b49b25a8d889b4f`**. Đã đọc phase và planner report mới, đếm trực tiếp **13 checkbox mở, 0 đóng**; không sửa hai file đó. Các phát hiện dưới đây giữ làm lịch sử vòng 1 và được giải quyết ở thiết kế như sau:

| Finding | Thiết kế sửa đã đạt |
|---|---|
| I1 logout/rotation | Local khóa/xóa riêng public storage ngay, token chỉ tạm cho attempt/probe, không phục hồi. DTO `invalid-at-check`/`still-valid`/`unknown` đúng ý nghĩa; 200 và clear-cookie không chứng minh DB deletion, 403 closed không chứng minh revoked. Sign-out clear-cookie được miễn quy tắc rotation; giới hạn quan sát outer response và config không-refresh/không-cache ghi rõ. Test success-envelope còn sống, lỗi/closed và race đã liệt kê. |
| I2 QR tài nguyên/privacy | Route chọn đúng một playerId+năm từ một memberships read có auth; list/code trả QR null, bỏ payload khỏi DTO. Tối đa một generate/encode, payload ASCII≤256B, version≤10/module≤57, correction M, pad4/scale4/≤260px, PNG≤32KiB/dataURL≤44KiB, stream/response≤1MiB; không truncate list. Explicit opaque black/white, fallback đúng record dạng chữ/QR null, limiter/no fan-out/cancel/không lưu cache đã rõ. |
| I3 caller abort/response DTO | `PublicAuthCall.callerSignal` optional tương thích ngược, compose timeout và caller; gateway tổng25s không reset khi chain call. Đọc bounded stream trước JSON, từ chối3xx/nonJSON/shape sai, allowlist DTO/code/fieldkeys/headers; regression web không signal cùng abort/timeout/body/encoding/status đã có. |

Giữ chú ý implementation: giới hạn payload 256B đủ cho builder VietQR hiện có (TLV đã đọc); scale/correction phải lấy cố định server, không caller. No-store không tự bảo vệ log hay native Image cache: code vẫn phải giữ payload/ảnh trong RAM, xóa khi đổi phiên/record và không log. Ranh giới tin cậy IP phụ thuộc reverse proxy và kiểm staging, không được suy từ CORS. Không có blocker mới sau re-review này.

## Phạm vi và bằng chứng

Rà [phase M3a](../phase-m3-athlete-account-and-membership.md) và [report planner](planner-261212-m3-continuation.md) với auth instance/service/controller/guard, cookie helpers, public account claim/membership service/DTO, limiter/proxy, mobile staff transport/storage và source thư viện đã cài. Đã đọc `apps/client/AGENTS.md` cùng local Next docs Route Handlers, cookies và runtime. Chỉ đọc file; không chạy test, build, DB, HTTP, dependency install hoặc tác vụ CPU nặng; không sửa source/plan/Git.

**Các giả định đã xác nhận:**

- Public auth có instance, secret, bảng và cookie riêng (`__Secure-kamito-public.session_token`), phiên 30 ngày với `disableSessionRefresh: true`, không bật cookie-cache. `PublicSessionGuard` resolve signed cookie qua public instance, bắt buộc emailVerified; raw DB token hoặc signed staff token không đủ xác thực. Reset-password cấu hình thu hồi phiên.
- `callInternalPublicApi` encode `sessionCookie` đúng một lần, chỉ dựng cookie public và SSR secret từ cấu hình server. `parseSetCookie` hiện chỉ lọc prefix và fallback khi URI decode lỗi; mobile phải dùng exact-name/strict decode riêng, không coi helper này là parser credential hoàn chỉnh.
- Guard API giữ switch trước auth/account validation; sign-out là ngoại lệ được phép khi đóng. Sign-in giữ limiter IP và Origin/CSRF của Better Auth bằng origin server. Claim lookup/create, ownership/alias/privacy, pending cap, khóa/audit, năm/fee/bank/idempotent membership code đều đã có trên backend.
- `/api/*` không được page proxy limiter bảo vệ; thêm POST ceiling `auth` ở gateway là cần thiết. `clientIp` chỉ đáng tin khi reverse proxy thay header và Next không truy cập trực tiếp; giữ gate HTTPS/trusted-proxy riêng.
- Lean-qr 2.7.4 đã có trong client, export Node có `toPngDataURL`, dùng `Buffer`/`node:zlib`; không được đi vào Expo bundle. Phạm vi verified sign-in → claims → membership/QR là một lát cắt M3a; enrollment/email links/registration/push/M4 phải giữ pending.

## Vòng 1 — Important 1, đã xử lý ở kế hoạch sửa

**Vị trí kế hoạch:** mục transport, dòng 46 và lifecycle sign-out. **Source:** `apps/api/src/modules/public-auth/public-auth.service.ts:64`, `apps/api/node_modules/better-auth/dist/api/routes/sign-out.mjs`.

`PublicAuthService.signOut` không kiểm `call.status`: cả khi `callAuth` trả 500, nó vẫn clear cookie và trả `{data:{ok:true}}`. Thư viện Better Auth cũng catch lỗi đọc/xóa session rồi clear cookie/200. Vì vậy 200 và Set-Cookie xóa **không chứng minh** token đã bị thu hồi. Plan hiện chỉ nói báo lỗi khi server không xác nhận, chưa mô tả tình huống success envelope nhưng revocation thất bại.

**Sửa kế hoạch:**

1. Sign-out luôn khóa local ngay, hủy request/epoch và xóa đúng public token/RAM; không xóa staff token/queue. Dùng bản token chỉ trong bộ nhớ cho attempt thu hồi, không khôi phục token vào storage khi lỗi.
2. Ghi hợp đồng revocation **best effort / chưa xác nhận**. Khi switch mở, có thể kiểm `/me` sau sign-out: chỉ 401 mới là bằng chứng token không dùng được tại lúc kiểm. 200 nghĩa token còn sống; 503/network nghĩa chưa rõ. Khi switch đóng, `/me` trả 403 không chứng minh thu hồi; UI phải diễn đạt đúng giới hạn, không tuyên bố server đã thu hồi chỉ từ 200 sign-out. Nếu cần cam kết mạnh hơn, đó là thay đổi backend riêng, ngoài M3a tối thiểu.
3. Ngoại lệ rõ cho clear-cookie đúng tên trên **sign-out**; quy tắc “mọi route không sign-in xoay/clear cookie → lỗi” hiện bắt luôn hành vi logout hợp lệ. Với route khác, fail an toàn khi thấy mutation, nhưng không hứa quan sát mutation do guard nội bộ: `PublicSessionGuard` gọi `getSession` dạng object, không relay Set-Cookie của lời gọi đó ra controller. Giữ cấu hình không-refresh và regression để khóa giả định hiện hành.
4. Test riêng success-envelope nhưng token vẫn `/me` 200, transport/DB failure, closed-switch 403, cookie clear hợp lệ và logout/response race. Không hạ assertion của backend hiện có.

## Vòng 1 — Important 2, đã xử lý ở kế hoạch sửa

**Vị trí kế hoạch:** QR trong mục Session/UI và rủi ro cuối phase. **Source:** `apps/api/src/modules/public-account/memberships/account-memberships.service.ts:46`, `packages/db/src/domain/account-link-locks.ts:27`, `apps/client/node_modules/lean-qr/extras/node_export.mjs:1`.

Membership list không có `take` và trả tích owned-player × năm; không có trần APPROVED ownership bảo đảm danh sách nhỏ. `toPngDataURL` chạy vòng pixel và `deflateSync` đồng bộ. Thêm PNG vào mọi dòng khiến request đọc không hạn chế có chi phí mới theo số hội viên. “Đo kích thước” sau code chưa là thiết kế chặn tài nguyên. PNG export còn mặc định `off=[0,0,0,0]` (trong suốt), không phải nền trắng mà plan hứa.

**Sửa kế hoạch:**

1. Chốt một QR của **playerId + year đang chọn** mỗi request, không eager render PNG cho cả list. Chọn allowlist route/query rõ ràng trước code; API vẫn xác nhận ownership bằng DTO vừa đọc, không endpoint nhận `qrPayload` hay upstream tùy ý.
2. Ghi trần cứng cho payload ASCII, số module, scale/dimension, PNG/data-URL, tổng response và số lần generate mỗi request. Có thể dùng mức kỹ thuật bảo thủ dựa trên payload VietQR hiện tại; planner phải ghi giá trị/điều kiện và test vượt trần, không chỉ đặt lời nhắc đo. Bounded đọc response trước JSON; không silently truncate danh sách rồi trình bày như đầy đủ.
3. Explicit `on` đen, `off` trắng **opaque**, pad 4, scale nguyên cố định từ server; không nhận scale/padding từ caller. QR lỗi/quá trần trả `qrImageDataUrl: null` và vẫn có thông tin chuyển khoản dạng chữ của đúng record; không tái dùng QR cũ. Không log payload/PNG/token hoặc persistent cache.
4. DTO mobile chỉ gồm fields cần dùng, nullable QR có hợp đồng rõ; no-store với `credentials: omit`, không lấy cache public/shared loader cho account. Independent decoder nếu có là bằng chứng đọc payload; test máy thật vẫn riêng.

## Vòng 1 — Important 3, đã xử lý ở kế hoạch sửa

**Vị trí kế hoạch:** hợp đồng route dòng 40 và nhóm Next transport. **Source:** `apps/client/src/lib/public-auth/public-auth-api.ts:13`, `:29`, `:42`.

Plan yêu cầu hủy theo caller và deadline nhưng `PublicAuthCall` chưa có `signal`; helper hiện chỉ dùng `AbortSignal.timeout`. Chỉ import helper như cũ không đáp ứng hợp đồng. `redirect: manual` không tự báo lỗi cho 3xx và helper trả raw `Response`; gateway cần tự enforce trạng thái/media type/DTO, không đọc JSON không giới hạn rồi relay nguyên body.

**Sửa kế hoạch:** chốt một lựa chọn nhỏ: thêm `signal?: AbortSignal` tương thích ngược vào `PublicAuthCall`, kết hợp caller + timeout bằng `AbortSignal.any` trong helper; hoặc mobile transport riêng giữ chính xác cơ chế SSR/cookie server. Liệt kê file helper sẽ sửa và regression web cho caller vắng signal, caller aborted, timeout, 3xx bị từ chối, non-JSON, oversized body, error/validation fields whitelist và header không rò. Không truyền tùy ý caller Origin/Cookie/SSR/IP header vào upstream. Mọi JSON response gateway (kể cả lỗi) phải có CORS/no-store/Retry-After đúng hợp đồng; không trả credentials trong lỗi.

## Bước tiếp theo và gate

Kế hoạch sửa được duyệt; giữ **13/13 checkbox chưa đóng** và phase `pending` tới khi có công việc/bằng chứng tương ứng. Giữ M2 full-root/nguồn nền ổn định trước tạo worktree M3, và CI đúng SHA M3a trước nghiệm thu dev. Không dùng review kế hoạch, browser local hoặc source M1/M2 để đóng native/staging/QR scan/M3 toàn phần.

Không có blocker khác được xác định trong phạm vi lập kế hoạch này. Báo cáo duyệt thiết kế M3a có điều kiện nền nêu trên; không tự đóng checklist hoặc nghiệm thu source chưa triển khai.
