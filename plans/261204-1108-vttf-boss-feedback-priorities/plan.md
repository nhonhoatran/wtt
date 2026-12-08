---
title: VTTF — xếp ưu tiên theo góp ý sếp và luật ITTF/VN
status: in-progress (V0 xong trên main 2646eaa; V1 đã merge và push (f0f9f39); V2 nhóm A (02a, 02d) đã merge vào main 78045be ngày 2026-12-05; V2 nhóm B (02b, 02e) và 40c đã merge vào main 9be245e ngày 2026-12-06; V2 nhóm C (02c) đã merge vào main 6c35f6b ngày 2026-12-07; V3 (03a, 03b, 03c) xong trên v34/int 7c12fec, chưa gate, chưa gộp main; V4 (04a, 04b, 04c-1, 04c-2) xong và đã review trên v34/int ce97d7e, chưa gate, chưa gộp main)
priority: P1
effort: "V0 ~1d · V1 ~2d · V2 ~11.5d (~8d tuần tự) · V3 ~7d (~5d) · V4 ~10d (~9d); V3 và V4 chạy được 2 luồng song song"
created: 2026-12-04
base: main 2646eaa (W1–W8 đã land trên main local, chưa push)
blockedBy: [261130-0948-match-day-hardening-and-feature-program]
blocks: []
---

# VTTF — ưu tiên theo góp ý sếp

**Mục tiêu:** giải Vô địch Quốc gia (GĐ1) chạy được trên hệ thống từ đầu năm 2027. Giai đoạn 2 (phong trào), ELO và đa môn để sau.
**Tài liệu:** [đối chiếu yêu cầu ↔ code](reports/gap-analysis-261204-boss-notes-vs-code.md) · [quyết định D1–D6 + Session 2–3](decisions.md) (**đọc trước khi làm bất kỳ phase nào**) · file từng phase đụng tới: [V0–V1](reports/planner-261204-v0-v1-files-touched.md), [V2](reports/planner-261204-v2-files-touched.md), [V3–V4](reports/planner-261204-v3-v4-files-touched.md).

## Nguyên tắc cốt lõi
1. **Không xóa code đang có**, trừ khi xác định không cần; khi xóa phải ghi lý do vào plan.
2. **Mọi thay đổi hành vi đều có công tắc**, mặc định = hành vi hiện tại. Có 2 ngoại lệ, đều do sếp chốt: D1 và D5. Công tắc toàn cục dùng `AppSetting` (sửa ở admin `/settings`, có audit); công tắc theo giải hoặc lần bốc thăm là cờ trên model.
3. Migration chỉ thêm, không xóa, có rollback SQL tập dượt trên DB test. **Tạo migration lần lượt từng cái một**, theo đúng thứ tự: 02a → 02d → 02b → 02e → 02c → 03a → 03b → 04a → 04c-1 → 04b.
4. Phase có giao diện: bước đầu chạy `ui-consistency:finding-patterns` để ra checklist, bước cuối chạy `ui-consistency:verifying`.
5. Phase nào cũng làm trên worktree riêng (`F:/wtt-wt/<phase>`), rẽ nhánh từ `main` đã land wave trước. Không push khi chưa hỏi.

