---
date: 2026-12-09
role: tester
commit: e8a2b435f13f2541dc0c500d0c64647d48012d48
scope: wave-9-release-verification
result: pass
---

# Wave 9 — kiểm chứng trước merge/push

## Kết luận

**PASS cho wave 9 hiện tại.** Gate toàn bộ buổi sáng có bằng chứng raw; hai spec sửa sau gate đã có kiểm lại đạt. Phiên này tìm thấy thiếu log chứng minh ELO 10/10 trong báo cáo gate cũ, nên chạy riêng đúng 10 case ELO trên commit `e8a2b435`: **10/10 đạt, 0 retry, exit 0**, 1,7 phút. Không có thay đổi sản phẩm kể từ build/gate đầy đủ; không cần chạy lại toàn bộ hồi quy.

Kết luận chỉ áp cho wave 9 local; không xác nhận staging, production, theme 05b hay thiết bị PWA thật.

## Bằng chứng gate đã đối chiếu

Raw gốc: `F:/wtt/test-results/gate-v9int-261209/`.

| Kiểm | Bằng chứng | Kết quả |
|---|---|---|
| Commit đầu/cuối gate | `head-start.txt`, `head-end.txt` | `eb2f2723` → `f9ec53b1` |
| Migrate | `00-migrate-deploy.log` | 47 migration, schema up to date; ELO trước sport |
| Lint force | `01-lint.log` | 9/9 task, exit 0 |
| Typecheck force | `02-typecheck.log` | 14/14 task, exit 0 |
| Build force | `03-build.log` | 9/9 task, exit 0 |
| Toàn bộ test | `04-root-test.log` | 13/13 turbo task; API 1848 + 2 skip, client 492, competition 490, ranking 89, shared 438, worker 164, admin 379, ui-tokens 19; root script 72 + 1 skip, exit 0 |
| Admin browser | `browser/01-admin-browser.log` | 427/428, radio-count spec lỗi sau khi thêm method |
| Admin spec sau sửa | `browser/05-admin-team-entries-rerun.log` | 6/6, exit 0 |
| Full-flow desktop/mobile | `browser/02-full-flow-desktop.log`, `03-full-flow-mobile.log` và các artifact trong worktree | Cả hai passed; cleanup fixture, root env không đổi, exit 0 |
| Client PW production | `browser/04-client-playwright-prod.log` | 290 pass, 36 skip, 2 fail + 4 chưa chạy trong ELO |

Đã so `git diff eb2f2723..e8a2b435 -- apps/*/src packages scripts`: không có thay đổi code sản phẩm. Sau gate chỉ thay tài liệu và hai file spec (`team-entries.browser.mjs`, `rankings-elo.spec.ts`). Giữ riêng số liệu lần full và focused, không cộng thành một lượt toàn bộ mới xanh.

## Kiểm mới trong phiên

| Lệnh / phạm vi | Kết quả |
|---|---|
| `node --check apps/admin/test/browser/team-entries.browser.mjs` | exit 0 |
| `node --test apps/admin/test/admin-locale.test.mjs` | 10/10, exit 0 |
| `pnpm check:invisible` | exit 0 |
| `pnpm --filter @kamito/client test:e2e rankings-elo.spec.ts --list` | 10 case desktop/mobile, exit 0 |
| `pnpm --filter @kamito/client test:e2e --workers=1 --retries=0 rankings-elo.spec.ts` | **10/10**, 0 retry, 1,7 phút, exit 0 |

Rerun dùng Next production, API/worker từ dist, CSP enforce, cùng policy cache của gate. Target đã in và xác nhận qua `pnpm -s db:print-target --confirm`: `localhost:5433/kamito_tt_w1p07g_test`. Env chỉ nạp trong process; không sửa/commit env. Seed và cleanup chạy qua guard DB local `_test` của repo.

Raw mới: `F:/wtt/test-results/priority-v9-release-261209/elo-rerun.log`; script không chứa secret: `elo-rerun.sh`. Log lưu commit đầy đủ trước chạy, cuối ghi `10 passed (1.7m)` và `exit=0`. Sau chạy `git status` worktree vẫn clean; cổng 3000/3001/3010 đã giải phóng.

## Lỗi đã điều tra

Báo cáo gate sáng ghi ELO 10/10, nhưng log cuối còn giữ `07-client-rankings-elo-rerun2.log` là 8 pass / 1 fail / 1 chưa chạy. Lỗi thuộc trang chủ chưa thấy list ELO vừa seed do `/home` cache 30 giây. Commit `45fcd3c7` đã giữ nguyên điều kiện kiểm và chờ cache trong tối đa 60 giây. Rerun mới chứng minh bản sửa đạt trên cả desktop/mobile; không cần sửa thêm hoặc nới assertion.

## Giới hạn / việc tiếp

- Chưa chạy một lượt toàn bộ sau sửa spec; gate gốc và focused mới đủ vì không có thay đổi sản phẩm.
- Những case skip của gate vẫn giữ nguyên; không coi là đã kiểm.
- Staging/production và CI remote cần kết quả riêng từ bước phát hành.
- Theme 05b nếu triển khai sẽ cần build, kiểm giao diện, accessibility và hồi quy riêng trên code mới.
