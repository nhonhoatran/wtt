---
date: 2026-12-12
role: debugger
scope: competition-engine-ci-timing
status: root-cause-investigated-plan-approved
branch: feat/mobile-dev-continuation
baseline: 3bfffdf1f1b87d7a168555c98383189da33f14fd
---

# Chẩn đoán thời gian kiểm thử placement trên CI

Đã review và duyệt [kế hoạch sửa lịch chạy](../phase-m2-ci-placement-stability.md) trước khi sửa code. Source thuật toán và cấu hình engine không đổi so với `main aef8bb69`. Chưa có bằng chứng lỗi luật placement hoặc thay đổi sản phẩm gây hồi quy. Các lượt local dưới đây kiểm source **trước bản sửa**, không thay kết quả CI Linux trên SHA mới.

## Lỗi và nguyên nhân

[CI 48922324643](https://github.com/nhonhoatran/wtt/actions/runs/48922324643) có 6/7 job đạt. Job `build-test → Run pnpm test` ghi hai lỗi wall-clock:

- `group-placement-properties.test.ts:37`: phép chia 26 bảng × 3 suất + 25 suất tốt nhất mất **1159,518151 ms**, vượt ngân sách **1000 ms**.
- `group-placement-winner-byes.test.ts:77`: một test chứa toàn bộ **143 hình dạng × 40 seed = 5720 phép bốc** hết timeout mặc định **5000 ms**.

`packages/config/vitest.preset.mjs` không giới hạn worker hoặc `fileParallelism`. Engine kế thừa mặc định chạy nhiều file, đồng thời entrypoint root `turbo run test --env-mode=loose` chạy các workspace độc lập song song. Mobile bổ sung một suite vào cùng lịch chạy; các file engine vẫn giữ nguyên. Hai lớp song song khiến test có ngân sách wall-clock cạnh tranh CPU với công việc không liên quan. Mức đóng góp chính xác của từng lớp chưa đo trên GitHub runner; gọi đây là chẩn đoán có bằng chứng, chưa coi CI đã sửa.

Monolith BYE còn có lỗi thiết kế ngân sách riêng: 5720 phép bốc chia sẻ đúng timeout của một test đơn. Khi lỗi, thông báo cũng không chỉ ngay hình dạng/seed nào vượt ngân sách. Không có lý do nới ngưỡng hiệu năng hoặc giảm số seed.

## Kiểm chứng local mới, source trước bản sửa

Môi trường Windows, Node **26.13.1**, pnpm **11.3.0**, Vitest **5.0.5**. Không chạy DB, không đọc env/secret, không sửa tracked source trong chẩn đoán này.

| Lệnh | Kết quả mới |
|---|---|
| `pnpm --filter @kamito/competition-engine exec vitest run src/group-placement-properties.test.ts src/group-placement-winner-byes.test.ts --reporter=verbose` | **21/21**, 2 file, **2,21 s**, exit 0. Sweep BYE **586 ms**; ca 26 × 3 + 25 tổng ba seed **616 ms**. |
| `pnpm --filter @kamito/competition-engine test -- --reporter=verbose` | **490/490**, 49 file, **11,52 s**, exit 0. Sweep BYE **1319 ms**; ca 26 × 3 + 25 tổng ba seed **1128 ms**. Từng phép đo vẫn dưới 1000 ms, nên ca đạt. |
| `pnpm --filter @kamito/competition-engine exec vitest run --no-file-parallelism --reporter=dot` | **490/490**, 49 file, **23,89 s**, exit 0. Không skip/retry, vẫn toàn bộ ngân sách và assertion cũ. |

Thời gian tổng của ca ba seed không phải phép đo tối đa một draw. Không dùng số 1128 ms tổng ba seed để báo local vi phạm ngưỡng 1000 ms của từng draw.

Một CPU profile đọc `dist` hiện có, chạy bốn lượt ba seed của hình dạng lớn, cho thấy hot path là `verdict`/`solve` trong `group-place-search.js`; các phép bốc riêng mất khoảng **67–154 ms**. Profile ignored tại `test-results/engine-ci-261212-debugger/`. Đây là kiểm tra bổ sung vị trí chi phí, không phải benchmark thay cho Vitest hoặc CI. Không có cơ sở đổi heuristic/search có RNG chỉ để chữa lịch test; việc đó còn có rủi ro thay replay seed.

## Bản sửa được duyệt

1. Chạy Turbo engine riêng trước; chỉ sau khi đạt mới chạy các package khác bằng filter loại đúng engine, rồi giữ Node script tests. Mọi suite vẫn chạy đúng một lượt, `env-mode=loose` và dependency build giữ nguyên.
2. `fileParallelism: false` riêng engine, giữ isolation/pool/coverage. Ngân sách 200/1000 ms không cạnh tranh với các file engine khác. Đánh đổi có thể là suite lâu hơn; lượt đo local serial dài hơn khoảng hai lần.
3. Chia monolith thành `it.each` đủ 143 hình dạng, mỗi hình dạng vẫn đủ 40 seed. Giữ điều kiện số vi phạm thuộc `[0, 40]`, đồng thời assert chính xác tư cách thành viên của hai tập forced cũ. Giữ phép vét cạn, các ví dụ BYE, timeout 5000 ms và toàn bộ assertion luật.

Không sửa thuật toán, dữ liệu, auth hoặc dependency. Nếu vẫn chậm sau cấp CPU riêng, quay lại đo đúng trường hợp rồi review kế hoạch trước khi đổi search.

## Xác minh tiếp theo

Tester độc lập phải chạy entrypoint mới, xác nhận không mất/lặp suite và toàn bộ 5720 draw, lint/typecheck phù hợp, diff sạch và kiểm toàn root trên DB `_test` đã xác minh. Code review độc lập và CI **7/7 trên SHA mới** là các gate riêng. Báo cáo này không đóng native/staging, SecureStore, bản cài ký, M3 hoặc M4.
