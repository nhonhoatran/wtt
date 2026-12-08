# Gate tích hợp V5 trên `v5/int` — 2026-12-08

**Kết quả: XANH.** Nhánh `v5/int` = `main` `db43521` + `v5/05a` + `v7/07-tail` + `v6/06a` + `v5/05c`. Code đã gate: `8490cc3`; kết thúc lượt gate ở `e5b5e39` (commit đó chỉ đổi markdown).

Script: `test-results/gate-v5int-261208/gate.sh` (env chỉ đặt cho từng tiến trình, không sửa file env). DB gate: `261130-w1-p07g` và `261128-public-account`, cả hai là DB `_test`.

| Lớp | Kết quả |
|---|---|
| Cài package (`--frozen-lockfile`) | OK |
| Migrate deploy (2 DB) | 44 migration, schema khớp |
| Lint | 9/9 task |
| Typecheck | 14/14 task |
| Build | 9/9 task |
| Test toàn bộ | 13/13 task. API 1822 đạt (2 bỏ qua); admin 359; client 486; competition-engine 490; ranking-engine 57; shared 424; worker 164; ui-tokens 19 |
| Admin browser | 383/383 |
| Full flow desktop | đạt, fixture đã dọn |
| Full flow mobile | đạt, fixture đã dọn |
| Client Playwright (prod, CSP enforce) | 286 đạt, 36 bỏ qua (đúng như trước), 0 lỗi |

Ghi chú:
- Cặp test login-limit (đỏ ở các lần gate trước) lần này đạt.
- Test mới có trong gate: màn bốc thăm trực quan, bảng xếp hạng đơn vị (admin và trang công khai), PWA, khóa bấm điểm sau "Kết thúc trận".
- Gate trước đó cho V3/V4: [tester-261207-v34-integration-gate](tester-261207-v34-integration-gate.md) (xanh).

Kiểm riêng từng luồng trước khi gộp:
- 05c: Playwright 6/6 hai lần (trước và sau vòng sửa).
- 05a: browser bốc thăm 10/10.
- 07: browser trọng tài và bảng điểm 76/76.
- 06a: client 42/42, admin 5/5 sau vòng sửa.

Câu hỏi còn mở: xem `plan.md`, mục "Việc owner còn mở".
