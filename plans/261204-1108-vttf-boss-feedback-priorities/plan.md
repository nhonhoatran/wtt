---
title: VTTF — xếp ưu tiên theo góp ý sếp và luật ITTF/VN
status: in-progress (V0–V5, 06a, 07, 08 đã gộp main b9aecec và push; wave 9 (09a admin EN, 09b ELO, 09c sport) xong trên v9/int, gate XANH, chờ duyệt merge; 05b chờ owner chọn theme; app Expo chờ duyệt)
priority: P1
effort: "V0 ~1d · V1 ~2d · V2 ~11.5d · V3 ~7d · V4 ~10d · V5 (05a, 05c, 07) + 06a ~8d"
created: 2026-12-04
base: main db43521 (2026-12-08)
blockedBy: [261130-0948-match-day-hardening-and-feature-program]
blocks: []
---

# VTTF — ưu tiên theo góp ý sếp

**Mục tiêu:** giải Vô địch Quốc gia (GĐ1) chạy được trên hệ thống từ đầu năm 2027. Giai đoạn 2 (phong trào), ELO và đa môn để sau.
**Tài liệu:** [đối chiếu yêu cầu ↔ code](reports/gap-analysis-261204-boss-notes-vs-code.md) · [quyết định D1–D6](decisions.md) (đọc trước khi làm phase nào) · file từng phase: [V0–V1](reports/planner-261204-v0-v1-files-touched.md), [V2](reports/planner-261204-v2-files-touched.md), [V3–V4](reports/planner-261204-v3-v4-files-touched.md).

## Nguyên tắc cốt lõi
1. **Không xóa code đang có**, trừ khi xác định không cần; khi xóa phải ghi lý do vào plan.
2. **Mọi thay đổi hành vi đều có công tắc**, mặc định = hành vi hiện tại. Công tắc toàn cục là `AppSetting` (sửa ở `/settings`, có audit); công tắc theo giải hoặc bảng là cờ trên model.
3. Migration chỉ thêm, không xóa, có rollback SQL tập dượt trên DB test, tạo lần lượt từng cái.
4. Phase có giao diện: bước đầu ra checklist (`ui-consistency:finding-patterns`), bước cuối kiểm (`ui-consistency:verifying`).
5. Mỗi phase làm trên worktree riêng (`F:/wtt-wt/<phase>`). Không push khi chưa hỏi.

