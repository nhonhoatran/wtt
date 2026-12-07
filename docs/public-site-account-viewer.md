# Site công khai: tài khoản người xem và đăng ký trực tuyến

> Tách từ [Site công khai](./public-site.md) ngày 2026-12-07 (nội dung giữ nguyên). Gồm sáu trang tài khoản người xem, công tắc `publicAccounts.enabled`, index/robots, liên kết VĐV, thanh toán và đăng ký đối tác/câu hỏi. Tổng quan route và các mục khác xem [Site công khai](./public-site.md).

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
