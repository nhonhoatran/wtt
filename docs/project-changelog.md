# Project Changelog — Kamito

> Cập nhật: 2026-12-07. Mục mới nhất ở trên. Trạng thái commit ghi theo lịch sử git tại ngày cập nhật. Dòng "chưa commit" trong các mục cũ là trạng thái tại thời điểm mục đó được viết. Các mục từ 2026-11-12 đến 2026-11-20 nằm ở [lưu trữ](./project-changelog-archive-2026-11-12-to-2026-11-20.md).
> Lộ trình và trạng thái phase: [development-roadmap.md](./development-roadmap.md).

## 2026-12-06 — V2 nhóm C: ghim hạt giống, nút số hạt giống, tách đơn vị nhánh chính và chia đều BYE (02c)

Plan: `plans/261204-1108-vttf-boss-feedback-priorities/` (phase 02c). Nhánh `v2/02c` (worktree `F:/wtt-wt/v2-02c`), HEAD `97c48c8`, nằm trên `main` `3ea1134`. Trạng thái: **đã merge vào `main` `6c35f6b` ngày 2026-12-07** (test sau merge xanh, chỉ đỏ cặp login-limit đã biết). Đã code, đã review, đã kiểm UI. Kết quả cổng hồi quy 2026-12-07: **xanh**. Một migration, chỉ thêm; tổng 37 migration.

