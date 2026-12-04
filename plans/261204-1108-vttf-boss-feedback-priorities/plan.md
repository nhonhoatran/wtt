---
title: VTTF — xếp ưu tiên theo góp ý sếp và luật ITTF/VN
status: in-progress (V0 xong 2646eaa; V1 đang tích hợp)
priority: P1
effort: "V0 ~1d · V1 ~2d · V2 ~11.5d (~8d tuần tự) · V3 ~7d (~5d) · V4 ~10d (~9d); V3 và V4 chạy được 2 luồng song song"
created: 2026-12-04
base: main 2646eaa (W1–W8 đã land trên main local, chưa push)
blockedBy: [261130-0948-match-day-hardening-and-feature-program]
blocks: []
---

# VTTF — ưu tiên theo góp ý sếp

**Mục tiêu:** giải Vô địch Quốc gia (GĐ1) chạy được trên hệ thống từ đầu năm 2027. Giai đoạn 2 (phong trào), ELO và đa môn để sau.
**Tài liệu:** [đối chiếu yêu cầu ↔ code](reports/gap-analysis-261204-boss-notes-vs-code.md) · [quyết định D1–D6 + Session 2](decisions.md) (**đọc trước khi làm bất kỳ phase nào**) · file từng phase đụng tới: [V0–V1](reports/planner-261204-v0-v1-files-touched.md), [V2](reports/planner-261204-v2-files-touched.md), [V3–V4](reports/planner-261204-v3-v4-files-touched.md).

## Nguyên tắc cốt lõi
1. **Không xóa code đang có**, trừ khi xác định không cần; khi xóa phải ghi lý do vào plan.
2. **Mọi thay đổi hành vi đều có công tắc**, mặc định = hành vi hiện tại. Có 2 ngoại lệ, đều do sếp chốt: D1 và D5. Công tắc toàn cục dùng `AppSetting` (sửa ở admin `/settings`, có audit); công tắc theo giải hoặc lần bốc thăm là cờ trên model.
3. Migration chỉ thêm, không xóa, có rollback SQL tập dượt trên DB test. **Tạo migration lần lượt từng cái một**, theo đúng thứ tự: 02a → 02d → 02b → 02e → 02c → 03a → 03b → 04a → 04c-1 → 04b.
4. Phase có giao diện: bước đầu chạy `ui-consistency:finding-patterns` để ra checklist, bước cuối chạy `ui-consistency:verifying`.
5. Phase nào cũng làm trên worktree riêng (`F:/wtt-wt/<phase>`), rẽ nhánh từ `main` đã land wave trước. Không push khi chưa hỏi.

