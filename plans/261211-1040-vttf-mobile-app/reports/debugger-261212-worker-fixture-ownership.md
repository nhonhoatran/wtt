---
date: 2026-12-12
role: debugger
scope: pending-retention-claim-fixture-ownership
status: diagnosed-precode-plan-approved-implementation-and-validation-pending
branch: feat/mobile-dev-continuation
---

# Worker fixture — nhận nhầm Player của suite khác

Lượt root isolated kết thúc **exit 1 lúc 06:33:59 UTC**, sau **73,35 giây**. Engine **632/632** đạt; worker có **164/164 test body đạt**, nhưng suite `registration-payment-expiry.test.ts` lỗi `afterAll`: `PlayerClaim_playerId_fkey` tại `registration-payment-expiry.fixtures.ts:96`. Đó là **suite thất bại**, không phải worker pass. Turbo fail-fast dừng API và Node script tail chưa chạy. Receipt xác nhận source/env không đổi, target Postgres mới và Redis DB1 đã trống trước chạy.

## Nguyên nhân từ source và log

- `pending-registration-retention.test.ts:29` tạo claim loại `CLAIM_EXISTING` bằng **`player.findFirstOrThrow({select:{id:true}})` không where/order**. Nó có thể lấy Player của bất kỳ fixture nào trong DB dùng chung.
- Chính file đó và `registration-payment-expiry.test.ts` đều gọi `createExpiryFixture()`, mỗi instance tạo/track danh sách Player riêng. Worker không đặt `fileParallelism:false`; hai file đã chạy đồng thời theo log, trong khoảng vài giây cùng tạo fixture.
- Expiry teardown xóa public user/registration **của mình**, rồi `player.deleteMany` đúng danh sách owned. Nếu retention claim còn tham chiếu Player đó, FK Restrict chặn xóa đúng thiết kế. Retention `afterAll` xóa claim của mình trước teardown; thứ tự không bảo đảm giữa hai file.
- PlayerClaim runtime/schema `onDelete: Restrict` là đúng. Không có căn cứ sửa constraint, bỏ cleanup failure, xóa claim của suite khác hoặc thay logic retention sản phẩm. API chạy đồng thời cũng không phải bằng chứng API gây lỗi này; consumer unscoped cụ thể nằm **trong worker**.
- Probe đọc DB sau cả hai suite dừng (**06:36:10 UTC**) thấy 12 Player `EX-...` của expiry còn lại, claim retention đã được teardown xóa; không thể tái dựng chính xác `playerId` của claim đã xóa từ snapshot cuối. Cơ chế race được source/log hỗ trợ; không giả claim ID cuối còn lại là claim gây lỗi. Còn một claim/Player `PN-...` do tiến trình khác bị fail-fast dừng cleanup, độc lập với lỗi FK đã ghi.

Raw: `test-results/placement-ci-261212-final-isolated/root-test.log`, `root-test.json`. Không chạy test, sửa source/env/DB, xóa fixture hoặc retry trong bước diagnosis.

## Thiết kế sửa tối thiểu trước code

Chỉ `apps/worker/src/public-mail/pending-registration-retention.test.ts`:

1. `CLAIM_EXISTING` phải tham chiếu Player của **registration do chính instance fixture tạo**. `regIds` đã được `beforeAll` điền từ các registration local trước mọi `claim()`; dùng `regIds[0]!` làm ownership anchor.
2. Tạo helper local nhỏ `existingClaimPlayerId(registrationId: string): Promise<string>` trong cùng file; implementation cuối:

   ```ts
   const registration = await f.prisma.registration.findUniqueOrThrow({
     where: { id: registrationId }, select: { playerAId: true },
   });
   return registration.playerAId;
   ```

3. `claim()` gọi helper **chỉ khi** `kind === 'CLAIM_EXISTING'`, gán thẳng `playerId` đã resolve. NEW_PROFILE và mọi payload/tuổi/trạng thái/retention assertions giữ nguyên. Không thêm Player hay đường cleanup mới.
4. Mở rộng `claimState` select có `playerId` để ca apply sẵn có kiểm claim existing trỏ chính xác Player của registration `regIds[0]`. Giữ yêu cầu existing claim `PENDING` sau purge.
5. Teardown claim trước teardown registration/Player giữ nguyên. Không serialization worker/Turbo, không sleep, retry, skip, nới timeout hoặc foreign-row cleanup.

## Regression đỏ/xanh xác định — không mock

Không dùng “foreign Player tạo trước chắc chắn được `findFirst` chọn”: SQL không ORDER BY không hứa thứ tự, concurrency may rủi không đủ bằng chứng đỏ.

Đề xuất tester thêm helper trước với **đúng thuật toán baseline cũ** (unscoped `player.findFirstOrThrow`, trả id), gọi từ `claim()` với registration ID đã nêu. Thêm một ca DB thật:

- Fixture `beforeAll` đã có registration/Player của chính file.
- Gọi `existingClaimPlayerId(randomUUID())` với registration không tồn tại, kỳ vọng reject Prisma **P2025**. Có thể xác nhận ID không tồn tại bằng `registration.count({where:{id}}) === 0` trước lời gọi.
- Baseline helper cũ **resolve một Player** đang có, vì bỏ qua registration ID, nên ca này đỏ **xác định**, không cần chờ race hoặc đổi thứ tự file.
- Sau root áp helper scoped mới, cùng ca reject P2025 và ca apply liên kết own Player đạt xanh. Không đổi E2E, không fake Prisma hoặc bỏ constraint.

Giải pháp khác tạo Player riêng cũng hợp lệ nhưng thêm danh sách cleanup/ownership không cần thiết khi fixture đã có owned registration. Lookup scoped tại đây đủ nhỏ và kiểm được trên DB thật.

## Kiểm chứng và review

Reviewer độc lập đã duyệt thiết kế/regression **9,5/10**, 0 blocker; root chấp nhận chẩn đoán trước implementation. Tester ghi red/green thực tế trên cùng test, chạy hai file worker liên quan cùng chế độ file mặc định để regression cleanup, worker suite/lint/typecheck thích hợp rồi full root source cuối. Không coi focused pass thay root. Nếu dùng DB/Redis mới thì giữ mọi receipt/DB đã thất bại, kiểm target `_test`/Redis trống; không xóa dữ liệu cũ để làm xanh.

Cổng CI SHA mới, native/staging/M3 vẫn mở. Chưa có thay đổi implementation trong report debugger này.
