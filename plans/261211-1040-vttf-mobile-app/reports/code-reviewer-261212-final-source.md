---
date: 2026-12-12
role: code-reviewer
scope: final-placement-scheduling-and-cccd-leak-heuristic-source
status: approved-source-full-root-consumer-toolchain-and-remote-ci-pending
branch: feat/mobile-dev-continuation
base: 3bfffdf1f1b87d7a168555c98383189da33f14fd
checked_at: "2026-12-12T06:32:45.004Z"
---

# Review source cuối — placement và heuristic CCCD

**APPROVED source — 9,5/10; 0 Critical, 0 Important, 0 blocker code.** Năm file thay đổi đúng phạm vi đã duyệt: ba file [placement](../phase-m2-ci-placement-stability.md), cùng heuristic và regression CCCD theo [review trước code](code-reviewer-261212-cccd-leak-heuristic.md). Cổng toàn root trên source cuối, kiểm toolchain/consumer và CI đúng SHA mới vẫn mở; review này không xác nhận phát hành.

Reviewer đã đọc diff, source, các consumer, preset/config, kế hoạch, raw RED/GREEN và final preflight. Dùng `ck-code-review`: kiểm tuân thủ trước, chất lượng và rà đối kháng trong cùng lượt độc lập. Không chạy Vitest/build/lint nặng, engine draw hoặc DB; chỉ chạy `git diff --check`, đối chiếu SHA/source và đoạn Node nhỏ kiểm regex/miền shape. Không sửa implementation, plan, E2E assertion hoặc fixture; chỉ tạo báo cáo này.

## Tuân thủ và chất lượng

| Yêu cầu | Kết quả độc lập |
|---|---|
| Engine có CPU riêng trước các package khác | Root script giữ hai filter bổ sung nhau và `&&` fail-fast, sau cùng nguyên lệnh Node script tests. `test.dependsOn` vẫn `^build`, cache test tắt. Không có cạnh yêu cầu engine test chạy lại ở lượt hai; đồ thị đã được kiểm ở review tiếp tục. |
| Không giảm miền/luật/budget | Ba hash placement khớp cả hai review trước. Đánh giá khai báo xác nhận 143 shape duy nhất, cùng thứ tự/miền baseline, 40 seed, đủ 5720 draw. RNG, forced sets, vét cạn và predicate không đổi; assertion 0/40 trực tiếp tương đương count + so forced-set cũ. File ngân sách byte-identical với HEAD, giữ 200/1000 ms; không đổi timeout/retry. |
| Chỉ sửa heuristic CCCD đã duyệt | Regex hiện hành khớp **nguyên literal candidate** của review trước. Hai boundary ngoài vẫn `[0-9a-f]`; không thêm `i`, `g`, `y` hoặc `-`. Normalization/masking và plausibility/message khớp nguyên source HEAD. |
| Loại đúng UUID hoàn chỉnh | Assertion ở giữa chỉ loại đuôi 12 số có tiền tố hex 8-4-4-4 và boundary ASCII alphanumeric hai đầu. Prefix nhận chữ hoa/thường; first-group 9 hex hoặc `x` dính trước không được miễn trừ. Suffix thừa `X`, `A`, `z`, `Extra` không được miễn trừ. |
| Giữ phát hiện ID thật trong phạm vi baseline | Test pin chữ số đầu ra, gồm standalone, JSON string/number, nhãn CCCD/identity, query, cạnh UUID và uppercase hex ngoài UUID. CCCD sau UUID vẫn được bắt đúng chữ số của CCCD; không trả nhầm đuôi UUID. HMAC lowercase, mask và độ dài 11/13+ giữ kết quả cũ. |
| Không stateful | `flags === ''`, `global === false`, `sticky === false`; test lặp `.test` và `.match` xen kẽ chuỗi không match vẫn đạt. Không thêm capture hoặc mutable state. |
| Không đổi API/privacy contract | Tìm mọi consumer chỉ thấy các test identity/import/guard API và evaluator worker, ngoài export shared. Crypto, serializer/API, fixture UUID ngẫu nhiên và assertion E2E nguyên bản không đổi. Không thêm dependency hoặc migration. |

Shared dùng TypeScript 6.0.3, Vitest 5.0.5, target ES2023/NodeNext; baseline đã dùng lookbehind. Regex candidate parse/chạy bằng Node 26.13.1 trong probe và raw GREEN của tester. Không có thay đổi cú pháp/config cần toolchain mới. Kiểm shared build/typecheck và consumer thực tế vẫn cần receipt tester; CI Node 24/Linux là cổng riêng.

## Bằng chứng RED/GREEN đã đọc trực tiếp