## Phase
| Ưu tiên | # | Phase | Cỡ | Công tắc chính (mặc định) | Phụ thuộc | Trạng thái |
|---|---|---|---|---|---|---|
| P0 | 00 | [Land W8 + regression](phase-00-land-w8-branches-and-regression.md) | M | — | — | **xong** (main 2646eaa) |
| P0 | 01a | [Ẩn "Tóm tắt" / "Đường đến trận"](phase-01a-public-match-summary-and-path-switches.md) | S | `public.match.showSummary` (false), `showPath` (true) | 00 | **merged main** (f0f9f39, V1) |
| P0 | 01b | [Tên, logo, favicon VTTF](phase-01b-vttf-brand-name-logo-and-favicon.md) | S+ | `site.logoStyle` (WORDMARK), `site.logoMediaId` (null) | 01c | **merged main** (f0f9f39, V1) |
| P0 | 01c | [Công tắc tài khoản công khai](phase-01c-public-accounts-master-switch.md) | S+ | `publicAccounts.enabled` (true) | 01a | **merged main** (f0f9f39, V1) |
| P0 | 01d | [Trần 20 đội/bảng](phase-01d-group-size-cap-20.md) | S | — (kiểm tra dữ liệu) | 00 | **merged main** (f0f9f39, V1) |
| — | 38 | Phase 38 của plan 261130 (đội + trọng tài) | — | — | V1 | merged + pushed (ef9ff45) |
| P1 | 02a | [Đơn vị, lịch sử CLB, đơn vị của entry](phase-02a-units-catalog-player-unit-history-and-entry-unit.md) 🗄 | M | — | 38 | **merged main** (78045be) |
| P1 | 02d | [Truất quyền 0đ, bốc thăm tự động](phase-02d-tiebreak-disqualified-points-and-automatic-lot.md) 🗄 | S | `pointsDisqualifiedLoss` (null), `autoDrawLots` (false) | 38 | **merged main** (78045be) |
| P1 | 02b | [Snake, bốc theo nhóm HS, tách đơn vị (bảng)](phase-02b-group-draw-snake-tier-lottery-and-unit-separation.md) 🗄 | M | `Draw.groupSeedingMode` (POT_ORDER), `separateByUnit` (false) | 02a | **merged main** (9be245e) |
| P1 | 02e | [Bốc thăm bên ABC/XYZ, roster 5](phase-02e-team-side-lot-and-roster-max.md) 🗄 | S | `teamSideByLot` (false), `teamRosterMax` (null) | 02a | **merged main** (9be245e) |
| P1 | 02c | [Ghim HS, 2/4/8/16, tách đơn vị (KO), cân bye](phase-02c-seed-pinning-seed-count-presets-and-knockout-unit-separation.md) 🗄 | M | `Draw.pins` (null), `balanceByesByHalf` (false) | 02a, 02b | **merged main** (6c35f6b) |
| P1 | 03a | [CCCD mã hóa + import hồ sơ VĐV](phase-03a-player-identity-cccd-and-player-only-import.md) 🗄 | M | chưa đặt khóa env thì chưa chạy | 02a | **merged main** (e7870f5) |
| P1 | 03b | [Hội viên năm + QR phí hội viên](phase-03b-annual-membership-and-membership-fee-qr.md) 🗄 | M | `payment.memoPrefix` (KMT), `membership.feeVnd` (0) | 03a | **merged main** (e7870f5) |
| P1 | 03c | [Chặn đăng ký khi chưa là hội viên](phase-03c-membership-entry-eligibility-gate.md) | S | `membership.requiredForEntry` (false) | 03b | **merged main** (e7870f5) |
| P1 | 04a | [Link livestream từng trận](phase-04a-match-livestream-link.md) 🗄 | S | `streamUrl` null = ẩn | 03b | **merged main** (e7870f5) |
| P1 | 04c-1 | [Bấm từng điểm: API + dữ liệu](phase-04c-1-live-point-scoring-api-and-data.md) 🗄 | M+ | `Event.liveScoringMode` (GAME) | 04a | **merged main** (e7870f5) |
| P1 | 04b | [Buổi Sáng/Chiều/Tối, thời lượng, giờ dự kiến](phase-04b-schedule-session-presets-match-duration-and-live-forecast.md) 🗄 | M | `schedule.liveForecast` (false) | 04c-1 | **merged main** (e7870f5) |
| P1 | 04c-2 | [Màn hình trọng tài + tỷ số live công khai](phase-04c-2-umpire-point-scoring-ui-and-public-live-score.md) | M | như 04c-1 | 04c-1, 04b | **merged main** (e7870f5) |
| — | UF | Nút "Kết thúc trận" trên điện thoại trọng tài | S | — | 04c-2 | **merged main** (db43521) |
| P2 | 05a | [Màn hình bốc thăm trực quan](phase-05a-visual-lottery-draw-reveal.md) | M | `draw.revealScreen.enabled` (false) | 02b, 02c, 02e | **merged main** (1ae447c); không migration |
| P2 | 05c | [Site cài được như ứng dụng (PWA)](phase-05c-progressive-web-app.md) | M | `site.pwa.enabled` (false), `site.pwa.shortName` | 01b | **merged main** (1ae447c); không migration |
| P2 | 07 | [Đuôi việc: khóa kết thúc, dọn hồ sơ chờ, sửa test](phase-07-tail-fixes-umpire-lock-live-lows-and-retention-purge.md) | M | `liveScoring.refuseTapsAfterFinish` (false), `dataRetention.pendingPurge.mode` (off) | — | **merged main** (1ae447c) |
| P2 | 5b | [Redesign giao diện (theme)](phase-05b-public-site-theme-redesign.md) | M | `site.theme` (CLASSIC) | 01b | **đề xuất 3 phương án** ([xem trước](visuals/05b-theme-options.html)); chờ owner chọn A/B/C |
| P2 | 08 | [Quyết định owner: khóa điểm bật sẵn, giữ điểm chưa gửi, 360×640, luật BXH CLB, nền tối + logo](phase-08-owner-decisions-umpire-lock-on-club-rules-reveal-stage.md) 🗄 | M | `liveScoring.refuseTapsAfterFinish` (**true**), `draw.revealScreen.theme` (light), `showLogo` (true), 3 tùy chọn BXH CLB (mặc định = cũ) | 06a, 05a, 07 | **xong, gate xanh** trên v8/int; chờ duyệt merge (migration `20261208140000`) |
| P3 | 06a | [BXH CLB / đơn vị](phase-06a-club-unit-ranking-table.md) 🗄 | M | `RankingList.unitTableEnabled` (false) | 02a | **merged main** (1ae447c, 2 migration) |
| P3 | 09a | [Admin tiếng Anh (MVP)](phase-09a-admin-english-locale.md) | M | `admin.englishEnabled` (false) | — | **xong, gate xanh trên v9/int.** Review 8/10, đã sửa H1/M1–M3/L2–L4/L6; lead kiểm lại phần sửa + admin browser 67/67 → READY |
| P3 | 09b | [ELO (`RankingList.method`)](phase-09b-elo-ranking-method.md) 🗄 | M | `RankingList.method` (PLACEMENT) | 06a, 08 | **xong, gate xanh trên v9/int.** Review 7.5 → 9.2, READY; N1–N4 đã sửa (`81bfee9a`) (migration `20261209130000`) |
| P3 | 09c | [Trường `sport` + từ ngữ theo môn](phase-09c-sport-field-and-terminology.md) 🗄 | S+ | `Event.sport` (TABLE_TENNIS) | — | **xong, trên v9/int; gate xanh.** Review 9/10 (migration `20261209130100`) |
| P3 | — | App riêng (đề xuất **Expo/React Native**, chờ duyệt) | L | — | GĐ1 ổn định | outline |

