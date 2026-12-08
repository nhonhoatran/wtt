---
title: VTTF — xếp ưu tiên theo góp ý sếp và luật ITTF/VN
status: in-progress (V0, V1, V2 đã gộp main; V3 + V4 + 40e gộp main e7870f5; nút kết thúc trận gộp main db43521; V5 + BXH CLB + đuôi việc (05a, 05c, 06a, 07) xong và review trên v5/int 8490cc3, chưa gộp main, gate chờ; 05b và phần còn lại của P3 chưa làm)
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
| P2 | 05a | [Màn hình bốc thăm trực quan](phase-05a-visual-lottery-draw-reveal.md) | M | `draw.revealScreen.enabled` (false) | 02b, 02c, 02e | **xong, review → ready** (v5/int `db40fe6`); gate chờ; không migration |
| P2 | 05c | [Site cài được như ứng dụng (PWA)](phase-05c-progressive-web-app.md) | M | `site.pwa.enabled` (false), `site.pwa.shortName` | 01b | **xong, review 8.5** (v5/int `8490cc3`); gate chờ; không migration |
| P2 | 07 | [Đuôi việc: khóa kết thúc, dọn hồ sơ chờ, sửa test](phase-07-tail-fixes-umpire-lock-live-lows-and-retention-purge.md) | M | `liveScoring.refuseTapsAfterFinish` (false), `dataRetention.pendingPurge.mode` (off) | — | **xong, review 8.5** (v5/int `967a75c`); gate chờ; không migration |
| P2 | 5b | Redesign giao diện (theme) | M–L | — | 01b | chưa viết chi tiết |
| P3 | 06a | [BXH CLB / đơn vị](phase-06a-club-unit-ranking-table.md) 🗄 | M | `RankingList.unitTableEnabled` (false) | 02a | **xong, review 8.5** (v5/int `ac3c407`, 2 migration); gate chờ |
| P3 | — | App riêng (đề xuất **Expo/React Native**, chờ duyệt) · admin EN · ELO (`RankingList.method`) · trường `sport` | L | `RankingList.method` (PLACEMENT) | GĐ1 ổn định | outline |

🗄 = có migration. Phase 40 của plan 261130 chạy song song với V2 và đã gộp.

