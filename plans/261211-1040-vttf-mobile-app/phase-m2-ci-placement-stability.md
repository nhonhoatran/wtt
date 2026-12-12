# M2 — ổn định cổng kiểm thử placement trên CI

Status: **workflow 7/8; root/quality/review 9,5/10/docs/journal/Git hoàn tất; năm commit đã push 08:27:11 UTC tới 198df2ef, remote khớp; CI 7/7 trên SHA mới còn chờ** (12/12/2026). Nhánh `feat/mobile-dev-continuation`, nền `3bfffdf1`; thuộc [kế hoạch app](plan.md). Bản docs follow-up ghi receipt giữ cùng source; không bổ sung tính năng M3/M4.

## Bằng chứng và nguyên nhân

[CI 48922324643](https://github.com/nhonhoatran/wtt/actions/runs/48922324643) trên đúng SHA `3bfffdf1` kết thúc 6/7 job đạt. `build-test → pnpm test` thất bại ở engine:

- `group-placement-properties.test.ts:37`: 26 bảng × 3 suất + 25 suất tốt nhất mất 1159,5 ms, vượt ngân sách 1000 ms.
- `group-placement-winner-byes.test.ts:77`: một test chứa 143 hình dạng × 40 seed hết hạn 5000 ms.
- Các báo cáo cũ đã ghi cùng lỗi thời gian khi chạy song song: [review 04c-1](../261204-1108-vttf-boss-feedback-priorities/reports/code-reviewer-261207-p04c-1.md), [review 04b](../261204-1108-vttf-boss-feedback-priorities/reports/code-reviewer-261207-p04b.md). Chạy riêng từng đạt; đây là bằng chứng lịch sử, không thay kết quả lần sửa này.

Debugger xác nhận source engine không đổi so với main; root Turbo hiện cho các package chạy song song, engine Vitest kế thừa mặc định chạy nhiều file. Cạnh tranh CPU tăng khi thêm suite mobile là chẩn đoán hiện hành; mức đóng góp từng lớp song song vẫn cần bằng chứng đo. Không coi việc tăng timeout hoặc nới ngân sách là cách sửa. Chưa có bằng chứng lỗi thuật toán sản phẩm.

Pre-code review của debugger **APPROVED**: kiểm engine hiện hành 490/490 trong 49 file đạt ở chế độ mặc định (11,52 giây) và `--no-file-parallelism` (23,89 giây); tập trung 21 ca đạt trong 2,21 giây. Chi phí tuần tự gần gấp đôi ở local được chấp nhận để kiểm ngân sách có CPU riêng. Đây là baseline trước sửa; vẫn cần kiểm độc lập source mới và CI Linux.

## Thiết kế tối thiểu

1. Root `package.json`: chạy `turbo run test --filter=@kamito/competition-engine --env-mode=loose` trước, sau đó `turbo run test --filter=!@kamito/competition-engine --env-mode=loose`, rồi lệnh Node script tests hiện có. Hai lượt Turbo giữ `dependsOn: [^build]`, cache test tắt và môi trường như cũ; mỗi package chạy đúng một lượt. Lượt trước lỗi phải dừng chuỗi.
2. `packages/competition-engine/vitest.config.ts`: đặt `fileParallelism: false` trong `test` để suite có ngân sách wall-clock không cạnh tranh với các file engine khác. Giữ pool/isolation/coverage và các ngân sách hiện có.
3. `packages/competition-engine/src/group-placement-winner-byes.test.ts`: chuyển sweep lớn thành `it.each` của đủ **143** hình dạng hợp lệ. Mỗi test giữ đủ **40** seed xác định, điều kiện số lần vi phạm thuộc `[0, 40]`, và yêu cầu khớp chính xác hai tập hình dạng forced đã chốt. Giữ test vét cạn 8 vị trí, các ví dụ BYE và mọi assertion luật. Không thay 5000 ms timeout mặc định.

Không sửa source thuật toán, schema, auth, route hoặc dependency. Nếu vẫn lỗi khi đã cấp CPU riêng, đo/profile trường hợp cụ thể rồi review lại kế hoạch trước khi thay thuật toán. Đánh đổi dự kiến là thời gian suite dài hơn; ghi thời gian thực thay vì suy đoán mức cải thiện.

## Thực hiện và kiểm chứng

- [x] Lead và debugger review ứng viên; reviewer độc lập duyệt 9,5/10, không blocker, trước khi sửa ba file trên.
- [x] Lưu [bằng chứng chẩn đoán](reports/debugger-261212-placement-ci.md): source engine so với main, lịch chạy hiện hành, baseline lỗi CI và kết quả cô lập. Tách kết quả mới khỏi lịch sử.
- [x] Áp dụng ba thay đổi tối thiểu; [review độc lập](reports/code-reviewer-261212-placement-ci.md) đối chiếu đúng 143 hình dạng và 40 seed với vòng lặp cũ, bảo toàn forced sets và toàn bộ assertion.
- [x] Tester độc lập chạy toàn engine qua entrypoint mới: **632/632, 49 file**, không skip/retry, Vitest **24,14 giây** trong root source cuối (`test-results/placement-ci-261212-final-verified/root-test.log`). Engine typecheck và compile test/config exit 0; lint tường minh sau sửa harness xác nhận hai file engine không lỗi/ignored. Receipt lint cũ chỉ bỏ qua test/config không được tính là kiểm các file đó. [Tester](reports/tester-261212-ci-final-validation.md) ghi đủ phạm vi; mọi budget **200/1000 ms** giữ nguyên. Lỗi root isolated trước đó giữ làm lịch sử riêng.
- [x] Kiểm toàn entrypoint root `pnpm test` trên target `kamito_tt_mobile_ci_final_verified_test`: **exit 0**, 06:41:53–07:07:56 UTC, Windows/Node 26.13.1. Engine **632/632**, lượt Turbo còn lại **13/13**, API **1880 đạt/2 opt-in skip**, Node script tail **74 đạt/1 Windows skip**. `root-test.json` xác nhận bảy source hash và các env không đổi; `coverage-graph.json` xác nhận đủ suite đúng một lần và **5720 draw**, forced sets/RNG/budget giữ nguyên. [Tester](reports/tester-261212-ci-final-validation.md); không dùng local thay CI Linux hoặc ghi cleanup bằng 0.
- [x] [Code-reviewer độc lập cuối](reports/code-reviewer-261212-ci-local-complete.md) kiểm đủ scheduling/filter, tương đương assertion/fail-fast, CCCD và worker fixture cùng raw full-root/quality receipt; **9,5/10**, **0 Critical/Important**, không source blocker. Ghi đúng một nợ lint baseline không đổi; [review placement trước](reports/code-reviewer-261212-placement-ci.md) giữ làm lịch sử.
- [x] PM đồng bộ toàn bộ phase/app; [docs-manager và journal](reports/docs-manager-261212-final-validation.md) hoàn tất; [git-manager](reports/git-manager-261212-ci-local-complete.md) quét scope/secret **0 finding** năm nhóm và push năm commit **08:27:11 UTC**, remote HEAD `198df2ef6b49873abf53c4e15032f8ef3e5997db` khớp, tree/index sạch tại receipt, sáu source hash giữ nguyên. Bản docs follow-up chỉ ghi receipt; giữ thay đổi có sẵn và gate remote riêng.
- [ ] Xác nhận **7/7** job trên đúng SHA mới sau khi push được phép; chỉ khi đó đóng gate remote CI của M2. Không dùng CI nền web hoặc local pass thay remote.

## Điều kiện hoàn tất và giới hạn

Thành công khi lịch chạy dành CPU riêng cho ngân sách engine; đủ 143 × 40 ca được giữ; root suite đầy đủ đạt; review độc lập đạt; plan/docs phản ánh đúng kết quả. Giữ gate remote mở khi chưa có receipt SHA mới. M1 native/accessibility/staging, M2 thiết bị thật/SecureStore/HTTPS/bản cài ký và M3/M4 tiếp tục mở. Công việc này không yêu cầu migration, deploy hoặc store credentials.

File sản phẩm/test dự kiến sửa: root `package.json`, engine `vitest.config.ts`, `group-placement-winner-byes.test.ts`. File timing `group-placement-properties.test.ts` giữ nguyên để bảo vệ cả luật và ngân sách hiệu năng.

## Tiếp tục kiểm root — 2026-12-12

Lượt `test-results/placement-ci-261212/root-test.json` đã kết thúc **exit 1** sau 26 phút 6 giây. API đạt **1877 / lỗi 3 / skip 2**, 307 file; ba lỗi là một readiness trong `health.e2e-spec.ts` và hai readiness trong `job-health.e2e-spec.ts`. Fail-fast hoạt động đúng, nên Node script tests cuối chuỗi chưa chạy. Đây là kết quả lượt root đầu, không còn trạng thái đang chạy.

[Debugger](reports/debugger-261212-job-health-readiness.md) xác minh S3 service khỏe nhưng chưa có bucket: `HeadBucket` **404**, API storage down còn DB/migrations/Redis up. Sau provision đúng bucket test, `HeadBucket` **200**; hai file health/job-health nguyên bản đạt **9/9**, không lỗi/skip/retry, không sửa code hay assertion. Runner kiểm lại cần xác thực `HeadBucket`, dùng DB `_test` mới để giữ fixture tồn của lượt cũ. Giữ nguyên source sản phẩm, môi trường dev và mọi ngân sách/timeout.

[Review độc lập lần tiếp tục](reports/code-reviewer-261212-cook-resume.md) duyệt **9,5/10**, 0 Critical/Important; hash ba file hiện hành khớp review trước, graph giữ mọi suite đúng một lần và đủ 5720 draw. Các kết quả lỗi/kiểm lại sau snapshot này được bổ sung bên dưới; không còn coi lượt resume cũ là đang chạy. [Đồng bộ hiện hành](reports/project-manager-261212-1342-cook-auto.md).

## Bổ sung phạm vi sửa cổng kiểm thử — 12/12/2026

Sau placement, toàn root bộc lộ hai lỗi kiểm thử độc lập đã có chẩn đoán/kế hoạch và review trước code. Phạm vi bổ sung không thay thuật toán, API/privacy assertion, schema hoặc nghiệp vụ:

1. **Heuristic CCCD:** [debugger](reports/debugger-261212-cccd-leak-heuristic.md) xác nhận JSON list chứa đuôi decimal của UUID bị nhận nhầm số CCCD. Chỉ sửa `packages/shared/src/cccd-format.ts` và regression tương ứng; giữ hai boundary baseline, chỉ miễn trừ UUID hoàn chỉnh. [Review source](reports/code-reviewer-261212-final-source.md) **9,5/10**; regression cùng test đỏ **32 đạt/11 lỗi**, xanh **43/43**; shared build/typecheck đạt. Targeted lint cuối không có lỗi mới: một `no-useless-escape` ở normalizer dòng 10 khớp baseline `3bfffdf1`, test mới sạch. API identity/import/guard đã nằm trong full-root source cuối exit 0 bên dưới.
2. **Ownership fixture worker:** root isolated 06:32:46–06:33:59 UTC **exit 1** sau engine 632/632, worker **164 test body đạt nhưng một file lỗi afterAll**. [Debugger](reports/debugger-261212-worker-fixture-ownership.md), [review thiết kế 9,5/10](reports/code-reviewer-261212-worker-fixture-plan.md): chỉ sửa `pending-registration-retention.test.ts`, `CLAIM_EXISTING` lấy `playerAId` từ registration owned thay lookup Player bất kỳ. Regression missing-owned-registration đỏ **4 đạt/1 lỗi**, bản sửa focused hai file **12/12**; [review source cuối 9,5/10](reports/code-reviewer-261212-worker-fixture-final.md), 0 Critical/Important. Không mock, serialization, foreign claim deletion hoặc nới guard; worker/toolchain và full-root còn chờ.
3. **Fixture môi trường:** giữ S3 bucket đã sửa, literal namespace **`kamito-tt:test`**; Redis DB0 có job cũ nên dùng logical DB mới trống, không flush/delete dữ liệu. Lượt root interrupted chỉ banner và lượt isolated lỗi được giữ nguyên. [Preflight](reports/debugger-261212-final-runner-preflight.md) phân biệt bằng chứng đọc dịch vụ với test pass.

[Tester](reports/tester-261212-ci-final-validation.md) chạy root cuối **06:41:53–07:07:56 UTC** tại `test-results/placement-ci-261212-final-verified/`: DB `kamito_tt_mobile_ci_final_verified_test`, **47 migration**, fixture chính 0, Redis **DB4/0 key trước** readiness, bucket 200 và **7 source hash** gồm fixture mới. Exact `pnpm test` kết thúc **exit 0** sau **26 phút 2,580 giây**. Engine **632**, shared **483**, client **629**, mobile **86**, ranking **89**, ui-tokens **40**, worker **165**, admin **379** đều đạt; API **1880 đạt/2 opt-in skip**, Node scripts **74 đạt/1 Windows skip**. Source/env giữ nguyên trong lượt và bảy hash hiện hành được PM đối chiếu lại khớp receipt. `coverage-graph.json` xác nhận filter không thiếu/lặp suite và 143 × 40 draw tương đương baseline.

Workflow **7/8**: root/finalize/docs/journal/Git đã đóng theo receipt; chỉ remote **7/7 đúng SHA mới** còn chờ. Full typecheck **exit 0/40,264 s**, full build **exit 0/84,910 s, 10/10 Turbo**, audit high **exit 0/31,870 s**, source giữ nguyên; root package lint/invisible và graph đạt. Targeted lint đủ năm file, bốn sạch và một baseline `no-useless-escape` không đổi, không lỗi mới. Năm commit push tới `198df2ef` gồm `8189a68a` engine, `b8f85e10` CCCD, `cc377de0` fixture, `ef56ce49` M3a plan-only và `198df2ef` docs; bản docs follow-up ghi receipt cùng source. After-state test còn fixture/audit rows và Redis keys, không tuyên bố cleanup sạch hoặc tự xóa. Windows/Node 26 local không thay Linux/Node 24 CI. [PM sync mới](reports/project-manager-261212-1540-cook-auto.md).
