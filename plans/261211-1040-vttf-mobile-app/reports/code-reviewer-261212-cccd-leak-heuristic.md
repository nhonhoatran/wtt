---
date: 2026-12-12
role: code-reviewer
scope: cccd-leak-heuristic-pre-implementation
status: approved-plan-red-green-and-final-source-validation-required
---

# Review kế hoạch hẹp — tránh nhận nhầm UUID là CCCD

**APPROVED plan — 9,5/10, 0 Critical/Important còn mở với ứng viên bên dưới.** Lead/tester đã xác nhận lỗi cuối ở `player-identity.e2e-spec.ts:69`: regex nhận đuôi decimal của UUID fixture `fe7a6229-93d9-466b-b443-224565067976` trong JSON list. Không có bằng chứng CCCD thật bị lộ trong assertion này. Reviewer đọc source/consumer và kế hoạch debugger; không chạy test/DB hoặc sửa source trong bước duyệt này.

## Phạm vi được duyệt

Chỉ sửa export heuristic `CCCD_LEAK_PATTERN` và thêm regression xác định trong `packages/shared/src/cccd-format.test.ts`. Không đổi normalization, plausibility, encryption, API/serializer, E2E assertion hoặc fixture ngẫu nhiên. Consumer hiện chỉ là các test identity/import/privacy của API/worker.

Giữ nguyên **hai boundary `[0-9a-f]` hiện tại**, không thêm `i`/`g`, không thêm dấu `-` vào boundary và không mở rộng miễn trừ HMAC uppercase. Candidate ban đầu của debugger dùng `[0-9A-Fa-f]` hai phía sẽ bỏ thêm leak mà baseline đang bắt; phần mở rộng đó không được duyệt.

## Ứng viên hẹp

```ts
/(?<![0-9a-f])(?!(?<=(?<![0-9A-Za-z])[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-)\d{12}(?![0-9A-Za-z]))\d{12}(?![0-9a-f])/
```

Hai assertion ngoài vẫn định nghĩa đúng bare-12-digit như baseline. Assertion phủ định ở giữa chỉ loại trường hợp **đúng tiền tố UUID 8-4-4-4 và đuôi 12 chữ số, có ranh giới alphanumeric cả hai phía**. Prefix cho phép hex hoa/thường, còn boundary chung không đổi. Phần lookbehind tiêu thụ cố định 24 ký tự; không có lượng lặp không giới hạn hoặc đường backtracking theo input tùy ý.

Không duyệt negative-lookbehind tiền tố không có left boundary: nó nhận nhầm 8 hex cuối của first-group 9 ký tự, hoặc `x` dính trước UUID. Cũng không dùng prefix-only exclusion nếu muốn giữ malformed UUID suffix: ví dụ đuôi 12 số rồi `X`/`A` vẫn phải được bắt như baseline. Negative-lookahead bọc lookbehind ở candidate trên chỉ miễn trừ UUID hoàn chỉnh có delimiter; không miễn trừ suffix alphanumeric thừa. `p-<UUID>` trong slug vẫn hợp lệ vì dấu gạch là delimiter.

Một helper parse JSON rồi bỏ các field ID/UUID có thể phân biệt cấu trúc dữ liệu tốt hơn, nhưng đổi API test và nhiều consumer, xử lý thêm chuỗi/number/nested text; không cần cho lỗi đã chứng minh. Regex này vẫn là heuristic chống lộ, không phải xác thực CCCD hoặc bằng chứng riêng rằng mọi trường riêng tư đều an toàn.

## Điều kiện trước khi áp dụng và kiểm chứng

Tester phải thêm và chạy regression **đỏ trên baseline** trước khi lead áp candidate; không sửa source khi full-root giữ snapshot. Sau apply chạy xanh cùng cases, shared unit/typecheck/build, consumer identity/import/guards và worker liên quan, rồi full-root entrypoint cuối trên test env literal đúng workflow.

| Ca xác định | Kỳ vọng |
|---|---|
| UUID fixture thực, UUID canonical hoa/thường có decimal-tail; JSON string, standalone, URL/`p-UUID` | Không match |
| CCCD giả lập 12 số standalone, JSON string/number, sau `CCCD-`, `identity-`, `id=` | Match |
| UUID hợp lệ rồi dấu cách hoặc dấu gạch rồi CCCD giả lập | Match **CCCD sau UUID**, không dừng ở UUID |
| Prefix sai 7/9 ký tự ở first-group, sai group giữa, nonhex, `x` dính trước first-group | Match 12 số ở cuối như baseline |
| Tiền tố UUID đúng rồi 12 số rồi uppercase `X`/`A` hoặc chữ thừa | Giữ kết quả baseline; không miễn trừ UUID malformed |
| Hex lowercase dài có 12 số, mask tám bullet+bốn số, 11 số hoặc 13+ số | Không match như baseline |
| Chữ uppercase hex sát 12 số ngoài UUID | **Giữ kết quả baseline**; không thêm miễn trừ uppercase HMAC trong fix này |
| Nhiều lần `.test`/`.match` cùng regex | Không stateful; không thêm cờ `g` |

Lỗi `publishing.e2e` beforeAll do ignored runner dùng queue prefix khác `kamito-tt:test` là sửa môi trường chạy riêng; không chỉnh product guard để vượt cổng. Root lỗi hiện tại không trở thành pass sau focused regression; giữ local/remote CI SHA cuối mở đến receipt đầy đủ. Không commit/push hoặc đóng checklist bằng report duyệt kế hoạch.