## Thứ tự chạy
- **V0, V1, V2** đã gộp main (xem bảng). Migration theo thứ tự: 02a → 02d → 02b → 02e → 02c.
- **V3 + V4 + 40e** gộp main `e7870f5` (từ `v34/int`). Migration: `20261207130000` (03a), `130100` (03b), `130200` (04a), `130300` (04c-1), `130400` (04b). Runbook: [V3](../../docs/deployment-migration-runbooks.md#migration-v3-2026-12-07), [V4](../../docs/deployment-migration-runbooks.md#migration-v4-2026-12-07).
- **V5 + BXH CLB + đuôi việc** tích hợp trên `v5/int` `8490cc3` = main `db43521` + `v5/05a` (`db40fe6`) + `v7/07-tail` (`967a75c`) + `v6/06a` (`ac3c407`) + `v5/05c` (`8490cc3`). Chưa gộp main, chưa gate hợp nhất. Migration: `20261208130100` (06a), `20261208130101` (06a, rule đóng băng trên snapshot). Mốc `20261208130000` (05a) và `20261208130200` (07) dự trữ, không dùng. Runbook: [V5](../../docs/deployment-migration-runbooks.md#migration-v5-2026-12-08). Nhật ký: [journal](../../docs/journals/261208-1238-v5-wave-draw-reveal-pwa-club-ranking-tail-fixes.md).
- **Gate** sau mỗi wave: lint, typecheck, build, toàn bộ test, admin browser, client Playwright. Wave có migration thì tập dượt rollback.

## Việc của người vận hành
- Prod đặt `site.name` = "VTTF" (vi/en).
- Chỉ tắt `publicAccounts.enabled` khi không còn đăng ký online nào đang chờ thanh toán.
- Trước khi dùng CCCD: tạo `PLAYER_IDENTITY_ENC_KEYS` và `PLAYER_IDENTITY_HMAC_KEY` (32 byte), cất 2 bản sao ngoài máy chủ. Mất khóa thì không đọc lại được CCCD. Hướng dẫn: [khóa CCCD](../../docs/deployment-env-reference.md#khóa-mã-hóa-cccd-v3-03a).
- Trước khi thu tiền: đổi `payment.memoPrefix` sang VTTF, đặt `membership.feeVnd`, quét thử QR. Trước khi bật `membership.requiredForEntry`: đánh dấu Miễn hoặc Đã thu cho đủ VĐV.
- Thử bấm từng điểm trên 2 bàn trước khi bật cho cả giải.
- **PWA (05c):** triển khai API trước client; bật `site.pwa.enabled`, đặt `site.pwa.shortName` = `VTTF`; kiểm trên Android Chrome và iPhone Safari thật (chưa làm).
- **BXH CLB (06a):** chạy backfill đơn vị (02a) với `--from-date` đã chọn và CSV đã duyệt; bấm "Điền đơn vị" cho từng nội dung; rồi mới bật `unitTableEnabled`.
- **Dọn hồ sơ chờ (07.4):** giữ `dataRetention.pendingPurge.mode` = `off` tới khi owner chọn số ngày; chạy thử (dry-run) trước khi bật.
- **Màn hình bốc thăm (05a):** bật `draw.revealScreen.enabled` sau khi BĐH xem thử.
- Báo sếp: bảng vòng tròn 5 đội trong PDF in sai (cặp 2–4 lặp, thiếu cặp 2–3 và 4–5); code đúng.

## Việc owner còn mở (cập nhật 2026-12-08)
1. **Dọn hồ sơ chờ:** số ngày giữ (tạm 365) và mốc bắt đầu. Xác nhận rule: đăng ký có lệ phí (đã thu hoặc có biên lai) và hồ sơ có phí không bị đụng; hiện chỉ áp dụng cho đăng ký miễn phí.
2. **`liveScoring.refuseTapsAfterFinish`:** bật hay giữ tắt (mặc định tắt).
3. **Trang trọng tài 360×640:** trang cao 678 px, thừa 38 px so với màn hình (có sẵn trên main). Test đã so vị trí tuyệt đối để không đỏ. Chọn: giảm `min-height` của `.alertSlot` hoặc `.side` ở chiều cao 640 px, hoặc để nguyên.
4. **BXH CLB:** (a) đôi cùng đơn vị đang tính cả hai VĐV, mặc định N (giữ, chờ xác nhận); (b) L2: lọc theo loại đơn vị không lấy lịch sử đơn vị đúng loại khi đơn vị đăng ký khác loại; (c) L6: đơn vị đang ẩn vẫn vào bản nháp.
5. **Màn hình bốc thăm (V5a):** nền sân khấu tối, logo trên màn hình, phát lại công khai (V5a-2) để sau.
6. **Gate hợp nhất v5/int** (chưa chạy): lint, typecheck, toàn bộ test; admin browser `draw-reveal*`, `umpire-finish-lock`, `umpire-point-scoring`, `score-drawer-hardening` (360/390/1440), `ranking-unit-table`; client PWA spec và `rankings-unit-table`; tập dượt rollback `20261208130101` rồi `130100`.
7. Duyệt merge `v5/int` vào main; push khi nào.
8. Còn từ trước: 2 test login-limit (`auth`, `login-hardening`) trên DB gate; dry run drift trước deploy W8; bật CSP `enforce` ở prod; veto P37a 0/0 = 0 (đang giữ); xóa nhánh `w8/*`, `v*/*` và worktree `F:/wtt-wt/*` sau khi merge.

**Người điều phối:** V5 và BXH CLB đã code và review trên `v5/int`. Gate hợp nhất XANH ([báo cáo](reports/tester-261208-v5-integration-gate.md)). Việc kế: owner duyệt merge vào main và push. Không bỏ dở 05b và phần còn lại của P3.
