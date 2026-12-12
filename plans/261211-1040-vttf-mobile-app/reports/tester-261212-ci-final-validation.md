---
date: 2026-12-12
role: tester
scope: placement-ci-and-cccd-regression-final-validation
status: local-root-and-quality-completed-remote-ci-open
branch: feat/mobile-dev-continuation
baseline: 3bfffdf1f1b87d7a168555c98383189da33f14fd
---

# Kiểm chứng tiếp tục cổng CI M2

**Cổng root local đã đạt:** nguyên lệnh `pnpm test` kết thúc **exit 0** trên source cuối, **06:41:53.694–07:07:56.274 UTC ngày 12/12**, thời gian **26 phút 02,580 giây**. Không có test lỗi; ba skip sẵn có được ghi riêng bên dưới. Lượt kiểm độc lập lúc **08:16–08:21 UTC** đối chiếu log/receipt và hash; không chạy lại full root. Full typecheck/build/audit-high bổ sung đã hoàn tất. Chưa commit/push hoặc xác nhận CI SHA mới trong nhiệm vụ tester này.

## Kết quả root cuối và danh tính source

Artifact: `test-results/placement-ci-261212-final-verified/`, gồm `root-test.{json,log}`, `preflight.json`, `receipt-verification.json` và quality receipts. Runtime **Windows/Node 26.13.1**; không thay bằng chứng Linux/Node 24 trên CI. Log có **334913 byte**, khớp receipt; SHA-256 `21070508b1d599ae0cf3e8d523fb8490c48dda94b4a1c7c7d5c0c963be9c627a`.

| Suite trong cùng lượt root cuối | Kết quả |
|---|---|
| competition-engine | **632/632**, **49/49 file**, Vitest **24,14 giây**, Turbo **25,525 giây**; budget **200/1000 ms** giữ nguyên |
| shared | **483/483**, **61/61 file**, gồm CCCD **43/43** |
| client | **629/629**, **91/91 file** |
| mobile | **86/86**, **9/9 file** |
| ranking-engine | **89/89**, **8/8 file** |
| ui-tokens | **40/40**, **4/4 file** |
| worker | **165/165**, **26/26 file**, cả test body và teardown đạt; retention **5/5**, expiry **7/7** |
| admin Node tests | **379/379**, **0 fail/skip/cancel** |
| API | **1880 đạt / 2 skip / 0 lỗi**; **306 file đạt / 1 skip**, tổng **307 file** |
| Node script tail | **74 đạt / 1 skip / 0 lỗi**, **0 cancel**, tổng **75 test** |

Hai API skip thuộc `test/draw-placement-timing.e2e-spec.ts`, vốn opt-in với `API_TIMING=1`; không bật trong lượt này. Node skip là test POSIX process-group trong `scripts/admin-full-flow.test.mjs:191`, vốn bỏ qua trên Windows. Không thêm skip/retry, nới timeout/budget, sửa E2E assertion hoặc tắt guard. `player-identity.e2e-spec.ts` **6/6**, `player-identity-inert` **2/2**, `imports-worker` **24/24**, `publishing` **5/5**, `job-health` **5/5** và `health` **4/4** đều đạt trong root cuối.

Preflight xác nhận DB mới `127.0.0.1:35433/kamito_tt_mobile_ci_final_verified_test`, **47 migration**, fixture chính/migration pending/activeOther **0**; Redis logical DB **4**, **0 key trước readiness**, literal prefix `kamito-tt:test`, bucket HTTP **200**, readiness database/migrations/Redis/storage up. Receipt xác nhận **7 source hash và 3 file môi trường không đổi** từ đầu tới cuối; kiểm hash độc lập hiện tại tiếp tục khớp cả 10, root `.env` trong worktree vẫn vắng. Không đọc/in credential hoặc sửa dotenv.

`coverage-graph.json` chứng minh **143 shape × 40 seed = 5720 draw**, thứ tự input/seed và forced sets khớp baseline. Hai lượt Turbo có tập task test bằng đúng baseline, **giao rỗng**, engine chạy đúng một lượt trước phần còn lại; Node script tail giữ nguyên và đã thực sự chạy. Test cache tắt; cache hit của build không được tính thành lượt chạy test mới.

Sau root: activeOther/event/user/session/entry/match/matchPoint/migration pending **0**, nhưng còn **1 Player, 1 PublicUser, 5 AuditLog và 4178 Redis key** trên target test riêng. Không tuyên bố cleanup toàn DB/Redis sạch hoặc tự xóa dữ liệu để làm xanh. Các target/bằng chứng lỗi và queue trước được giữ nguyên.

## Hồi quy CCCD đỏ/xanh

