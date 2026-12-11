# Quyết định — VTTF ưu tiên theo góp ý sếp

Quay lại: [plan.md](plan.md)

## Quyết định (Session 1, 2026-12-04: Q1 và Q5 user trả lời; Q2, Q3, Q4, Q6 user giao lead chọn theo best practice)
- **D1 "Diễn biến trận đấu"** = mục nhỏ trên trang trận khách: dòng **"Tóm tắt"** (`match-summary.tsx`, ví dụ "X thắng 3–1, vào Tứ kết"). Dòng này nhắc lại tỷ số đã có ở bảng điểm và "Điểm từng ván". Ẩn bằng công tắc, mặc định tắt; component vẫn giữ. "Đường đến trận này" là mục khác nên vẫn hiện, nhưng cũng có công tắc riêng: nếu sếp chỉ nhầm mục thì đổi trong Cài đặt, không phải deploy lại.
- **D2 Đơn vị:**
  - Tách đơn vị theo **Đoàn/Đơn vị chủ quản đăng ký ở từng giải** (đúng PDF mục IV.2: Hà Nội, Quân Đội…).
  - `Unit` là danh mục Liên đoàn quản lý (mã, tên vi/en, loại TỈNH/NGÀNH/CLB).
  - `PlayerUnitHistory` (player, unit, từ ngày, đến ngày) là lịch sử chuyển nhượng CLB. Đơn vị hiện tại là dòng chưa có ngày kết thúc.
  - `Entry.unitId` chốt đơn vị tại lúc đăng ký: mặc định lấy đơn vị hiện tại của VĐV, BTC sửa được. Cặp đôi khác đơn vị: BTC chọn một đơn vị đăng ký.
  - Ở vòng KO, luật tách nhất–nhì cùng bảng được ưu tiên hơn luật tách đơn vị (PDF VI.1).
  - Dữ liệu cũ: tạo `Unit` từ các giá trị `Player.club` khác nhau, chuẩn hóa tên. Có script chạy thử (dry-run) để BTC xem trước khi gộp.
- **D3 Hội viên:**
  - Tính **theo năm dương lịch** (01/01–31/12), như phí hội viên năm của các liên đoàn.
  - Bảng `Membership(player, year, status PENDING|PAID|WAIVED, amount, paidAt, paymentCode)`. Năm xét là năm của ngày khai mạc giải. Có trạng thái "Miễn" (WAIVED) cho VĐV đội tuyển hoặc trường hợp đặc biệt.
  - Khi bật `membership.requiredForEntry`: áp cho **mọi VĐV trong Entry** (đơn, cả hai người của cặp đôi, toàn bộ roster đồng đội). Áp ở nhập tay, import và đăng ký online; lỗi trả mã riêng.
  - Phí hội viên có tiền tố memo riêng, khác lệ phí giải.
- **D4 CCCD** (theo Nghị định 13/2023 về bảo vệ dữ liệu cá nhân):
  - Lưu **mã hóa AES-256-GCM**, khóa để trong env.
  - Thêm một cột HMAC để kiểm trùng khi import mà không phải giải mã.
  - Mọi nơi chỉ hiện dạng che `••••••••1234`.
  - Xem số đầy đủ cần quyền mới `players.viewIdentity` (mặc định chỉ ADMIN); mỗi lần xem đều ghi audit.
  - Không bao giờ có trong API công khai, file export hay log.
