---
date: 2026-12-12
role: debugger
scope: strict-ci-root-player-identity-flake
status: confirmed-uuid-false-positive-precode-review-pending
---

# Chẩn đoán và kế hoạch hẹp cho heuristic chống lộ CCCD

## Bối cảnh

Lượt `pnpm test` mới ở DB riêng `kamito_tt_mobile_ci_resume_test` kết thúc **exit 1** sau **25 phút 58,5 giây** (05:37:51–06:03:50 UTC). API có **1874 pass, 1 fail, 7 skip**, một file suite khác lỗi `beforeAll`. Source kiểm thử và bốn file placement giữ nguyên theo receipt; các file môi trường được bảo toàn. Lượt root trước đó đạt 6/6 ca identity.

Debugger chỉ đọc log/source; không query DB hoặc chạy test trong bước chẩn đoán này. Raw và receipt: `test-results/placement-ci-261212-resume/root-test.log`, `root-test.json`.

## Nguyên nhân đã xác nhận và phạm vi

- Spec tự tạo hai khóa identity bằng `randomBytes`, gán trong `beforeAll`, khôi phục trong `afterAll`. Workflow không cần cung cấp khóa thật; runner dùng CI env và OS allowlist. Các ca ghi/reveal/decrypt/AAD khác cùng spec đều đạt, vì vậy thiếu master key không phù hợp triệu chứng hiện tại.
- `CCCD_LEAK_PATTERN` là `/(?<![0-9a-f])\d{12}(?![0-9a-f])/`; được dùng bởi các test identity/import/guard để dò JSON. Không có consumer sản phẩm ngoài export shared.
- Assertion cuối tại **`test/player-identity.e2e-spec.ts:69:43`** xác nhận `.not.toMatch(CCCD_LEAK_PATTERN)` trên list JSON bị lỗi. Chuỗi match **`224565067976`** nằm duy nhất trong trường `id` của fixture khác: **`fe7a6229-93d9-466b-b443-224565067976`**. Fixture đó có `identity: null`; identity của VĐV đang kiểm vẫn là giá trị masked. Không phải số CCCD rò rỉ.
- Regex tránh chuỗi hex dài nhưng nhận nhầm **đoạn cuối 12 ký tự toàn chữ số của UUID**: trước đoạn đó là `-`, sau là dấu nháy JSON. `randomUUID()` có xác suất `(10/16)^12 ≈ 0,355%` cho mỗi đoạn cuối; quét list nhiều VĐV làm lỗi phụ thuộc fixture ngẫu nhiên.
- File `publishing.e2e-spec.ts` bị guard `beforeAll` từ chối vì ignored runner dùng `QUEUE_PREFIX=kamito-tt:test:placement-ci-resume-261212`, trong khi safety helper yêu cầu chính xác `kamito-tt:test`. Năm ca publishing vì vậy không chạy, hai ca timing skip đã có sẵn; tổng 7 skip không phải coverage source cuối. Sửa duy nhất môi trường runner lượt kế, giữ nguyên guard sản phẩm/test.
- Health/job-health gốc đã đạt **9/9** trong lượt root này sau sửa fixture S3. Lỗi heuristic và namespace test độc lập với placement scheduling; không có căn cứ sửa source thuật toán hoặc khóa identity.

## Kế hoạch trước code — chờ reviewer độc lập duyệt

1. Giữ nguyên bằng chứng baseline lỗi phía trên. Trong `packages/shared/src/cccd-format.test.ts`, thêm ca hồi quy xác định dùng UUID đúng log và chứng minh baseline cũ nhận nhầm. Không đổi E2E hoặc fixture ID để may mắn qua test.
2. Sửa duy nhất heuristic exported trong `packages/shared/src/cccd-format.ts`: thêm negative lookbehind của tiền tố UUID canonical **có boundary token bên trái**, giữ nguyên boundary `[0-9a-f]` hiện hành hai phía. Candidate để reviewer kiểm:

   ```ts
   /(?<![0-9a-f])(?<!(?<![0-9A-Za-z_])[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-)\d{12}(?![0-9a-f])/
   ```

   Nested boundary không cho phép lấy tám ký tự cuối của first-group dài chín hex làm UUID giả. Dùng `[a-fA-F]` trong tiền tố để nhận UUID thường/hoa, **không dùng cờ `i` toàn cục** và không đổi cách xử lý hex/HMAC ngoài tiền tố. Reviewer phải kiểm chính xác token boundary và cấu trúc gần UUID trước duyệt.
3. Không thêm `-` vào boundary chung, không strip toàn UUID/field từ JSON, không bỏ assertion, retry, hoặc giảm miền kiểm chống lộ. Candidate chỉ loại đoạn cuối của token đủ cấu trúc UUID; giữ nguyên normalization, validation, masking và identity API.
4. Sửa ignored runner về namespace chính xác `kamito-tt:test` như CI và safety helper; tester giữ quyền chuẩn bị target `_test` kế tiếp. Không sửa publishing guard hoặc source sản phẩm để né thiếu cấu hình fixture.

## Ma trận hồi quy xác định cần chạy đỏ/xanh

| Nhóm | Dữ liệu | Mong đợi |
|---|---|---|
| UUID | `fe7a6229-93d9-466b-b443-224565067976`, dạng thường/hoa, trong JSON/slug URL | Không match |
| CCCD độc lập | `079203001234`, giá trị string và number trong JSON | Match |
| CCCD sau nhãn | `CCCD-079203001234`, `identity-079203001234`, `id=079203001234` | Match |
| CCCD sau UUID | UUID hợp lệ rồi dấu cách hoặc dấu gạch rồi CCCD thật | Match CCCD thật |
| Cấu trúc gần UUID | Prefix có first-group chín hex, thiếu ký tự, group sai độ dài hoặc ký tự ngoài hex, sau đó 12 chữ số | Match |
| Token boundary | Chuỗi gần UUID gắn liền chữ/số/underscore bên trái | Match, không nhận substring token là UUID |
| Hex/HMAC | Chuỗi hex dài chứa 12 chữ số, chữ hoa/thường | Giữ hành vi baseline ngoài exclusion UUID; không đổi boundary toàn cục |
| Giá trị đã mask | Tám bullet và bốn số | Không match |
| Độ dài | Chỉ 11 hoặc 13+ chữ số | Không match |

Node/Vitest hiện hành hỗ trợ lookbehind đã có; vẫn chạy qua toolchain ghim của repo. Cần kiểm cả nguyên regex và consumer E2E, không chỉ chuỗi tạo trong implementation.

## Kiểm chứng và hoàn tất

- Reviewer độc lập duyệt kế hoạch/candidate trên assertion đã xác nhận; root agent duyệt theo `--auto` trước implementation.
- Tester chạy ca hồi quy mới đỏ trên baseline và xanh trên source sửa; shared unit/typecheck/build, nguyên E2E identity/import/guards, rồi **full root entrypoint** sau sửa. DB chỉ dùng target `_test` riêng đã xác minh; tiếp tục giữ mọi ngân sách placement.
- Không sửa source giữa lượt root; receipt xác nhận source placement không đổi. Lượt trên là baseline lỗi, giữ gate local/remote CI mở đến khi receipt source cuối đạt và đủ publishing đã bị chặn bởi namespace.

## Câu hỏi còn mở

Không còn câu hỏi nguyên nhân. Candidate boundary và ma trận regression đang chờ review; debugger chưa triển khai source trong phạm vi này.
