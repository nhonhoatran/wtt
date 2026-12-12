# M2 mobile API — kiểm thử thực tế trên dev

Ngày 11/12/2026. Workspace `F:/wtt/.worktrees/mobile-dev`, nhánh `feat/mobile-dev-continuation`, nền `aef8bb69`. Phạm vi: API xác thực và trọng tài M2 trong [kế hoạch](../phase-m2-dev-umpire.md), cùng hồi quy các API web dùng chung. Không commit, merge, deploy hoặc ghi dữ liệu demo.

## Kết quả

**99 phép kiểm duy nhất/17 file đạt; 0 lỗi, 0 skip ở các lượt cuối. API lint và typecheck đạt.** Trong đó có một test browser kết nối đầy đủ Expo → Next gateway → Nest → PostgreSQL/Redis, với 16 bước kiểm chứng UI.

| Nhóm | Kết quả cuối | Bằng chứng local, Git ignore |
|---|---|---|
| Mobile session unit, mobile auth integration, mobile umpire integration, 2 test log privacy | **33/33**, 5 file, 22,18 giây | `test-results/mobile-m2-api/tests-1796984697316.log` |
| Hồi quy auth/password/session và ghi điểm web | **65/65**, 11 file, 71,57 giây | `test-results/mobile-m2-api/tests-1796984577378.log` |
| Browser qua backend thật: người xem + GAME + POINT/offline | **1/1**, 1 file, 16 bước UI, 25,41 giây | `test-results/mobile-m2-api/browser-1796985649516.log`, thư mục `test-results/mobile-m2-real-fcb6bddc-3b31-4647-94ad-7b83f31474e6/` |
| `pnpm --filter @kamito/api lint` | PASS | Lượt cuối sau bổ sung test |
| `pnpm --filter @kamito/api typecheck` | PASS | Lượt cuối sau bổ sung test |

M2 gồm 11 unit transport, 11 ca auth và 9 ca trọng tài = **31 phép kiểm**; hai phép kiểm còn lại xác minh log privacy hiện có. Browser là một integration test tuần tự với nhiều kiểm DB/UI. Không cộng các lượt chạy lặp hoặc 16 bước UI thành test Vitest riêng.

## Môi trường và cách chạy

Cấu hình gốc `F:/wtt/.env` trỏ tới DB demo ở cổng 5433; cổng đó không hoạt động lúc kiểm. Đã tạo hai container test riêng từ image đã có trên máy, bind localhost:

- PostgreSQL `127.0.0.1:35433/kamito_tt_mobile_m2_test`, container `wtt-mobile-m2-api-pg-261211`.
- Redis `127.0.0.1:36380`, container `wtt-mobile-m2-api-redis-261211`, `noeviction`.
- `APP_ENV=test`, `QUEUE_PREFIX=kamito-tt:test`; Redis riêng nên không đụng namespace dev.
- Áp đủ **47 migration hiện có**, seed catalog mặc định **chỉ trên DB test mới**. Không thêm migration.
- Wrapper ignored `test-results/mobile-m2-api/runner.mjs` nạp biến cấu hình gốc trong tiến trình rồi thay đích DB/Redis; không tạo/sửa file chứa secret. `testEnv()` được export để dùng tiếp trong preview. Mọi lượt wrapper kiểm SHA-256 `.env` trước/sau đều **không đổi**.

Các lệnh đã chạy:

```powershell
node test-results/mobile-m2-api/runner.mjs migrate
node test-results/mobile-m2-api/runner.mjs seed
node test-results/mobile-m2-api/runner.mjs test src/modules/auth/mobile-session.test.ts test/mobile-auth.e2e-spec.ts test/mobile-umpire.e2e-spec.ts src/modules/auth/auth-log-privacy.test.ts src/common/logger/logger-privacy.test.ts
node test-results/mobile-m2-api/runner.mjs test test/auth.e2e-spec.ts test/auth-surface-signed-in.e2e-spec.ts test/must-change-password.e2e-spec.ts test/change-password-lockout.e2e-spec.ts test/session-lifecycle.e2e-spec.ts test/session-idle-refresh.e2e-spec.ts test/umpire-score-entry.e2e-spec.ts test/live-point-scoring.e2e-spec.ts test/live-point-finished-lock.e2e-spec.ts test/live-point-guards.e2e-spec.ts test/match-finish-and-duration.e2e-spec.ts
node test-results/mobile-m2-api/runner.mjs browser
node test-results/mobile-m2-api/runner.mjs counts
pnpm --filter @kamito/api lint
pnpm --filter @kamito/api typecheck
```