- **D5 Logo:** dùng logo chữ **VTTF** (SVG trong `ui-tokens`), bật bằng `site.logoStyle = WORDMARK` (mặc định). `TEXT` trả lại header cũ. Logo thật thay qua `site.logoMediaId`, không cần deploy.
- **D6 Trôi lịch:**
  - **Giờ công bố (`scheduledAt`) không bao giờ tự đổi.**
  - Hệ thống tính thêm **giờ dự kiến**, chỉ để hiển thị, cho từng bàn: `max(giờ công bố, giờ dự kiến kết thúc của trận trước)`.
    - Trận trước đang đấu: kết thúc dự kiến = giờ bắt đầu thực tế (`startedAt`) + thời lượng.
    - Trận trước đã xong: lấy giờ kết thúc thực tế, cột mới `finishedAt` do trọng tài hoặc BĐH bấm. Thiếu `finishedAt` thì dùng tạm `officialAt`.
  - Xong sớm: giờ dự kiến được lùi lên sớm nhất bằng giờ trận trước kết thúc + thời gian nghỉ tối thiểu (`schedule.minRestMinutes`); trận được gắn nhãn "có thể vào sớm". BĐH vẫn là người gọi VĐV vào sân.
  - **Dự phòng cho trọng tài không dùng app:** BĐH nhập "trễ +N phút" cho từng bàn.
  - Giờ dự kiến hiện trên bảng TV, trang công khai và lịch của VĐV, kèm nhãn "dự kiến".
- **Không đổi:** thứ tự bên 1/bên 2 trong vòng tròn giữ như hiện tại. Bên 1 chỉ ảnh hưởng thứ tự hiển thị; giao bóng do trọng tài tung đồng xu (ITTF 2.13).

## Session 2 — 2026-12-04 (câu hỏi mở của 3 planner; lead chọn theo best practice, như user giao ở Session 1; user có thể bác bất kỳ mục nào)
**V0/V1**
- 00: land W8 bằng cherry-pick 14 commit theo thứ tự trong phase-00. Quy tắc 0/0 = 0 của W8 giữ nguyên, ghi rõ revert được (`00f27b5`, `89888a9`); vẫn chờ owner xác nhận (Session 7 của plan 261130). Phase 38 của plan 261130 chạy **trước V2**. Phase 40 chạy song song V2, xong trước V4 và trước gate GĐ1.
- 01b: thêm `site.logoStyle` (`WORDMARK` mặc định | `TEXT`), xem D5. Icon dùng monogram "VT/TF" cho cỡ ≥32 px và chữ "V" cho favicon 16 px. Sider admin dùng icon SVG khi đang ở `WORDMARK`.
- 01c: khi tắt, API trả 403 `PUBLIC_ACCOUNTS_CLOSED`. Phiên của khách vẫn giữ nhưng bị chặn, không thu hồi. Không tách riêng đường upload biên lai. Điều kiện vận hành: chỉ tắt khi không còn đăng ký online nào đang chờ thanh toán; ghi vào runbook.
- 01d: cho BTC đặt cỡ từng bảng riêng là ngoài phạm vi; ghi nhận để làm sau nếu BTC cần.

**V2**
- Trong chế độ SNAKE, VĐV không hạt giống được bốc ngẫu nhiên (ITTF 3.6, bước 6).
- Cân bye theo nhánh: giới hạn số bye mỗi nhánh; hạt giống kế tiếp ở nhánh thiếu bye sẽ nhận bye (lựa chọn của planner).
- Khi gộp VĐV: các dòng lịch sử đơn vị không chồng thời gian được chuyển sang hồ sơ được gộp vào; dòng chồng thì giữ nguyên và cảnh báo.
- Vòng loại (QUALIFYING) bỏ qua tách đơn vị ở v1.
- Rule "ITTF/VN" mới: **bỏ cuộc = 0 điểm, truất quyền = 0 điểm**, đúng PDF mục V.1 ("Bỏ cuộc hoặc bị truất quyền thi đấu được 0 điểm") và ITTF 3.7.5.1. Không sửa rule mặc định hay các rule đang có.
- Đổi bên A-B-C khi đã có đội hình: trả 409.
- `teamRosterMax` cho phép 2–8, đặt 5 theo ý sếp.
- Không thêm AppSetting mặc định toàn cục cho các công tắc bốc thăm (YAGNI). BTC chọn trên form bốc thăm.