🗄 = có migration. Phase 40 của plan 261130 chạy song song với V2 và đã gộp.

## Thứ tự chạy
- **V0, V1, V2** đã gộp main (xem bảng). Migration theo thứ tự: 02a → 02d → 02b → 02e → 02c.
- **V3 + V4 + 40e** gộp main `e7870f5` (từ `v34/int`). Migration: `20261207130000` (03a), `130100` (03b), `130200` (04a), `130300` (04c-1), `130400` (04b). Runbook: [V3](../../docs/deployment-migration-runbooks.md#migration-v3-2026-12-07), [V4](../../docs/deployment-migration-runbooks.md#migration-v4-2026-12-07).
- **V5 + BXH CLB + đuôi việc** gộp main `1ae447c` (từ `v5/int`, [gate](reports/tester-261208-v5-integration-gate.md)). Migration: `20261208130100`, `130101`. **Phase 08** trên `v8/int` ([gate](reports/tester-261208-v8-integration-gate.md)); migration `20261208140000`.
- **Wave 9 (09a, 09b, 09c)** trên `v9/int` = `main` `1fb0ede` + 09c + 09b + 09a, chưa gộp main. Migration theo thứ tự: `20261209130000` (09b, ELO), rồi `130100` (09c, môn thi đấu). Runbook: [V9](../../docs/deployment-migration-runbooks.md#migration-v9-2026-12-09). Lùi: bước 0 (tắt bảng ELO đã công bố), lùi code, SQL `130100`, rồi SQL `130000`.
- **Gate** sau mỗi wave: lint, typecheck, build, toàn bộ test, admin browser, client Playwright. Wave có migration thì tập dượt rollback.

## Việc của người vận hành
- Prod đặt `site.name` = "VTTF" (vi/en).
- Chỉ tắt `publicAccounts.enabled` khi không còn đăng ký online nào đang chờ thanh toán.
- Trước khi dùng CCCD: tạo `PLAYER_IDENTITY_ENC_KEYS` và `PLAYER_IDENTITY_HMAC_KEY` (32 byte), cất 2 bản sao ngoài máy chủ. Mất khóa thì không đọc lại được CCCD. Hướng dẫn: [khóa CCCD](../../docs/deployment-env-reference.md#khóa-mã-hóa-cccd-v3-03a).
- Trước khi thu tiền: đổi `payment.memoPrefix` sang VTTF, đặt `membership.feeVnd`, quét thử QR. Trước khi bật `membership.requiredForEntry`: đánh dấu Miễn hoặc Đã thu cho đủ VĐV.
- Thử bấm từng điểm trên 2 bàn trước khi bật cho cả giải.
- **PWA (05c):** triển khai API trước client; bật `site.pwa.enabled`, đặt `site.pwa.shortName` = `VTTF`; kiểm trên Android Chrome và iPhone Safari thật (chưa làm).
- **BXH CLB (06a):** chạy backfill đơn vị (02a) với `--from-date` đã chọn và CSV đã duyệt; bấm "Điền đơn vị" cho từng nội dung; rồi mới bật `unitTableEnabled`.
- **Dọn hồ sơ chờ (07.4):** chọn số ngày trong Cài đặt → Tài khoản công khai ("Số ngày giữ hồ sơ chờ", 30–3650); chạy thử (dry-run) rồi mới bật.
- **Khóa điểm sau kết thúc (08):** mặc định bật. Nếu DB prod có dòng lưu `liveScoring.refuseTapsAfterFinish` = false thì xóa để nhận mặc định mới ([runbook](../../docs/matchday-runbook.md)).
- **Màn hình bốc thăm (05a):** bật `draw.revealScreen.enabled` sau khi BĐH xem thử.
- Báo sếp: bảng vòng tròn 5 đội trong PDF in sai (cặp 2–4 lặp, thiếu cặp 2–3 và 4–5); code đúng.

## Việc owner còn mở (cập nhật 2026-12-09)
Đã chốt 2026-12-08: số ngày dọn hồ sơ chỉnh trong Cài đặt; khóa điểm sau kết thúc **bật**; điện thoại **giữ** điểm chưa gửi khi trận đã báo kết thúc; nút đóng thông báo ≥48 px; trang trọng tài vừa 360×640; luật BXH CLB thành tùy chọn từng bảng; màn bốc thăm có nền tối + logo (phase 08).
1. **Dọn hồ sơ chờ:** đăng ký có lệ phí còn "chờ" sau giải giữ giới tính, ngày sinh mãi — cần quy tắc.
2. Màn bốc thăm: bản xem công khai cho khán giả (V5a-2) để sau.
3. ~~Duyệt merge `v8/int` vào main và push.~~ Đã gộp main `b9aecec` (xem bảng phase).
4. Còn từ trước: dry run drift trước deploy; bật CSP `enforce` ở prod; veto P37a 0/0 = 0 (đang giữ).
5. **05b theme:** chọn phương án A, B hoặc C ([xem trước](visuals/05b-theme-options.html)). Chặn phase 05b.
6. **09c, môn thứ hai:** owner muốn môn nào (pickleball, cầu lông…)? Nếu chọn ngay thì thêm khoảng 0,5 ngày và phase chạy sau làn admin EN ([09c D3](phase-09c-sport-field-and-terminology.md)).
7. **09c, từ tiếng Việt cho môn mới:** "game" hay "ván", "sân" hay "bàn". Owner duyệt trước khi thêm môn.
8. **09b, thử ELO trên dữ liệu thật:** BĐH tạo một bảng ELO ở bản nháp (không công bố), xem số, rồi mới quyết bật.
9. **09b, BTC xác nhận trước khi công bố kỳ ELO đầu tiên:** K = 32, điểm khởi đầu 1500; RETIRED tính khi có ít nhất một ván; DISQUALIFIED không tính. Đổi K hoặc điểm khởi đầu chỉ là sửa tham số của bảng.
10. **09a, tiếng Anh dành cho ai:** ai là người dùng admin cần bản EN? Câu trả lời quyết lượt dịch thứ hai (nhập tỷ số, trọng tài, bốc thăm…) và thứ tự màn.

**Người điều phối:** wave 9 (09a, 09b, 09c) xong trên `v9/int`, gate XANH ([báo cáo](reports/tester-261209-v9-integration-gate.md)); chờ owner duyệt merge vào main + push, và quyết mục 5–10. Sau đó: 05b (cần chọn theme), phần còn lại của P3.