## Hành vi đã kiểm chứng

- Đăng nhập không cần Cookie/Origin, chỉ trả giá trị session **có chữ ký**. Thiếu bearer, token thô DB, chữ ký sửa và Cookie gửi kèm đều bị từ chối.
- Toàn bộ private match surface được chặn khi thiếu bearer: list/detail/live/start/points/save-progress/finish/unfinish/confirm.
- Giới hạn đăng nhập theo IP và khóa tài khoản dùng chung với web; lỗi tài khoản không tồn tại/sai mật khẩu/vô hiệu/mật khẩu tạm hết hạn không phân biệt. Đổi mật khẩu bắt buộc trước khi xem trận, token cũ bị thu hồi khi đổi, lỗi mật khẩu giữ nguyên tài khoản. Sign-out dùng được cả khi mật khẩu tạm chưa đổi.
- Phiên bị disable/revoke/absolute expiry/idle timeout đều mất hiệu lực. Poll background không kéo dài idle. Quyền/vai trò đọc lại từ DB; hạ ADMIN xuống UMPIRE làm mất quyền cũ và không lộ trận ngoài phân công.
- Bearer mobile **không xác thực được endpoint web**; quy tắc Origin web vẫn hoạt động.
- List có phân trang, tìm số trận, event label/timezone; phân công trực tiếp ưu tiên phân công bàn. Trận của trọng tài khác bị từ chối. BYE/trận hủy/nhánh chưa công bố không xuất hiện qua list/detail/live/write.
- POINT giữ idempotency theo `clientKey`, trả state khi sai sequence, kiểm lại phân công và khóa finish. **Cả batch rollback** khi một thao tác sau có sequence sai; điểm đầu batch không lọt vào log.
- GAME start/save/confirm dùng optimistic version hiện hành. POINT đủ ván vẫn là LIVE cho đến confirm; finish không chốt kết quả. Kết quả thiếu ván/sai luật bị 422; confirm hợp lệ chuyển OFFICIAL, ghi nhận trọng tài cố định và không cho ghi thêm điểm.
- Hồi quy web kiểm cookie an toàn, đổi mật khẩu/lockout, session lifecycle/idle, phân quyền trọng tài, ghi điểm, finish/unfinish và luật chống điểm sau finish.

Bổ sung **7 ca integration có ý nghĩa** vào hai spec mobile hiện có; mở rộng thêm ca Origin để kiểm bearer không mở endpoint web. Không cần thay đổi mã nguồn API sau các lượt kiểm này. Sửa có sẵn `LivePointService.state(..., { publishedOnly: true })` được giữ nguyên: mobile live kiểm lại tính công bố trong snapshot giao dịch, web giữ mặc định cũ.

## Browser qua backend thật, chạy lại được

Mã probe được giữ trong repo:

- `apps/api/vitest.mobile-browser.config.ts` chỉ chọn `test/playwright/mobile-umpire.browser.ts`; file này nằm ngoài glob test API mặc định, không có skip ngầm.
- `apps/mobile/tests/umpire-real-flow.mjs` chạy Playwright Chromium từ package client đã có; không mock/route interception hoặc giả lập response API.
- Điều kiện bắt buộc trước khi dựng app: PostgreSQL local `*_test`, `MIGRATE_CONFIRM_TARGET` khớp, `APP_ENV=test`, `QUEUE_PREFIX=kamito-tt:test`, Redis local, `MOBILE_BROWSER_RUN=1`. Preview Expo phải chạy sẵn ở `MOBILE_PREVIEW_URL` (mặc định `http://localhost:8082`) với `EXPO_PUBLIC_SITE_URL` khớp `MOBILE_SITE_URL` (mặc định `http://localhost:3101`).
- Suite tự dựng fixture, API local `MOBILE_API_PORT` (mặc định 35431), Next dev local; từ chối reuse port đang bị chiếm. Queue/cache dùng UUID mới, dọn đúng namespace sau khi dừng server và dọn world. Credentials chỉ truyền trong môi trường child, không xuất ra log/artifact.

Với biến test đã nạp trong tiến trình, lệnh chuẩn:

```powershell
$env:MOBILE_BROWSER_RUN = '1'
pnpm --filter @kamito/api exec vitest run --config vitest.mobile-browser.config.ts
```

Lượt cuối ghi receipt `status=pass`, GAME **8 bước**, POINT **8 bước**, **0 page error**. Kiểm người xem mở danh sách giải → chi tiết → lịch có session/bàn khi chưa đăng nhập và xác nhận **0 request staff**. Luồng GAME đăng nhập mật khẩu tạm, đổi mật khẩu, chọn trận được phân, bắt đầu, nhập/lưu ván, finish/unfinish thủ công, đủ ván thì review/confirm. Luồng POINT bấm điểm, UNDO, sửa tỷ số, finish/unfinish, tắt mạng thật bằng browser context, giữ 1 điểm trên máy rồi bật mạng để retry, đủ ván thì review/confirm. Cả hai kiểm layout 390×844 và 820×1180.

Sau UI, suite đọc DB xác nhận cả hai trận OFFICIAL, đúng bên thắng/số ván/trọng tài cố định và có thời điểm kết thúc. Log POINT có đúng thứ tự POINT, UNDO, SET, POINT, POINT, SET, SET; tất cả `clientKey` duy nhất. Đây là bài kiểm ghi điểm thật trên DB test, không dựa riêng vào chữ hiện trên màn hình.

Các lượt đầu chưa đạt do chuẩn bị probe: kỳ vọng nút finish vẫn tồn tại sau ván quyết định (backend tự ghi `finishedAt`), fixture lịch thiếu `scheduledAt`, và cache cũ của lượt test trước khi dùng UUID riêng. Đã sửa harness/fixture, giữ artifact thất bại. Bản cuối đạt hai lượt liên tiếp, lần cuối 25,41 giây. Không sửa luật trận hay hạ yêu cầu để bỏ qua lỗi app.

## Dọn dữ liệu và giới hạn

Hậu kiểm sau toàn bộ test: **event/player/user/session/entry/match/MatchPoint đều 0**, **key namespace browser còn 0**, cổng **3101/35431 không còn listener**. Còn **2 audit cấu hình** do spec web cập nhật/reset setting trực tiếp; đây là DB test mới riêng, không tuyên bố toàn DB trống. PostgreSQL/Redis test được giữ chạy để phiên chính tiếp tục kiểm nếu cần; không dừng dịch vụ khác.

Biên giới M1: probe mới chỉ hồi quy phần public giải/chi tiết/lịch và layout; chưa chạy lại đủ 12 bước M1 cũ (BXH/hồ sơ/vòng bảng cần fixture riêng). Giữ bằng chứng M1 gốc, không gộp thành full M1 mới.

Có cảnh báo deprecation từ thư viện `pg` khi Prisma chạy các truy vấn cùng transaction; không có test lỗi hoặc crash ở lượt cuối. Chưa kiểm hiệu năng/tải, HTTPS/staging, thiết bị native, SecureStore trên máy thật hoặc bản cài ký. Browser offline không thay thế kiểm đóng/mở app native, screen reader hoặc mạng trên máy thật.

Không có câu hỏi backend đang chặn M2 dev. Bước tiếp theo: review cuối, đồng bộ kế hoạch và nghiệm thu thiết bị theo checklist còn mở.