## Phase
| Ưu tiên | # | Phase | Cỡ | Công tắc chính (mặc định) | Phụ thuộc | Trạng thái |
|---|---|---|---|---|---|---|
| P0 | 00 | [Land W8 + regression](phase-00-land-w8-branches-and-regression.md) | M | — | — | **xong** (main 2646eaa, gate W8 xanh, chưa push) |
| P0 | 01a | [Ẩn "Tóm tắt" / "Đường đến trận"](phase-01a-public-match-summary-and-path-switches.md) | S | `public.match.showSummary` (false), `showPath` (true) | 00 | **xong** trên v1/integration ed4b76a (v1/p01a: af69306, f1f7ac8); chờ owner duyệt merge |
| P0 | 01b | [Tên, logo, favicon VTTF](phase-01b-vttf-brand-name-logo-and-favicon.md) | S+ | `site.logoStyle` (WORDMARK), `site.logoMediaId` (null) | 01c | **xong** trên v1/integration ed4b76a (v1/p01b: 13668bb, 139d9e0); chờ owner duyệt merge |
| P0 | 01c | [Công tắc tài khoản công khai](phase-01c-public-accounts-master-switch.md) | S+ | `publicAccounts.enabled` (true) | 01a | **xong** trên v1/integration ed4b76a (v1/p01c: b2e2b48, 63d82fb); chờ owner duyệt merge |
| P0 | 01d | [Trần 20 đội/bảng](phase-01d-group-size-cap-20.md) | S | — (kiểm tra dữ liệu) | 00 | **xong** trên v1/integration ed4b76a (v1/p01d: f601894, 55c5f72); chờ owner duyệt merge |
| — | 38 | Phase 38 của plan 261130 (đội + trọng tài) | — | — | V1 | merged + pushed (ef9ff45, 2026-12-05) |
| P1 | 02a | [Đơn vị, lịch sử CLB, đơn vị của entry](phase-02a-units-catalog-player-unit-history-and-entry-unit.md) 🗄 | M | — | 38 | **xong**, đã merge vào main (78045be, 2026-12-05) |
| P1 | 02d | [Truất quyền 0đ, bốc thăm tự động](phase-02d-tiebreak-disqualified-points-and-automatic-lot.md) 🗄 | S | `pointsDisqualifiedLoss` (null), `autoDrawLots` (false) | 38 | **xong**, đã merge vào main (78045be, 2026-12-05) |
| P1 | 02b | [Snake, bốc theo nhóm HS, tách đơn vị (bảng)](phase-02b-group-draw-snake-tier-lottery-and-unit-separation.md) 🗄 | M | `Draw.groupSeedingMode` (POT_ORDER), `separateByUnit` (false) | 02a | **đã merge** vào main (9be245e), review 9/10, UI check đóng (migration 36) |
| P1 | 02e | [Bốc thăm bên ABC/XYZ, roster 5](phase-02e-team-side-lot-and-roster-max.md) 🗄 | S | `teamSideByLot` (false), `teamRosterMax` (null) | 02a | **đã merge** vào main (9be245e), review 9/10, UI check đóng (migration 36) |
| P1 | 02c | [Ghim HS, 2/4/8/16, tách đơn vị (KO), cân bye](phase-02c-seed-pinning-seed-count-presets-and-knockout-unit-separation.md) 🗄 | M | `Draw.pins` (null), `balanceByesByHalf` (false) | 02a, 02b | **merged** vào main 6c35f6b (2026-12-07) |
| P1 | 03a | [CCCD mã hóa + import hồ sơ VĐV](phase-03a-player-identity-cccd-and-player-only-import.md) 🗄 | M | chưa đặt khóa env thì chưa chạy | 02a | **xong** trên v3/03c `83d1013` (review 7 → 8.5, vòng sửa 2); gate trên v34/int chờ |
| P1 | 03b | [Hội viên năm + QR phí hội viên](phase-03b-annual-membership-and-membership-fee-qr.md) 🗄 | M | `payment.memoPrefix` (KMT), `membership.feeVnd` (0) | 03a (migration) | **xong** trên v3/03c `83d1013` (review 7.5 → 8, vòng sửa 2); gate trên v34/int chờ |
| P1 | 03c | [Chặn đăng ký khi chưa là hội viên](phase-03c-membership-entry-eligibility-gate.md) | S | `membership.requiredForEntry` (false) | 03b | **xong** trên v3/03c `83d1013` (review 7.5 → 8.5, vòng sửa 2); gate trên v34/int chờ |
| P1 | 04a | [Link livestream từng trận](phase-04a-match-livestream-link.md) 🗄 | S | `streamUrl` null = ẩn | 03b (migration) | **xong và đã review** (7.5 → 9), merge trên v34/int (db73348); chưa gate, chưa gộp main |
| P1 | 04c-1 | [Bấm từng điểm: API + dữ liệu](phase-04c-1-live-point-scoring-api-and-data.md) 🗄 | M+ | `Event.liveScoringMode` (GAME) | 04a (migration) | **xong và đã review** (7.5 → 8, vòng 2 sửa N1–N4), merge trên v34/int (ce97d7e); chưa gate, chưa gộp main |
| P1 | 04b | [Buổi Sáng/Chiều/Tối, thời lượng từng trận, giờ dự kiến](phase-04b-schedule-session-presets-match-duration-and-live-forecast.md) 🗄 | M | `schedule.liveForecast` (false) | 04c-1 | **xong và đã review** (7 → 9), merge trên v34/int (ce97d7e); chưa gate, chưa gộp main |
| P1 | 04c-2 | [Màn hình trọng tài + tỷ số live công khai](phase-04c-2-umpire-point-scoring-ui-and-public-live-score.md) | M | như 04c-1 | 04c-1, 04b | **xong và đã review** (7.5; vòng lại còn N1 mức cao, sửa ở `f819d63`, chưa review lại), merge trên v34/int (ce97d7e); chưa gate, chưa gộp main |
| P2 | V5 | 5a bốc thăm trực quan (sau 02c) · 5b redesign UI · 5c PWA | M–L | trang mới / chọn theme | V2, 01b | viết chi tiết trước khi làm |
| P3 | — | App riêng (đề xuất **Expo/React Native**, chờ duyệt) · admin EN · BXH CLB · ELO (`RankingList.method`) · trường `sport` | L | `RankingList.method` (PLACEMENT) | GĐ1 ổn định | outline |

