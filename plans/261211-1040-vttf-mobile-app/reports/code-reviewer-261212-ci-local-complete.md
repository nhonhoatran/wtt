---
date: 2026-12-12
role: code-reviewer
scope: placement-cccd-worker-fixture-final-local-complete
status: approved-source-local-root-verified-remote-ci-pending
branch: feat/mobile-dev-continuation
base: 3bfffdf1f1b87d7a168555c98383189da33f14fd
---

# Review cuối — bản sửa CI M2 đã có full root local

**APPROVED — 9,5/10; 0 Critical, 0 Important, không có lỗi source chặn đóng gói.** Full root cuối đã kết thúc **exit 0**, không còn đang chạy. Có một nợ lint có sẵn được chứng minh trên baseline; không ghi targeted lint hoàn toàn xanh. CI **7/7 đúng SHA mới**, native và staging vẫn là cổng riêng.

Reviewer dùng `ck-code-review` để kiểm tuân thủ, chất lượng và rà đối kháng; chỉ đọc diff/source, kế hoạch và raw receipt/log, đối chiếu hash. Không chạy test/build/lint/DB, không sửa implementation, không stage/commit/push. Chỉ tạo báo cáo này theo vị trí báo cáo scoped của `ck-project-organization`.

## Tuân thủ và rà đối kháng

| Phần | Kết luận độc lập |
|---|---|
| Lịch chạy root | Hai filter engine/không-engine bổ sung nhau, `&&` giữ fail-fast; Node script tail giữ nguyên. `turbo.json` không đổi, test cache tắt, dependency vẫn `^build`. Receipt đồ thị ghi đủ **11 test task**, overlap rỗng, union bằng baseline; engine test chỉ chạy lượt đầu. |
| Miền placement | Khai báo SHAPES giữ cùng vòng `g=1..8`, `n=1..4`, `m=0..g-1`, điều kiện tổng ít nhất 2; đủ **143 shape × 40 seed = 5720 draw**. RNG/order, hai forced set và vét cạn 8 vị trí không đổi. Mỗi ca yêu cầu đúng 0 hoặc 40 theo forced set, không chấp nhận lỗi một phần. |
| Ngân sách | `group-placement-properties.test.ts` byte-identical với receipt/baseline, giữ **200/1000 ms** và assertion luật. `fileParallelism:false` chỉ cấp CPU riêng giữa file; không thêm timeout/retry/skip hoặc sửa thuật toán. |
| Heuristic CCCD | Chỉ loại đuôi 12 số của UUID hoàn chỉnh hex 8-4-4-4-12 với boundary ASCII alphanumeric hai đầu. Hai boundary lowercase-hex ngoài vẫn như baseline; không thêm flag `i/g/y`. ID thật sau UUID vẫn được tìm; malformed prefix/suffix không được miễn trừ. Normalization, mask, plausibility và consumer assertions không đổi. |
| Privacy và tài nguyên | Consumer của heuristic là các test identity/import/worker; không đổi auth, crypto, serializer, API whitelist hoặc payload sản phẩm. Regex dùng lượng lặp cố định, không có nhánh lặp vô hạn tạo backtracking bùng nổ. Heuristic vẫn không thay bằng chứng encryption/AAD/permission/masking. |
| Fixture worker | `CLAIM_EXISTING` dùng primary-key registration do chính instance tạo và chỉ đọc `playerAId`; không fallback Player toàn DB. Anchor tồn tại sau `beforeAll` tới `afterAll`; nếu mất thì fail P2025. Claim local xóa trước Player; không xóa foreign claim, suppress FK hoặc serialization để né race. |
| Regression fixture | Ca thiếu owned registration phải reject dù DB có Player; ca apply kiểm persisted claim trỏ đúng owned Player và giữ PENDING. Toàn bộ off/dry-run/apply/fee/paid/receipt/privacy/audit/idempotence/notice và teardown cũ giữ nguyên. |

Không tìm thấy finding source phải sửa sau khi xét bỏ/lặp suite, giảm miền seed, nới budget, miễn trừ CCCD quá rộng, trạng thái RegExp, null/anchor chưa khởi tạo và FK cross-suite. Không dependency/schema/env/route mới trong delta này.

## Bằng chứng local đã đọc trực tiếp

Nguồn raw: `test-results/placement-ci-261212-final-verified/`. `root-test.json` ghi **06:41:53.694–07:07:56.274 UTC**, **26 phút 2,580 giây**, Windows/Node **26.13.1**, **exit 0**. `sourceFilesUnchanged` và `environmentFilesUnchanged` đều true; bảy hash hiện tại khớp receipt. Raw bắt đầu đúng entrypoint `pnpm test`, có cả hai lượt Turbo và Node tail.