Chỉ bổ sung `packages/shared/src/cccd-format.test.ts` trước khi lead sửa heuristic. Giữ nguyên E2E/privacy assertions, normalization, mask, keys và fixture ID ngẫu nhiên. Bộ xác định gồm UUID thực gây lỗi, uppercase/JSON/URL/public slug; ID giả lập dạng chữ/số/nhãn; ID sau UUID; malformed UUID; boundary lowercase/uppercase baseline; mask/độ dài và gọi lặp không stateful.

| Lượt | Kết quả | Bằng chứng |
|---|---|---|
| Baseline đỏ | **32 đạt / 11 lỗi**, 43 test, exit 1 | `test-results/placement-ci-261212-final/cccd-red.{log,json}` |
| Source lead sửa | **43/43**, exit 0 | `test-results/placement-ci-261212-final/cccd-green.{log,json}` |

Hai receipt đều xác nhận hash source không đổi trong lượt chạy. Đỏ nhận đuôi decimal của UUID `fe7a6229-93d9-466b-b443-224565067976`; với JSON chứa UUID và CCCD, baseline còn dừng ở UUID trước ID thật. Green chạy đúng cùng file test. Đây là regression heuristic, không phải bằng chứng riêng thay cho privacy E2E đầy đủ.

## Lịch sử root lỗi và cách ly dịch vụ

Lượt `placement-ci-261212-final` bắt đầu theo chỉ dẫn GO, sau đó bị dừng khi nhận HOLD về queue Redis cũ. Chỉ có script banner trong log root (181 byte), không kết quả suite. DB mới đã migrate/seed và được giữ nguyên; không dùng lại hoặc xóa. Receipt `root-interrupted.json` ghi **interrupted**, không phải pass/fail kiểm thử.

Sau debugger kiểm, lead cho phép lượt mới ở `test-results/placement-ci-261212-final-isolated/`:

- Fresh DB `127.0.0.1:35433/kamito_tt_mobile_ci_final_isolated_test`; guard từ chối reuse; 47 migration và config seed đạt; mô hình chính rỗng, không session DB khác, không migration pending.
- Redis URI `/1` chọn logical DB trống, `dbsize=0` được assert **trước** readiness/root; giữ chính xác `QUEUE_PREFIX=kamito-tt:test` cho publishing guard. Không flush/delete queue cũ hoặc sửa dotenv.
- Authenticated S3 `HeadBucket=200`; readiness database/migrations/Redis/storage up, worker degraded đúng contract.
- Root chạy nguyên `pnpm test`, Windows/Node **26.13.1**, 06:32:46–06:33:59 UTC, **exit 1**. Không thay source trong lượt; sáu hash source và ba file môi trường được giữ nguyên theo `root-test.json`.

| Suite đã hoàn tất trong root | Kết quả |
|---|---|
| competition-engine | **632/632**, 49 file, Vitest 24,55 giây, Turbo 29,039 giây; giữ ngân sách 200/1000 ms |
| shared | **483/483**, 61 file, gồm CCCD 43/43 |
| client | **629/629**, 91 file |
| mobile | **86/86**, 9 file |
| ranking-engine | **89/89**, 8 file |
| ui-tokens | **40/40**, 4 file |
| worker | **164/164 case đạt**, 25 file đạt / **1 file lỗi teardown** |
| API/admin/Node script tail | Không có kết luận toàn bộ ở lượt bị fail-fast này |

Worker lỗi `PrismaClientKnownRequestError` tại `registration-payment-expiry.fixtures.ts:96`, `prisma.player.deleteMany`, FK `PlayerClaim_playerId_fkey`. Raw log/receipt được giữ nguyên. Debugger xác định `pending-registration-retention.test.ts` đang dùng `player.findFirstOrThrow` không scope; khi các file chạy song song có thể claim player thuộc fixture expiry. Lead đang xử lý quyền sở hữu fixture; tester không sửa fixture/guard/scheduling để che lỗi.

## Kiểm chất lượng lịch sử

Sau root dừng, shared typecheck/build, engine typecheck, compile hai file test/config đã đổi và ESLint bốn file thay đổi đều đạt. Receipt `quality-*.json` và log nằm ở thư mục isolated. Validation tsconfig tạm lúc đầu lỗi TS2688 vì resolve `@types/node` từ thư mục artifact; chỉ bổ sung `typeRoots` trỏ dependency engine hiện có, compile lại đạt. Không đổi tracked tsconfig hoặc source để xử lý lỗi harness.

## Hồi quy quyền sở hữu fixture worker

Debugger xác nhận retention fixture lấy player bất kỳ bằng `findFirstOrThrow`, vì vậy có thể giữ FK tới player của expiry suite chạy song song. Kế hoạch được reviewer độc lập duyệt 9,5/10. Tester tạo helper với **thân cũ**, giữ toàn bộ assertion nghiệp vụ, thêm ca yêu cầu registration không tồn tại phải lỗi P2025 dù đã có Player và assertion claim đã lưu tham chiếu player của registration do file sở hữu.