**V3**
- 03a: chỉ nhận **CCCD/số định danh 12 số**. CMND 9 số đã hết giá trị từ 01/01/2025 theo Luật Căn cước 2023; trẻ dưới 14 tuổi dùng số định danh 12 số. Xem số đầy đủ phải nhập lại mật khẩu. RESULTS_OPERATOR không thấy cả dạng che.
- 03b: đánh dấu đã thu dùng quyền đang dùng cho xác nhận lệ phí giải, không tạo vai trò thủ quỹ. Code giữ mặc định `KMT`; vận hành đổi sang `VTTF` trước khi thu khoản đầu tiên (prod chưa từng thu). Một mức phí chung; phí trẻ em để sau.
- 03c: trạng thái WAIVED là cách miễn duy nhất. Bật công tắc không tự kiểm lại các entry cũ; các thao tác xác nhận lại vẫn kiểm như bình thường.

**V4**
- 04a: chỉ bàn điều hành gắn link livestream (không phải trọng tài); không có link mặc định theo bàn.
- 04b: chỉ hiện giờ dự kiến khi lệch giờ công bố ≥5 phút. Trọng tài có nút "Kết thúc trận". Mã buổi kiểu `D1503-SANG`.
- 04c: không tự xác nhận khi trận đã phân thắng thua; trọng tài hoặc bàn điều hành bấm xác nhận như hiện nay. Trận đồng đội chưa hỗ trợ chế độ bấm điểm ở v1. Trang công khai hỏi lại mỗi 3 giây. Bảng TV chưa hiện điểm từng pha ở v1.

**Mobile (P3)**: dùng **Expo (React Native)** trong `apps/mobile`, dùng lại `packages/shared`, `competition-engine` và API hiện có. Ngày 11/12 user yêu cầu tiếp app, đồng ý hoàn thiện [M1 người xem và M2 trọng tài trên dev](../261211-1040-vttf-mobile-app/plan.md). Cổng public chỉ đọc ở website giữ khóa SSR trên server; cổng staff riêng chuyển explicit bearer có chữ ký và dùng guard/phiên/phân công hiện có. GAME/POINT tái sử dụng luật/contract 04c; POINT queue lưu theo origin/tài khoản/trận, giữ xung đột/đổi phân công để đối soát, finish tách khỏi confirm. Code/local đã kiểm trên `feat/mobile-dev-continuation`, chưa merge/push; native/staging/store và M3/M4 vẫn mở.

## Session 3 — 2026-12-07 (wave V3: lead-chosen, user --auto)

Mỗi mục dưới đây là lựa chọn của lead khi xử lý vòng review của 03a, 03b, 03c, theo nguyên tắc "lead-chosen (user --auto)". Ai thấy khác thì sửa ở đây và ghi lại. Nguồn: báo cáo `reports/code-reviewer-261207-p03{a,b,c}.md` và `reports/fullstack-developer-261207-p03{a,b,c}.md`.

**03a (CCCD và import hồ sơ VĐV)**
- **Commit = xem trước.** Hồ sơ do chính lượt import tạo ở lô trước không thành ứng viên khớp của lô sau. Lựa chọn NEW của người vận hành không bị ghi đè. Khớp với M1 trong review.
- **Quyền lượt PLAYERS:** tạo, tải, kiểm, nhập, chọn dòng và tải mẫu cần `players.create`. Xem và danh sách cần `players.read`. UMPIRE không thấy lượt nào.
- **Tối thiểu hóa dữ liệu:** `cccdHash` và `cccdLast4` bị xóa khỏi dòng PLAYERS khi lượt `DONE` hoặc `FAILED` (cùng transaction) và khi quét lưu giữ file. Điều này thay cho spec "dòng giữ last4 và hash", theo nguyên tắc xóa khi không còn cần (Nghị định 13/2023).
- **Thông báo dòng không có chữ số CCCD**, với mọi vai trò.
- **Khóa:** xóa CCCD luôn được phép, kể cả khi thiếu khóa. Ghi và xem trả 503 khi thiếu khóa. Gộp có CCCD mà thiếu khóa trả 409 `IDENTITY_KEYS_MISSING`.
- **Audit của CCCD** ghi `identity: 'set' | 'cleared'`, không ghi số. Spec ghi khóa `cccd`, nhưng `maskPii` sẽ biến giá trị này thành `***` và mất thông tin.
- **Gộp hai hồ sơ đều có CCCD:** trả 409 `MERGE_CONFLICT` với `issues[0].code = IDENTITY_CONFLICT`, để modal gộp hiện đúng cách.
- **Mẫu CCCD:** số `000…` hoặc toàn một chữ số bị từ chối, để dòng mẫu không tạo hồ sơ giả.
- **Mã lỗi trùng CCCD:** chỉ chỉ mục `cccdHash` mới được gọi là "CCCD trùng". Các lỗi unique khác có thông báo riêng.
- **Hai người mới trùng họ tên, giới tính, năm sinh và không CCCD** trong một file: dòng sau là ERROR, kể cả khi người vận hành chọn NEW. Áp dụng như nhau ở mọi cỡ lô.
- **Hồ sơ import không công khai** (`isPublicProfile = false`, `noindex`).

