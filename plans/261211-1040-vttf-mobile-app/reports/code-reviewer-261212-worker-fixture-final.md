---
date: 2026-12-12
role: code-reviewer
scope: worker-retention-fixture-ownership-final-source
status: approved-source-focused-green-full-root-and-remote-ci-pending
branch: feat/mobile-dev-continuation
checked_at: "2026-12-12T06:41:56.138Z"
---

# Final review — fixture retention chỉ dùng Player của mình

**APPROVED source — 9,5/10; 0 Critical, 0 Important, 0 blocker code.** Delta trong `apps/worker/src/public-mail/pending-registration-retention.test.ts` khớp [thiết kế trước code đã duyệt](code-reviewer-261212-worker-fixture-plan.md). Không sửa code trong lượt reviewer; chỉ đọc diff/source/raw receipt, đối chiếu hash và `git diff --check` (exit 0). Không chạy test/build/DB.

- Helper local đọc `registration.findUniqueOrThrow` theo ID và chỉ select `playerAId`; không còn lookup Player toàn cục hoặc fallback. `CLAIM_EXISTING` truyền `regIds[0]!` do instance fixture tự tạo; `playerAId` bắt buộc theo schema. NEW_PROFILE và payload còn lại giữ nguyên.
- Cả bốn test nghiệp vụ và toàn bộ assertion off/dry-run/apply/fee/paid/receipt/privacy/audit/idempotence/notice cũ vẫn giữ. `claimState` thêm `playerId`; ca apply đọc **saved claim thật** và đối chiếu `playerAId` của owned registration, đồng thời vẫn yêu cầu existing claim `PENDING`.
- Đối chiếu nguyên đoạn `beforeAll`/`afterAll` với HEAD: khớp từng ký tự. Claim local xóa trước teardown registration/Player; không xóa foreign claim, suppress FK, tạo Player mới hoặc thay helper cleanup chung. Config/parallelism/timeout/retry không đổi. File cuối 160 dòng.
- Ca missing-owner có Player thật tồn tại rồi yêu cầu helper reject P2025. Nó kiểm helper không mượn Player khi ownership anchor không tồn tại, không phụ thuộc thứ tự `findFirst`, timing hay mock. UUID mới dùng làm negative key; ca thành công riêng kiểm persisted linkage của owned registration.

Raw `test-results/placement-ci-261212-worker-fixture-red/worker-red.{json,log}`: **4 pass / 1 fail**, exit 1, 06:39:45–06:39:48 UTC. Ca mới thất bại vì baseline helper **resolve Player ID thay vì reject**; bốn ca nghiệp vụ đạt. Source/env bất biến theo receipt; baseline helper/test hash `417c2fd783c514cea1cd9d55ed432cf15a56c6c6711378af3f332bf460b9f366`.

Raw `test-results/placement-ci-261212-worker-fixture-green/worker-green.{json,log}`: **12/12, 2 file**, exit 0, 06:41:23–06:41:26 UTC, gồm retention năm ca và expiry bảy ca, không fail/skip. Source/env bất biến; source cuối hash khớp bảng dưới. Receipt trước có fixture chính và Redis bằng 0, sau có event/player/user/publicUser/registration-related counters đã theo dõi về 0; bảy Redis key còn lại được ghi rõ, không suy ra đã dọn toàn Redis. Không dùng focused pass làm root pass hoặc bằng chứng chắc chắn mọi kiểu tranh chấp đã được vét cạn.

Rà đối kháng không tìm thấy lỗi phải sửa: lookup khóa chính có giới hạn, fail-closed khi mất registration, không kéo dữ liệu nhạy cảm; anchor sống tới afterAll của cùng suite. FK Restrict và toàn bộ source retention sản phẩm không đổi. Không có cast/lược assertion hoặc serialization để che race. Shared/placement đã review ở [báo cáo source trước](code-reviewer-261212-final-source.md); sáu hash của phần đó vẫn khớp, không mở lại phạm vi thuật toán/CCCD.

## Hash và gate

| File | SHA-256 |
|---|---|
| `apps/worker/src/public-mail/pending-registration-retention.test.ts` | `e35195d92c6cad5764477eea2623388ac880a0bb721ebad3956d1c124e7def18` |
| `apps/worker/src/public-mail/registration-payment-expiry.fixtures.ts` (không đổi) | `41c68ca384ceaedabdc104b92d555fc9d7bfcebc2678e63de9f06b601d76a69e` |
| `apps/worker/src/public-mail/registration-payment-expiry.test.ts` (không đổi) | `897dc0725da0b4c4672d5220f59db5553c8c91d754f1587ee545b1e105ddf639` |
| `apps/worker/src/public-mail/pending-registration-retention.ts` (sản phẩm không đổi) | `5a2f39441465d9ba41ee3a6b5a607c84698c2f8871c48b54420ef8e8158409bf` |

**Còn mở:** worker/toolchain checks đầy đủ và full root entrypoint source cuối tới Node script tail, source hash đầu/cuối toàn lượt, rồi CI **7/7 đúng SHA mới**. Root isolated lỗi afterAll trước vẫn là lỗi; review/focused xanh không thay receipt cuối. Native/HTTPS staging/thiết bị thật/M3/M4 giữ nguyên. Không commit/push/merge hoặc đóng checkbox trong lượt này.
