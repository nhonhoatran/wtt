# Gate hợp nhất wave 9 (09a, 09b, 09c) trên `v9/int` — XANH

Ngày 2026-12-09. Nhánh `v9/int` = main `1fb0ede` + `v9/09c` + `v9/09b` + `v9/09a` + docs/plan. Script: `test-results/gate-v9int-261209/gate.sh` (env chỉ trong process, DB `_test`).

## Kết quả
| Lớp | Kết quả |
|---|---|
| Migrate deploy (p07g + public-account) | 47 migration, áp `20261209130000` (ELO) rồi `20261209130100` (sport) |
| Lint / typecheck / build (force) | xanh |
| Toàn bộ test | xanh: API 1848 (+2 skip), client 492, competition-engine 490, shared 438, worker 164, ranking-engine 89 |
| Admin browser (đầy đủ) | 427/428 → 1 đỏ do spec cũ (xem dưới), chạy lại `team-entries` 6/6 |
| Full-flow desktop / mobile | xanh / xanh |
| Client Playwright prod (đầy đủ) | 290 pass, 36 skip (bằng các gate trước), 2 đỏ + 4 không chạy, tất cả trong `rankings-elo.spec.ts` → sau sửa spec: 10/10 (desktop + mobile) |

## Đỏ và cách xử lý (đều là lỗi spec, không phải lỗi app)
1. `team-entries.browser.mjs` "ranking lists keep only singles and doubles": đếm mọi radio trên form = 2, nay form có thêm 2 radio cách tính (09b). Sửa: đếm trong nhóm Đơn/Đôi (`8789ac4a`).
2. `rankings-elo.spec.ts` bản tiếng Anh: `details > summary` đầu tiên là menu header ("Menu"); tên list tiếng Anh khác tên vi. Sửa: `ol details > summary` (`8789ac4a`).
3. `rankings-elo.spec.ts` trang chủ: payload `/home` cache 30 s (policy matchday) từ spec trước, chưa có list ELO vừa seed. Sửa: chờ cache qua vòng (`toPass` 60 s), vẫn kiểm cùng điều kiện (`45fcd3c7`).

## Đã kiểm trước gate (từng lane)
- 09a: admin unit 379, auth e2e 12, admin browser targeted 67/67 sau lượt sửa.
- 09b: engine 89, worker 164, API e2e ranking 52–58, admin browser ranking 17/17; migration tập dượt lùi trên p36c.
- 09c: client PW 86/86 (p37b), client unit 84/492; migration tập dượt lùi trên p37b.

## Ghi nhận
- Spec browser viết khi chưa chạy (dev không được chạy browser song song) gây đỏ ở mock/viewport/cache; tất cả đã sửa và chạy lại xanh.
- Chưa có: kiểm PWA/Expo (ngoài phạm vi); 05b chờ owner chọn theme.

## Câu hỏi mở
- Owner duyệt merge `v9/int` vào main và push.
- Mục 5–10 trong plan.md (theme 05b, môn thứ hai, ELO K/1500 với BTC, EN admin cho ai).
