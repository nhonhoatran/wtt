---
date: 2026-12-12
role: code-reviewer
scope: root-test-scheduling-and-engine-placement-cases
status: approved-code-testing-and-remote-ci-open
branch: feat/mobile-dev-continuation
base: 3bfffdf1f1b87d7a168555c98383189da33f14fd
---

# Review độc lập — cổng CI placement

**APPROVED — 9,5/10; 0 Critical, 0 Important, 0 blocker.** Ba file triển khai tuân thủ [kế hoạch đã duyệt](../phase-m2-ci-placement-stability.md). Có thể tự duyệt code trong `cook --auto`; kết quả tester và CI trên SHA mới vẫn là các cổng riêng.

Đã đọc diff so với HEAD, source hiện hành, preset Vitest, `turbo.json`, script của các package, báo cáo debugger và kế hoạch. Không chạy Vitest, engine draw, build, lint hay truy vấn DB. Chỉ đánh giá tĩnh và chạy đoạn JavaScript nhỏ để đọc/evaluate phần khai báo shape/seed, đối chiếu source; không thêm test mô phỏng triển khai. Không sửa ba file hoặc thay đổi có sẵn ở phase M2.

## Lịch chạy và phạm vi

- Root `test` chạy engine trước bằng filter chính xác `@kamito/competition-engine`, sau đó filter phủ định cùng tên, rồi giữ nguyên `node --test "scripts/**/*.test.mjs"`. Hai dấu `&&` giữ fail-fast: engine lỗi thì không chạy phần sau; package còn lại lỗi thì không chạy script tests. Không có `continue`, bỏ qua lỗi hoặc tự retry.
- Hai filter bổ sung nhau trên các package. Đọc manifest thấy chín package có script test: engine ở lượt đầu; admin, API, client, mobile, worker, ranking-engine, shared và ui-tokens ở lượt sau. Config và DB không có script test như trước.
- `test.dependsOn` vẫn chỉ là `^build`, cache test vẫn tắt và cả hai lượt giữ `--env-mode=loose`. Lượt sau có thể yêu cầu engine **build** để phục vụ API/client/mobile; không có cạnh phụ thuộc yêu cầu engine **test** lần hai. Tester cần xác nhận đồ thị dry-run và toàn entrypoint thực tế, không coi phân tích này là receipt thực thi.
- `fileParallelism: false` chỉ thêm trong cấu hình engine sau preset. Không đổi pool, isolation, include, coverage hay timeout. File có các ngân sách 200/1000 ms được giữ nguyên từng byte so với HEAD.

## Bảo toàn shape, seed và assertion

Đánh giá riêng phần khai báo từ source mới cho kết quả **143 shape, 143 khóa duy nhất, 40 seed `wb0` đến `wb39`, tổng 5720 draw trong sweep**. Danh sách có cùng thứ tự và đúng miền cũ: `g=1..8`, `n=1..4`, `m=0..g-1`, bỏ trường hợp tổng nhỏ hơn 2. Không bỏ shape khó hay giảm seed.

Sau khi bỏ riêng phần khai báo `SHAPES` mới, toàn bộ prefix trước sweep khớp nguyên chuỗi source cũ. Vì vậy SEEDS, công thức RNG, helper draw/đếm BYE, hai forced set, phép vét cạn 8 vị trí và mười ví dụ vẫn nguyên vẹn. Công thức RNG vẫn ghép cùng seed/g/n/m. Hai forced set vẫn là `['2-3-0', '2-3-1']` và `[]`; mọi shape được pin đều nằm trong miền đã kiểm.

Assertion cũ yêu cầu mỗi count đúng 0 hoặc 40, rồi so danh sách shape có count dương với forced set. Assertion mới yêu cầu trực tiếp count bằng 40 khi shape thuộc forced set, ngược lại bằng 0. Với danh sách shape đã đối chiếu và các forced set hiện hành, hai cách tương đương; count 1–39 vẫn thất bại. Predicate đếm winner/best BYE không đổi. Không có nới ngân sách, skip, retry hoặc thay luật để đạt test. Thay một test tổng bằng 143 test riêng làm số test tăng đúng **142**, còn cùng khối lượng draw.

## Ranh giới và kiểm chứng tiếp

Source sản phẩm, schema, auth, route và dependency không đổi trong diff triển khai. Không thấy vấn đề correctness hoặc security cần sửa. Cấp CPU riêng có thể tăng thời gian toàn suite; baseline debugger đã ghi serial dài hơn local. Đây là đánh đổi lịch chạy được duyệt, chưa phải bảo đảm thời gian trên mọi runner. Nếu còn lỗi khi kiểm source mới, quay lại đo trường hợp cụ thể; không tự nới 200/1000 ms hoặc 5000 ms mặc định.

Tester đang sở hữu CPU: cần receipt mới cho engine, toàn root, filter không mất/lặp package, fail-fast, lint/typecheck phù hợp và diff check. Không dùng các baseline 490/490 trước sửa thay cho kết quả mới. CI 7/7 trên đúng SHA mới, thiết bị thật, staging và M3/M4 tiếp tục mở. Thay đổi phase M2 có sẵn không thuộc ba file code đã review.

## Source đã review

| File | SHA-256 |
|---|---|
| `package.json` | `bcd7c0bcf852dd67a4ece86022f44cdbb6e52b0aaf2c6c3317c1fe5163a5d4a6` |
| `packages/competition-engine/vitest.config.ts` | `77d87afc40a87472bbc8531763fa4c5e12325f8da77b9f556426be8d3d6790a3` |
| `packages/competition-engine/src/group-placement-winner-byes.test.ts` | `ade7e9b6814640638a4d6c2573e90cc77e9c5cac4f76bbaf51edd7b21e3bf5e0` |
| File ngân sách giữ nguyên `group-placement-properties.test.ts` | `7d48bcb39f420c72073d5db7c8693c04d45c71f06c5a8ed3e10318cf3157b4f7` |

Không có sửa code bắt buộc sau review. Báo cáo này chỉ tạo file review, không commit, push, đóng checklist hoặc nghiệm thu môi trường đích.