## Phase
| Ưu tiên | # | Phase | Cỡ | Công tắc chính (mặc định) | Phụ thuộc | Trạng thái |
|---|---|---|---|---|---|---|
| P0 | 00 | [Land W8 + regression](phase-00-land-w8-branches-and-regression.md) | M | — | — | xong (2646eaa) |
| P0 | 01a | [Ẩn "Tóm tắt" / "Đường đến trận"](phase-01a-public-match-summary-and-path-switches.md) | S | `public.match.showSummary` (false), `showPath` (true) | 00 | đã làm + review trên v1/p01a (af69306, f1f7ac8), chờ gate tích hợp |
| P0 | 01b | [Tên, logo, favicon VTTF](phase-01b-vttf-brand-name-logo-and-favicon.md) | S+ | `site.logoStyle` (WORDMARK), `site.logoMediaId` (null) | 01c | đã làm + review trên v1/p01b (13668bb, 139d9e0), chờ gate tích hợp |
| P0 | 01c | [Công tắc tài khoản công khai](phase-01c-public-accounts-master-switch.md) | S+ | `publicAccounts.enabled` (true) | 01a | đã làm + review trên v1/p01c (b2e2b48, 63d82fb), chờ gate tích hợp |
| P0 | 01d | [Trần 20 đội/bảng](phase-01d-group-size-cap-20.md) | S | — (kiểm tra dữ liệu) | 00 | đã làm + review trên v1/p01d (f601894, 55c5f72), chờ gate tích hợp |
| — | 38 | Phase 38 của plan 261130 (đội + trọng tài) | — | — | V1 | pending (trước V2) |
| P1 | 02a | [Đơn vị, lịch sử CLB, đơn vị của entry](phase-02a-units-catalog-player-unit-history-and-entry-unit.md) 🗄 | M | — | 38 | pending |
| P1 | 02d | [Truất quyền 0đ, bốc thăm tự động](phase-02d-tiebreak-disqualified-points-and-automatic-lot.md) 🗄 | S | `pointsDisqualifiedLoss` (null), `autoDrawLots` (false) | 38 | pending |
| P1 | 02b | [Snake, bốc theo nhóm HS, tách đơn vị (bảng)](phase-02b-group-draw-snake-tier-lottery-and-unit-separation.md) 🗄 | M | `Draw.groupSeedingMode` (POT_ORDER), `separateByUnit` (false) | 02a | pending |
| P1 | 02e | [Bốc thăm bên ABC/XYZ, roster 5](phase-02e-team-side-lot-and-roster-max.md) 🗄 | S | `teamSideByLot` (false), `teamRosterMax` (null) | 02a | pending |
| P1 | 02c | [Ghim HS, 2/4/8/16, tách đơn vị (KO), cân bye](phase-02c-seed-pinning-seed-count-presets-and-knockout-unit-separation.md) 🗄 | M | `Draw.pins` (null), `balanceByesByHalf` (false) | 02a, 02b | pending |
| P1 | 03a | [CCCD mã hóa + import hồ sơ VĐV](phase-03a-player-identity-cccd-and-player-only-import.md) 🗄 | M | chưa đặt khóa env thì chưa chạy | 02a | pending |
| P1 | 03b | [Hội viên năm + QR phí hội viên](phase-03b-annual-membership-and-membership-fee-qr.md) 🗄 | M | `payment.memoPrefix` (KMT), `membership.feeVnd` (0) | 03a (migration) | pending |
| P1 | 03c | [Chặn đăng ký khi chưa là hội viên](phase-03c-membership-entry-eligibility-gate.md) | S | `membership.requiredForEntry` (false) | 03b | pending |
| P1 | 04a | [Link livestream từng trận](phase-04a-match-livestream-link.md) 🗄 | S | `streamUrl` null = ẩn | 03b (migration) | pending |
| P1 | 04c-1 | [Bấm từng điểm: API + dữ liệu](phase-04c-1-live-point-scoring-api-and-data.md) 🗄 | M+ | `Event.liveScoringMode` (GAME) | 04a (migration) | pending |
| P1 | 04b | [Buổi Sáng/Chiều/Tối, thời lượng từng trận, giờ dự kiến](phase-04b-schedule-session-presets-match-duration-and-live-forecast.md) 🗄 | M | `schedule.liveForecast` (false) | 04c-1 | pending |
| P1 | 04c-2 | [Màn hình trọng tài + tỷ số live công khai](phase-04c-2-umpire-point-scoring-ui-and-public-live-score.md) | M | như 04c-1 | 04c-1, 04b | pending |
| P2 | V5 | 5a bốc thăm trực quan (sau 02c) · 5b redesign UI · 5c PWA | M–L | trang mới / chọn theme | V2, 01b | viết chi tiết trước khi làm |
| P3 | — | App riêng (đề xuất **Expo/React Native**, chờ duyệt) · admin EN · BXH CLB · ELO (`RankingList.method`) · trường `sport` | L | `RankingList.method` (PLACEMENT) | GĐ1 ổn định | outline |

🗄 = có migration. Phase 40 của plan 261130 chạy song song với V2, xong trước V4 và trước gate GĐ1.

## Thứ tự chạy
- **V0** chạy một mình. Gate W8 xanh thì mới merge V1.
- **V1:** 01a và 01d chạy song song → 01c → 01b. Ba phase 01a, 01c, 01b sửa chung contract `/site` nên phải nối tiếp nhau.
- **V2:** nhóm A gồm 02a và 02d → nhóm B gồm 02b và 02e → nhóm C là 02c. Migration vẫn tạo từng cái một.
- **V3 và V4** chạy được thành 2 luồng sau V2, nếu các file dùng chung được sửa lần lượt theo thứ tự trong báo cáo V3–V4. Có 2 nhóm file: (i) i18n, nhãn audit, registry settings; (ii) `match-progress.service.ts`, `reopen-apply.ts`.
- **Gate** sau mỗi wave: lint, typecheck, build, toàn bộ test, admin browser, client Playwright. Wave có migration thì tập dượt rollback. Làm giống gate W7.

## Việc của người vận hành
- Prod đặt `site.name` = "VTTF" (vi/en).
- Chỉ tắt `publicAccounts.enabled` khi không còn đăng ký online nào đang chờ thanh toán.
- Trước khi dùng CCCD: tạo 2 khóa 32 byte (`PLAYER_IDENTITY_ENC_KEYS`, `PLAYER_IDENTITY_HMAC_KEY`) và cất 2 bản sao ngoài máy chủ. Mất khóa thì không đọc lại được CCCD.
- Trước khi thu tiền: đổi `payment.memoPrefix` sang VTTF, đặt `membership.feeVnd`, quét thử QR bằng app ngân hàng.
- Trước khi bật `membership.requiredForEntry`: đánh dấu Miễn hoặc Đã thu cho đủ VĐV.
- Thử bấm từng điểm trên 2 bàn trước khi bật cho cả giải.
- Báo sếp: bảng vòng tròn 5 đội trong PDF in sai (cặp 2–4 lặp lại, thiếu cặp 2–3 và 4–5); code hiện tại đúng.