- `test-results/placement-ci-261212-final/cccd-red.json` và raw log: baseline heuristic **11 fail / 32 pass**, 43 test, exit 1, 06:29:15–06:29:16 UTC. 8 ca UUID bị nhận nhầm và 3 ca UUID trước CCCD trả nhầm đuôi UUID. Hash source baseline `61b0fcb6...a235f3` khớp trực tiếp `git show HEAD:packages/shared/src/cccd-format.ts`; test hash không đổi trong/sau lượt RED.
- `cccd-green.json` và raw log: **43/43**, exit 0, 06:30:42–06:30:43 UTC; hai hash đầu/cuối khớp source review. Cùng test hash RED; không đổi assertion để chuyển xanh. Có **40 ca mới**: 8 UUID, 12 ID/nhãn/cạnh UUID, 12 malformed UUID, 7 baseline exclusions và 1 repeated-state; ba normalize/mask cũ giữ nguyên.
- Các ca xác định giữ nguyên UUID thật từ log lỗi và dùng số giả lập; không thêm dữ liệu CCCD của người thật. Tests kiểm hành vi qua JSON/URL và kết quả chữ số cụ thể, không chỉ so `.source` của regex với implementation.

## Rà đối kháng

Không có phát hiện phải sửa sau khi tìm đường miễn trừ quá rộng, mất ID sau UUID, first-group dài chín hex, chữ thừa hai đầu, uppercase-HMAC widening, regex state, backtracking và bỏ/lặp suite.

Probe độc lập nhẹ duyệt 144 tổ hợp delimiter/chữ/số ở hai đầu: **0** thay đổi kết quả baseline cho ID độc lập, **0** thay đổi cho UUID có first-group dài chín hex; chỉ các UUID hoàn chỉnh có delimiter được miễn trừ. Regex chỉ có lượng lặp cố định; lookbehind xét tiền tố dài 24 ký tự, không có lượng lặp không giới hạn hoặc nhánh chồng nhau tạo ReDoS. Chi phí tìm chuỗi tăng theo độ dài input với lượng kiểm cố định mỗi vị trí. Không chạy benchmark lúc tester sở hữu CPU.

Heuristic vẫn không phải validator hay bằng chứng đầy đủ cho mọi leak: một chuỗi mang đúng hình dạng UUID được coi là UUID dù trường dữ liệu có ý nghĩa khác; lowercase-hex adjacent exclusions có từ baseline. Đây là ranh giới được duyệt, không dùng regex này để thay permission, masking, plaintext checks hoặc test encryption/AAD đã có. Các test đó được giữ nguyên.

## Snapshot và các cổng còn mở

Final preflight lúc **06:31:10.234 UTC** ghi đúng namespace fixture `kamito-tt:test`, target riêng `kamito_tt_mobile_ci_final_test`, bucket/readiness đạt và sáu hash source bên dưới. Reviewer đối chiếu lại lúc **06:32:45.004 UTC**: cả sáu hash còn khớp. Root log đã bắt đầu đúng `pnpm test`; chưa có `root-test.json` kết luận tại thời điểm kiểm.

Do root đang chạy, chỉ có thể xác nhận source khớp ở hai mốc đã đọc; **chưa thể xác nhận toàn thời gian chạy không đổi source**. Runner hiện thu source đầu/cuối và assert `sourceFilesUnchanged`; tester phải đọc receipt cuối trước khi đóng gate. Không sửa source giữa lượt; nếu cần sửa thì giữ log lỗi và kiểm lại source cuối từ đầu.

Cần receipt tester cuối cho toàn root tới Node script tests, consumer identity/import/guard/worker, shared build/typecheck, lint phù hợp và đồ thị không mất/lặp suite. RED/GREEN 43 ca không thay full root; các lượt root lỗi trước và engine 632/632 cũ không trở thành pass của source này. CI **7/7 đúng SHA mới**, native/SecureStore, HTTPS staging, thiết bị thật và M3/M4 tiếp tục mở. Không commit/push/merge hoặc đóng checklist trong lượt review.

## SHA-256 source đã review

| File | SHA-256 |
|---|---|
| `package.json` | `bcd7c0bcf852dd67a4ece86022f44cdbb6e52b0aaf2c6c3317c1fe5163a5d4a6` |
| `packages/competition-engine/vitest.config.ts` | `77d87afc40a87472bbc8531763fa4c5e12325f8da77b9f556426be8d3d6790a3` |
| `packages/competition-engine/src/group-placement-winner-byes.test.ts` | `ade7e9b6814640638a4d6c2573e90cc77e9c5cac4f76bbaf51edd7b21e3bf5e0` |
| `packages/competition-engine/src/group-placement-properties.test.ts` (không đổi) | `7d48bcb39f420c72073d5db7c8693c04d45c71f06c5a8ed3e10318cf3157b4f7` |
| `packages/shared/src/cccd-format.ts` | `24546ce74275e88fb4f19c187e57d7af3ed8307e4ef012adbf07e368490aac85` |
| `packages/shared/src/cccd-format.test.ts` | `6db406e39a23fbf29ab5948a8a1a7239bd09a505070e3dbbd40e209114a9b6ad` |
