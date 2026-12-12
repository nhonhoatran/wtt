---
date: 2026-12-12
role: code-reviewer
scope: worker-retention-fixture-ownership-precode
status: approved-plan-deterministic-red-green-and-final-validation-required
branch: feat/mobile-dev-continuation
---

# Pre-code review — ownership của fixture PlayerClaim

**APPROVED plan — 9,5/10; 0 Critical, 0 Important còn mở trong thiết kế.** [Kế hoạch debugger](debugger-261212-worker-fixture-ownership.md) xử lý đúng đường gây tranh chấp: retention tạo `CLAIM_EXISTING` trỏ tới Player bất kỳ từ DB dùng chung, trong khi expiry teardown chỉ xóa Player của instance mình. Chỉ sửa test fixture trong `apps/worker/src/public-mail/pending-registration-retention.test.ts`; không đổi sản phẩm, FK hoặc lịch chạy.

Reviewer đọc raw root isolated, source cả hai suite, fixture helper, retention sản phẩm và schema. Raw/receipt ghi engine 632/632; worker 164 test body đạt nhưng **một suite lỗi afterAll**, exit root 1. `PlayerClaim_playerId_fkey` phát sinh tại `registration-payment-expiry.fixtures.ts:96` khi xóa Player. Đây không phải receipt worker/root xanh. Không có đủ snapshot trước claim cleanup để gán chắc một ID claim cụ thể; cơ chế unscoped lookup được chứng minh từ source. Không chạy test/build/DB hoặc sửa implementation trong lượt review.

## Thiết kế được duyệt

1. Helper local `existingClaimPlayerId(registrationId: string): Promise<string>` chỉ đọc `registration.findUniqueOrThrow({ where: { id: registrationId }, select: { playerAId: true } })`, trả `playerAId`. `Registration.playerAId` bắt buộc theo schema; không cần fallback, cast nullable, Player mới hoặc query global.
2. `claim()` chỉ gọi helper khi kind `CLAIM_EXISTING`, truyền `regIds[0]!` rồi gán `playerId`. `beforeAll` đã tạo/truyền các registration local vào `regIds` trước mọi test. Đây là ID do instance `createExpiryFixture()` hiện tại track, không lấy dữ liệu từ suite khác.
3. `claimState` select thêm `playerId`; assertion apply sẵn có giữ `status: 'PENDING'` và kiểm saved `playerId` bằng `playerAId` của chính registration `regIds[0]` đọc từ DB thật.
4. NEW_PROFILE, payload/tuổi/trạng thái, toàn bộ assertion retention/fee/paid/receipt/privacy/audit/idempotence và teardown giữ nguyên. Claim local đã xóa trước khi fixture teardown xóa registration/Player; không cần sửa cleanup chung hoặc xóa claim của người khác.

Lookup theo khóa chính có phạm vi cố định, không tốn quét bảng Player và không tạo tài nguyên mới. Hai suite vẫn chạy cùng cấu hình mặc định. Không serialization, sleep, retry, skip, timeout mới, suppress afterAll hoặc nới constraint.

## Regression xác định trước sửa

Tester được duyệt bổ sung helper trước với **body baseline cũ** `player.findFirstOrThrow({ select: { id: true } })`, trả `id`; wire `claim()` qua helper và thêm assertion ownership phía trên. Tham số registration ID được truyền nhưng body baseline còn bỏ qua cho đến khi root sửa.

Thêm một ca DB thật gọi helper với registration ID không tồn tại, kỳ vọng reject Prisma **P2025**. Xác minh `registration.count({ where: { id } }) === 0` nếu dùng UUID mới. Fixture `beforeAll` đã có Player qua các registration local; vì vậy baseline lookup toàn cục luôn có kết quả và **resolve**, làm kỳ vọng rejection đỏ xác định. Không phụ thuộc PostgreSQL chọn first row theo insertion order, không cần foreign sentinel, mock/spy, lịch race hoặc sửa fixture ID của suite khác.

Root chỉ đổi body helper sang scoped lookup sau receipt RED. Cùng ca phải reject P2025; ca apply phải lưu chính xác owned Player và vẫn bỏ qua existing claim trong purge. Hai ca kiểm đường thiếu owner và owner hợp lệ; đây là kiểm invariant ownership cần để loại cross-suite FK race, không phải test mô phỏng một thuật toán sản phẩm mới.

Không ghi là đã tái hiện chính xác teardown race chỉ bằng missing-ID test: RED chứng minh helper baseline có thể bỏ qua ownership anchor. Raw root là bằng chứng FK race riêng; test body xanh cũ không chứng minh fixture cleanup an toàn.

## Rà đối kháng và gate

Đã kiểm anchor chưa điền, thiếu registration, Player nullable, deletion giữa lookup/claim, cleanup order và bỏ assertions. Với local `beforeAll`/`afterAll` hiện hành, own registration/Player sống hết suite; scoped lookup fail-closed P2025 nếu anchor mất, thay vì mượn Player khác. Các process khác cố ý xóa row không thuộc mình không phải phạm vi fix này. Helper giữ local và không export thành API.

Tester cần RED/GREEN có source hash, chạy hai file liên quan cùng chế độ mặc định, worker suite và lint/typecheck phù hợp, rồi full root source cuối. Giữ các lượt lỗi và target/Redis cũ; dùng target `_test`/Redis riêng sạch được xác minh, không xóa foreign dữ liệu để vượt test. Source bất biến trong root phải có receipt đầu/cuối. Final source review và CI **7/7 đúng SHA mới** còn mở; native/staging/M3/M4 không đổi trạng thái.

Source nền đã đọc trước regression: `pending-registration-retention.test.ts` SHA-256 `8b33277295a3e2a00df1bf635a6b95a6d59f3cd03143a5c044e2292c782b098f`; fixture helper `41c68ca384ceaedabdc104b92d555fc9d7bfcebc2678e63de9f06b601d76a69e`; retention sản phẩm `5a2f39441465d9ba41ee3a6b5a607c84698c2f8871c48b54420ef8e8158409bf`.