### Thêm
- **Ghim hạt giống** (02c): `pins` trong body xem trước và bốc thăm, đặt hạt giống vào ô (MAIN) hoặc bảng (GROUP, cách xếp `SNAKE`). Lưu `Draw.pins`. Lỗi `INVALID_PIN`, `PINS_NOT_SUPPORTED`, `PINS_REQUIRE_SNAKE`. Chi tiết: [draws-and-groups](./draws-and-groups.md#ghim-hạt-giống-và-tách-đơn-vị-nhánh-chính-v2-02c).
- **Nút số hạt giống 2/4/8/16** (02c, admin): lối tắt cho ô "Số hạt giống" của nhánh chính. Không có trường lưu mới.
- **Tách đơn vị cho nhánh chính** (02c): `Draw.separateByUnit` áp dụng cho MAIN. Hạt giống được xếp trước, VĐV còn lại tránh đặt cùng đơn vị ở vòng đầu khi có thể. Nhánh lấy từ bảng đổi chỗ hai suất cùng hạng, cùng nửa nhánh, khác bảng khi điền lần đầu (`unitExchanges` trong audit). Cảnh báo `UNIT_SEPARATION_FIRST_ROUND`.
- **Chia đều BYE theo nửa nhánh** (02c): `Draw.balanceByesByHalf` (mặc định tắt), chỉ MAIN không lấy từ bảng. Hai nửa nhánh chênh nhau tối đa 1 BYE.
- **Bỏ ghim không còn hợp lệ** (02c, admin): bỏ khi đổi thông số, khi xem trước bị từ chối, và khi mở lại từ bản nháp. Thông báo "Đã bỏ ghim của {tên} vì không còn hợp lệ với thông số mới.".

### Đổi
- **Cảnh báo bốc thăm** (02c): thêm `PIN_OFF_PATTERN` (MAIN), `PIN_OUTSIDE_TIER` (GROUP) và `UNIT_SEPARATION_FIRST_ROUND` (MAIN). GROUP giữ `UNIT_SEPARATION_RELAXED` và `UNIT_SEPARATION_INCOMPLETE`.
- **Audit `draw.generate`** (02c): ghi thêm `warnings` khi có (cả nhánh GROUP của 02b, bổ sung cho 02b), `unitCost` và `unitFirstRoundPairs` cho MAIN.
- **Thông báo BYE** (02c): khi bật chia đều BYE và có pin mà không đặt được BYE, API trả 422 `CANNOT_PLACE` với thông báo tiếng Việt.

### Breaking và lưu ý triển khai
- Migration 37 `20261206110000_add_draw_pins_and_bye_balance`: hai `ADD COLUMN` (`Draw.pins` JSONB NULL, `Draw.balanceByesByHalf` BOOLEAN NOT NULL DEFAULT false) và CHECK `Draw_pins_array_check`. Rollback ghi trong file migration. Chi tiết: [architecture-data-and-media](./architecture-data-and-media.md#migration-v2-nhóm-c-2026-12-06).
- Phản hồi và audit có thêm `pins` (`null` khi không ghim) và `balanceByesByHalf` (`false` khi tắt) trong `params`. Các khóa mới là bổ sung, không đổi khóa cũ.
- Với công tắc tắt và không có pin, bốc thăm cho cùng kết quả như trước (golden test).

### Giới hạn đã biết
- Pin chỉ nhận VĐV có hạt giống.
- QUALIFYING bỏ qua tách đơn vị và chia đều BYE (v1).
- Mở lại làm trống mọi ô `GROUP_PLACE` rồi điền lại sẽ chạy đổi chỗ đơn vị lần nữa (chấp nhận).

### Kiểm chứng
- Review code: 9/10 (bản review lại trên `6226bc4`); follow-up 8.5/10 (F-M1 thông báo không tự xóa, F-M2 lượt thử lại làm mất sửa đổi đang chờ). Vòng sửa 3 (`97c48c8`) sửa cả hai và thêm test ledger, review lại 9/10.
- Kiểm UI: 14 hạng mục khớp checklist sau hai lần kiểm lại. Trình duyệt không chạy lại trong phiên viết tài liệu.
- Số liệu của developer: engine 476 test, admin unit 294, browser `draw-pins-and-presets` 11/11, API e2e `draw-pins-and-knockout-units` 7 (chưa chạy lại trong phiên viết tài liệu).
- Cổng hồi quy (2026-12-07, `97c48c8`): **xanh**. Lint, typecheck, build xanh; engine 476 đạt; API 1622 đạt, 2 đỏ là cặp login-limit đã biết trên DB gate (14/14 trên DB sạch); admin browser 341/341; client Playwright 264/0/30 bỏ qua; migration 37 khớp.


Plan: `plans/261204-1108-vttf-boss-feedback-priorities/` (phase 02b, 02e); phase 40c thuộc `plans/261130-0948-match-day-hardening-and-feature-program/`. Nhánh tích hợp `v2/b-int` (worktree `F:/wtt-wt/v2-b-int`), nằm trên `main` `23d631c`. Trạng thái: đã merge vào `main` (`9be245e`). Hai migration, chỉ thêm; tổng 36 migration.

### Thêm
- **Tách đơn vị khi bốc thăm vòng bảng** (02b): `Draw.separateByUnit` (mặc định tắt). VĐV cùng đơn vị được rải qua các bảng; số va chạm tối thiểu là tổng `max(0, số VĐV của đơn vị − số bảng)`. Xem trước trả thêm `unitOutlook`. Chi tiết: [draws-and-groups](./draws-and-groups.md#tách-đơn-vị-và-hạt-giống-rắn-v2-02b).
- **Hạt giống rắn** (02b): `Draw.groupSeedingMode` = `SNAKE` (mặc định `POT_ORDER`). Hạt giống đi theo hàng rắn; mỗi bậc (1, 2, 3–4, 5–8…) bốc ngẫu nhiên trong các bảng của bậc đó, bậc bị cắt ở cuối hàng để mỗi bảng có một hạt giống mỗi hàng.
- **Cảnh báo sau khi bốc** (02b): `UNIT_SEPARATION_RELAXED` (va chạm không tránh được) và `UNIT_SEPARATION_INCOMPLETE` (còn tránh được, nhưng hạt giống hoặc vị trí cố định chặn). Audit bốc thăm ghi thêm `unitCollisions` và `unitCollisionFloor`.
- **Bên A-B-C bốc thăm** (02e): `SubEvent.teamSideByLot` (mặc định tắt). `PUT /admin/matches/:id/tie-sides` ghi bên đã bốc (`Match.teamAbcSide`), audit `match.tieSides.set`. Khóa khi đã có đội hình.
- **Sức chứa đội** (02e): `SubEvent.teamRosterMax`, để trống nghĩa là theo thể thức, nhập từ 2 đến 8. Đội không vượt được mức này.
- **Hồ sơ công khai dùng một predicate** (40c, nội bộ): `apps/api/src/modules/public-scope/public-player-privacy.ts`. Kết quả và thành tích tra `entryId` trước, rồi đếm và lấy trang trong một transaction REPEATABLE READ. Đầu ra không đổi.

### Đổi
- **Thẻ trùng trong bảng** (02b): "Trùng đơn vị" khi mọi VĐV trùng đều có đơn vị, "Trùng đơn vị / CLB" khi lẫn lộn, còn lại "Trùng CLB". Trùng được tính theo đơn vị khi có, không thì theo CLB.
- **Mở lại trận đồng đội** (02e): khi không còn đội hình nào của trận, bên A-B-C bị xóa và phải bốc lại.

### Breaking và lưu ý triển khai
- Migration, theo thứ tự: `20261206100000_add_draw_group_seeding`, rồi `20261206100100_add_team_side_lot_and_roster_max`. Chạy `migrate deploy` trước api và worker. Chi tiết: [architecture-data-and-media](./architecture-data-and-media.md#migration-v2-nhóm-b-2026-12-06).
- Bốn công tắc mới đều tắt mặc định. Khi tắt, bốc thăm cho cùng kết quả như trước, trận đồng đội chạy như trước.
- **Giới hạn đã biết** (02b): với `POT_ORDER` và tách đơn vị, pot 1 giữ cố định trên bảng A..G, nên có thể còn va chạm tránh được. Lúc đó cảnh báo là `UNIT_SEPARATION_INCOMPLETE`.
- **Giới hạn đã biết** (02e): trang công khai và phiếu in ghi chữ A-B-C theo thứ tự đăng ký cho đến khi có kết quả bốc thăm.

### Kiểm chứng
- Cổng hồi quy trên `v2/b-int` (`90aa025` cộng các sửa test): lint 9/9, typecheck 14/14, build 9/9; engine 428 đạt; migration 36 đã áp trên ba DB. Client Playwright production 264 đạt, 0 đỏ, 30 bỏ qua, cùng số với `main`.
- API: một test ngày theo giờ thật đã ghim đồng hồ; cặp test giới hạn đăng nhập đỏ trên DB cổng (xanh trên DB sạch). Browser admin `tie-side-lot` đỏ 4/5 do lỗi test, sau sửa xanh 5/5.
- Review 02b: hai mục High (cảnh báo chưa hiện; POT_ORDER với tách đơn vị bỏ sót kết quả đạt tối thiểu) và mục Medium về hai hạt giống cùng hàng đã sửa, có probe và test.
- Chạy lại đầy đủ browser admin sau khi sửa: 329/329. Chủ dự án quyết định giữ pot 1 cố định với `POT_ORDER` và tách đơn vị (2026-12-06). Còn mở: `UNIT_SEPARATION_INCOMPLETE` chưa có test e2e riêng.

## 2026-12-05 — Phase 40 (40a, 40b, 40d) hạ tầng API, danh sách đọc một snapshot, loader và sitemap phía client

Plan: `plans/261130-0948-match-day-hardening-and-feature-program/` (phase 40a, 40b, 40d). Nhánh tích hợp `w8/p40-int` (HEAD `0e39f45`, gồm `w8/p40a`, `w8/p40b`, `w8/p40d`). Trạng thái: **đã merge vào `main`** (`27edbef`). Không có migration, không đổi env, không có switch mới. Phase 40c và 40e không nằm trong mục này.

### Thêm
- **Bull-board trả 503 thay vì treo** (40a): khi Redis không sẵn sàng, request `/api/*` của bull-board chờ tối đa 2 giây rồi nhận `503 QUEUES_UNAVAILABLE`, kể cả khi Redis rớt sau khi khởi động. Người chưa đăng nhập vẫn nhận 401. Chi tiết: [auth-and-rbac](./auth-and-rbac.md#hàng-đợi-bull-board).
- **Trận đang và sắp diễn ra dùng chung một loader** (40d): trang chủ và trang giải gọi `loadNowAndNext` và cùng component `NowAndNextMatches`. HTML hiển thị không đổi (snapshot trước và sau khi tách).

### Đổi
- **Danh sách nội dung admin, nhật ký thao tác và danh sách tin/video công khai** (40b): trang và tổng đếm đọc trong một `$transaction` mức REPEATABLE READ, chuyển sang `content-query.service.ts`, `audit-log-query.service.ts`, `public-content.query.ts`. Controller chỉ gọi service. Chi tiết: [code-standards](./code-standards.md#danh-sách-một-đường-duy-nhất).
- **Báo lỗi hạ tầng của api** (40a): sáu mã (`QUEUES_UNAVAILABLE`, `QUEUE_UNAVAILABLE`, `DB_BUSY_RETRY`, `SERVICE_UNAVAILABLE`, `RECEIPT_UPLOAD_UNAVAILABLE`, `CLIENT_ABORTED`) tối đa một báo cáo mỗi phút cho mỗi mã và mỗi tiến trình. Log lỗi kết nối của producer queue tối đa một lần mỗi phút cho mỗi queue.
- **Sitemap dùng cache theo `matchday`** (40d): `getSitemap` dùng `policy: 'matchday'` và sáu tag. Chỉ số và mọi chunk dùng chung một bản cache trong một TTL (`MATCHDAY_REVALIDATE_SECONDS`, `.env.example` ghi 30 giây).
- **Nhãn vòng bảng xếp hạng** (40d): `rankingStageLabel` đọc mã qua `describeRoundCode`. Đầu ra không đổi.
- **Trang lỗi và 404 không tải dictionary** (40d): chữ lấy từ `i18n/boundary-copy.ts`; test so với `vi.json` và `en.json`.

### Sửa
- **Bull-board không lộ thông điệp của driver** (40a): trước đó lỗi trả 500 kèm nội dung thô. Nay 503 `QUEUES_UNAVAILABLE` khi Redis không sẵn sàng, còn lại 500 `INTERNAL_ERROR`. Lỗi 4xx của bull-board giữ nguyên.
- **Client ngắt upload giữa chừng** (40a): log `warn` `client aborted request`, giữ status đã trả, không ghi `error` và không báo từng lần.
- **Test ổn định hơn** (40a, 40d): hai spec W7 (`best-placed-qualifiers`, `admin-registrations-concurrency`) có timeout 15 giây cho các case nặng, assertion không đổi. Test 429 của bảng TV đợi đúng theo `Retry-After`, không còn chờ 100 giây cố định, không retry. Test server-hook error-tracking chạy khi không có DSN trình duyệt. Tie-spec ghi rõ giới hạn của fast-forward.
- **Full-flow bước 8 đọc ngày lúc chạy bước** (40d): dùng `todayInTimezone('Asia/Ho_Chi_Minh')` thay vì ngày của seed.

### Breaking và lưu ý triển khai
- Không migration, không đổi env. Mọi route giữ status, body và `Retry-After`.
- **Thứ tự khi bằng nhau** trong danh sách nội dung admin và nhật ký: các dòng cùng giá trị sắp xếp giờ theo `id` tăng dần, nên thứ tự có thể khác trước.
- **Danh sách chậm quá 5 giây** nay trả 503 `DB_BUSY_RETRY` (mặc định transaction của Prisma), không trả chậm như trước.
- **Sitemap có thể cũ tới một TTL matchday** sau khi trận chốt hoặc bị gỡ, nếu tag chưa kịp revalidate. Đổi về `policy: 'none'` là một dòng.
- **Bundle client** giảm khoảng 103 KB tổng các file `.js` trong `.next/static/chunks` (đo một lần, chưa gzip). Hai chunk vẫn chứa dictionary đầy đủ qua một module khác, chưa xác định.
- Nhãn QF-3 vẫn khác giữa bảng xếp hạng ("Lượt 3") và thẻ trận ("Lượt 1"). Đổi chữ là quyết định của chủ dự án.

### Kiểm chứng
- Cổng hồi quy trên `w8/p40-int`, HEAD `0e39f45`: lint và typecheck 18/18, build 9/9; unit client 426, worker 137, admin 276; API 1521 đạt, 2 lỗi thuộc cặp giới hạn đăng nhập trên DB cổng (đạt 14/14 trên DB sạch); Playwright client production 264 đạt, 0 lỗi, 30 bỏ qua; full-flow desktop và mobile 8/8 bước.
- Review trước sửa có mục High ở bull-board readiness (40a) và ở snapshot của danh sách (40b). Cả hai đã sửa và có test; 40d không có Critical hay High.
- Còn mở: dòng `AppSetting` rác chưa kiểm trên DB (chỉ đọc); log `Stream isn't writeable` khi đóng queue trong test bull-board (chỉ là log); nhánh báo lỗi trình duyệt với DSN chưa chạy trong cổng.

## 2026-12-05 — V2 nhóm A: đơn vị thi đấu (02a) và truất quyền, bốc thăm tự động (02d)

Plan: `plans/261204-1108-vttf-boss-feedback-priorities/` (phase 02a, 02d). Nhánh `v2/a-int` (worktree `F:/wtt-wt/v2-a-int`), HEAD `b96c378`, nằm trên `main` `b15f395`. Đã merge vào `main` (commit merge V2 nhóm A, sau `27edbef`). Hai migration, chỉ thêm.

### Thêm
- **Danh mục đơn vị** (02a): `Unit` với mã, tên tiếng Việt và tiếng Anh, loại `PROVINCE`, `SECTOR`, `CLUB`, bật/tắt. Admin: mục "Đơn vị (Đoàn/CLB)". Chi tiết: [đơn vị thi đấu](./architecture-players-and-imports.md#đơn-vị-thi-đấu-v2-nhóm-a-02a).
- **Lịch sử đơn vị của VĐV** (02a): chuyển đơn vị, sửa và xóa dòng trong hồ sơ admin. Không nhập ngày sau hôm nay; chuyển sang đơn vị đang thuộc bị từ chối. Gộp VĐV chuyển các dòng không chồng ngày.
- **Đơn vị của đăng ký** (02a): `Entry.unitId` và `Team.unitId` chốt lúc đăng ký, mặc định lấy từ hồ sơ. Cặp hai đơn vị khác nhau được cảnh báo `ENTRY_UNIT_AMBIGUOUS`. Nút "Điền đơn vị từ hồ sơ VĐV" theo nội dung, bỏ qua đăng ký đã rút.
- **Cột "Mã đơn vị" khi import và export** (02a): cột 16, tùy chọn.
- **Script backfill đơn vị từ `Player.club`** (02a): `scripts/backfill-units-from-club.mjs`. Mặc định chỉ chạy thử; `--apply` chỉ sau khi CSV được duyệt.
- **Luật vòng bảng: điểm khi truất quyền và tự bốc thăm** (02d): `pointsDisqualifiedLoss`, `autoDrawLots`. Khối hòa sau mọi tiêu chí của bảng đã đấu xong được bốc, đánh dấu `byLot`, ghi audit `group.autoLot`. Luật ITTF/VN được seed, luật có sẵn không đổi.
- **Nhãn "Bốc thăm" trên bảng công khai** (02d): trong ô hạng khi màn hình rộng hơn 640 px, dưới tên VĐV khi 640 px trở xuống. Bảng suất tốt nhất chỉ hiện khi đã chốt.
- **Hồ sơ công khai có đơn vị** (02a): dòng đơn vị thay CLB khi có; "Lịch sử đơn vị" hiện `MM/YYYY – MM/YYYY` hoặc `MM/YYYY – nay`.

### Đổi
- **Xếp tay trên thẻ bảng** (02d): khi hạng đang do bốc thăm, thẻ hiện thông báo và nút "Xếp tay". Hộp thoại giữ hạng tay của các khối không hiện, nên lưu một khối không làm mất khối khác.

### Breaking và lưu ý triển khai
- Migration, theo thứ tự: `20261205130000_add_units`, `20261205130100_add_group_rule_dq_points_and_lots`. Chạy trước api và worker. Chi tiết: [architecture-data-and-media](./architecture-data-and-media.md#migration-v2-nhóm-a-2026-12-05).
- Không có biến môi trường mới. Hai công tắc luật bốc thăm đều không đổi hành vi khi chưa bật.
- **BTC chọn luật ITTF/VN** cho nội dung trước khi bốc thăm. Luật bị khóa sau bốc thăm.
- **Hạng bốc thăm vào điểm xếp hạng** (`GROUP-n`), theo ITTF. Chờ chủ dự án xác nhận (câu hỏi M1, còn mở).
- Đổi đơn vị của VĐV không đổi đăng ký đã tạo: đăng ký giữ đơn vị lúc chốt.
- Import không hiện cảnh báo cặp khác đơn vị; đơn vị để trống, điền bằng nút theo nội dung.
- Backfill: chưa chạy `--apply` trên dữ liệu thật. Trước đó, CSV phải được BTC duyệt.

### Kiểm chứng
- Lớp 1 đến 3 trên `v2/a-int` (cổng trước khi sửa nhãn trên điện thoại): lint và typecheck xanh, build 9/9, shared 356, worker 142, competition 406, admin unit 279, API lớp đơn vị và bốc thăm đạt. Test backfill đạt, gồm `--apply` trên `_test`. Hai test đăng nhập giới hạn đỏ trên DB cổng, chạy trên DB sạch thì 14/14.
- Lớp 4 (client Playwright, production, CSP enforce): lần đầu 263 đạt, 1 đỏ `[mobile] knockout-formats.spec.ts:15` (cột hạng tràn ở 390 px vì nhãn bốc thăm). Đã sửa ở `c03c62d` (merge `b96c378`): trên điện thoại nhãn nằm dưới tên. Chạy lại: 264 đạt / 0 đỏ / 30 bỏ qua; client unit 411/411.
- Còn mở: câu hỏi M1 (điểm xếp hạng từ hạng bốc thăm); hai khối bốc thăm liền nhau cùng điểm hiện thành một khoảng hạng trong hộp "Xếp tay" (giới hạn đã biết, không sai kết quả); backfill chưa chạy trên dữ liệu thật.

## 2026-12-05 — Phase 38 đồng đội và trọng tài: đội hình, khóa đổi loại môn, hộp thành viên, phạm vi trọng tài, ba switch mới (38a–38d)

Plan: `plans/261130-0948-match-day-hardening-and-feature-program/` (phase 38a, 38b, 38c, 38d). Nhánh `w8/p38-int`, chưa merge vào `main`, chờ duyệt. Không có migration, không đổi env.

### Thêm
- **Switch `teams.accentInsensitiveNames`** (38d, mặc định tắt): bật thì tên đội công khai xếp và tìm không phân biệt dấu; trong admin gõ "ha noi" ra "Hà Nội". Chi tiết: [auth-and-rbac](./auth-and-rbac.md#cài-đặt-vận-hành-settings), [public-site](./public-site.md#đội-và-trận-đồng-đội-w7-p34b).
- **Switch `public.entries.showTeamRoster`** (38d, mặc định tắt): bật thì tab đăng ký công khai của nội dung đồng đội hiện dòng thành viên (tên công khai) dưới mỗi đội.
- **Switch `exports.umpireColumn`** (38c, mặc định tắt): bật thì file Excel lịch thi đấu và kết quả có thêm cột cuối "Trọng tài" (trọng tài hiệu lực của trận, xem [match-results](./match-results.md#trọng-tài-w6)).
- **Hộp thành viên đội trong admin** (38b): nút "Bỏ đội trưởng"; Esc khi đang đổi tên chỉ hủy đổi tên, Esc lần hai đóng hộp; focus chuyển sang nút đối ứng sau thao tác đội trưởng. Nhãn đếm "Số VĐV/cặp/đội" khi giải có nội dung đồng đội.
- **Thông báo đăng ký riêng** (38a): đăng ký trực tuyến vào nội dung đồng đội (422 `TEAM_REGISTRATION_UNSUPPORTED`) hiện thông báo riêng. Các mã 422 khác vẫn dùng thông báo chung.
- **Link đội trên lịch theo bàn** (38a): tên đội trong dòng lịch theo bàn mở trang đội.

### Đổi
- **Dashboard "trận chờ xử lý" của trọng tài** (38c): chỉ liệt kê trận trọng tài được phép nhập. Số đếm tổng hợp vẫn tính cả giải.

### Sửa
- **Đua giữa đổi loại môn và tạo nội dung** (38b): đổi `competitorKind` khóa dòng môn (`FOR UPDATE`), tạo nội dung khóa `FOR KEY SHARE` và kiểm lại luật đội cùng danh sách xếp hạng trong transaction. Trước đây hai thao tác chạy song song có thể cùng qua kiểm tra. Chi tiết: [code-standards](./code-standards.md) (khóa dòng).
- **Đội hình trận đồng đội công khai** (38a): API chỉ đọc đội hình khi trận đã bắt đầu, không đọc trước rồi mới lọc.

### Breaking và lưu ý triển khai
- **Trọng tài thấy ít trận hơn ở dashboard "trận chờ xử lý"** (38c, release note): danh sách chỉ còn trận trọng tài được nhập. Thẻ tổng hợp vẫn đếm cả giải.
- Ba switch mới đều tắt mặc định, nên giao diện công khai và file xuất giữ như cũ khi deploy. Hai thay đổi không có switch: link đội trên lịch theo bàn và thông báo 422 riêng khi đăng ký đồng đội.
- Không migration, không đổi env. Muốn tắt một switch: đặt lại mặc định trên `/settings`.

### Kiểm chứng
- Cổng hồi quy phase 38 trên `w8/p38-int` (HEAD `03b8c49`): lint, typecheck, build, unit và e2e xanh. Một test `public-player-names` dùng mock cũ đã sửa trong `03b8c49`.
- Test đua khóa đổi loại môn: cả hai thứ tự đều đỏ trên `main`, xanh khi có sửa.
- Review 38a–38d: không có lỗi Critical hay High; các mục Medium đã sửa.
- Còn mở khi ghi nhận: lỗi giới hạn đăng nhập trên DB cổng (chạy trên DB sạch thì qua); một lỗi socket của admin browser; full-flow mobile đỏ một lần rồi pass khi chạy lại; chưa kiểm dòng `AppSetting` rác trên DB (chỉ đọc).
- Test revalidate trận của `team-events.spec` đỏ khi chạy cục bộ trước đó (cả trên `main`), pass trong cổng này. Nguyên nhân gần nhất là môi trường; CI `client-e2e` chưa xác minh.

## 2026-12-04 — V1 yêu cầu phản hồi của chủ dự án: switch trang trận, thương hiệu VTTF, tắt tài khoản người xem, giới hạn bảng 20 (01a–01d)

Plan: `plans/261204-1108-vttf-boss-feedback-priorities/` (phase 01a, 01b, 01c, 01d). Nhánh `v1/integration`, HEAD `ed4b76a`, nằm trên V0 (`2646eaa`). Chưa merge vào `main`, chờ chủ dự án duyệt. Không có migration, không đổi schema.

### Thêm
- **Switch trang trận** (01a): `public.match.showSummary` (mặc định tắt, ẩn dòng "Tóm tắt") và `public.match.showPath` (mặc định bật). Chi tiết: [public-site](./public-site.md#thương-hiệu-vttf-v1-p01b).
- **Thương hiệu VTTF** (01b): `site.logoStyle` (`WORDMARK` mặc định, hoặc `TEXT`) và `site.logoMediaId` (ảnh logo, mục đích `site-logo`). `GET /site` trả `display.logo` và `display.logoStyle`. Icon và favicon sinh từ một nguồn (`packages/ui-tokens/src/brand-mark.ts`) bằng `scripts/generate-brand-icons.mjs`.
- **Công tắc tổng tài khoản người xem** (01c): `publicAccounts.enabled` (mặc định bật). Tắt thì API trả 403 `PUBLIC_ACCOUNTS_CLOSED` cho mọi route khách, trừ đăng xuất. Phiên đang có được giữ nguyên.

### Đổi
- **Giới hạn bảng** (01d): `draw.defaultGroupSize` tối đa 16 → 20. Engine, API và wizard từ chối bảng quá 20 VĐV (422 `GROUP_TOO_LARGE`, cả khi đặt `groupCount` tay). Chi tiết: [draws-and-groups](./draws-and-groups.md#vòng-bảng).
- Sider admin dùng biểu tượng SVG khi `logoStyle` là `WORDMARK`, tiêu đề tab admin khôi phục.

### Sửa
- Wizard bốc thăm, nút "Bốc lại": khi nháp có số bảng vượt trần 20 thì mở lại với cỡ bảng mặc định và có cảnh báo, không còn kẹt ở `GROUP_TOO_LARGE`. Lỗi bốc lại vẫn hiện sau khi sửa tham số.
- Trường upload ảnh trong `/settings` tự xóa giá trị khi người dùng xóa hết (và sau khi reset setting).
- Khách có cookie phiên công khai không còn gặp error boundary khi tài khoản đã đóng và `/site` còn cache cũ (trang đóng hiển thị thông báo, HTTP 200).

### Breaking và lưu ý triển khai
- **Hai mặc định có hiệu lực ngay sau deploy, không phải mặc định cũ:** trang trận ẩn dòng "Tóm tắt" (`showSummary` tắt), header hiện logo chữ VTTF (`logoStyle` = `WORDMARK`). Muốn giữ kiểu cũ: đặt `site.logoStyle` = `TEXT`, bật `public.match.showSummary` nếu cần.
- Đổi tên hiển thị thành VTTF là thao tác ở `/settings` (`site.name`), không cần deploy. Tên nội bộ `kamito` giữ nguyên.
- Bảng trên 20 VĐV bị từ chối (`GROUP_TOO_LARGE`).

Commit trên `v1/integration`: `0dec1e0`, `eb7848e` (01a); `42c8496`, `c40aa6e` (01c); `bab92be`, `2dc33c4`, `0c3f978` (01b); `ffb55d9`, `859defe`, `1887921`, `ed4b76a` (01d).

## 2026-12-03 — W7 nội dung đồng đội: đội, danh sách thành viên, trận con, BXH đồng đội, admin và site công khai (31a–34b, kể cả 33b)

Plan: `plans/261130-0948-match-day-hardening-and-feature-program/` (Session 6, lead chọn phương án A của Q1–Q8). Commit: `dfc7aa1` (31a), `56a1c1e` (31b), `54ba3d4` (32a), `a26b465` (34a), `de2fd32` (32b), `e144604` (33a), `14ca4e9` (34b), `b99dd4b` (33b). Cổng W7 chưa chạy.

### Thêm
- **Dữ liệu** (31a): giá trị `TEAM` cho môn và competitor; bảng `Team`, `TeamMember`, `TeamTieLineup`, `TeamRubber`; `SubEvent.teamFormat`; `GroupStanding.rubbersFor/rubbersAgainst`. Bốn thể thức: 5 đơn (A-X, B-Y, C-Z, A-Y, B-X), 4 đơn 1 đôi, đôi trước 4 đơn, đơn-đôi-đơn. Một trận đồng đội là một `Match`; trận con là dòng `TeamRubber`. Chi tiết: [Migration W7](./architecture-data-and-media.md#migration-w7-2026-12-03).
- **API đội** (31b): tạo đội, đổi tên (slug giữ nguyên), thêm và bỏ thành viên, đội trưởng. Số VĐV tối đa theo thể thức, kiểm giới tính và tuổi từng người (ADMIN ghi đè có lý do), một đội mỗi VĐV mỗi nội dung, không bỏ được người đã thi đấu. Nội dung đồng đội cần thể thức, không gắn bảng xếp hạng, không vòng loại, không suất tốt nhất. Chi tiết: [Nội dung đồng đội](./architecture-players-and-imports.md#nội-dung-đồng-đội-w7).
- **BXH bảng đồng đội** (32a): điểm trận đồng đội; giữa các đội bằng điểm thì điểm đối đầu, tỷ số trận con, ván, điểm (ITTF). Tiêu chí mới `RUBBER_RATIO`, `HEAD_TO_HEAD_RUBBER_RATIO`.
- **Nhập trận đồng đội** (32b): `PUT /admin/matches/:id/lineup` và `PUT /admin/matches/:id/rubbers/:number`. Trận con theo thứ tự, trận đồng đội tự chốt khi đủ đa số và đẩy người thắng; trận con còn lại "Không thi đấu". Thời lượng xếp lịch × số trận con, xung đột theo danh sách đội, phiếu trận có dòng trận con. Chi tiết: [match-results](./match-results.md#trận-đồng-đội-w7).
- **Admin** (33a): loại "Đồng đội" ở danh mục môn, ô "Thể thức đồng đội" ở nội dung, "Thêm đội", hộp "Thành viên" (thêm, bỏ, đội trưởng, "Đổi tên đội"), bản chỉ đọc cho người không có quyền sửa, nhãn audit.
- **Admin drawer trận đồng đội** (33b): `TieDrawerBody` trong màn nhập tỷ số gồm thứ tự thi đấu, bảng trận con, panel một trận con, "Cả đội không đấu đủ…" và "Mở lại". Cột "Trận con" ở BXH nhóm đồng đội; phiếu in có bảng trận con. Drawer chỉ đóng (`onConfirmed`) khi trận đồng đội đã `OFFICIAL`. Chi tiết: [match-results](./match-results.md#drawer-trận-đồng-đội-admin-p33b).
- **Site công khai** (34a, 34b): tên đội thay danh sách thành viên ở mọi nơi; trang trận đồng đội có bảng trận con và "Thứ tự thi đấu" (chỉ khi đã bắt đầu); trang đội `/events/:slug/teams/:teamSlug`; cột "Trận con" ở BXH bảng. Chi tiết: [public-site](./public-site.md#đội-và-trận-đồng-đội-w7-p34b).
- **Cache:** mutation `team.update` cho đổi tên đội. Chi tiết: [cache-revalidation](./cache-revalidation.md#mutation-và-tag).

### Đổi
- Khối chốt kết quả được tách thành `applyOfficialResult` (`match-official-apply.ts`), dùng chung cho chốt thường và trận con quyết định. Không đổi hành vi đơn, đôi.
- `start`, `un-start`, `save-progress`, `amend-scores` và chốt `NORMAL`/`RETIRED` trên trận đồng đội trả 409 `TIE_USE_RUBBERS`. Xử thắng cả đội chỉ trước khi có trận con bắt đầu, không kèm ván.
- Đổi loại đơn/đôi/đồng đội của môn đang được dùng bị từ chối (409 `DISCIPLINE_IN_USE`).
- Gộp VĐV chuyển thành viên và đội trưởng; từ chối khi hai hồ sơ cùng có trong đội hình một trận (`SAME_TIE_LINEUP`).
- Fingerprint xếp lịch tự động lên v4.

### Breaking và lưu ý
- Một migration: `20261203100000_add_team_events` (chỉ thêm). Chạy ngoài giờ thi đấu với `lock_timeout` (đổi CHECK trên `Competitor` quét bảng). Lùi code chỉ an toàn khi chưa có môn đồng đội; nếu có, chạy bước 0 của [rollback W7](./architecture-data-and-media.md#rollback-w7) trước.
- Production không có môn `MT`, `WT`, `XT` (seed chỉ cho dev). BTC tạo môn và luật bảng "Đồng đội (ITTF)" trong admin.
- Bản gợi ý xếp lịch tự động tạo trước deploy bị `AUTO_SCHEDULE_STALE` một lần.
- Thứ tự khóa W7: sub-event → entry → match. Ghi trận không lấy khóa sub-event hay entry khi đang giữ khóa trận.
- Giới hạn v1 (ứng viên W8): không hủy bắt đầu trận con; không sửa VĐV sai của trận con đã bắt đầu; sau mở lại, đóng trận bằng cách chốt lại một trận con; trận con `OFFICIAL` sau điểm quyết định mới vẫn được tính; trận vừa mở lại không hiện tỷ số tới lần chốt trận con kế tiếp; không có điểm xếp hạng, đăng ký trực tuyến, import Excel và trận con trên hồ sơ VĐV cho nội dung đồng đội.

### Kiểm chứng
- Review từng phase, mục "Lead follow-up" trong `plans/261130-0948-match-day-hardening-and-feature-program/reports/code-reviewer-261203-p{31a,31b,32a,32b,33a,34a,34b}-*.md`, và kiểm UI phần mới của 33a (`ui-verify-261203-p33a-roster-additions.md`).
- Kết quả sau vòng sửa, mỗi phase một DB `_test` riêng: 31a e2e 70/70, shared 318, worker 128, client 371; 32a engine 366; 31b API e2e 240/240; 34a 163/163; 32b hồi quy 302/302; 33a admin unit 233/233, browser 39/39; 34b client unit 380/380, print 9/9, team-events 14/14; 33b admin typecheck và lint đạt, admin unit 243/243, browser tie và hồi quy 71/71 không skip (route mock, không chạy DB; số liệu theo phase file 33b).
- Lần cập nhật tài liệu này đối chiếu với code trên `main` (`b99dd4b`), không chạy test, không chạy `validate-docs.cjs`.
- Chưa kiểm: cổng W7 (hồi quy toàn bộ, rehearsal rollback trên DB `_test`), spec làm mới trang trận và trang đội từ một lần chốt trận con thật (việc của cổng W7).

## 2026-12-02 — W6 officials: trọng tài, tổng trọng tài, phân trọng tài, sửa tỷ số, tổng trọng tài trên site (30a–30f); đủ sáu phase trên `main` (đã commit, cổng W6 đang chạy, chưa xanh)

Plan: `plans/261130-0948-match-day-hardening-and-feature-program/`. Commit: `296828f` và `8250d27` (30a), `9e64590` (30b), `be52076` và `bc4a679` (30c), `e96788c` (30d), `21814a5` (30e), `1fe17e9` (30f). **Cổng hồi quy W6 đang chạy, chưa có kết quả xanh.**

### Thêm
- Hai vai trò `UMPIRE` ("Trọng tài") và `CHIEF_REFEREE` ("Tổng trọng tài"), resource `officials` (30a). Lý do có vai trò riêng: [auth-and-rbac](./auth-and-rbac.md#trọng-tài-và-tổng-trọng-tài-w6).
- Phân trọng tài theo bàn trong buổi và theo trận, `GET /admin/officials` không trả e-mail (30b).
- Trọng tài chỉ ghi trận được phân. Chốt `NORMAL` hoặc `RETIRED` đóng băng trọng tài. Ghi `amendedAt` và `amendedById` khi sửa tỷ số. Tổng trọng tài được mở lại không cưỡng chế và phân trọng tài (30c).
- Admin: nhãn vai trò và trợ giúp ở `/users`; trường "Tổng trọng tài" của giải; nút "Phân trọng tài" trên thẻ Bàn; ô "Trọng tài" và dòng "Sửa lúc … bởi …" trong drawer; trọng tài nhập và chốt tỷ số; dòng "Trọng tài" trên phiếu in (30d, 30e). Chi tiết: [scheduling](./scheduling.md#tab-bàn-của-hub-giải), [match-results](./match-results.md#trọng-tài-w6).
- Site công khai: tổng trọng tài trong khối thông tin giải, chỉ có tên (30f). Chi tiết: [public-site](./public-site.md#tổng-trọng-tài-trong-thông-tin-giải-w6-p30f).

### Đổi
- Ghi chú trong `permissions.ts` về vai trò mới được sửa. Vai trò chỉ thêm khi quyền thật sự khác.
- Mở lại không còn là đặc quyền ADMIN: tổng trọng tài mở lại được khi không cưỡng chế. Cưỡng chế vẫn chỉ ADMIN.
- Mở lại xóa trọng tài đóng băng và dấu sửa đổi, nên trận theo lại bàn.

### Breaking và lưu ý
- Một migration: `20261203090000_add_match_officials` (chỉ thêm). Chạy ngoài giờ thi đấu, đặt `lock_timeout`, chạy trước api. Chi tiết: [architecture-data-and-media](./architecture-data-and-media.md#migration-w6-2026-12-02).
- Trước khi lùi code, chạy bước 0 của rollback: tài khoản có vai trò mới không đọc được bằng code cũ. Bước 0 trong comment migration rộng hơn mức cần thiết; bản thu hẹp trong tài liệu chưa chạy thử.
- Trọng tài chốt `WALKOVER` hoặc `DISQUALIFIED` bị từ chối. Trận đã chốt không đổi trọng tài riêng.

### Kiểm chứng
- Đối chiếu tài liệu với code trên `main`. Báo cáo review 30a–30e và kiểm UI 30d–30e nằm trong `plans/261130-0948-match-day-hardening-and-feature-program/reports/`.
- Review 30e yêu cầu sửa một mục Critical và hai Important (drawer cũ sau khi đổi trọng tài, trận RETIRED khi chưa đấu, nhãn). Các mục đó đã có trên `main` theo code.
- Chưa kiểm: cổng W6 (test và rehearsal), trình duyệt với API thật ở 1024 px.
- Giới hạn đã biết: [auth-and-rbac, Giới hạn đã biết](./auth-and-rbac.md#giới-hạn-đã-biết).

## 2026-12-02 — W5 thể thức nhóm T: bảng suất tốt nhất và trận 3P trên site (27e); đủ 10 phase W5 trên `main` (đã commit, cổng hồi quy đang chạy)

Plan: `plans/261130-0948-match-day-hardening-and-feature-program/`. Commit: `0289ca3` (27e), `7fb5a7c` (nhãn audit), kế hoạch `566d769`. Mười phase W5 đã có trên `main`: 27a `6b141bf`, 27b `1105e7d`, 28a `655f7e8` và `0c56896`, 29a `9d4e612`, 27c `64c106c`, 29c `d77c5ae`, 28b `c917632`, 29b `e604a0f`, 27d `6c76b62`, 27e `0289ca3`. **Cổng hồi quy W5 đang chạy, chưa có kết quả xanh.**

### Thêm
- **Bảng suất tốt nhất trên trang bảng đấu** (27e): thẻ “Nhì bảng tốt nhất” hoặc “Hạng {n} tốt nhất” ở cuối lưới bảng đấu. Dấu “Đi tiếp” và chú thích “Bằng chỉ số, xếp bằng bốc thăm.” chỉ hiện khi đã chốt; chú thích chưa chốt hiện trước thẻ. Cột “Bảng” ẩn trên điện thoại. Chi tiết: [public-site](./public-site.md#bảng-suất-tốt-nhất-và-trận-tranh-hạng-ba-w5-p27e).
- **Trận tranh hạng Ba trên nhánh** (27e): dưới chung kết trên màn hình rộng; chip riêng trên điện thoại, không có “n/total”; nằm trên tờ có chung kết khi in.
- **Đường đi của trận** (27e): nguồn `BEST_PLACED` hiện “Vòng bảng”; nguồn `LOSER_OF` hiện tên vòng của trận đã thua.

### Sửa
- `pnpm --filter @kamito/client test:print` chạy lại được (27e, `0289ca3`): bài kiểm in thiếu mock `next/navigation` và `vi.stubEnv`. Lỗi có từ W3 (`c6ca751` thêm tự làm mới trang dùng `useRouter`). Lệnh này không nằm trong CI, chưa được đưa vào CI.
- Nhãn audit `match.schedule.release` hiện “Gỡ lịch trận” (`7fb5a7c`, admin).

### Breaking và lưu ý
- Không có migration mới trong 27e. Thứ tự deploy và rollback như W5 chung: [architecture-data-and-media](./architecture-data-and-media.md#migration-w5-2026-12-02).
- Trang bảng đấu đọc `bestPlaced` và nhánh đọc `thirdPlace` bằng `?? null`, nên bản cache cũ vẫn hiển thị được.
- Giới hạn đã biết của giao diện (27e): trang trận 3P không có khối đường đi khi cả hai người thua đã vào; điện thoại không có `?round=` thì vòng mặc định bỏ qua trận 3P. Chi tiết: [public-site, mục W5](./public-site.md#bảng-suất-tốt-nhất-và-trận-tranh-hạng-ba-w5-p27e).

### Kiểm chứng
- Đối chiếu tài liệu với code trên `main` (HEAD `566d769`, code `0289ca3`): đọc các component, bản dịch vi/en, khóa điều kiện hiện và tên test. Lần cập nhật này không chạy test, không chạy repomix, không chạy `validate-docs.cjs`.
- Báo cáo review và kiểm UI trong `plans/261130-0948-match-day-hardening-and-feature-program/reports/`: `code-reviewer-261202-p27e-public-formats-ui.md` (merge sau khi sửa I1–I3; lead chọn phương án vị trí 3P dưới chung kết), `ui-consistency-verifying-261202-p27e-public-formats-ui.md` (lead quyết định các mục bắt buộc sửa).
- Chưa kiểm: nhánh 16 trận sau sửa vị trí 3P, nhánh nhiều phần có 3P, bàn phím, tương phản, giấy thật, nhánh điện thoại bằng tiếng Anh.

## 2026-12-02 — W5 thể thức nhóm S–T: suất tốt nhất vào nhánh, trận 3P khi thi đấu, admin (28b, 29b, 27d) (đã commit, cổng chưa chạy)

Plan: `plans/261130-0948-match-day-hardening-and-feature-program/`. Commit: `c917632` (28b), `e604a0f` (29b), `6c76b62` (27d). Không có migration mới trong ba commit này. Phase 27e (site công khai) đang làm, chưa có trên `main`. **Cổng W5 chưa chạy, chưa có kết quả xanh.**

### Thêm
- **Suất tốt nhất trong API** (28b): bảng xếp suất tốt nhất của nhánh bảng, trả cho admin và trang bảng công khai. Xếp người đi tiếp đặt suất tốt nhất vào ô `BEST_PLACED`. Mã mới: `BEST_PLACED_NOT_FINAL`, `BEST_PLACED_SHORT`, `AMEND_CHANGES_PLACED_RANKS`. Cảnh báo `FIRST_ROUND_REMATCH`. Audit `draw.placeGroupQualifiers` ghi thêm suất tốt nhất. Chi tiết: [draws-and-groups](./draws-and-groups.md#thể-thức-đi-tiếp-và-trận-tranh-hạng-ba-w5).
- **Người thua bán kết vào trận 3P** (29b): xác nhận và walkover đều đưa người thua vào 3P. Mở lại đưa người thua về `LOSER_OF`. Xem trước trả `via: 'LOSER'`.
- **Admin W5** (27d): ô thông số và công tắc 3P trong wizard, thẻ suất tốt nhất dưới các thẻ bảng, cột “Tranh hạng Ba”, nhãn cảnh báo `FIRST_ROUND_REMATCH`, chữ khi mở lại theo người thua bán kết, và dòng cuối trình chỉnh kết quả.

### Đổi
- Đóng băng khi đã xếp (28b): bảng đã vào nhánh chính không tính lại, không nhập hạng tay, không rút VĐV. Sửa tỷ số làm đổi thứ hạng bị từ chối (`AMEND_CHANGES_PLACED_RANKS`). Mở lại trận bảng gỡ cả suất tốt nhất đã vào.
- Bảng xếp suất tốt nhất chỉ hiện dòng khi mọi bảng đã có ứng viên. Nhãn “Bốc thăm” chỉ hiện khi đã chốt.
- Trận 3P khi cả hai người thua bán kết đã rút (29b): không ai nhận hạng 3, trận không chuyển `OFFICIAL`. Nếu trận có ô lịch thì ô được giải phóng và ghi audit `match.schedule.release`.
- Người rút ở bán kết không có điểm bán kết theo mặc định. Cài đặt `ranking.awardPointsOnWalkoverLoss` (mặc định tắt) quyết định có điểm hay không ([architecture-competition-and-public](./architecture-competition-and-public.md#trận-tranh-hạng-ba-và-giai-đoạn-đạt-được-w5)).

### Sửa
- Xếp lại suất tốt nhất (28b): các ô suất tốt nhất được đặt lại trước khi gán, không giữ VĐV của lần xếp trước.
- Suất trống thành BYE không bao giờ gặp BYE (28b). Trận vòng đầu thành BYE giải phóng ô lịch.
- VĐV đã giữ suất tốt nhất không bị thay bằng ứng viên kế tiếp khi rút khỏi nhánh chính (28b).
- Người đã rút đang ở trận 3P khi người thua mới vào: đánh dấu walkover cho cả hai phía (29b).
- Bốc lại nhánh bảng nháp (27d): wizard nhận số đi tiếp, suất tốt nhất và số bảng của nháp, không đặt về mặc định (`draw-panel.tsx`).

### Breaking và lưu ý
- Vẫn một migration W5 (`20261202150000_add_knockout_formats`). Thứ tự deploy và rollback không đổi: [architecture-data-and-media](./architecture-data-and-media.md#migration-w5-2026-12-02).
- Chưa có trên `main`: giao diện site cho 3P và suất tốt nhất (27e).
- Giới hạn đã biết, chuyển W8: [draws-and-groups, Giới hạn đã biết (W5)](./draws-and-groups.md#giới-hạn-đã-biết-w5).

### Kiểm chứng
- Đối chiếu tài liệu với code trên `main` (HEAD `d04e9f8`). Lần cập nhật này không chạy test, không chạy repomix, không chạy `validate-docs.cjs`.
- Báo cáo review trong `plans/261130-0948-match-day-hardening-and-feature-program/reports/`: `code-reviewer-261202-p28b-best-placed-api.md` (changes requested; các mục I1, I2, M2 đã thấy trong code trên `main`), `code-reviewer-261202-p29b-third-place-runtime-api.md` (approve with fixes; I1 đã thấy trong code), `code-reviewer-261202-p27d-admin-formats-ui.md` (approve after I1), `ui-consistency-verifying-261202-p27d-admin-formats-ui.md` (không có lỗi bắt buộc sửa).

## 2026-12-02 — W5 thể thức nhóm P–R: đi tiếp 1–4, suất tốt nhất, trận tranh hạng Ba (đã commit, cổng chưa chạy)

Plan: `plans/261130-0948-match-day-hardening-and-feature-program/`. Commit: `6b141bf` (27a), `1105e7d` (27b), `655f7e8` và `0c56896` (28a), `9d4e612` (29a), `64c106c` (27c), `d77c5ae` (29c). Nhóm S–T (28b, 29b, 27d, 27e) đang làm, chưa có trên `main`. **Cổng W5 chưa chạy, chưa có kết quả xanh.**

### Thêm
- **Migration `20261202150000_add_knockout_formats`** (27a): `Draw.bestPlacedCount`, `SubEvent.hasThirdPlaceMatch`, `Match.loserNextMatchId/Side`, enum `BEST_PLACED`, ba CHECK. Chỉ thêm. Chi tiết và rollback: [architecture-data-and-media](./architecture-data-and-media.md#migration-w5-2026-12-02).
- **Engine xếp bảng 1–4 vào nhánh chính** (27b): nhất và hạng 4 cùng nửa nhánh, nhì và hạng 3 nửa còn lại, tách quý khi được, không gặp nhau ở vòng đầu trong cùng bảng (trừ nhánh một bảng). Suất tốt nhất được đặt trước.
- **Engine xếp hạng và gán suất tốt nhất** (28a): so trên mỗi trận đã đấu, bốc thăm tự động từ seed nhánh (đánh dấu “bốc thăm” chỉ khi đã chốt), gán nghiệm chi phí nhỏ nhất, tối đa một lần đổi chỗ ghi audit. Chưa gọi từ API.
- **Trận tranh hạng Ba** (29a, 27c, 29c): vòng `3P` từ hai bán kết (`LOSER_OF`), công tắc `SubEvent.hasThirdPlaceMatch` qua `PATCH` nội dung, khóa khi đã có nhánh chính. Xếp trước chung kết trong xếp tự động; chung kết chờ trận 3P khi trận 3P đã xếp. Trận 3P không tính điểm xếp hạng.
- **API sinh nhánh** (27c): xem trước và sinh nhánh từ bảng 1–4 kèm `bestPlacedCount`. Mã lỗi mới: `ADVANCE_TOO_LARGE`, `BEST_PLACED_TOO_MANY`, `THIRD_PLACE_TOO_SMALL`, `CANNOT_PLACE_GROUPS` (422, tiếng Việt).
- **Site công khai** (27a, 29c): `sections[].thirdPlace` trên nhánh đấu; `bestPlaced` trên bảng đấu. Hai trường luôn có mặt, `null` khi không có dữ liệu. Trên `main` `bestPlaced` luôn `null`.

### Đổi
- `draw.defaultAdvancePerGroup`: khoảng 1–2 → 1–4 ([auth-and-rbac](./auth-and-rbac.md)). Giá trị mặc định khi không gửi `advancePerGroup` được kẹp theo bảng nhỏ nhất (tối thiểu 1).
- Fingerprint xếp tự động v2 → v3 (29c). Bản gợi ý tạo trước deploy nhận 409 `AUTO_SCHEDULE_STALE` một lần ([scheduling](./scheduling.md#xếp-tự-động-và-áp-dụng)).
- Xếp hạng giai đoạn: trận 3P không thay đổi giai đoạn; người thua bán kết giữ điểm bán kết (29a).
- Tài liệu: [draws-and-groups](./draws-and-groups.md#thể-thức-đi-tiếp-và-trận-tranh-hạng-ba-w5), [code-standards](./code-standards.md#database-và-migration), [public-site](./public-site.md), [architecture-competition-and-public](./architecture-competition-and-public.md#trận-tranh-hạng-ba-và-giai-đoạn-đạt-được-w5), [development-roadmap](./development-roadmap.md).

### Sửa
- Sinh nhánh từ 129 VĐV trở lên (27a): trước đây lỗi 500 vì các dòng trận ghi theo chunk từ đầu ra trong khi liên kết trận không hoãn được FK. Nay ghi các chunk từ sau ra trước.

### Breaking và lưu ý
- **Migration W5:** một migration, chỉ thêm, chạy ngoài giờ thi đấu. Kiểm trước `"advancePerGroup"` ngoài 1–4 phải bằng 0. Code cũ đọc `3P` như vòng cuối, nên chỉ rollback code khi chưa có nội dung nào bật công tắc 3P hoặc có ô suất tốt nhất.
- **Chưa có trên `main`:** nối suất tốt nhất vào API (P28b) nên ô `BEST_PLACED` còn trống; giao diện công tắc 3P và số suất tốt nhất (P27d); hiển thị 3P và suất tốt nhất trên admin và site (P27e); mở lại bán kết kéo theo 3P qua API (P29b).
- Cảnh báo cho hình suất tốt nhất không khắc phục được gặp lại vòng đầu (`FIRST_ROUND_REMATCH`) chưa có: engine chỉ đếm, API chưa báo.

### Kiểm chứng
- Đối chiếu tài liệu với code trên `main` (HEAD `d4eef56`). Lần cập nhật này không chạy test, không chạy repomix, không chạy `validate-docs.cjs`. Báo cáo review trong `plans/261130-0948-match-day-hardening-and-feature-program/reports/`: `code-reviewer-261202-p27a-knockout-format-schema.md`, `code-reviewer-261202-p27b-group-place-placement-engine.md`, `code-reviewer-261202-p28a-best-placed-engine.md`, `code-reviewer-261202-p29a-third-place-engine.md`, `code-reviewer-261202-p27c-format-draw-generation-api.md`, `code-reviewer-261202-p29c-third-place-schedule-and-bracket.md`.
- Các báo cáo đó ghi kiểm tra theo phase (typecheck, lint, unit, e2e trên DB test). Không có cổng W5 tổng hợp.

## 2026-12-02 — W4 nhóm N và O: giao diện đối tác đôi tự nhập (P25b) và giao diện câu hỏi đăng ký (P26b) (đã commit)

Plan: `plans/261130-0948-match-day-hardening-and-feature-program/`. Commit: `ca0ab15` (P25b), `6e328dc` (P26b), `a4a1077` và `90f657e` (chỉ sửa test), `912c96d` và `2bcfaf0` (plan). Mười phase W4 (P23a–P26b) đã có trên `main`. **Cổng hồi quy W4 đang chạy, chưa có kết quả xanh.** Chi tiết: [online-registration](./online-registration.md), [registration-payments](./registration-payments.md).

### Thêm
- **Đối tác đôi tự nhập trên giao diện** (`ca0ab15`, P25b): mục "Đồng đội chưa có hồ sơ? Gửi thông tin đồng đội" trên form đăng ký đôi, thẻ `/account` ghi "{tên} (chờ BTC tạo hồ sơ)". Admin: khối "Đồng đội đề xuất" trong modal duyệt, với nút "Liên kết hồ sơ này" hoặc "Tạo hồ sơ & duyệt" (cần `players.create`). Cột VĐV và cờ "Đồng đội chưa có hồ sơ" trong bảng đăng ký.
- **Câu hỏi đăng ký trên giao diện** (`6e328dc`, P26b): editor tối đa 10 câu hỏi trong form giải, chỉ hiện khi bật đăng ký trực tuyến. Form người đăng ký có các loại câu hỏi và lỗi theo ô. Khối "Câu trả lời" trong hộp quyết định (admin) và trên `/account` (người đăng ký). Nút "Xuất Excel" trên tab "Đăng ký trực tuyến". Nhật ký admin có nhãn "Xuất Excel đăng ký trực tuyến" cho `registration.export`.

### Đổi
- Schema dùng chung của câu hỏi (`6e328dc`): nhãn, `labelEn` và lựa chọn chuẩn hóa NFC trước khi cắt khoảng trắng. Lựa chọn gõ kiểu tổ hợp và lựa chọn trùng dạng chuẩn hóa được xử lý đúng.
- Editor câu hỏi: đổi nhãn tiếng Việt thì bỏ `labelEn` cũ. Danh sách chỉ gửi khi có thay đổi.
- [online-registration](./online-registration.md): mục giao diện P25b và P26b; known limit #1 và #12 cập nhật; thêm #13.
- [registration-payments](./registration-payments.md): giới hạn #1 và #13 (đôi có đối tác tự nhập có thể đóng tiền hai lần), nhãn nhật ký xuất Excel.
- [public-site](./public-site.md), [auth-and-rbac](./auth-and-rbac.md), [architecture-data-and-media](./architecture-data-and-media.md): giao diện, nhãn nhật ký, và mục schema câu hỏi.

### Sửa
- Vòng sửa sau review P25b (`ca0ab15`): nút "Duyệt với lý do ghi đè" gửi lại đúng quyết định vừa bị từ chối, không tạo hồ sơ thứ hai. Form giữ ô tick khi gửi thất bại. E2E đăng ký khôi phục bốc thăm mà nó công bố, nên không phụ thuộc thứ tự spec.
- Test (`90f657e`, `a4a1077`): không đổi hành vi. Chờ nút "Tạo hồ sơ & duyệt" ổn định sau khi lưu đối tác bị từ chối; escape ký tự điều khiển trong test contract của đối tác.

### Breaking và lưu ý
- Không có migration mới trong P25b và P26b. Ba migration W4 (P23a, P25a, P26a) vẫn deploy cùng nhau sau cổng W4, ngoài giờ thi đấu.
- Known limit mới #13 (`registration-payments`): đôi có đối tác tự nhập có thể đóng tiền hai lần nếu đối tác đăng ký lại cặp đó từ tài khoản riêng trên nội dung có phí. BTC thấy cả hai và hoàn một.
- Chưa kiểm trên ứng dụng ngân hàng thật và chưa kiểm trên staging. Các mục này vẫn là việc của chủ sở hữu (xem [registration-payments](./registration-payments.md#giới-hạn-đã-biết)).

### Kiểm chứng
- Đối chiếu tài liệu với code trên `main` (HEAD `2bcfaf0`). Lần cập nhật này không chạy test, không chạy repomix, không chạy `validate-docs.cjs`. Báo cáo review: `plans/261130-0948-match-day-hardening-and-feature-program/reports/code-reviewer-261201-p25b-partner-ui.md`, `code-reviewer-261202-p26b-registration-questions-ui.md`, `ui-consistency-verifying-261202-p26b-registration-questions-ui.md`.

## 2026-12-01 — W4 nhóm M và P26a: giao diện thanh toán, đối tác đôi tự nhập (API), câu hỏi đăng ký và xuất Excel (API) (đã commit)

Plan: `plans/261130-0948-match-day-hardening-and-feature-program/`. Commit: `ba55221` (P24a), `f4f9b9e` (P24b), `ac05528` (P25a), `61bae2c` (P26a). Nhóm K, L, M xong. Nhóm N còn P25b (giao diện đối tác); nhóm O (P26b, giao diện câu hỏi) chưa làm. Chi tiết: [registration-payments](./registration-payments.md), [online-registration](./online-registration.md).

### Thêm
- **Thẻ thanh toán trên `/account`** (`ba55221`, P24a): "Lệ phí", trạng thái, hạn, số tài khoản và nội dung chuyển khoản có nút sao chép, mã QR VietQR vẽ trên server (`lean-qr`), form ảnh biên lai (trình duyệt thu nhỏ, dưới 1 MiB), các trạng thái quá hạn, hoàn tiền và hết hạn. Dòng lệ phí trên form đăng ký.
- **Hộp thanh toán trong admin** (`f4f9b9e`, P24b): cột "Thanh toán", các nút "Đã nhận tiền", "Hủy xác nhận", "Đã hoàn tiền" (có xác nhận), bộ lọc thanh toán, ô tìm theo mã chuyển khoản trên toàn giải, xem trước biên lai, lệ phí trong form nội dung và hạn đóng tiền trong form giải, nhóm cài đặt "Thanh toán".
- **Đối tác đôi tự nhập** (`ac05528`, P25a, API): đăng ký đôi có đối tác chưa có hồ sơ (`partner`, kèm `consent`). Admin xem đề xuất và ứng viên trùng (`GET …/partner-review`), duyệt bằng `playerId` hoặc `create` (cần `players.create`). Migration `20261201130000_add_registration_proposed_partner`.
- **Câu hỏi đăng ký, đáp án và xuất Excel** (`61bae2c`, P26a, API): tối đa 10 câu hỏi mỗi giải; đáp án kiểm khi gửi; người đăng ký và BTC xem đáp án; `GET /admin/exports/registrations` xuất xlsx theo nội dung, ghi audit `registration.export`. Migration `20261201140000_add_registration_questions`.

### Đổi
- [registration-payments](./registration-payments.md): thêm giao diện người xem và admin, rollback của hai migration mới, ghi chú migration có khóa `ACCESS EXCLUSIVE`.
- [online-registration](./online-registration.md): mục đối tác tự nhập, câu hỏi và xuất Excel, ký tự an toàn; known limit #1 đã giải quyết ở API, thêm #11 và #12.
- [public-site](./public-site.md), [auth-and-rbac](./auth-and-rbac.md), [architecture-data-and-media](./architecture-data-and-media.md), [deployment-guide](./deployment-guide.md), [cache-revalidation](./cache-revalidation.md): route, quyền, audit, migration và tag cache mới.
- Mọi chuỗi an toàn (tên, CLB, đáp án, chủ tài khoản) dùng chung `isSafeText`, gồm cả ký tự surrogate đơn và U+FFFE/U+FFFF.

### Breaking và lưu ý
- Ba migration W4 có trên `main` và deploy cùng nhau sau cổng W4, ngoài giờ thi đấu. Migration `20261201140000` giữ khóa `ACCESS EXCLUSIVE` ngắn trên `Event` và `Registration` khi quét CHECK.
- **Trên `main`, admin duyệt đơn có đối tác tự nhập trả 409 `PARTNER_DECISION_REQUIRED`**, vì giao diện chưa gửi `partner`. Giao diện người gửi nhập đối tác (P25b) cũng chưa có.
- Câu hỏi đăng ký chưa có giao diện nhập (P26b). Xuất Excel chưa có nút trên admin, chỉ gọi được qua API. Nhật ký admin chưa có nhãn cho `registration.export`.
- Đôi có đối tác tự nhập: giới tính và ngày sinh của đối tác vẫn còn khi đơn không được quyết định (W8).

### Kiểm chứng
- Đối chiếu tài liệu với code trên `main` (HEAD `3672029`). Lần cập nhật này không chạy test, không chạy repomix, không chạy `validate-docs.cjs`. Kiểm liên kết và anchor bằng script tạm rồi xóa. Báo cáo: `plans/261130-0948-match-day-hardening-and-feature-program/reports/docs-manager-261201-w4-group-mn-docs.md`.

## 2026-12-01 — W4 đăng ký có lệ phí, nhóm K và L: schema thanh toán, API người xem và admin, quét hết hạn (đã commit)

Plan: `plans/261130-0948-match-day-hardening-and-feature-program/` (nhóm K: phase 23a; nhóm L: phase 23b, 23c, 23d). Commit: `f035df1` (23a), `252953d` (23b), `255acec` (23c), `268cd8e` (23d). Nhóm M đến O (24a–26b) chưa làm. Chi tiết: [registration-payments](./registration-payments.md).

### Thêm
- **Schema thanh toán** (`f035df1`, P23a): 11 cột trên `Registration`, `SubEvent.entryFeeVnd`, `Event.paymentDeadlineHours`, enum `RegistrationCancelReason`, 8 CHECK. Migration `20261201120000_add_registration_payments`. Nhóm cài đặt `payments` (tài khoản nhận). Payload VietQR dựng trong code.
- **Đăng ký có phí và biên lai** (`252953d`, P23b): chụp phí, mã `KMT` và hạn lúc gửi; cặp đôi đóng một lần; `PUT /public/account/registrations/:id/receipt` (JPEG, PNG, WebP, tối đa 1 MiB, kiểm magic bytes); người xem hủy dòng đã đóng thì thành cần hoàn tiền.
- **Xác nhận, hoàn tiền và cổng duyệt** (`255acec`, P23c): `POST …/payment/confirm|unconfirm|refunded` và `GET …/receipt` của admin (`tournaments.update`); duyệt cần đã nhận tiền (409 `PAYMENT_NOT_CONFIRMED`); bộ lọc `payment` và `code` trong hộp đến; sửa lệ phí và hạn đóng; chặn xóa nội dung đã có đăng ký đã đóng tiền.
- **Quét hết hạn, thư và lưu giữ biên lai** (`268cd8e`, P23d): job `registration-payment-expiry-5min` mỗi 5 phút hủy đăng ký chưa đóng và chưa có biên lai; thư hết hạn; dòng hoàn tiền trong thư từ chối; redrive nhặt dòng hết hạn; dọn biên lai 30 ngày sau ngày kết thúc giải.

### Đổi
- [online-registration](./online-registration.md): thanh toán không còn ngoài phạm vi. Quy tắc trùng cho nội dung có phí: cặp đóng một lần.
- [auth-and-rbac](./auth-and-rbac.md): thêm route biên lai (bucket `account-write`), 4 route admin thanh toán, 3 key cài đặt `payment.bank.*`.

### Breaking và lưu ý
- Migration `20261201120000_add_registration_payments` chỉ thêm cột và CHECK, không đổi dữ liệu cũ. Chạy ngoài giờ thi đấu. Ba migration W4 deploy cùng nhau sau cổng W4. Rollback: [vận hành thanh toán](./registration-payments.md#rollback).
- Trước sự kiện có phí đầu tiên: `S3_INCOMING_BUCKET` phải là bucket riêng tư khác `S3_BUCKET` cho cả api và worker; không có thì không nhận được biên lai. Đặt lệ phí > 0 cần tài khoản nhận đủ (422 `PAYMENT_ACCOUNT_MISSING`).
- Chưa có giao diện thanh toán (P24a, P24b): người đăng ký chưa thấy mã QR, BTC chưa có màn đối soát. Chưa kiểm mã QR trên ứng dụng ngân hàng thật.

### Kiểm chứng
- Đối chiếu tài liệu với code trên `main` (HEAD `682ba19`). Lần cập nhật docs này không chạy test. Báo cáo từng phase: `plans/261130-0948-match-day-hardening-and-feature-program/reports/fullstack-developer-261201-p23a-*.md` đến `p23d-*.md`.

## 2026-12-01 — Match-day W3: tải và cache, bàn HQ, tự làm mới và bảng TV, VĐV trong giải, nhập tỷ số trên điện thoại (đã commit)

Plan: `plans/261130-0948-match-day-hardening-and-feature-program/` (nhóm G: phase 16; nhóm H: phase 17, 18, 21; nhóm I: phase 22). Commit: `a9395a4` (phase 16), `2d93744` (phase 17), `c6ca751` (phase 18), `946941a` (phase 19), `85012dc` (phase 20), `4b062e5` (phase 21), `ac8c08c` (phase 22). Cả bảy phase P16–P22 đã có trong `main`; gate W3 xanh ngày 2026-12-01 sau bốn commit chỉ sửa test (`1bb37f4`, `c3fc659`, `32421d5`, `370bd38`): helper full-flow mở sheet "Bộ lọc" trên điện thoại, tìm hộp thoại theo chữ vì `NODE_ENV=test` làm trùng id antd, chờ bản nháp tỷ số được lưu, chờ job revalidate hoàn tất trong seed xếp hạng.

### Thêm
- **Tag cache, gộp lượt đọc, tải matchday** (`a9395a4`, P16): vòng đời trận (`match.start`, `match.unStart`, `match.saveProgress`) gửi `results-strip` và tag VĐV hai phía, không gửi `event-*`. Tag `players-list` mới cho danh sách VĐV (`player.create` và import). Client gộp các lượt đọc API cùng key khi đang bay; micro-cache 2 giây khi Redis lỗi. Kịch bản `pnpm test:load:matchday`.
- **Cảnh báo bận khi bắt đầu trận** (`2d93744`, P17): `PLAYER_BUSY` và `TABLE_BUSY`, không chặn, trong cùng giải. API danh sách trận trả `startedAt`.
- **Tab Bàn trong hub giải** (`2d93744`, P17): mỗi bàn một thẻ gồm trận đang đấu, trận kế tiếp, nhãn VĐV đang bận ở bàn khác và "Chậm ~N phút". Là tab mặc định khi giải đang diễn ra.
- **Tự làm mới và bảng TV** (`c6ca751`, P18): `AutoRefresh` trên trang giải và trang trận của giải đang diễn ra. Bảng TV `/events/:slug/board?session=` (kiosk, `noindex`). Proxy trả `Refresh` khi GET bị 429.
- **VĐV trong giải và điểm danh** (`4b062e5`, P21): drawer "VĐV trong giải" trong hub; `GET` và `POST /admin/events/:eventId/players...`; bảng `EventCheckIn`; audit `event.checkIn`. QR trên phiếu trận mở đúng trận trong màn nhập tỷ số.
- **Nhập tỷ số trên điện thoại** (`ac8c08c`, P22): một dòng mỗi ván, công tắc nhập nhanh, dán "11-5", panel xung đột 409 (giữ bản đã lưu hoặc sửa theo bản của mình), "Chốt lúc … bởi …", hộp xác nhận khi thoát lúc đang nhập dở, bộ lọc dạng bottom sheet.
- **Trận kế tiếp và theo dõi VĐV** (`946941a`, P19): `GET /public/players/:slug/upcoming` (tối đa 3 trận, LIVE trước; `null` khi VĐV không có hồ sơ công khai). Mục "Trận kế tiếp" trên hồ sơ với tự làm mới theo ngày thi đấu. Nút "Theo dõi" lưu trong trình duyệt (`localStorage`, không đăng nhập, tối đa 20 VĐV), chip "VĐV đang theo dõi" trên `/players`.
- **Lịch thi đấu của tôi và báo đổi lịch** (`85012dc`, P20): `GET /public/account/matches` (session, `no-store`) gồm trận LIVE/SCHEDULED và kết quả 7 ngày gần nhất của VĐV đã liên kết. Mục "Lịch thi đấu của tôi" trên `/account`. Ghi chú "Đổi giờ" / "Đổi bàn" theo từng trình duyệt (`kamito.seenSchedule`, tối đa 200 trận), không có email. Liên kết hồ sơ trong danh sách claim dùng `profileSlug` (`p-<UUID>`).

### Đổi
- `formatMatchTime` tiếng Việt in `dd/MM HH:mm` (trước: `HH:mm dd-MM`). Tiếng Anh giữ nguyên. Ảnh hưởng thẻ trận, bảng trận, sidebar, ô nhánh, lịch session và bảng TV. Chỉ là định dạng hiển thị, không đổi dữ liệu API.
- `API_DB_STATEMENT_TIMEOUT_MS` mặc định 15 000 ms cho API (`0` tắt). Worker vẫn 0.
- `57014` (quá `statement_timeout`) từ 409 `CONCURRENT_UPDATE_RETRY` thành 503 `DB_BUSY_RETRY` kèm `Retry-After: 2`.
- Dải kết quả làm mới khi bắt đầu, hủy bắt đầu và lưu tạm; trước đây chờ TTL.

### Breaking và lưu ý
- Migration `20261201100000_add_event_check_ins` tạo bảng mới. Chạy ngoài giờ thi đấu. Rollback: `DROP TABLE "EventCheckIn"`.
- Deploy client cùng lúc hoặc trước API, vì API mới gửi tag `players-list`.
- Trước ngày thi đấu, nâng `public.rateLimit.maxRequests` và làm preflight theo [vận hành ngày thi đấu](./matchday-runbook.md).
- Cảnh báo bận là gợi ý: hai lần bắt đầu gần như đồng thời có thể cùng không thấy cảnh báo.
- P19 và P20 không có migration. Dữ liệu theo dõi và ghi chú đổi lịch chỉ nằm trong trình duyệt; xóa dữ liệu trình duyệt thì mất, và không đồng bộ giữa các máy.
- Số đo tải chạy trên máy phát triển, chỉ tham khảo. Traefik và staging chưa kiểm.

## 2026-11-30 — Match-day hardening, nhóm D và E: nhập tỷ số, làm mới danh sách, cảnh báo job, sao lưu, CI Playwright (đã commit)

Plan: `plans/261130-0948-match-day-hardening-and-feature-program/` (nhóm D: phase 10–12; nhóm E: phase 13–14). Commit: `7691364` (phase 10, làm mới danh sách và thứ tự server), `1a538fb` (phase 11, nhập tỷ số), `405bb52` (phase 12, theo dõi lỗi và cảnh báo job), `6e8eb5c` (phase 13, sao lưu và khôi phục), `66bd539` (phase 14, job `client-e2e`). Gate tổng hợp phase 15 đang chạy. Chưa deploy staging.

### Thêm
- **Lưu ván tự bắt đầu trận** (`1a538fb`): `save-progress` với ≥1 ván trên trận `SCHEDULED` đặt `LIVE` trong cùng transaction. Nút "Bắt đầu" là hành động chính. Hàng danh sách có nút "Bắt đầu" hoặc "Nhập"/"Xem".
- **Bản nháp và đối chiếu** (`1a538fb`): tỷ số đang nhập giữ trong `localStorage` theo trận và phiên bản, hết hạn 24 giờ, xóa khi xác nhận, khi bỏ và khi đăng xuất chủ động. Khi mất phản hồi, ghi đã vào thì báo "Đã lưu tạm"; lưu tự động của chính mình được gửi lại đúng một lần.
- **Xác nhận an toàn** (`1a538fb`): xác nhận dùng phiên bản đang thấy lúc mở hộp xác nhận. Người khác sửa sau đó thì nhận 409 và không bị ghi đè. Thêm banner "Trận đã đổi trên máy khác", lỗi bỏ trận trong modal, và hộp sao chép được "Báo quản trị viên mở lại trận" cho người không có quyền `reopen`.
- **Danh sách làm mới** (`7691364`): danh sách nhập tỷ số và lưới session hôm nay đọc lại mỗi 15 giây khi giải đang diễn ra, và khi quay lại tab. Yêu cầu nền không gia hạn phiên. Hết phiên thì dừng và yêu cầu đăng nhập lại.
- **Thứ tự từ server** (`7691364`): `GET /admin/events/:id/matches` nhận `sort` cho cả `filter[sessionId]`. `include=none` bỏ `conflicts[]`. Danh sách nhập tỷ số dùng `include=none`.
- **Theo dõi lỗi, tùy chọn** (`405bb52`): Sentry-compatible cho api, worker, client và admin. Tắt khi không có DSN. Scrubber allowlist, không tracing, không trace header, không session trình duyệt, unhandled rejection strict ở Node.
- **Cảnh báo job** (`405bb52`): `GET /api/v1/health/jobs` (monitor nội bộ), `GET /api/v1/admin/job-health` và thẻ "Hàng đợi xử lý" trên dashboard. Worker có heartbeat, `/health` trả 503 khi Redis không sẵn sàng quá 30 giây, và dừng song song có deadline 20 giây.
- **Sao lưu và khôi phục** (`6e8eb5c`): `pnpm db:backup`, `pnpm db:restore` (có `--drill`), giữ 7 bản mới nhất theo `--keep`, `backups/` đã gitignore.
- **CI** (`66bd539`): job `client-e2e` trong `.github/workflows/ci.yml`. Chạy `tests/e2e` với `CSP_MODE=enforce` và build production.

### Breaking và lưu ý
- Env mới, đều tùy chọn: `ERROR_TRACKING_DSN`, `ERROR_TRACKING_BROWSER_DSN`, `JOB_ALERT_*`, `WORKER_HEARTBEAT_*`, `WORKER_SHUTDOWN_DEADLINE_MS`. Không đặt DSN thì hành vi như trước. `APP_ENV` là bắt buộc trong compose cho api, worker và client.
- Không có migration mới trong nhóm D và E. Lockfile thêm `@sentry/node` và `@sentry/browser` ở 11.13.0.
- `save-progress` lần đầu trên trận `SCHEDULED` bắt đầu trận. Danh sách ván rỗng trên `SCHEDULED` vẫn trả 409.
- Worker `/health` có thể trả 503 (trạng thái `down`) khi Redis không sẵn sàng quá 30 giây. Trước đây chỉ có `degraded` với 200.
- Compose đặt `stop_grace_period: 30s` cho worker.

### Giới hạn đã biết
- Bản nháp chỉ ở một trình duyệt. "Trận kế tiếp" có thể mất khi trận đầu của danh sách phân trang chưa `ready` (hiếm).
- Các polling admin còn lại (ranking, import, tin liên hệ) chưa gắn header nền: W8.
- Dải kết quả công khai không làm mới khi bắt đầu và lưu ván: W3 P16 (xem mục 2026-11-30 nhóm C).
- Chưa có lượt GitHub Actions đầu tiên cho `client-e2e`. `actionlint` chưa chạy (docker qua WSL bị từ chối). `docker compose config` chưa kiểm trên máy này.
- Chưa đo số liệu first-load JS. Browser SDK nằm trong chunk động.
- Nhà cung cấp error tracking (sentry.io hoặc GlitchTip) và DSN: quyết định của chủ sở hữu.

### Kiểm chứng
- API: `match-progress-auto-start` 4/4 (HEAD 2 lỗi); `admin-match-list-order` 6/6 (HEAD 2 lỗi); `error-tracking` 3 và `job-health` 5 mới đạt.
- Admin: unit 155/155 (score draft, draft storage, reconcile); browser `score-drawer-hardening` 16/16 (HEAD 0/16); `results-refresh` 8/8; `failed-jobs-card` 8/8.
- Shared 170, worker 109, client 301, admin node 142 (báo cáo P12).
- Diễn tập sao lưu local (`tester-261130-backup-restore-drill.md`): backup, rồi `restore --drill` khớp migration và số dòng, DB tạm đã xóa.
- E2E CI tương đương (`tester-261130-client-e2e-ci-equivalent.md`): 170 ca, 154 đạt, 16 bỏ qua theo thiết kế, 0 lỗi, 297 giây.
- Review: `plans/261130-0948-match-day-hardening-and-feature-program/reports/code-reviewer-261130-p10-results-list.md` đến `code-reviewer-261130-p14-playwright-ci.md`. Các lỗi được review nêu trong P12 (strict rejection, deadline và grace) đã sửa trong code.

## 2026-11-30 — Match-day hardening, nhóm C: ghi sau commit, xếp tự động, tổng ván trực tiếp (đã commit)

Plan: `plans/261130-0948-match-day-hardening-and-feature-program/` (nhóm C: phase 07–09, cộng sửa test). Commit: `1c2ee2d` (phase 07, `CommittedWriteRunner`), `239bfa7` (phase 08, áp dụng xếp tự động một lượt ghi), `1e49206` (phase 09, tổng ván trực tiếp trên site), `4d876a6` (sửa test xếp hạng: chờ đúng job của burst). Tài liệu cập nhật: [code-standards](./code-standards.md#ghi-sau-commit-và-committedwriterunner-nhóm-c), [system-architecture](./system-architecture.md#ghi-sau-commit-và-committedwriterunner-nhóm-c), [architecture-competition-and-public](./architecture-competition-and-public.md#ghi-sau-commit-committedwriterunner-nhóm-c), [scheduling](./scheduling.md#xếp-tự-động-và-áp-dụng), [match-results](./match-results.md), [public-site](./public-site.md#tổng-số-ván-trên-site-nhóm-c).

### Thêm
- **Ghi sau commit thống nhất** (`1c2ee2d`): `CommittedWriteRunner` dựng response ngay trong transaction; sau commit, gửi revalidate và enqueue xếp hạng trong hai guard độc lập, không ném lỗi. Lỗi trả `PUBLIC_REFRESH_DELAYED` hoặc `RANKING_RECOMPUTE_DELAYED`. Ghi trận (sáu mutation) và CRUD danh mục đều dùng runner.
- **Khóa dòng danh mục** (`1c2ee2d`): update khóa dòng `FOR NO KEY UPDATE` và đọc ảnh cũ trong transaction. Delete khóa `FOR UPDATE`, nên insert con đang chạy (FK khóa `KEY SHARE`) xong trước, và kiểm tra "đang dùng" thấy được.
- **Xếp tự động một lượt ghi** (`239bfa7`): áp dụng chạy READ COMMITTED, khóa `SubEvent` → `EventSession` trước, rồi mới đọc snapshot và so fingerprint v2. Một `UPDATE ... FROM (VALUES ...)` và một lệnh ghi audit thay cho hai lệnh mỗi trận (30 trận: 93 → 34 lệnh SQL). Fingerprint v2 bỏ `Match.version`: lưu ván không làm bản gợi ý cũ thành STALE.
- **Tổng ván trên site cho trận LIVE** (`1e49206`): thẻ trận, chi tiết, bảng và nhánh tính số ván thắng từ các ván đã đấu xong, theo thể thức của vòng (có ghi đè). Trận chưa có tổng hiện "–" thay vì "0 – 0" giả. Giá trị lưu không đổi.

### Breaking và lưu ý
- Không có env mới và không có migration. Mã lỗi không đổi.
- Kết quả đã commit không còn trả 500 khi tail sau commit lỗi. Response có thêm `PUBLIC_REFRESH_DELAYED` hoặc `RANKING_RECOMPUTE_DELAYED` trong trường hợp đó.
- Áp dụng xếp tự động có thể trả 409 `CONCURRENT_UPDATE_RETRY` trong một cuộc đua hiếm: có sub-event mới vào session đích lúc đang chờ khóa. Admin nên xem lại gợi ý rồi thử lại. Màn xếp tự động chưa có thông báo riêng cho mã này (xem giới hạn).
- Tổng ván LIVE là số tính từ ván đã xong. Ván đang dở không được đếm; ván đầu chưa xong thì hiện 0 – 0 thật.

### Giới hạn đã biết (ghi cho W3 và W8)
- Dải kết quả đầu trang (`results-strip`) không nhận tag khi bắt đầu, hủy bắt đầu hay lưu ván. Trận mới bắt đầu hoặc tỷ số đang nhập chỉ hiện trên dải khi hết TTL. Sửa ở W3 P16.
- Các tail viết tay còn lại chuyển sang runner ở W8 (P35): `AutoScheduleService.apply` và nhiều service khác. Danh sách trong [phase 07](../plans/261130-0948-match-day-hardening-and-feature-program/phase-07-committed-write-runner.md).
- Màn xếp tự động (`auto-schedule-modal.tsx`) chưa có nhánh riêng cho `AUTO_SCHEDULE_STALE` và `CONCURRENT_UPDATE_RETRY` (W8).
- Walkover rút VĐV nhóm lưu tổng null, khác walkover xác nhận (lưu 0 – 0). Chưa thống nhất; quyết định ở W8.
- `pg` 8.x in cảnh báo deprecation trong e2e (`client.query()` khi client đang chạy). Ghim `pg` dưới 9 là việc W8.

### Kiểm chứng
- Review theo báo cáo `plans/261130-0948-match-day-hardening-and-feature-program/reports/code-reviewer-261130-p07-write-runner.md`, `code-reviewer-261130-p08-auto-schedule.md` (kèm mục "Re-review" sau sửa I1 sang READ COMMITTED), `code-reviewer-261130-p09-live-totals.md`.
- Báo cáo review ghi: P07 16/16 file e2e và 98/98 test, vitest `src` 293/293. P08 re-review 9 file spec, 54 test, gồm spec race mới. P09 API 10 file 73/73 test, client unit 51 file 299/299 test.
- Kết quả gate nhóm C của tester chưa có trong mục này. Ghi khi tester báo cáo.

## 2026-11-30 — Match-day hardening, nhóm B: request admin, nhãn vòng, queue producer (đã commit)

Plan: `plans/261130-0948-match-day-hardening-and-feature-program/` (nhóm B: phase 04–06). Commit: `f306186` (phase 04, request admin), `47f8aa9` (phase 05, nhãn vòng dùng chung), `25aac7f` (phase 06, queue producer và dedupe xếp hạng). Tài liệu cập nhật: [code-standards](./code-standards.md#request-và-ghi-ở-admin-phase-04), [auth-and-rbac](./auth-and-rbac.md#admin-hết-phiên-giữa-lúc-làm-việc), [draws-and-groups](./draws-and-groups.md#nhãn-vòng-phase-05), [public-site](./public-site.md#nhãn-vòng-trên-site-phase-05), [system-architecture](./system-architecture.md#queue-producer-và-request-admin-phase-04-06).

### Thêm
- **Request admin** (`f306186`): `apiFetch` có timeout (đọc 30 giây, ghi 75 giây, trong trận 20 giây), xử lý abort, và header nền `x-kamito-background` để API không gia hạn phiên khi polling. `useApiMutation` gom trạng thái bận, lỗi và cảnh báo; thử lại một lần sau khi đăng nhập lại.
- **Modal đăng nhập lại** khi hết phiên giữa lúc làm việc (`SESSION_IDLE_TIMEOUT`, `SESSION_EXPIRED`, `UNAUTHORIZED`). Form đang nhập được giữ. `ACCOUNT_DISABLED` về `/login` kèm lý do.
- **Banner "Mất kết nối"** ở layout admin khi request gần nhất không tới được máy chủ.
- **Nhãn vòng dùng chung** (`47f8aa9`): `describeRoundCode` trong `@kamito/competition-engine` là nghịch đảo của các hàm sinh mã. Admin và client cùng dùng parser. Nhãn: "Vòng loại · Lượt quyết định", "Vòng loại · Lượt n", "Lượt n" / "Matchday n". Mã `R{n}` tự khai giữ "Vòng n". Payload admin (danh sách trận, phiếu trận, dashboard) có thêm `roundNumber`.
- **Producer API fail fast** (`25aac7f`): `createProducerQueue` dùng cho bảy producer và bull-board. Không offline queue, một lần thử, enqueue trần 2 giây (`PRODUCER_ENQUEUE_TIMEOUT_MS`).
- **Dedupe xếp hạng** (`25aac7f`): job dựng lại dedupe theo sub-event (`keepLastIfActive`). Queue handler bỏ qua khi không còn dirty mark (outcome `'clean'`).

### Breaking và lưu ý
- Không có env mới và không có migration. `roundNumber` là trường thêm mới. Job xếp hạng có `deduplication` bị worker cũ bỏ qua, nên rollback không làm hỏng job.
- Import và xử lý ảnh khi Redis tắt trả 503 `QUEUE_UNAVAILABLE` trong khoảng 2 giây thay vì treo. Coi đây là lỗi tạm thời, như các mã 503 khác.
- Ghi admin mới phải dùng `useApiMutation`. Toast thành công và toast cảnh báo hiện cùng lúc.

### Giới hạn đã biết (ghi cho W8)
- Bảng xếp hạng phía client truyền k của `QF-k` làm số lượt: bảng hiện QF-3 là "Lượt 3", thẻ trận hiện "Lượt 1".
- Worker-side producer (revalidate từ import và publishing) chưa qua factory.
- Bull-board vẫn chờ nếu Redis không sẵn sàng từ lúc API khởi động.
- Polling admin còn lại chưa gắn header nền. Khoảng 30 ghi viết tay còn lại chưa chuyển sang `useApiMutation`.
- Khi job xếp hạng đang chờ thử lại sau lỗi, enqueue mới bị gộp. Quét dirty (10 phút) là lưới an toàn.

### Kiểm chứng
- Review theo báo cáo `plans/261130-0948-match-day-hardening-and-feature-program/reports/code-reviewer-261130-p04-admin-request.md`, `-p05-round-labels.md`, `-p06-queue-producers.md`.
- Kết quả suite test của nhóm B không nằm trong mục này. Ghi khi tester báo cáo.

## 2026-11-30 — Match-day hardening, nhóm A: tách docs, khóa luật sau bốc thăm, pool và lỗi DB (đã commit)

Plan: `plans/261130-0948-match-day-hardening-and-feature-program/` (nhóm A: phase 01–03). Commit: `1f69de4` (phase 01, tách tài liệu kiến trúc và changelog dưới 800 dòng), `fce65bb` (phase 02, khóa luật sau bốc thăm), `d53e579` (phase 03, pool, timeout và ánh xạ lỗi DB). Tài liệu cập nhật cùng nhóm này: [draws-and-groups](./draws-and-groups.md), [code-standards](./code-standards.md), [deployment-guide](./deployment-guide.md), [system-architecture](./system-architecture.md).

### Thêm
- **Khóa luật sau bốc thăm** (`fce65bb`): sửa `format`, `matchFormatId`, `groupScoringRuleId`, `hasQualifying` của nội dung đã có nhánh bị 409 `SUB_EVENT_HAS_DRAFT_DRAW` hoặc `SUB_EVENT_RULES_LOCKED`. Thể thức trận (`bestOf`, `pointsPerGame`, `winBy`) và luật vòng bảng (trường tính điểm) đang dùng bị 409 `MATCH_FORMAT_LOCKED` hoặc `GROUP_SCORING_RULE_LOCKED`. Admin thấy `rulesLocked`. Chi tiết: [draws-and-groups](./draws-and-groups.md#khóa-luật-sau-bốc-thăm-phase-02).
- Tab Bốc thăm có nút “Xóa bản nháp” (`DELETE /draws/:id`). Đây là đường để đổi luật nội dung khi chỉ có nháp.
- Thể thức đang được nội dung, nhánh hoặc vòng ghi đè dùng không xóa được: 409 `IN_USE` với `dependants` gồm `subEvents`, `draws`, `rounds`.
- **Pool và timeout DB theo env** (`d53e579`): `API_DB_*` (pool 10, chờ kết nối 2 s, `lock_timeout` 10 s, idle-in-transaction 60 s) và `WORKER_DB_*` (pool 8, chờ 120 s). Mặc định và checklist: [deployment-guide](./deployment-guide.md#kết-nối-database-api-và-worker).
- **Ánh xạ lỗi DB** (`d53e579`): 503 `DB_BUSY_RETRY` kèm `Retry-After: 2`; 409 `CONCURRENT_UPDATE_RETRY` cho deadlock, lock timeout và statement timeout; fallback 404 `NOT_FOUND`, 409 `IN_USE`, 409 `DUPLICATE`. Module mapper đi trước. Chi tiết: [code-standards](./code-standards.md#lỗi-database-phase-03).
- Worker dùng một Prisma client chung cho mọi worker.
- `AppSettingsService.getMany`: đọc nhiều setting trong một truy vấn. `/site` từ 15 truy vấn còn 1.
- `.env.example` ghi chú về PgBouncer, ngân sách kết nối và cách biến `API_DB_*`/`WORKER_DB_*` đi vào container.

### Breaking và lưu ý cấu hình
- Nội dung đã có nhánh không đổi được luật qua `PATCH`. Muốn đổi: nếu chỉ có nháp thì xóa bản nháp rồi bốc lại. Nếu đã công bố thì dùng thể thức ghi đè theo vòng.
- Không có env bắt buộc mới. Mọi `API_DB_*` và `WORKER_DB_*` là tùy chọn; để trống thì dùng mặc định.
- Trước deploy đầu tiên: làm [checklist kết nối database](./deployment-guide.md#checklist-kết-nối-database). Nếu có PgBouncer, các timeout khởi động phải về 0 và đặt trên role.
- Client cần xử lý 503 `DB_BUSY_RETRY` và 409 `CONCURRENT_UPDATE_RETRY` như lỗi tạm thời.

### Sửa sau code review
- Review P03 nêu: ánh xạ thêm `53300` và lỗi connect timeout của pg-pool sang 503; API chờ kết nối 2 s thay vì 5 s; cảnh báo PgBouncer và checklist trước deploy. Đã đối chiếu code: các điểm này có trong `d53e579`.
- Review P02 nêu: nút “Xóa bản nháp” và chặn xóa thể thức đang dùng bởi vòng hoặc nhánh. Đã đối chiếu code: có trong `fce65bb`.

### Kiểm chứng
- P02 (trước commit, theo báo cáo review): e2e khóa luật và race sửa luật đồng thời với sinh nhánh; e2e danh mục và bốc thăm; typecheck và lint `api`, `admin` đạt.
- P03 (trước commit, theo báo cáo review): test `shared`, `worker`, filter lỗi và hai e2e mới đều đạt; typecheck `api`, `worker`, `shared`, `db` đạt.
- Chưa kiểm: cap 8 kết nối dưới tải đột biến; pooler, `max_connections` và số replica production (plan Q3).

## 2026-11-29 — Liên kết VĐV và đăng ký trực tuyến: đã triển khai, chưa commit, chưa deploy

Plan: `plans/261129-1018-player-claim-and-online-registration/`. Người xem đã đăng nhập xin nhận hồ sơ VĐV có sẵn hoặc gửi hồ sơ VĐV mới, rồi đăng ký thi đấu trực tuyến trong cửa sổ đăng ký của giải. BTC duyệt mọi yêu cầu. Chi tiết: [online-registration](./online-registration.md).

### Thêm
- Schema: `PlayerClaim` (`kind` CLAIM_EXISTING | NEW_PROFILE, `proposed*`), `Registration`, cột `registrationOpensAt`/`registrationClosesAt` trên `Event`.
- API người xem: 8 route `/api/v1/public/account/*`. API admin: `/admin/player-claims/*`, `/admin/registrations/*`, `registrationWindow` trong `PATCH /admin/events/:id`.
- Hồ sơ VĐV mới: BTC duyệt bằng cách liên kết VĐV có sẵn hoặc tạo VĐV riêng tư (`noindex`) qua đường tạo của admin.
- Worker: thư quyết định (job chỉ có id) và job lặp `account-notice-redrive` mỗi 15 phút.
- Client: component tra cứu VĐV, hồ sơ mới, đăng ký, CTA giải. Admin: tab "Đăng ký trực tuyến" trong event hub, mục hồ sơ VĐV, thẻ trên dashboard.
- Setting: `publicAccount.lookup.userMaxRequests` (60), `publicAccount.write.userMaxRequests` (20).
- Tài liệu: `online-registration.md` (mới), cập nhật auth-and-rbac, public-site, draws-and-groups, system-architecture, deployment-guide, code-standards, cache-revalidation, development-roadmap.

### Breaking và lưu ý cấu hình
- Ba migration theo thứ tự: `20261129110000_add_player_claims_and_registrations`, `20261129110100_add_account_link_constraints`, `20261129120000_registration_entry_non_unique`. Không đổi dữ liệu có sẵn. Migration thứ ba chỉ bỏ unique `Registration.entryId`.
- `prisma migrate dev` có thể đề xuất `DROP INDEX` cho `PlayerClaim_player_approved_key` và `PlayerClaim_user_player_active_key`. Không áp migration sinh ra từ đề xuất đó.
- Không có env mới. Worker phải chạy để thư đi.
- Client đã gắn trang `/account/register/[eventSlug]`, các section tài khoản và CTA trang giải (noindex, đăng nhập qua `next`). CTA chỉ hiện theo cửa sổ đăng ký.

### Quyết định và giới hạn
- Hồ sơ mới cần ngày sinh đủ ngày/tháng/năm; tối đa 5 yêu cầu chờ mỗi người. Giới tính và ngày sinh bị xóa khi có quyết định. Tên và CLB đề xuất còn giữ.
- Giờ mở và đóng đăng ký nhập theo giờ treo tường của `Event.timezone`, đổi sang UTC khi lưu.
- Đăng ký của người khác trùng VĐV đang chờ vẫn được nhận, gắn cờ `DUPLICATE_PENDING` (ẩn với người xem).
- Gộp VĐV chỉ chuyển đăng ký `PENDING`. Thu hồi không gửi thư. Không có thanh toán.
- Hai người mới không liên quan không ghép đôi được trực tuyến. Lookup dùng `contains`, chấp nhận ở quy mô hiện tại. Audit `player.create` có ngày sinh như admin tạo tay. Xem [giới hạn đã biết](./online-registration.md#giới-hạn-đã-biết).

### Sửa sau code review
- M1: đăng ký trùng của người khác không bị 409 nữa, nhận và gắn cờ `DUPLICATE_PENDING`.
- I1: `Registration.entryId` không unique. Duyệt lại sau khi BTC rút entry không còn lỗi P2002.
- I2: `needsReview` của người xem chỉ tính cờ không liên quan VĐV đối tác. Không lộ tuổi hay giới tính của đối tác.
- I3: thêm job lặp gửi lại thông báo chưa gửi.
- M2, M3: duyệt đăng ký khóa claim APPROVED của người đăng ký (`FOR SHARE`), chặn đua với thu hồi.
- M4, M5, N3: sửa mã 401 khi mất phiên giữa chừng, đối tác của giải chưa công bố trả 404, lookup nhận input không phải object.

### Kiểm chứng
- W1 (spec phase 04–08) đạt.
- Gate 1 (root `pnpm test`): 13/13 task. API 882/882, chạy trước khi sửa sau review.
- Sau sửa, chạy đích: API 111/111, worker 93, client 286, shared 151.
- Gate cuối (P15): typecheck 14/14, lint 9/9. `pnpm test` (root) xanh: api 902/902 (148 file), client 286, worker 93, shared 151, competition-engine 230, ranking-engine 36, ui-tokens 10, admin 126, scripts 18 + 1 bỏ qua. Admin browser 47/47. Build client và admin đạt. Playwright `E2E_NEXT_MODE=start`: 148 đạt, 22 bỏ qua, 0 lỗi (online-registration 14/14, accessibility 8/8, public-account 10/10). Diff `apps/api/src/modules/auth` rỗng.
- Lỗi `ranking-date-context` của admin browser trước đó do `NODE_ENV=production` trong file env test; khi đặt lại `test` (hoặc unset) thì 47/47.

## 2026-11-28 — Tài khoản người xem (public-account MVP): đã triển khai, chưa commit, chưa deploy

Tài khoản email và mật khẩu cho khách truy cập site công khai: đăng ký, xác minh email bắt buộc, đăng nhập và đăng xuất, gửi lại xác minh, quên và đặt lại mật khẩu, `/account`. Kế hoạch: [public-account-mvp](../plans/261128-1036-public-account-mvp/plan.md). Trạng thái: đã có trong working tree, chưa commit, chưa áp migration ở môi trường nào.

### Thêm
- Better Auth 1.7.21 thứ hai cho người xem (`apps/api/src/modules/public-auth/`): secret `PUBLIC_AUTH_SECRET`, cookie `__Secure-kamito-public.session_token`, bảng `PublicUser`, `PublicSession`, `PublicAccount`, `PublicVerification` và outbox `PublicAuthMail`. Migration `20261128130000_add_public_auth` chỉ thêm bảng và enum.
- Chín route `/api/v1/public-auth/*` (sign-up, sign-in, sign-out, verify-email, resend-verification, forgot-password, reset-password, `me` GET và PATCH), đều qua `SsrInternalGuard`. Không mount Better Auth lên Express.
- Giới hạn tốc độ trong Redis dùng chung, bốn bucket, và năm setting `publicAuth.*` trong nhóm "Tài khoản người xem" của `/settings`.
- Worker `public-mail` (`apps/worker/src/public-mail-worker.ts`, `public-mail/`): gửi thư bằng nodemailer qua SMTP. Job chỉ mang `{ mailId }`.
- Client: sáu trang tài khoản, server actions và `getPublicSession()` (`apps/client/src/lib/public-auth/`), components (`components/auth/`), nút tài khoản ở header, checkbox quyền riêng tư, `noindex` và chặn trong `robots.txt` cho sáu trang, bucket `auth` ở proxy.
- Dev: Mailpit `axllent/mailpit:v1.34.0` trong `docker-compose.dev.yml` (SMTP 1025, giao diện 8025). CI job `build-test` có service Mailpit.

### Breaking và lưu ý cấu hình
- **Biến mới bắt buộc, phải có trước khi api và worker boot.** API: `PUBLIC_AUTH_SECRET`, khác bốn secret còn lại. Worker: `SMTP_HOST`, `SMTP_PORT`, `MAIL_FROM`, `PUBLIC_SITE_URL`. `SMTP_USER` và `SMTP_PASSWORD` phải đặt cùng lúc hoặc không đặt. Cập nhật `.env` local và biến Dokploy trước khi deploy. Chi tiết: [biến môi trường](./deployment-guide.md#biến-môi-trường-theo-service).
- Kiểm trùng secret của api nay đếm năm giá trị (trước đây bốn).
- Migration `20261128130000_add_public_auth` chỉ thêm 5 bảng và 1 enum; `20261128140000_public_auth_expiry_indexes` chỉ thêm index `expiresAt`. Không đụng bảng admin. Revert code thì bảng để lại không được dùng.
- Admin không đổi API, quyền, cookie hay bảng.
- Trước khi mở đăng ký ra công chúng: BTC công bố trang `chinh-sach-bao-mat` (vi và en), SMTP production có SPF, DKIM, DMARC. Xem [cổng tài khoản người xem](./deployment-guide.md#cổng-tài-khoản-người-xem).

### Quyết định và giới hạn
- Quyền riêng tư (Nghị định 13/2023): checkbox bắt buộc khi đăng ký, `privacyAcceptedAt` do server ghi.
- Chống liệt kê email: đăng ký, gửi lại và quên mật khẩu luôn trả 202 cùng một body.
- Redis tắt: đăng ký, gửi lại và quên mật khẩu trả 503. Đăng nhập, xác minh và đặt lại fail open.
- Chưa có: SMTP production, SPF/DKIM/DMARC, dọn tài khoản chưa xác minh, CAPTCHA, xóa tài khoản, liên kết VĐV, CI cho Playwright tài khoản người xem. Chi tiết: [giới hạn](./auth-and-rbac.md#giới-hạn-tài-khoản-người-xem).

### Sửa sau code review
- Lỗi tra cứu phiên trả 503 `SERVICE_UNAVAILABLE` thay vì 401, nên DB lỗi không còn hiện như đã đăng xuất.
- `public-auth-retention` (hằng giờ) xóa dòng hết hạn của `PublicAuthMail`, `PublicSession`, `PublicVerification`; thêm index `expiresAt`.
- IPv6 gom theo `/64` ở limiter API và client. Hàm dùng chung `@kamito/shared/rate-limit-key`.
- Thư không chứa tên hiển thị (lời chào chung). Lỗi SMTP chỉ mang mã đã lọc, không lộ người nhận vào BullMQ hay bull-board.
- Cookie relay luôn `HttpOnly`, `Secure`, `SameSite=Lax`, host-only.
- Ba server action thành `async` (sửa lỗi build). `use-auth-action` rethrow lỗi redirect, nên trạng thái lỗi không còn thoáng hiện khi chuyển trang.
- Trường form có `label htmlFor`, gợi ý và lỗi nằm trong `aria-describedby`.
- Giới hạn còn lại: [auth-and-rbac](./auth-and-rbac.md#giới-hạn-tài-khoản-người-xem). Báo cáo review: [code-review](../plans/261128-1036-public-account-mvp/reports/code-review-261128-public-account-w0-w1.md).

### Kiểm chứng
- Lượt chạy đầy đủ ([báo cáo tester](../plans/261128-1036-public-account-mvp/reports/tester-261128-public-account-full-run.md)): typecheck 18/18 và lint đạt (turbo, không cache); shared 134/134; worker 68/68; client unit 227/227; API 800/800 (135 file); `scripts` 18 đạt, 1 bỏ qua (win32, có chủ đích); build client đạt.
- Playwright với `E2E_NEXT_MODE=start`: 130 đạt, 22 bỏ qua theo thiết kế, 0 lỗi. CSP `CSP_MODE=enforce`: 6/6 đạt.
- Playwright mặc định (`next dev`): 5 ca desktop lỗi ở spec có sẵn (`accessibility` `/vi` và `/en`, `content-contact`, `content-home`, `content-pages`). Không tái hiện dưới `next start`. Không phải hồi quy: chạy lại cùng 4 spec ở dev mode đạt 11/11 trên HEAD và 11/11 trên bản có thay đổi; cả project desktop đạt 62/62. Là chập chờn của `next dev` đã ghi nhận trước đây, nguyên nhân chưa chứng minh. Cổng phát hành dùng `E2E_NEXT_MODE=start`. Báo cáo [debugger](../plans/261128-1036-public-account-mvp/reports/debugger-261128-dev-mode-e2e-failures.md).

## 2026-11-27 — Trả nợ ngày xếp hạng, mobile import, tracker, màu và search

[Plan hiện tại](../plans/261127-debt-closure/plan.md) đạt 7/9 workstream, đã đóng H/L5; E/F rộng và hai mục C11 còn mở. Các số bên dưới là kiểm có phạm vi, không phải nghiệm thu staging.

- API xếp hạng kiểm ngày quy tắc không hồi tố và điểm/kỳ chốt không ở tương lai, gồm bản nháp cũ khi publish. Admin dùng context ngày từ API theo `event.defaultTimezone`, refresh khi mở và mỗi phút, hiển thị date-only ổn định. Đã thêm hồi quy API/service và nhãn ngày admin; bỏ dòng nợ "chỉ admin chặn" khỏi quy ước hiện hành.
- E4: chỉ completed có `snapshotId` của đúng job mới thành công; lỗi worker/HTTP/network, 404 và thiếu result giữ hiện, có hỏi lại cùng job/lịch sử. Node 7/7, browser React 9/9, hai đối chứng HEAD rớt đúng hành vi cũ. [Báo cáo](../plans/reports/tester-261127-debt-closure-client.md).
- E2: popup chọn VĐV độc lập với cột bảng rộng, giới hạn viewport/480 px, tên đầy đủ xuống dòng, mục chạm mobile ≥44 px. Browser thật 320/390/1440 đạt 3/3, trước sửa mobile rớt geometry; đã kiểm pointer/bàn phím và mở ảnh. [Báo cáo](../plans/reports/tester-261127-import-colors-runner.md).
- G/L3: `Discipline.colorHex` nullable, API chuẩn hóa RGB, admin chọn/xóa màu; danh sách/chi tiết trận có metadata nội dung hiện tại, lịch có viền/chú giải và fallback trung tính, giữ cảnh báo. Migration 19 chỉ áp test DB đã xác nhận; API 5/5, DTO 6/6, helper 2/2, browser 2/2 đạt. [Hợp đồng](./scheduling.md#màu-theo-nội-dung).
- I: `/vi/search`, `/en/search` tìm giải và VĐV qua SSR/public serializers hiện có, không cache, rate limit cũ, noindex; header desktop/menu mobile có lối vào. Unit 8/8 và review đạt; production browser ghi riêng sau gate E. [Chi tiết](./public-site.md#tìm-kiếm), [review](../plans/reports/code-review-261127-debt-closure-search-runner.md).
- D: runner full-flow và helper chuyển vào `scripts/`, có command root, guard DB/port/lease, log/exit record, abort và cleanup sở hữu. Sau bổ sung metadata runtime/thời gian/mã thoát Windows: 14 đạt/1 POSIX-only skip; Linux container trước đó 14/14 là lượt riêng. T2 chưa tái hiện, không coi diagnostics hoặc hai lượt E2E sạch là sửa native crash. [Runbook](./deployment-guide.md#admin-full-flow-có-runner-trong-git), [điều tra T2](../plans/reports/debugger-261127-native-windows-t2.md).
- H/L5: preview/cancel/apply lịch tự động giữ ba trận xếp tay, kiểm phiên bản và áp dụng atomic; desktop/mobile mới đều đạt 8/8 bước và 60 kiểm cập nhật công khai, worker exit 0, cleanup sạch, `.env` không đổi. Desktop thêm 33 trận, mobile thêm 31. [Báo cáo E2E](../plans/reports/tester-261127-admin-full-flow-continuation.md).
- G1/G2/consent: người dùng duyệt G1 và cơ chế G2, BTC lưu bằng chứng consent ngoài ứng dụng. Seed rule mới dùng KEEP; hồ sơ mới mặc định ẩn ở schema/API/admin/import, giữ noindex. Migration20 chỉ ALTER DEFAULT, đã áp DB test; không backfill. API 61/61, worker 46/46, browser component 22/22, lint/typecheck API/worker/admin 6/6 và build 9/9 đạt. Mobile dùng default mới, desktop chạy trước đó. Còn bảng điểm chính thức và bằng chứng từng VĐV. [Quyết định](../plans/261127-debt-closure/btc-consent-decisions.md).
- Rà trước commit: sửa thêm modal ngày mở lại sau nửa đêm và lỗi tải/thử lại; đợi lần tải thành công của từng lần mở, giữ giá trị người dùng khi refresh nền lỗi. Tám ca browser route thật ở 390/1440 đạt sau các đối chứng đỏ. Toàn bộ API sau thay đổi default hồ sơ đạt 129 file/773 test trong 645,67 giây; các lượt full-stack phía trên có trước bản sửa hook cuối. [Review](../plans/reports/code-review-261127-admin-e2e-t2.md).
- C7: kiểm in 9/9, audit 8 PDF/40 trang và mở đủ mosaic/ảnh; sửa hai lỗi harness QA thay vì đổi sản phẩm. Sweep redesign 22 phase: 158 checked/2 open, cả hai thuộc C11 cuối. S1/S2/staging, bằng chứng consent thật, D1/D2 và T2 giữ mở.

## 2026-11-26 — Admin-full-flow sau redesign; dọn dòng nợ cũ

Chưa commit. Đổi helper test, tài liệu và một chỗ trong API (E1 bên dưới).

- Admin-full-flow tám bước trên `localhost:5433/kamito_tt_phase12_test`, bản dựng production, cổng 3371–3373: desktop đạt 8/8 một lượt (60 lần làm mới trang công khai, chậm nhất 1380 ms), mobile đạt 8/8 hai lượt (chậm nhất 796 ms). Đóng backlog L4 và ô E2E của A8, A9, A10, C11. [Báo cáo](../plans/reports/tester-261126-1620-admin-full-flow-after-redesign.md).
- Sửa helper `apps/client/tests/admin-full-flow` (mức thấp, chỉ ảnh hưởng test): `pickOption` chờ option tải xong rồi mới dò bằng bàn phím, và chờ dropdown trượt xong rồi mới bấm; `amendResult` chờ ô điểm đầu được focus rồi mới gõ; `fillWin` giới hạn thời gian mỗi lần gõ. Bốn lượt ngày 2026-11-25 rớt vì các lỗi đua thời điểm này.
- Sáu lượt rớt còn lại không do redesign: worker Vitest thoát `0xC0000409` (T2), server mất kết nối hai lần (chưa rõ nguyên nhân), và API trạng thái tác vụ xếp hạng trả `completed` kèm `result: null` (E1).
- Sửa E1 (mức trung bình): `GET /admin/ranking/jobs/:id` đọc job trước, trạng thái sau bằng hai lệnh Redis; tác vụ xong giữa hai lần đọc thì admin báo dựng xong nhưng không mở được bản nháp vừa tạo. Nay đọc trạng thái trước (`ranking-enqueue.service.ts:73-74`); trường hợp xấu nhất còn lại là "chưa xong nhưng đã có kết quả", admin tự hỏi lại. Test hồi quy `ranking-enqueue.service.test.ts` rớt trước khi sửa, đạt sau khi sửa; API typecheck, lint, build exit 0.
- Chạy lại trên bản có sửa E1 và helper cuối: desktop 8/8 (chậm nhất 851 ms), mobile 8/8 (chậm nhất 913 ms). Đóng E1 và E3. Ghi nợ mới E4: admin coi 404 từ API trạng thái tác vụ là xong mà không có `snapshotId` (`snapshot-jobs-tracker.tsx:50-59`), có sẵn từ trước.
- Ghi nợ mới E2: dropdown chọn VĐV ở bước xem trước nhập Excel rộng 667 px trên màn 390 px.
- Roadmap và `scheduling.md`: gạch các dòng nợ đã xong từ trước (phase 09/10 đã commit `723c30b`, `a5d0128`, `92fe3c9`; năm mục UI phase 07 đã sửa, có dẫn file và dòng).

## 2026-11-25 — C11: kiểm lại production và dọn chuỗi dịch còn sót

- Form liên hệ lấy thông báo validation/429 từ dictionary vi/en, tái dùng success/error hiện có. Nhãn trang tin, trang video và ảnh thay thế thẻ tin dùng khóa dictionary. Không đổi locale coercion, giới hạn đầu vào, honeypot hoặc xử lý API.
- Hai màu hex cũ ở form liên hệ/nút phát video được thay bằng token có sẵn; giữ ngưỡng kiểm chất lượng C11.
- Root `pnpm build` đạt 9/9 task (8 cache; client build mới). Lượt production API dist 3421 / Next start 3422, CSP enforce, DB test riêng: 119 đạt/15 bỏ qua theo điều kiện môi trường/viewport/0 lỗi/0 flaky trong 134 ca liệt kê; 229,031 giây. Sáu ca CSP enforce đã chạy, không cộng số này vào lượt Next dev 113/21 bên dưới.
- Axe production 72 lượt không có violation mọi mức; target-size được kiểm cả 72 lượt. Kiểm tiếp sau sửa: client unit 188/188, kiểm in 9/9, root typecheck 14/14 và lint 9/9 task đạt; mọi exit 0.
- Lighthouse r01: bốn route bắt buộc đạt (home/BXH Performance 98, giải/nhánh 100; Accessibility/SEO 100). Danh sách giải tham khảo 99/100/100; trang trận 100/100/92 thiếu `meta-description`, runner sáu route chưa đạt. Giữ nguyên ngưỡng và bằng chứng lỗi.
- Đã bổ sung description/OG/Twitter trang trận từ dictionary vi/en và dữ liệu công khai, TBD khi chưa biết người đấu; regression trước sửa 3 lỗi/12 đạt, sau sửa + parity 16/16 đạt. Client typecheck/lint/build exit 0. Focused hai spec trên build cuối 56/12 đạt, 0 lỗi/flaky; full 119/15 và unit 188 là trước sửa metadata.
- Lighthouse cuối bốn route bắt buộc đều 100/100/100; danh sách giải và trang trận tham khảo 99/100/100, cả sáu `runtimeError=null`. Log focused vẫn có assertion native Windows `UV_HANDLE_CLOSING` dù Playwright exit 0; giữ T2 mở, không gọi log sạch.
- A8 L1/L2 đạt trên Chromium/Firefox/WebKit và sáu bàn thật ở 1280 px; các lượt harness thất bại được giữ trong [báo cáo](../plans/reports/tester-261125-a8-browser-gates.md). Đã lưu 28 ảnh client; mới đối chiếu 7 ảnh chính với 10 frame Figma. Chưa chạy admin-full-flow sau redesign, chưa mở đủ ảnh/PDF. [Báo cáo C11](../plans/261125-0951-figma-ui-redesign-admin-client/reports/tester-261125-client-figma-regression.md); [nhật ký](./journals/261125-client-final-gates.md).

## 2026-11-25 — Redesign theo Figma, đợt 2: admin A2, A7–A9, bảng nháp đổi chỗ; site công khai C6–C10; C11 rà mobile và cổng kiểm

Plan: [261125-0951-figma-ui-redesign-admin-client](../plans/261125-0951-figma-ui-redesign-admin-client/plan.md). Commit: `4a23d31` (API và shared), `66cc931` (admin), `1ca5582` (client), `136b10b` (báo cáo, review, tài liệu). Báo cáo từng phase và hai vòng review (3 và 4) ở `plans/reports/*-261125-*`.

- **Admin**
  - A2 Tổng quan: số giải đang diễn ra, trận chờ hôm nay và quá giờ, VĐV đang hoạt động, bảng trận chờ có phân trang server, hoạt động gần đây (`GET /admin/dashboard/summary`, `GET /admin/dashboard/pending-matches`). Trang `/settings` có thêm trình sửa cho setting hai ngôn ngữ, menu và mạng xã hội.
  - A7 Bốc thăm: "Đổi chỗ" hai VĐV trong bảng nháp (`POST /admin/draws/:id/swap-group-members`, audit `draw.swapGroupMembers`, hoán cả trận vòng bảng đã sinh); cảnh báo cùng CLB gợi ý dùng nút này.
  - A8 Lịch thi đấu và A9 Nhập kết quả theo Figma; tên bàn dùng `displayName`, chỉ khi rỗng mới ghi "Bàn {mã}".
- **Site công khai**
  - C6 Trang giải: hero đầy đủ ở Tổng quan, hero gọn ở các tab còn lại; thẻ trận, nội dung thi đấu, lịch theo ngày.
  - C7 Nhánh đấu: ô trận có CLB, điểm từng ván, bàn · giờ, trạng thái, link "Chi tiết", dòng "Thắng → …"; tiêu đề vòng kèm ngày; cột "Vô địch"; chú thích; trên điện thoại chỉ hiện một vòng theo `?round=N` (nhiều nhánh con dùng `round<nhánh>`), kèm thẻ "Vòng sau". Bảng đấu dạng thẻ mỗi bảng.
  - C8 Trang trận: bảng điểm hai bên, thông tin bàn/ca/giờ, tóm tắt, "Đường đến trận này", cột bên (trận tiếp theo, trận cùng vòng/bảng); tab Trận dạng bảng từ 1024 px.
  - C9 Hồ sơ VĐV: hero tối, thắng–thua, bảng kết quả (từ 768 px), giải đã tham dự. Không hiện năm sinh (luật riêng tư).
  - C10 Bảng xếp hạng: mỗi dòng là một `<details>` có chi tiết điểm theo giải, nhãn "Sắp hết hạn", chọn bảng theo tab.
- **Setting mới** (sửa trên `/settings`, có mặc định, có audit): `dashboard.liveEventLimit` (5), `dashboard.recentActivityLimit` (6; 0 ẩn khối), `public.matchRelatedLimit` (4, 1–12), `ranking.pointsGuidePageSlug` (rỗng thì ẩn link "Cách tính điểm"). `event.defaultTimezone` được dùng thêm làm múi giờ "hôm nay" của site công khai. Cache tag: không thêm tag mới ở đợt này; `round`, `ranking` không vào khóa cache và không vào canonical.
- **C11 (client)**
  - Thẻ "Vòng sau: Bán kết · 15/03" cuối nhánh trên điện thoại (dữ liệu thật: tên vòng kế và ngày sớm nhất của vòng đó; ẩn ở vòng cuối).
  - Hero gọn không còn đặt huy hiệu hạng giải trong `<h1>` (tên truy cập của `<h1>` bị dính "Hệ thống giải KamitoTên giải").
  - Điểm trong dòng xếp hạng bọc `<strong>` lại (test seed API đọc `<strong>137</strong>`).
  - Test e2e: axe quét 18 route × vi/en × hai viewport; kiểm 390 px không tràn ngang cho 10 route; canonical bỏ `round`, `ranking`; ca nhánh chạy theo viewport (điện thoại mở `?round=3`).
- **Kiểm chứng** (DB test `kamito_tt_phase12_test`, Next dev + API chạy từ mã nguồn, cổng 3413/3414, workers 1, retries 0)
  - Playwright toàn bộ: **113 đạt, 21 bỏ qua theo viewport (desktop 54 đạt/13 bỏ qua; mobile 59 đạt/8 bỏ qua), 0 lỗi, 0 flaky**.
  - Axe: 72 lượt quét (18 route × vi/en × desktop/mobile), 0 vi phạm ở mọi mức.
  - Client: typecheck, lint sạch; unit 188/188; `test:print` 9/9. Root `pnpm typecheck` 14/14, `pnpm lint` 9/9.
  - Chưa chạy: build production, Lighthouse, `admin-full-flow` (cần bản dựng và cổng riêng 3371–3373).

## 2026-11-25 — Redesign theo Figma, đợt 1: admin A1–A6, A10–A11; site công khai C1–C5

Plan: [261125-0951-figma-ui-redesign-admin-client](../plans/261125-0951-figma-ui-redesign-admin-client/plan.md). Báo cáo từng phase và hai lượt review ở `plans/reports/*-261125-*`.

- **Admin**
  - Shell mới: sider tối có icon, header trắng với breadcrumb và thông tin người dùng. Tên trên sider đọc từ setting `site.name`.
  - Danh sách giải có tab vòng đời kèm số đếm từ server (`GET /admin/events/lifecycle-counts`), chip lọc đang áp dụng và cột số lượt đăng ký.
  - Trang giải có header với các thao tác, thanh "Tiến độ chuẩn bị" 5 bước (`GET /admin/events/:id/progress`), tab đổi tên và pill nội dung.
  - Tab Nội dung thi đấu theo dạng bảng có số đăng ký và số hạt giống.
  - Tab Danh sách đăng ký: nhập Excel 3 bước ngay trong tab, `?import=` giữ lượt nhập khi tải lại trang, gợi ý cách sửa cho từng dòng lỗi. Tìm kiếm thêm theo mã VĐV và CLB.
  - Quy tắc điểm: báo lỗi ngay tại ô, mỗi ô đã sửa hiện "trước: n", thanh thay đổi chưa lưu dính đáy, card thời hạn theo từng BXH.
  - Bảng xếp hạng mới ở `/rankings`: KPI, so sánh với kỳ trước (`GET /admin/ranking-snapshots/:id/summary`), lọc "có thay đổi", chốt kỳ có xác nhận và step-up.
  - "Kỳ trước" thống nhất là bản đã chốt mới nhất khác bản đang xem. Với bản đã chốt, chỉ tính các bản chốt trước nó. Một BXH được chốt nhiều kỳ trong cùng một ngày.
- **Site công khai**
  - Token màu mới và primitive dùng chung (StatusPill, SectionHeading, InitialsAvatar, PillNav dạng tab).
  - Header có menu lấy từ setting `site.nav.items` và nút đăng ký (ẩn khi chưa có URL). Wordmark header và footer hiển thị tên site từ setting.
  - Ticker kết quả dạng thẻ, không tự chạy; footer có giới thiệu ngắn và mạng xã hội (ẩn khi trống).
  - Trang chủ mới: hero, trận đang và sắp diễn ra, giải sắp tới, tin tức, top VĐV. Số mục mỗi khối lấy từ setting.
  - Danh sách giải nhóm theo tháng, lọc trạng thái bằng pill, lịch tháng. Nút "Xem lịch & kết quả" chỉ hiện khi giải đã có trận công khai (`hasPublicMatches`).
- **API công khai và setting**
  - Khối `display` trong `/public/site`.
  - Setting mới, sửa được trên `/settings`: `site.nav.items`, `site.socialLinks`, `site.tagline`, `site.registrationUrl`; `site.name` giờ cũng sửa được ở đây.
  - Khối `display` thêm `rankingPointsGuideSlug` (`ranking.pointsGuidePageSlug`), `matchRelatedLimit` (`public.matchRelatedLimit`) và `timezone` (dùng lại `event.defaultTimezone`).
  - Cache tag bổ sung:
    - Đổi tên hoặc mã buổi thi đấu thì làm mới mọi trang trận trong buổi.
    - Sửa bàn thì làm mới trang VĐV của hai bên (chỉ trận thuộc giải đã công bố).
    - Publish và unpublish bốc thăm thì làm mới danh sách giải.
  - Chi tiết ở [cache-revalidation.md](./cache-revalidation.md) và [public-site.md](./public-site.md).
- **Kiểm chứng**
  - typecheck 14/14, lint 9/9.
  - Unit test: ui-tokens 8, shared 116, admin 71, client 135.
  - API unit và e2e chạy trên DB test `kamito_tt_phase12_test`.
  - Kiểm trên trình duyệt ở 1440 và 390: không tràn ngang, axe 0 lỗi.
- **Còn mở**
  - A2, A7–A9 và C6–C11.
  - Playwright e2e và Lighthouse chưa chạy lại.
  - Q5: worker chưa trả mã lỗi import, gợi ý cách sửa đang dựa trên câu chữ của thông báo.

## 2026-11-25 — Trả nợ admin UI, kiểm trang chưa audit, T1 (chưa commit)

- Focus admin đổi sang xanh navy `#0F285D` thay cho đỏ thương hiệu (ô nhập, Select, DatePicker, nút; viền 2 px) để không lẫn với trạng thái lỗi (`packages/ui-tokens/src/antd-theme.ts`).
- Lịch thi đấu kéo thả được bằng bàn phím: Space nhấc trận, phím mũi tên chuyển sang ô gần nhất theo hướng, Space/Enter thả, Esc hủy. Enter vẫn giữ cách chọn trận rồi chọn ô (`schedule-keyboard-drag.ts`).
- Trang Cài đặt: tab có thay đổi chưa lưu hiện chấm cam, cạnh nút Lưu ghi "Có thay đổi chưa lưu"; rời trang thì hỏi "Ở lại / Bỏ thay đổi", đổi tab thì không hỏi. `useUnsavedGuard` thêm tùy chọn `allowSamePath`.
- Trang tạo/sửa: thay nút mũi tên (quay lại lịch sử trình duyệt) bằng link "← <tên danh sách>" về đúng danh sách (`components/crud-page.tsx`, `back-link.tsx`). Nút tạo thống nhất icon + và chữ "Thêm …" ("Tạo giải" → "Thêm giải", "Viết bài" → "Thêm bài viết").
- Drawer menu mobile tự đóng khi màn hình rộng qua breakpoint lg, có `aria-label`.
- Hết 4 loại cảnh báo console: `ColorPicker disabledAlpha`; Refine `useForm` edit thiếu `id`; antd "useForm not connected" (search form của `useTable` và form trang sửa lúc đang tải — gắn qua `FormInstanceHost`); "There may be circular references" khi mở modal thêm buổi (`setFieldValue` → `setFieldsValue`). Kiểm 17 route: 0 cảnh báo theo dõi.
- Hộp thư liên hệ: bảng dùng `useTableScroll`, cột tin nhắn có độ rộng cố định.
- `turbo.json`: task `test` khai `passThroughEnv`, gọi `turbo run test` trực tiếp không còn bị lọc `DATABASE_URL`/`REDIS_URL`/`S3_*`.
- Test admin-full-flow: selector drawer `.ant-drawer:visible` → `.ant-drawer-open`.
- Kiểm trên trình duyệt với `localhost:5433/kamito_tt_phase12_test` (dữ liệu thử gắn tag, đã dọn): kéo nhà tài trợ bằng chuột + bàn phím; trang sửa bài viết/video/trang tĩnh/nhà tài trợ và drawer liên hệ ở 1440/390; toàn bộ admin dưới `RESULTS_OPERATOR`; bull-board (ADMIN 200, ẩn danh 401, operator 403); không còn nhảy layout khi mở modal.
- Sau code review: Cài đặt so giá trị không phụ thuộc thứ tự key và lấy lại giá trị API đã lưu (trim) nên dấu "chưa lưu" không kẹt sau khi lưu (kiểm trên trình duyệt); kéo lịch bằng bàn phím chỉ thả vào ô đang đè lên, Tab là hủy (test 8/8); `ColorHexField` cắt alpha về `#RRGGBB`; trang sửa bỏ nút "Danh sách" trùng với link quay lại; `turbo.json` thêm 7 biến env còn thiếu (`APP_ENV`/`NODE_ENV` đã có trong `globalEnv`, dry-run xác nhận). Còn lại cho đợt làm lại giao diện theo Figma: focus sáng trên sider tối, kiểm kéo lịch bằng bàn phím trên trình duyệt.
- Kiểm: admin typecheck/lint/build, test 37/37; ui-tokens test 4/4; toàn repo typecheck 14/14, lint 9/9.

Bằng chứng: [nợ còn mở](../plans/261111-1512-kamito-table-tennis-tournament-platform/open-debts-backlog.md), [code review](../plans/reports/code-reviewer-261125-open-debts-admin.md).

## 2026-11-24 — CI, audit admin 1440/390, nợ phase 07

- GitHub Actions đạt lần đầu cả 3 job: run `45337885843` (commit `0f9bba3`). Lượt trước đó lộ thêm 3 lỗi chỉ có trên Linux, đã sửa: guard zip bomb đẩy khối 64 KiB nên fflate nở 64 MiB một lần (giảm còn 256 byte; đo trong container node:24 alpine, RSS tăng 128 MiB → 7 MiB); fixture tên công khai phụ thuộc collation DB; smoke admin thiếu `UPLOAD_MAX_IMAGE_BYTES`/`IMPORT_MAX_FILE_BYTES`.

- CI: test chạy `turbo --env-mode=loose` (strict mode lọc mất `DATABASE_URL`/`REDIS_URL`); DB CI đổi thành `kamito_tt_ci_test` + `MIGRATE_CONFIRM_TARGET` để qua chốt an toàn e2e; thêm bước build `@kamito/db` + `seed:config` sau `migrate deploy` (seed import `dist/`, không commit).
- CI: `next build` của client dùng `tsconfig.build.json` (loại `tests/`), image client không còn type-check fixture import `packages/db/dist`. `pnpm typecheck` vẫn kiểm cả test.
- Test: `public-rate-limit.test.ts` cố định đường in-memory khi có `REDIS_URL`; `imports-commit-guards` khớp log đã ẩn message lỗi (`safeErrorSummary`, phase 12).
- Admin 390: menu thành Drawer có nút "Mở menu" trên header, tự đóng khi chọn; desktop menu sticky. Trang nhập tỷ số gom một cột tóm tắt dưới `sm`. Bảng dùng `useTableScroll` (`max-content` dưới md) cho 28 bảng. Menu nội dung xếp chồng giới hạn 40vh, hiện mã nội dung. Cài đặt chia tab theo nhóm (`?group=`). Bộ lọc list lấp hàng trên điện thoại. Trận chưa xếp lịch ghi "Chưa xếp lịch". Nội dung cùng `order` sắp theo mã có số tự nhiên (MS-2 trước MS-10).
- Đổi chữ "session" thành "buổi thi đấu"/"buổi" theo trang công khai: nhãn admin, thông báo lỗi API (sessions, scheduling), cột Excel xuất lịch, nhãn setting; kéo nhà tài trợ giữ trục dọc, không bị khung cuộn che; `InputNumber addonAfter` → `suffix`.
- Test mới: `match-reopen-group-winner-through-bye.e2e-spec.ts` — nhất bảng qua BYE vào R2, mở lại trận bảng gỡ cả BYE lẫn R2 rồi xếp lại. Đường Q → BYE không xảy ra được vì engine cấm suất vòng loại cạnh BYE (`knockout-generator.ts:66`, `derive-matches.ts:133`).
- Kiểm (DB CI tạm `localhost:55432/kamito_tt_ci_test`, không `.env`): API 113 file / 678 test đạt (chia 4 shard; shard 3–4 lần đầu dính crash native Windows `0xC0000409`, chạy lại đạt); client 100, worker 44, shared 104, engine 230; lint 9/9, typecheck 14/14; build image client Docker đạt. Audit trình duyệt kiểm lại 64 route × 1440/390: tràn trang 0, gãy chữ 0, request lỗi 0.
- DB dev local: áp 2 migration CMS (`20261119090000_add_content_cms`, `20261119151407_add_content_english_fields`) sau khi được xác nhận.

Bằng chứng: [audit UI](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/ui-audit-261124-admin-1440-390.md), [checklist hạ tầng](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/infra-preflight-checklist-261124.md), [code review](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/code-reviewer-261124-ci-and-admin-mobile.md).

## 2026-11-24 — Phase 12: E2E tám bước đạt, sửa admin mobile (commit 53828a7, 2d810a7)

- Fix: tab Danh sách hiện nhiều ô "Thêm VĐV" sau re-render do `AddEntryForm` và `EntryTable` trùng React key (`entries-tab.tsx`).
- Fix: admin tràn ngang ở 390 px — thêm `scroll={{ x: true }}` cho 29 file bảng antd còn thiếu.
- Fix: tab Danh sách/Bốc thăm/Lịch xếp side panel lên trên nội dung dưới breakpoint md (`side-menu-layout.tsx`); desktop giữ hai cột, panel lịch vẫn sticky.
- Kiểm: admin typecheck/lint/build, test 29/29; Playwright luồng tám bước trên dịch vụ local thật đạt desktop + mobile cùng build cuối, cleanup về 0.

Bằng chứng: [full UI flow](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/tester-261120-full-ui-flow.md).

## Lưu trữ

- [project-changelog-archive-2026-11-12-to-2026-11-20.md](./project-changelog-archive-2026-11-12-to-2026-11-20.md): các mục phase 01–12 từ 2026-11-12 đến 2026-11-20. File đã đóng, không thêm mục mới.