🗄 = có migration. Phase 40 của plan 261130 chạy song song với V2, xong trước V4 và trước gate GĐ1.

## Thứ tự chạy
- **V0** xong, gate W8 xanh trên 2646eaa. **V1** xong trên v1/integration; gate V1 xanh trừ 2 test API login-limit (xem việc owner #1). Merge vào main chờ owner duyệt.
- **V1:** 01a và 01d chạy song song → 01c → 01b. Ba phase 01a, 01c, 01b sửa chung contract `/site` nên phải nối tiếp nhau.
- **V2:** nhóm A gồm 02a và 02d → nhóm B gồm 02b và 02e → nhóm C là 02c. Migration vẫn tạo từng cái một. Nhóm A đã merge vào main 2026-12-05 (78045be; [gate main](reports/tester-261206-main-postmerge-gate.md) xanh). Nhóm B (02b + 02e) gated trên v2/b-int 2026-12-06: [gate](reports/tester-261206-v2b-regression-gate.md), xanh sau khi sửa test (admin browser 329/329); đã merge vào main 9be245e cùng phase 40c của plan 261130 (owner giữ pot 1 cố định với POT_ORDER). Nhóm C (02c) gated trên v2/02c 97c48c8 ngày 2026-12-07 ([gate](reports/tester-261207-v2c-regression-gate.md) xanh; login-limit pair là việc owner #1); owner duyệt, đã merge vào main 6c35f6b. Sau đó: 40e của plan 261130.
- **V3 và V4** chạy được thành 2 luồng sau V2, nếu các file dùng chung được sửa lần lượt theo thứ tự trong báo cáo V3–V4. Có 2 nhóm file: (i) i18n, nhãn audit, registry settings; (ii) `match-progress.service.ts`, `reopen-apply.ts`.
- **V3 (03a → 03b → 03c)** xong trên nhánh tích hợp `v34/int` `7c12fec` = `main` `f8b13d7` + `w8/p40e` `4a903ba` (phase 40e) + `v3/03c` `83d1013` (kéo theo `v3/03a` `bb40795`, `v3/03b` `37e7c74`). Mỗi phase đã qua review và vòng sửa. Gate hợp nhất trên `v34/int` chưa chạy, nên chưa gộp `main`. Migration theo thứ tự: `20261207130000` (03a), `20261207130100` (03b); 03c không có migration. Runbook: [deployment-migration-runbooks](../../docs/deployment-migration-runbooks.md#migration-v3-2026-12-07). Quyết định của wave: [decisions.md](decisions.md#session-3--2026-12-07-wave-v3-lead-chosen-user---auto).
- **V4 (04a, 04c-1, 04b, 04c-2)** xong trên `v34/int` `ce97d7e`, nằm trên V3 (`7c12fec`). Thứ tự gộp: `v4/04a` vào `v34/int` (`db73348`); `v4/04c-1` vào `v4/04b` (`4fca6ea`); `v4/04b` vào `v4/04c-2` (`a4ff107`); nhóm C-1, B, C-2 vào `v34/int` (`ce97d7e`). Mỗi phase đã review; 04c-2 còn N1 mức cao đã sửa ở `f819d63`, chưa review lại. Migration theo thứ tự: `20261207130200` (04a, link trực tiếp), `20261207130300` (04c-1, nhật ký điểm và công tắc giải), `20261207130400` (04b, giờ kết thúc, thời lượng riêng, bàn trễ). Gate hợp nhất V4 chưa chạy, nên chưa gộp `main`. Runbook: [V4](../../docs/deployment-migration-runbooks.md#migration-v4-2026-12-07). Nhật ký: [journal V4](../../docs/journals/261207-1923-v4-live-scoring-forecast-and-stream-wave.md).
- **Gate** sau mỗi wave: lint, typecheck, build, toàn bộ test, admin browser, client Playwright. Wave có migration thì tập dượt rollback. Làm giống gate W7.

## Việc của người vận hành
- Prod đặt `site.name` = "VTTF" (vi/en).
- Chỉ tắt `publicAccounts.enabled` khi không còn đăng ký online nào đang chờ thanh toán.
- Trước khi dùng CCCD: tạo 2 khóa 32 byte (`PLAYER_IDENTITY_ENC_KEYS`, `PLAYER_IDENTITY_HMAC_KEY`) và cất 2 bản sao ngoài máy chủ. Mất khóa thì không đọc lại được CCCD. Hai biến này đã có trong `docker-compose.yml` (`api`, `worker`) và `.env.example` từ `48365d9` (nhánh `v34/int`); chỉ cần khai giá trị trong Dokploy. Hướng dẫn: [khóa CCCD](../../docs/deployment-env-reference.md#khóa-mã-hóa-cccd-v3-03a).
- Trước khi thu tiền: đổi `payment.memoPrefix` sang VTTF, đặt `membership.feeVnd`, quét thử QR bằng app ngân hàng.
- Trước khi bật `membership.requiredForEntry`: đánh dấu Miễn hoặc Đã thu cho đủ VĐV.
- Thử bấm từng điểm trên 2 bàn trước khi bật cho cả giải.
- Báo sếp: bảng vòng tròn 5 đội trong PDF in sai (cặp 2–4 lặp lại, thiếu cặp 2–3 và 4–5); code hiện tại đúng.

## Việc owner còn mở (cập nhật 2026-12-04)
1. Gate DB `auth.login.ipMaxAttempts`=500 làm đỏ 2 test API (`auth`, `login-hardening`). Chọn: xóa dòng (về 5) hoặc duyệt tăng timeout spec.
2. Full-flow desktop bước 2 (WD MAIN draw POST) đỏ 1/4 lần, 3 lần sau xanh. Theo dõi trên v1/integration.
3. Veto P37a 0/0 = 0 (`00f27b5`, `89888a9`)? Mặc định: giữ, đã ghi.
4. Dry run drift trên prod trước khi deploy W8 (gate DB có 0 nhóm, chưa đo được drift thật).
5. Bật CSP `enforce` ở prod? CI đang chạy enforce.
6. Duyệt merge `v1/integration` vào main; push khi nào (origin/main `af3e7ed`, chưa push).
7. Xóa hoặc giữ nhánh `w8/*`, `v1/*` và worktree `F:/wtt-wt/*` sau khi merge.
8. Phase 38 (plan 261130) chạy trước V2; phase 40 chạy cùng V2, xong trước V4.
9. V2-A (02d M1): lot ranks ảnh hưởng điểm xếp hạng `GROUP-n`. Đang giữ theo ITTF; owner xác nhận và ghi docs. Backfill đơn vị: chọn `--from-date` và duyệt CSV trước khi chạy thật.
10. Xong: owner duyệt 2026-12-07, `v2/02c` đã merge vào main 6c35f6b và push.
11. V3 (03a–03c) và 40e trên `v34/int` (`7c12fec`): chạy gate hợp nhất (lint, typecheck, toàn bộ test, admin và client browser; API e2e cho `player-identity*`, `player-import*`, `membership*`, `membership-entry-gate*`), rồi duyệt merge vào `main`. Hai phần chưa làm được trên máy này: lượt k6 và build Docker của 40e.
12. V4 (04a, 04c-1, 04b, 04c-2) trên `v34/int` (`ce97d7e`): chạy gate hợp nhất cùng lượt với V3 (lint, typecheck, toàn bộ test; API e2e `live-point*`, `match-stream`, `schedule-forecast`, `match-finish-and-duration` và e2e bàn trễ của 04b; admin browser `umpire-point-scoring`, `table-board`, `umpire-score-entry`, `phone-score-entry*`; client `match-live-point-score` và `schedule`). Chạy rollback tập dượt cho `20261207130200`–`130400` (SQL trong comment mỗi file). Trước khi gộp, `ui-consistency:verifying` ở 360×640, 390×844 và 1440 px cho màn trọng tài và khối tỷ số công khai. Không gộp khi chưa qua gate.

**Người điều phối:** hoàn tất plan. Việc kế: merge V1 sau duyệt → phase 38 → V2 (02a+02d → 02b+02e → 02c). Không bỏ dở V2–V5.
