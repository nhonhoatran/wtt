# Deployment: runbook migration theo nhóm phát hành

> Tách từ [Deployment Guide](./deployment-guide.md) ngày 2026-12-07 (nội dung giữ nguyên). Mỗi mục là một nhóm migration hoặc việc cần làm trước/sau deploy của nhóm đó; quy trình phát hành chung và cổng xác nhận target vẫn ở [Deployment Guide](./deployment-guide.md#quy-trình-phát-hành).

## Nhóm phát hành theo mốc

### Migration W3 (2026-12-01)

| Migration | Tác dụng | Thời điểm | Rollback |
|---|---|---|---|
| `20261201100000_add_event_check_ins` | Tạo bảng `EventCheckIn` (khóa `(eventId, playerId)`, index theo `playerId`) và hai khóa ngoại tới `Event` và `Player`. Không đổi dữ liệu cũ | Chạy ngoài giờ thi đấu: khóa ngoại giữ khóa ngắn trên `Event` và `Player` | `DROP TABLE "EventCheckIn"`. Chỉ làm khi không cần giữ dữ liệu điểm danh. Tính năng điểm danh ([players và đăng ký](./architecture-players-and-imports.md#console-vđv-trong-giải-và-điểm-danh-w3-p21)) sẽ không hoạt động sau đó |

### Migration W4 (2026-12-01)

| Migration | Tác dụng | Thời điểm | Rollback |
|---|---|---|---|
| `20261201120000_add_registration_payments` | Thêm 11 cột trên `Registration` (lệ phí, mã chuyển khoản, hạn, xác nhận, biên lai, hoàn tiền, lý do hủy), `SubEvent.entryFeeVnd`, `Event.paymentDeadlineHours`, enum `RegistrationCancelReason`, 2 index và 8 CHECK. Không đổi dữ liệu cũ: mọi đăng ký cũ có `feeVnd` = 0 | Chạy ngoài giờ thi đấu. Khóa ngắn trên `Event`, `Registration` và `SubEvent` | SQL đầy đủ ở [vận hành thanh toán](./registration-payments.md#rollback). Chỉ dùng khi chưa có khoản đóng tiền hoặc biên lai nào |
| `20261201130000_add_registration_proposed_partner` | Thêm 4 cột nullable trên `Registration` (đối tác tự nhập) và CHECK `Registration_partner_shape_check`. Không đổi dữ liệu cũ | Ngoài giờ thi đấu. Khóa ngắn trên `Registration` | SQL ở [vận hành thanh toán](./registration-payments.md#rollback). Mất tên đối tác đã lưu |
| `20261201140000_add_registration_questions` | Thêm `Event.registrationQuestions` (JSONB, mặc định `[]`), `Registration.answers` (JSONB, `NULL`) và 2 CHECK mảng tối đa 10. Không đổi dữ liệu cũ | Ngoài giờ thi đấu: CHECK giữ khóa `ACCESS EXCLUSIVE` trên `Event` và `Registration` khi quét bảng | SQL ở [vận hành thanh toán](./registration-payments.md#rollback). Mất mọi đáp án đã lưu |

- Ba migration W4 (P23a, P25a, P26a) đã có trên `main` và deploy cùng lúc sau cổng W4, không tách.
- Thứ tự deploy: migration, rồi api và worker, rồi client và admin. Client và admin đã có giao diện thanh toán (P24a, P24b) và chỉ gọi route API mới.
- Trước sự kiện có phí đầu tiên, làm các bước của chủ sở hữu ở [vận hành thanh toán](./registration-payments.md#trước-sự-kiện-có-lệ-phí-đầu-tiên-chủ-sở-hữu): cấu hình tài khoản nhận, quét QR bằng ba ứng dụng ngân hàng, đối chiếu 12 BIN.
- Migration W5 `20261202150000_add_knockout_formats` (một migration, chỉ thêm, ngoài giờ thi đấu): cột, enum và CHECK của thể thức đi tiếp 1–4 và trận tranh hạng Ba. Kiểm trước và rollback SQL: [architecture-data-and-media](./architecture-data-and-media.md#migration-w5-2026-12-02). Chỉ rollback code khi chưa có nội dung nào bật công tắc 3P.
- Proxy phía trước API: route `PUT …/registrations/:id/receipt` nhận body tối đa 1 MiB (1 048 576 byte). Mọi lớp proxy phải cho phép tối thiểu mức này cho route đó. Repo không có cấu hình proxy cho `/api/v1/public/`, nên giá trị thật nằm ở Traefik của Dokploy và chưa kiểm trên staging.

### Kiểm tra lệch BXH bảng (W8)

Từ W8, tỷ lệ 0/0 ở các tiêu chí phá hòa và xếp hạng suất tốt nhất tính bằng 0 (xem [draws-and-groups](./draws-and-groups.md)). BXH lưu sẵn không tự đổi, nên bảng đã đấu xong nhưng chưa xếp vào nhánh chính có thể lệch sau khi deploy. Làm trước deploy W8, chỉ đọc, không ghi:

1. Build gói và api: `pnpm --filter @kamito/competition-engine build && pnpm --filter @kamito/db build && pnpm --filter @kamito/api build`.
2. `MIGRATE_CONFIRM_TARGET=<host:port/db> DATABASE_URL=... node scripts/check-group-standings-drift.mjs`. Script in target (ẩn mật khẩu), từ chối chạy nếu target chưa xác nhận.
3. Kết quả chia hai nhóm: bảng đã xếp vào nhánh chính (chỉ báo; muốn đổi phải mở lại có kiểm soát) và bảng chưa xếp (ban tổ chức quyết định, nếu cần thì gọi `POST /admin/groups/:id/recompute` có ghi audit). Mã thoát 0 là không lệch, 1 là có lệch.

### Migration W6 (2026-12-02)

Một migration `20261203090000_add_match_officials`: hai giá trị enum `UMPIRE` và `CHIEF_REFEREE`, cột trọng tài trên bàn buổi và trận, cột tên tổng trọng tài của giải. Chạy ngoài giờ thi đấu, đặt `lock_timeout` cho phiên chạy, migration trước api và worker. Tạo tài khoản trọng tài trong 24 giờ sau khi cấp mật khẩu tạm. Bước 0 và rollback đầy đủ: [architecture-data-and-media](./architecture-data-and-media.md#migration-w6-2026-12-02).

### Thương hiệu VTTF và icon (V1, 2026-12-04)

Không có migration và không có biến môi trường mới.

- **Hành vi sau deploy:** `site.logoStyle` mặc định `WORDMARK`, header đổi sang logo chữ VTTF; `public.match.showSummary` mặc định tắt, dòng "Tóm tắt" trang trận ẩn. Đặt lại ở `/settings` trước hoặc ngay sau deploy nếu không muốn.
- **Icon là file tĩnh** trong `apps/client/src/app/` và `apps/admin/public/favicon.svg`. Khi đổi `packages/ui-tokens/src/brand-mark.ts`, build gói trước rồi sinh lại: `pnpm turbo run build --filter="./packages/*"`, sau đó `node scripts/generate-brand-icons.mjs`. Commit các file icon đã sinh.
- **Kiểm tra lệch:** `node scripts/generate-brand-icons.mjs --check` thoát 1 nếu lệch (cần gói đã build). PNG và ICO so theo điểm ảnh, và script bỏ qua sai khác nhỏ ở mép do bản libvips khác nhau (xem chú thích đầu `scripts/generate-brand-icons.mjs`). Lệch thật thì sinh lại và commit.
- **Logo thật** thay bằng `site.logoMediaId` ở `/settings`, không cần build lại hay deploy.

### Migration V2 nhóm A (2026-12-05)

Hai migration, chỉ thêm, chạy ngoài giờ thi đấu: `20261205130000_add_units`, rồi `20261205130100_add_group_rule_dq_points_and_lots`. Chi tiết và rollback: [architecture-data-and-media](./architecture-data-and-media.md#migration-v2-nhóm-a-2026-12-05). Không có biến môi trường mới. Mọi công tắc mới tắt mặc định, nên deploy không đổi kết quả giải đang có.

1. Thứ tự: `migrate deploy`, rồi api và worker, rồi client và admin.
2. **Đơn vị ban đầu (tùy chọn, trước khi BTC cần đơn vị).** Chạy thử, không ghi DB: `pnpm build`, rồi `DATABASE_URL=... node scripts/backfill-units-from-club.mjs --out <file.csv>`. BTC duyệt CSV (mã, tên, loại; hai dòng cùng mã phải cùng tên và loại). Sau đó `--apply <file.csv> --from-date YYYY-MM-DD` chạy trên DB `_test` trước, rồi trên DB thật với `--production` (và `--confirm-target` nếu không phải local `_test`). Đăng ký không được backfill: điền theo từng nội dung bằng "Điền đơn vị từ hồ sơ VĐV". Chi tiết: [đơn vị thi đấu](./architecture-players-and-imports.md#backfill-từ-playerclub).
3. **Luật ITTF/VN (truất quyền 0 điểm, tự bốc thăm).** `MIGRATE_CONFIRM_TARGET=<host:port/database> pnpm --filter @kamito/db seed:config` tạo thêm luật này nếu chưa có; luật có sẵn không đổi. BTC chọn luật ITTF/VN cho nội dung trước khi bốc thăm, vì luật bị khóa sau bốc thăm. Chi tiết: [truất quyền và bốc thăm](./draws-and-groups.md#truất-quyền-bốc-thăm-tự-động-và-xếp-tay-v2-02d).

### Migration V2 nhóm C (2026-12-06, đã merge `6c35f6b`)

**Đã merge vào `main` (`6c35f6b`, 2026-12-07).** Một migration, chỉ thêm, chạy ngoài giờ thi đấu: `20261206110000_add_draw_pins_and_bye_balance` (`Draw.pins` JSONB null kèm CHECK mảng; `Draw.balanceByesByHalf` boolean mặc định `false`). Chi tiết và rollback: [architecture-data-and-media](./architecture-data-and-media.md#migration-v2-nhóm-c-2026-12-06). Không có biến môi trường mới và không có công tắc mới được bật mặc định; ghim, chia đều BYE và tách đơn vị nhánh chính đều tắt, nên deploy không đổi kết quả giải đang có.

1. Thứ tự: `migrate deploy`, rồi api và worker, rồi client và admin.
2. Kiểm tra: `migrate status` phải báo 37 migration và không còn chờ áp dụng.
3. Lùi: rollback code trước, rồi SQL trong comment cuối file migration. Lùi mất pin đã lưu và công tắc chia đều BYE; pin vẫn đọc được từ audit `draw.generate`.

### Migration V3 (2026-12-07)

**Trên nhánh `v34/int`, chưa gộp vào `main`.** Hai migration, chỉ thêm: `20261207130000_add_player_identity_and_player_imports` (CCCD và import hồ sơ) và `20261207130100_add_memberships` (hội viên). Chi tiết và rollback: [architecture-data-and-media](./architecture-data-and-media.md#migration-v3-2026-12-07).

**Trước khi deploy**
1. Sao lưu DB (`pnpm db:backup`). Cả hai rollback đều xóa dữ liệu mới.
2. Nếu sẽ dùng CCCD: tạo hai khóa và cất hai bản sao khóa mã hóa ngoài máy chủ, xem [khóa CCCD](./deployment-env-reference.md#khóa-mã-hóa-cccd-v3-03a). Chưa có khóa thì tính năng CCCD tắt, các chức năng khác vẫn chạy.
3. Nếu dùng CCCD trên prod: thêm hai biến vào compose của `api` và `worker` trước (chưa có trên nhánh).

**Triển khai**
1. `migrate deploy`. Sau đó `migrate status` phải báo 39 migration và không còn chờ áp dụng.
2. api và worker (cùng phiên bản, có khóa nếu dùng CCCD).
3. client và admin.

**Vận hành sau deploy** (theo thứ tự, trước khi mở đăng ký hoặc thu khoản đầu tiên)
1. Chọn tiền tố: `payment.memoPrefix` = `VTTF` (hoặc giữ `KMT`). Phải làm trước khi cấp mã đầu tiên.
2. Điền tài khoản nhận (`payment.bank.*`) và `membership.feeVnd`.
3. Quét thử một QR hội phí bằng app ngân hàng của chủ tài khoản.
4. Nếu cần: nạp hồ sơ VĐV bằng import "hồ sơ VĐV" trước khi nạp đăng ký.
5. Trước khi bật `membership.requiredForEntry`: đánh dấu đã đóng hoặc miễn cho các VĐV cần thiết trên `/memberships`, rồi bật công tắc. Đăng ký đã có không bị kiểm lại.

**Lùi** (khi cần): rollback code trước. Sau đó chạy SQL trong comment cuối file theo thứ tự ngược, `20261207130100` trước rồi `20261207130000`. Sau khi lùi, mã cấp theo tiền tố khác `KMT` không còn tra được bằng ô tìm mã. Ghi lại danh sách các mã đó trước khi lùi.

## Runbook: migration lỗi

Lệnh `prisma migrate resolve` đọc `DATABASE_URL` qua `prisma.config.ts` (từ biến môi trường hoặc `.env` ở root). Trước khi chạy, luôn xác nhận target:

```bash
pnpm db:print-target
pnpm --filter @kamito/db exec prisma migrate status
```

Quy trình:
1. Xác định migration nào thất bại (từ output của `migrate status`).
2. Kiểm tra SQL đã áp dụng đến đâu trên DB đúng target.
3. Sửa nguyên nhân gốc. Thao tác trên DB dùng chung cần xác nhận trước.
4. Ghi lại trạng thái bằng một trong hai lệnh:
   - Migration chưa áp dụng gì (đã rollback sạch): `pnpm --filter @kamito/db exec prisma migrate resolve --rolled-back <migration_name>`, rồi deploy lại.
   - Đã áp dụng một phần và đã hoàn tất thủ công: `pnpm --filter @kamito/db exec prisma migrate resolve --applied <migration_name>`.
5. **Không sửa file migration đã có trong git.** Cần thay đổi thì tạo migration mới.
6. **Không dùng `prisma db push`** để "sửa" lệch schema.

Cú pháp `--applied` và `--rolled-back` đã đối chiếu với `prisma migrate resolve --help` (Prisma 7.10.1, 2026-11-12).