**03b (hội viên và QR phí)**
- **Quyền:** `tournaments.update` cho mọi route hội viên của admin. Không có vai trò thủ quỹ. Đây là quyết định Session 2, được xác nhận ở đây.
- **Gộp và mã chưa đóng:** dòng `PENDING` có mã bị bỏ khi gộp thì chặn gộp (409 `MEMBERSHIP_CONFLICT`). BTC phải hủy mã hoặc ghi nhận tiền trước. Chọn cách này thay vì chuyển mã sang hồ sơ giữ lại, vì chuyển mã làm khoản tiền có thể không khớp hồ sơ.
- **Hủy mã là một hành động riêng** (`POST cancel-code`, audit `membership.codeCancel`), không dùng lại "Hoàn tác".
- **Hai dòng `PENDING`:** giữ dòng có mã (mã chỉ có ở một bên thì bên đó thắng). Cả hai có mã thì xung đột.
- **Đổi giữa `PAID` và `WAIVED`** bị từ chối (409 `MEMBERSHIP_DECIDED`). Phải hoàn tác trước.
- **Ngày đóng:** giữ hộp chọn ngày (mặc định hôm nay, không quá hôm nay). Chọn ngày khác với ngày đã ghi bị từ chối (409), không ghi đè âm thầm. Hàng loạt đánh dấu hôm nay. Không chọn phương án "chỉ ghi hôm nay" cho đơn lẻ.
- **Tìm mã bỏ qua năm lọc** và trả năm của dòng tìm được. Thanh hàng loạt bị ẩn khi đang tìm mã.
- **Mã dính liền chữ phía sau không được nhận** (chấp nhận, L8). Tiền tố không được kết thúc bằng `HV`.

**03c (điều kiện hội viên khi đăng ký)**
- **Năm = năm của ngày khai mạc giải** (`membershipYearOf`).
- **`MEMBERSHIP_REQUIRED` không ghi đè được,** kể cả ADMIN. Chỉ `WAIVED` là cách miễn.
- **Xác nhận lại đội đã rút cũng bị kiểm** (H1).
- **Gửi đăng ký trực tuyến:** chỉ kiểm VĐV thuộc người gửi. Đối tác nhập tay và VĐV không thuộc người gửi được kiểm khi duyệt. Người gửi có thể đã đóng phí rồi bị từ chối khi duyệt. Chấp nhận, vì lúc gửi không được để lộ ai đã đóng phí.
- **Người xem thấy năm trong thông báo.** Mục Hội viên của tài khoản hiện các năm có giải mở đăng ký và mọi dòng đã có từ năm hiện tại. Chỉ năm đang mở đăng ký mới xin được mã mới.
- **VĐV mới (chưa có hồ sơ):** thông báo yêu cầu tạo hồ sơ và ghi hội viên trước. Nút "Tạo hồ sơ & duyệt" bị khóa khi công tắc bật.
- **Import:** dòng cập nhật của entry đã `CONFIRMED` không bị kiểm lại. Dòng mới và entry chưa xác nhận vẫn bị kiểm.
- **Đăng ký đã có không bị kiểm lại** khi bật công tắc.

**40e (không đổi quyết định)**
- Lượt k6 và build Docker chưa chạy được trên máy này (không có Docker và k6). Ghi nhận, không tạo quyết định mới.
