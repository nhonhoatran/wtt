# Preflight phát hành — 2026-12-09

**Phạm vi:** wave 9 `v9/int` `e8a2b435`, kiểm hạ tầng sẵn có và diễn tập trên DB test mới. **Kết quả:** migration, backup/restore và kiểm drift local đạt; staging chưa có target/cấu hình để nghiệm thu. Full actionlint tìm được hai mục cần sửa trong workflow hiện tại.

## Môi trường và ranh giới

- Chỉ tạo/ghi/xóa hai DB chuyên dụng mới trên Postgres local: `localhost:5433/kamito_tt_release_preflight_261209_test` và `kamito_tt_release_261209_restore_drill_test`. Kiểm cả hai chưa tồn tại trước khi tạo.
- Không dùng hoặc sửa DB gate `kamito_tt_w1p07g_test`; không chạy API/client/worker hay chiếm cổng tester. Không sửa env, secret, source sản phẩm hoặc Git.
- Chạy Node Windows `v26.13.1`; pg tools `17.11` trong Docker WSL container `wtt-debt-261127-postgres-1`; Docker server `29.9.3`.
- Nạp credential từ retained test env vào process, không in giá trị. Cả root và worktree không có `.env` thật; không có env process chỉ staging/Dokploy. Cấu hình giữ lại chỉ trỏ localhost.

## Bằng chứng đã chạy

Artifact thô, script tái lập và manifest nằm trong `test-results/priority-release-preflight-261209/` (gitignored); script tổng `rehearse.mjs`, số liệu `summary.json`.

| Kiểm | Kết quả |
|---|---|
| Tạo DB chuyên dụng, áp toàn bộ migration bằng Prisma `migrate deploy` | 47/47, exit 0; 10.237 ms |
| Prisma `migrate status` | Up to date, exit 0 |
| Seed catalog, fixture có dữ liệu thật trong DB test | 1 giải, 1 nội dung, 6 VĐV/entry, 2 draw, 2 group, 6 trận OFFICIAL, 18 ván, 6 dòng standing |
| `check-group-standings-drift.mjs` trên fixture đúng | 2 nhóm; placed 0, unplaced 0, errors 0; exit 0 |
| Cố tình đảo `qualified` ở 1 nhóm chưa xếp MAIN và 1 nhóm đã xếp MAIN | Phát hiện đúng placed 1, unplaced 1; errors 0, exit 1 (kết quả mong đợi) |
| So sánh toàn bộ stored standings trước/sau mỗi dry-run | Giống hệt; dry-run không ghi DB |
| Khôi phục hai giá trị fixture rồi chạy drift lại | placed 0, unplaced 0, errors 0; exit 0 |
| `db-backup.mjs --via docker` với confirmed test target | Dump 215.572 byte, checksum/manifest hợp lệ; 1.431 ms |
| `db-restore.mjs --drill` vào tên mới confirmed | 47/47 migration khớp; toàn bộ 16 bảng theo manifest khớp; `verify ok`, exit 0, 5.884 ms gồm khởi động |
| Dọn DB | DB restore do `--drill` xóa; DB nguồn do script finally xóa; không xóa DB có sẵn |
| Redis local | `PING` → PONG; `maxmemory-policy` → `noeviction` |
| Mailpit local | `/livez` HTTP 200; chỉ xác nhận local mail sink, không chứng minh SMTP production |
| RustFS local | `/health` HTTP 200; chưa chứng minh bucket private hay đọc/ghi authenticated trên staging |

Backup có số dòng không rỗng: Event 1, SubEvent 1, Player 6, Entry 6, Draw 2, Match 6, Game 18, GroupStanding 6. Các bảng tài khoản, media, snapshot trong fixture này có 0; không suy thành đã thử khôi phục mọi loại dữ liệu nghiệp vụ hoặc object storage.

Lệnh thực thi chính (credential chỉ trong process):

```text
node test-results/priority-release-preflight-261209/rehearse.mjs
```

## Actionlint

Docker `rhysd/actionlint:1.7.7`, digest `sha256:887a259a5a534f3c4f36cb02dca341673c6089431057242cdc931e9f133147e9`.

```text
wsl -d Ubuntu -- docker run --rm -v /mnt/f/wtt-wt/v9-int:/repo:ro -w /repo rhysd/actionlint:1.7.7 .github/workflows/ci.yml
```

Full run **exit 1**, hai finding shellcheck (raw `09-actionlint.log`):

| Vị trí | Finding | Đề xuất |
|---|---|---|
| `.github/workflows/ci.yml:43` (`Migrate refuses a wrong target`) | SC2251: lệnh `! docker run ...` không nằm trong điều kiện | Dùng `if docker run ...; then ...; exit 1; fi` để diễn đạt rõ ca phải từ chối |
| `.github/workflows/ci.yml:138` (`Create CI bucket`) | SC2034: biến vòng lặp `i` không dùng | Đổi thành `_` hoặc dùng biến trong thông báo retry |

Một lượt chỉ kiểm cấu trúc workflow với `-shellcheck= -pyflakes=` đạt, **không** dùng lượt này thay full actionlint. Đã báo lead sửa và chạy lại. Agent preflight không sửa source theo phân công.

## Staging/production còn cần

Chưa tìm thấy domain/endpoint hoặc credential staging trong các cấu hình hiện có. Tài liệu dùng Dokploy project riêng cho staging và production; tìm plugin `Dokploy` không trả plugin phù hợp. Do chưa có target xác định, không dò tên miền đoán, không gọi mutation ngoài local, không tuyên bố staging “down”.

Các cổng vẫn mở:

1. Dokploy project/target staging thật và quyền truy cập, env/DB/bucket riêng; domain client/admin và TLS. Sau đó kiểm readiness, proxy/forwarded headers, API và `/api/revalidate` không lộ.
2. Backup trước migrate target thật; chạy drift read-only trên dữ liệu thật đã sao lưu; diễn tập restore staging cho PostgreSQL và object storage. Chốt owner, off-site/mã hóa, RPO và lịch sao lưu.
3. SMTP production/domain gửi có SPF/DKIM/DMARC và thử nhận thư; Mailpit local không thay cho nghiệm thu này.
4. CSP enforce và tài nguyên/video/storage trên domain phát hành; kiểm luồng vận hành đầy đủ, tải và khả năng truy cập trên staging.
5. Thử PWA trên Android/iPhone thật, QR chuyển khoản bằng ứng dụng ngân hàng, trọng tài bấm điểm trên thiết bị thực. Không thể suy từ giả lập desktop/mobile thành nghiệm thu các bước này.

## Quyết định phát hành

Các bước local có thể thực hiện đã hoàn thành trên dedicated DB; staging cần cấu hình thật từ chủ hạ tầng. Hai finding actionlint là việc repo có thể sửa ngay, độc lập với target bên ngoài. Không có bằng chứng lỗi migration hoặc công cụ backup/restore trong lượt diễn tập này.
