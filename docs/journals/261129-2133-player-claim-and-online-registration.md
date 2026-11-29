---
date: 2026-11-29
status: merged-with-open-items
plan: plans/261129-1018-player-claim-and-online-registration/plan.md
---

# Claim hồ sơ người chơi và đăng ký giải online: 9 commit, 8 test đỏ vì một file env

## Bối cảnh

Triển khai hai luồng: (1) người chơi claim hồ sơ `Player` công khai đã có, hoặc khai báo là người mới (`NEW_PROFILE`) để BTC tạo `Player` riêng tư; (2) đăng ký giải online theo cửa sổ thời gian ở múi giờ của giải, đơn hoặc đôi, đồng đội chọn từ những người chơi có thể tìm thấy. BTC duyệt, rồi gọi `EntryCreationService.createInTx` có sẵn, nên draw và schedule không đổi. Đã đẩy lên `main` thành 9 commit (c89f3f3..ffcc782). Kế hoạch 16 phase nằm trong `plans/261129-1018-player-claim-and-online-registration/`.

## Sự cố và kết quả

Review chấm 8/10. Ba lỗi phải sửa trước merge:

- I1: `Registration.entryId` là unique, nên đăng ký lại sau khi entry cũ bị withdraw trả 500. Thêm migration bỏ unique.
- I2: `needsReview` làm lộ nhóm tuổi của đồng đội.
- I3: mail quyết định không có retry. Thêm redrive mỗi 15 phút.

M1 là partner squatting: một người có thể giữ tên người khác làm đồng đội. Cho phép đăng ký trùng giữa các registrant, nhưng gắn cờ `DUPLICATE_PENDING` chỉ admin thấy.

Sự cố lớn nhất: 8 test ranking trên admin browser fail đều đặn trong full-suite run. Ban đầu tôi nghi máy quá tải. Nguyên nhân thật là file env của test có `NODE_ENV=production`, do một agent sửa giữa phiên. Đổi lại thành `test` thì 47/47 pass.

## Quyết định và đánh đổi

- Tách bảng `PlayerClaim` và `Registration`, không thêm `EntryStatus` PENDING. Lý do: 31 file đang lọc `CONFIRMED`, thêm trạng thái mới sẽ lan rộng và dễ sót chỗ.
- Duyệt claim không bao giờ đổi cờ public/noindex. Đây là điều đã được đồng ý về consent ngày 2026-11-27.
- Lookup chỉ trả `{id, name, club}` của người chơi đã public.
- Audit dùng actor `PUBLIC_USER`.
- Thứ tự lock: PublicUser (không KEY UPDATE) hoặc SubEvent, rồi Player share, approved claims share, cuối cùng Registration.
- UI: StatusPill thêm tone bổ sung, select field cục bộ, mỗi modal có ô ghi chú riêng. Hai agent chạy ui-consistency theo từng khu vực trước các phase UI.
- Agent checklist UI bắt được lỗi hợp đồng chặn: admin data provider gửi `filter[status]`, còn API nhận `?status=`. Phát hiện khi API chưa xong, nên nhắn P06/P07 giữa chừng và tránh phải làm lại.

## Nguyên nhân gốc

Phần lớn lỗi review là do thiếu test ở đúng ranh giới: unique constraint khi đăng ký lại, và lỗi hợp đồng API ở tầng UI–API. Typecheck xanh không đủ để thấy chúng.

Sự cố 8 test đỏ không phải do máy. Một file cấu hình dùng chung bị agent sửa không có kiểm soát. Tôi kết luận "flaky" trước khi diff env, nên mất gần một buổi.

Test click bị mất do layout shift trong modal antd được sửa bằng retry-until-sent. Nguyên nhân của layout shift vẫn chưa rõ. Đây là nợ kỹ thuật thật, không phải đã xong.

## Bài học

- Trước khi gọi là flaky, diff env của runner so với lần pass gần nhất.
- Agent không được sửa file env dùng chung. Nếu cần, tạo file riêng cho từng agent.
- Chạy checklist hợp đồng UI–API sớm, trước khi các API phase kết thúc.
- Retry trong test chỉ che triệu chứng. Ghi lại root cause chưa rõ và mở ticket.

## Bằng chứng cuối

typecheck 14/14, lint 9/9, API 902/902 (chạy lại với `NODE_ENV=test`), client 286, worker 93, shared 151, admin 126, admin browser 47/47. Playwright start-mode 148 pass / 22 skip / 0 fail, trong đó online-registration 14/14. Build xanh. Diff của admin auth rỗng.

## Tiếp theo

- Hai người mới không thể tự ghép cặp để đăng ký đôi online. Chưa có owner, cần quyết định trước giải tiếp theo.
- NEW_PROFILE giữ tên và câu lạc bộ người dùng đề xuất. Dọn dữ liệu rác bằng job sau, chưa có lịch.
- Playwright client chưa chạy trong CI. Owner: người phụ trách CI, trước khi nhận thêm thay đổi UI.
- SMTP production và SPF chưa cấu hình. Chặn deploy, cần chốt provider.
- `docs/system-architecture.md` (799 dòng) và `docs/project-changelog.md` (794 dòng) đã sát trần 800. Lần sau phải tách file trước khi thêm nội dung.
- Thanh toán là phase tiếp theo.

Tham chiếu: [kế hoạch](../../plans/261129-1018-player-claim-and-online-registration/plan.md).