| Suite | Kết quả raw cuối |
|---|---|
| competition-engine | **632/632**, 49 file; Vitest **24,14 giây** |
| shared / client / mobile | **483/483** / **629/629** / **86/86** |
| ranking-engine / ui-tokens | **89/89** / **40/40** |
| worker | **165/165**, 26 file; retention 5/5 và expiry 7/7, không lỗi teardown |
| admin unit | **379/379**, không skip |
| API | **1880 đạt, 2 skip**, 306 file đạt/1 file skip; hai timing case có sẵn yêu cầu `API_TIMING=1` |
| Node script tail | **74 đạt, 1 skip**, 0 lỗi/cancel; POSIX process-group case skip đúng trên Windows |

Raw còn xác nhận identity **6/6**, import guards **7/7**, import **7/7**, worker row evaluator **11/11**; không dùng riêng CCCD 43/43 thay cho các consumer này. Trước/sau target là `kamito_tt_mobile_ci_final_verified_test`, Redis DB4 trống trước readiness. Sau lượt còn **1 Player, 1 PublicUser, 5 audit row, 4178 Redis key**; không tuyên bố toàn fixture/Redis sạch, không xóa chúng trong review.

Receipt engine/shared/worker typecheck, compile changed test/config, full root lint, invisible và graph đều exit 0. Bổ sung mới `full-typecheck.json`, `full-build.json`, `audit-high.json` lần lượt exit 0 lúc **08:18:20**, **08:19:45**, **08:20:17 UTC**, đều ghi source unchanged. Audit không high/critical, còn **4 moderate/1 low**.

## Nợ lint có sẵn và cách báo cáo

`engine-test-lint.log` cũ trả exit 0 nhưng có năm cảnh báo **File ignored because outside of base path**; receipt đó không chứng minh các file đã lint. Reviewer nêu gap và tester đã sửa phạm vi kiểm, không sửa source.

`targeted-eslint-corrected.json` và `targeted-eslint-baseline-comparison.json` dùng config `packages/config/eslint.config.mjs`, xác minh **cả 5 file không bị ignore**. Bốn file không error/warning; `packages/shared/src/cccd-format.ts:10` có đúng một `no-useless-escape` trong normalizer `/[\s.\-]/`, byte-identical với `3bfffdf1`. Baseline cùng config sinh đúng lỗi đó, `baselineMessagesMatch:true`, `noNewErrors:true`. Đây là **nợ lint baseline, không phải regression** và không chặn đóng gói delta đã kiểm. Root lint exit 0 là thật nhưng engine/shared không có script lint riêng; không nhập hai loại bằng chứng thành targeted lint xanh.

## Hash source xác nhận

| File | SHA-256 khớp receipt |
|---|---|
| `package.json` | `bcd7c0bcf852dd67a4ece86022f44cdbb6e52b0aaf2c6c3317c1fe5163a5d4a6` |
| `packages/competition-engine/vitest.config.ts` | `77d87afc40a87472bbc8531763fa4c5e12325f8da77b9f556426be8d3d6790a3` |
| `packages/competition-engine/src/group-placement-winner-byes.test.ts` | `ade7e9b6814640638a4d6c2573e90cc77e9c5cac4f76bbaf51edd7b21e3bf5e0` |
| `packages/competition-engine/src/group-placement-properties.test.ts` (không đổi) | `7d48bcb39f420c72073d5db7c8693c04d45c71f06c5a8ed3e10318cf3157b4f7` |
| `packages/shared/src/cccd-format.ts` | `24546ce74275e88fb4f19c187e57d7af3ed8307e4ef012adbf07e368490aac85` |
| `packages/shared/src/cccd-format.test.ts` | `6db406e39a23fbf29ab5948a8a1a7239bd09a505070e3dbbd40e209114a9b6ad` |
| `apps/worker/src/public-mail/pending-registration-retention.test.ts` | `e35195d92c6cad5764477eea2623388ac880a0bb721ebad3956d1c124e7def18` |

## Tiếp theo và giới hạn

Đủ điều kiện đóng gate **full root local** của bản sửa; PM/docs/Git cần đồng bộ và đóng gói đúng source này. Chỉ đóng remote gate M2 khi CI **7/7 trên commit mới**. Không coi receipt Windows/Node26 thay CI Linux/Node24, mobile browser/native hoặc HTTPS staging.

M3a đã được duyệt ở mức thiết kế [9,5/10](code-reviewer-261212-m3-plan.md), hiện **1/13 chỉ là duyệt kế hoạch**. Có thể tiếp tục implementation trên worktree riêng từ commit nền đã đóng gói/kiểm; giữ mọi yêu cầu public/staff session tách riêng, bounded gateway/QR, revocation best effort và mọi tiêu chí dev/native/staging của [phase M3a](../phase-m3-athlete-account-and-membership.md). Không có tính năng M3a nào được nghiệm thu trong review này. Không có câu hỏi sản phẩm mới trong scope `--auto`.