- **Đỏ** trên DB `kamito_tt_worker_fixture_red_test`, Redis `/2` trống: **4 đạt / 1 lỗi**, promise resolve Player UUID thay vì reject; teardown sạch. `test-results/placement-ci-261212-worker-fixture-red/worker-red.{log,json}`.
- Lead đổi duy nhất thân helper sang `registration.findUniqueOrThrow({ where: { id: registrationId }, select: { playerAId: true } })`.
- **Xanh** chạy **cả hai file retention + expiry theo concurrency mặc định** trên DB `kamito_tt_worker_fixture_green_test`, Redis `/3` trống: **12/12**, 2 file đạt, không skip/retry; teardown sạch, mô hình chính về 0, hash bảy source và env không đổi. `test-results/placement-ci-261212-worker-fixture-green/worker-green.{log,json}`.

Không sửa business source, assertion expiry, cleanup FK hoặc lịch chạy để né lỗi. Root cuối trên fresh DB `kamito_tt_mobile_ci_final_verified_test`, Redis `/4` đã kết thúc đạt theo bảng đầu báo cáo. Giữ mọi log baseline/interrupted/fail trước đó.

## Kiểm chất lượng source cuối

Quality receipt trong cùng thư mục artifact cuối; không suy lệnh được định nghĩa trong runner thành bằng chứng đã chạy.

| Phép kiểm | Bằng chứng và kết quả |
|---|---|
| Engine/shared/worker typecheck | `engine-typecheck.json`, `shared-typecheck.json`, `worker-typecheck.json`: **exit 0**; worker include toàn `src`, có fixture đổi |
| Compile test/config đổi | `engine-test-typecheck.json`: **exit 0**, validation tsconfig có engine test/config + shared source/test |
| `pnpm lint` | `lint.json`: **exit 0**, Turbo **10/10 task**, **0 cache hit**; engine/shared không có script lint riêng |
| `pnpm typecheck` | `full-typecheck.json`: **exit 0**, **08:17:39.959–08:18:20.224 UTC**, **15/15 task**, 5 cached dependency build |
| `pnpm build` | `full-build.json`: **exit 0**, **08:18:20.225–08:19:45.135 UTC**, **10/10 task**, 5 cached; có build client/admin/API/worker và export mobile web/iOS/Android |
| `pnpm audit --audit-level high` | `audit-high.json`: **exit 0**, **08:19:45.136–08:20:17.006 UTC**; **0 high/critical**, còn **4 moderate/1 low** |
| Invisible characters | `invisible.json`: **exit 0** |
| Sweep/task graph equivalence | `coverage-graph.json`: **5720 draw**, 143 shape/40 seed, forced sets và tập task giữ nguyên |
| Diff whitespace | `diff-check.log` trống, **exit 0**; kiểm lại `git diff --check` cũng **exit 0** |

**Giới hạn lint được phát hiện và ghi đúng:** `engine-test-lint.log` cũ exit 0 nhưng cả năm file bị bỏ qua vì nằm ngoài base path; receipt đó **không chứng minh targeted lint đạt**. Tester đã dùng ESLint API với `cwd` ở root mobile và đúng shared config, kiểm `isPathIgnored=false` + config tồn tại cho cả năm file. `targeted-eslint-corrected.{json,log}` thực sự kiểm đủ: **4 file không lỗi/cảnh báo**, `packages/shared/src/cccd-format.ts:10:39` có **1 lỗi `no-useless-escape`**, **0 warning** ở normalizer `/[\s.\-]/` vốn không đổi. `targeted-eslint-baseline-comparison.json` chạy lint đúng source baseline `3bfffdf1` và xác nhận thông điệp/rule/line/column **khớp hoàn toàn**; **không có lỗi mới** từ delta. Không ghi targeted lint là xanh toàn bộ, không tắt rule hoặc sửa source ngoài phạm vi để né nợ lint cũ. Giữ receipt sai phạm vi và receipt lỗi làm lịch sử.

Ba post-quality receipt đều xác nhận `sourceUnchanged=true`; source sau kiểm vẫn khớp bảy hash của root. Không chạy lại root khi chỉ bổ sung quality/đối chiếu receipt.

## Gate còn mở

**Có thể đóng checklist full root local của workflow CI** dựa trên lượt cuối exit 0 và quality receipts có phạm vi rõ, kèm nợ lint baseline đã ghi. Full root lỗi trước vẫn là lỗi, focused không được cộng thay root. CI Linux/Node 24 **7/7 trên đúng SHA sửa mới**, Git/finalize, browser hồi quy sau tích hợp, native/SecureStore, HTTPS staging và bản cài ký tiếp tục là gate riêng. Chưa đo coverage mới hoặc chạy lại browser/native trong nhiệm vụ receipt này; không tự đóng M1/M2/M3/M4 theo kết quả local. Không có câu hỏi sản phẩm mới trong phạm vi kiểm chứng.
