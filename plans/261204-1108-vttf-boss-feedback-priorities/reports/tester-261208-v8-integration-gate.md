# Gate tích hợp phase 08 trên `v8/int` — 2026-12-08

**Kết quả: XANH.** `v8/int` = `main` `8fa2cf2` + `v8/08e` (khóa điểm bật sẵn, trang trọng tài vừa 360×640) + `v8/08f` (tùy chọn luật BXH CLB, migration `20261208140000`) + `v8/08g` (nền tối và logo cho màn bốc thăm), sau đó thêm `v8/08e2` (điện thoại giữ điểm chưa gửi, nút đóng 48 px).

## Gate đầy đủ (code `dd499ec`, 3 luồng E, F, G)
Script: `test-results/gate-v8int-261208/gate.sh`. DB: `261130-w1-p07g`, `261128-public-account` (cả hai đều là `_test`).

| Lớp | Kết quả |
|---|---|
| Migrate deploy | 45 migration, schema khớp |
| Lint / typecheck / build | đạt |
| Test toàn bộ | đạt. API 1829 (2 bỏ qua), admin 364, … |
| Admin browser | 393/394. Một case đỏ trong `officials-assignment` (phiếu in, không thuộc phase 08) do máy bận. Chạy lại riêng: 8/8 |
| Full flow desktop / mobile | đạt / đạt |
| Client Playwright (prod, CSP enforce) | 286 đạt, 36 bỏ qua, 0 lỗi |

## Sau khi gộp `v8/08e2` (`7f02a05`)
Phần này chỉ sửa code admin trong màn trọng tài và nút kết thúc trận.

| Lớp | Kết quả |
|---|---|
| Admin lint / typecheck / build | đạt |
| Admin unit | 369/369 |
| Admin browser: `umpire-*`, `score-drawer-hardening*`, `officials-assignment` | 103/103 |

## Review từng luồng
| Luồng | Điểm |
|---|---|
| E | 7.5, sửa xong thì sẵn sàng |
| E2 (giữ điểm, nút đóng) | 8, sửa xong thì sẵn sàng |
| F | 8.5, sửa xong thì sẵn sàng |
| G | 8, sửa xong thì sẵn sàng; người điều phối đã chạy lại API e2e của trang công khai sau khi áp migration p37b: 15/15 |

Migration `20261208140000` đã tập dượt rollback trên DB `_test`: gỡ ra rồi áp lại.
