# Đối chiếu: ghi chú họp sếp + PDF luật ITTF/VN ↔ code hiện tại (main af3e7ed)

Nguồn: `sep-thuan.txt`, `Tổng hợp luật thi đấu và bốc thăm Bóng bàn VN và ITTF.pdf` (6 trang). Rà soát read-only ngày 2026-12-04.
Ký hiệu: ✅ có · 🟡 có một phần · ❌ chưa có. "Công tắc" = đã có chỗ bật/tắt hay chưa.

## A. Bốc thăm, bảng, nhánh (PDF mục IV–VI, ghi chú 3.2–3.3)
| # | Yêu cầu | TT | Bằng chứng | Thiếu | Công tắc |
|---|---|---|---|---|---|
| A1 | Bảng 3..20, bảng lệch (7×4+1×5, 7×4+2×3) | ✅ | `ce/group-allocation.ts:5`, `ce/bracket-size.ts:27` (splitEvenly) | Không chặn trần 20 (DTO không max); không cho tự đặt cỡ từng bảng; setting `draw.defaultGroupSize` chỉ tới 16 | groupSize/groupCount theo draw |
| A2 | Thứ tự trận vòng tròn theo bảng quay vòng | ✅ 3/4/6 đội khớp | `ce/round-robin-generator.ts:11-50` | Bên 1/bên 2 luôn số nhỏ trước (6–4 lưu thành 4–6). **PDF bảng 5 đội sai**: L2 "2–4" và L4 "4–2" trùng cặp, thiếu 2–3 và 4–5. Code đúng (L2 1–5,2–3; L4 1–3,2–4; L5 1–2,4–5) | Không |
| A3 | Snake seeding + bốc ngẫu nhiên trong nhóm HS + tách đơn vị | 🟡/❌ | `ce/group-allocation.ts:41-54` | Không snake (pot 2 random); HS 1..G vào bảng theo thứ tự cứng; **không tách đơn vị** (quyết định cũ, `docs/draws-and-groups.md:3,453`); `Player.club` text tự do, Entry không có snapshot đơn vị | Không |
| A4 | Chọn số HS 2/4/8/16, khóa HS vào vị trí, còn lại random | 🟡 | `draw-dtos.ts:10`, `ce/knockout-generator.ts:45` | seedCount số tự do; **không ghim HS vào ô trước khi bốc**, chỉ swap sau khi sinh nháp | seedCount theo draw |
| A5 | Vị trí HS nhánh KO, bye, tách nhất–nhì cùng bảng | ✅ gần đủ | `ce/seed-positions.ts:11-38`, `ce/bye-allocation.ts:25-46`, `ce/group-to-knockout-placement.ts:40-80` | Bye cho HS không cân 2 nhánh khi lẻ; **chưa tách đơn vị ở bước 6** | Không |
| A6 | Trận tranh hạng 3–4 | ✅ | `SubEvent.hasThirdPlaceMatch` | Khóa sau khi có nhánh | Có (sub-event) |
| A7 | Màn hình bốc thăm trực quan kiểu xổ số | ❌ | — (draw tạo 1 lệnh; có `randomSeed` cố định → replay được) | Toàn bộ | Không |
| A8 | Tie-break vòng bảng (2/1/0; đối đầu; nhóm bằng điểm) | ✅ gần đủ | `GroupScoringRule`, `ce/tiebreak-resolvers.ts`, admin chọn/sắp tiêu chí | **Truất quyền = 1đ** (gộp với bỏ dở), PDF nói 0đ; bốc thăm cuối không tự động (admin nhập tay) | Có (rule theo sub-event) |

## B. Nội dung, thể thức, lịch, tỷ số (ghi chú 3.2, 3.4, 3.5)
| # | Yêu cầu | TT | Bằng chứng | Thiếu | Công tắc |
|---|---|---|---|---|---|
| B1 | 7 nội dung | ✅ (8, thêm XT) | `seed-config-defaults.ts:14-21` | — | `Discipline.isActive` |
| B2 | BO1/3/5/7 theo giải & theo vòng | ✅ | `MatchFormat`, `pickMatchFormat` round>draw>sub-event | Không có mặc định cấp giải (Event) | isDefault/isActive |
| B3 | Đồng đội: roster 5, chọn 3, A-B-C/X-Y-Z, thứ tự cố định, 3 thể thức | 🟡 | `team-tie-formats.ts` (Swaythling/Corbillon/Olympic + 1), `tie-lineup-editor.tsx`, `tieMajority` | **Không bốc thăm bên A-B-C/X-Y-Z** (bên 1 luôn ABC); **Corbillon/Olympic roster max 4** → đội 5 người bị từ chối (`team-roster.service.ts:31`) | teamFormat theo sub-event |
| B4 | Lịch: ngày × Sáng/Chiều/Tối × bàn; 30'/trận; tự động + kéo thả; trôi dây chuyền | 🟡 | `schedule-tab.tsx`, `session-grid.tsx`, `auto-schedule.service.ts`, `session-timeline.ts` | Buổi tự do (chưa có mẫu Sáng/Chiều/Tối); thời lượng theo format, không theo trận; **trận kéo dài không đẩy lùi trận sau** (chỉ nhãn "Chậm ~N phút") | minRest, sessionMatchCap |
| B5 | Trọng tài bấm từng điểm (+), sửa, real-time | ❌ (mới ở mức ván) | Role `UMPIRE`, `game-score-phone-rows.tsx`, `game-quick-entry.ts` | Không có nút +1, không có mô hình điểm, không undo từng điểm; công khai = polling | Không |
| B6 | BĐH nhập tỷ số sau trận | ✅ | `POST /matches/:id/confirm`, amend, reopen | — | — |
| B7 | Gắn link livestream từng trận | ❌ | `Match` không có trường; `Video` chỉ gắn Event | Trường + ô nhập admin + hiển thị công khai | Không |
| B8 | Bỏ "Diễn biến trận đấu", giữ "Điểm từng ván" | 🟡 | `apps/client/.../matches/[matchNo]/page.tsx:101-106` | Code **không có** mục tên "Diễn biến" (timeline Figma chưa làm, `docs/public-site.md:171`). Gần nhất: `MatchSummary` "Tóm tắt" (dòng 105), `MatchPath` "Đường đến trận này" (dòng 106) | Không |
| B9 | Song ngữ VI/EN | 🟡 | Client vi/en đủ (`i18n/locales.ts`) | Admin chỉ tiếng Việt | Không |
| B10 | Trang công khai không login | ✅ | events, news, draws, groups, matches?state=live, rankings, board | — | `site.nav.items` |

## C. VĐV, thu phí, BXH, thương hiệu, nền tảng (ghi chú 1, 3.1, 3.6, 4)
| # | Yêu cầu | TT | Bằng chứng | Thiếu | Công tắc |
|---|---|---|---|---|---|
| C1 | Chỉ admin tạo VĐV, chưa cho tự đăng ký | 🟡 | Admin tạo: `admin-players.controller.ts:56`. Công khai: `public-auth-instance.ts:50 disableSignUp:false`, `/sign-up`, `/account`, claim, đăng ký online | **Không có công tắc chung** tắt sign-up/claim/đăng ký online | Chỉ theo giải (ngày mở/đóng đăng ký) |
| C2 | Chưa đóng phí hội viên → không được dự giải | ❌ | `entry-eligibility.ts:23-29` chỉ check số người/giới/tuổi | Mô hình hội viên + mã lỗi đủ điều kiện ở nhập tay, import, đăng ký online | Không |
| C3 | Thu phí qua QR Liên đoàn | 🟡 (chỉ lệ phí giải) | `vietqr-payload.ts`, memo `KMT`+6 (`registration-payment.ts:11`), xác nhận tay | Phí hội viên; tiền tố memo là hằng số | bank.bin = NONE → tắt |
| C4 | Import ~2000 VĐV (CCCD, ngày sinh, ảnh) | 🟡 | Import gắn với 1 giải (`imports.prisma:15`), tạo VĐV phụ | Import riêng hồ sơ VĐV; cột CCCD; ảnh hàng loạt. `birthDate` có trong schema nhưng cột import chỉ năm sinh | — |
| C5 | Mã định danh duy nhất | ✅ | `Player.code @unique`, prefix+digits là setting (mặc định `KMT`) | — | Có |
| C6 | CLB hiện tại + lịch sử chuyển nhượng | 🟡 | `Player.club String?` | Bảng Club/Đơn vị + lịch sử theo mốc | — |
| C7 | Profile công khai + lịch sử thi đấu | ✅ | `players/[slug]/page.tsx`, `player-results-table.tsx`, `player-current-ranks.tsx` | Biểu đồ lịch sử hạng | `isPublicProfile` (mặc định tắt) |
| C8 | BXH điểm thưởng theo thứ hạng; ELO sau | ✅ / ❌ | `packages/ranking-engine`, snapshot có previousRank/movement | ELO chưa có (sếp nói chưa cần); BXH CLB chưa có | Không |
| C9 | Đổi tên VTTF + logo | 🟡 dễ | Tên = setting `site.name`; màu/font 1 chỗ `packages/ui-tokens/src/tokens.ts` | Chưa có logo ảnh/favicon/manifest; title admin cứng "Quản trị giải đấu". "Kamito" chỉ còn ở khóa nội bộ (22 dòng, không hiển thị) | Tên: setting |
| C10 | Lõi đa môn | 🟡 | Tỷ số theo `MatchFormat` (không cứng 11); bốc thăm/bảng generic | Không có trường `sport`; nhãn "ván", "bàn" rải ~45 chỗ | — |
| C11 | App riêng iOS/Android | ❌ | Chỉ web responsive, chưa PWA | PWA → app riêng | — |

## Cơ chế công tắc sẵn có (dùng lại, không tạo cơ chế mới)
1. **AppSetting toàn cục**: `defineAppSetting({ schema: z.boolean(), editor:{kind:'boolean'} })` trong `packages/shared/src/*-settings.ts` → đăng ký ở `app-setting-registry.ts` → admin `/settings` sửa, có audit; worker đọc qua `apps/worker/src/read-setting.ts`. Ví dụ: `header.resultsStrip.enabled`.
2. **Cờ theo giải/nội dung** trên model Prisma: `Event.showTicket`, `SubEvent.hasThirdPlaceMatch`, `teamFormat`; catalog `isActive`.
3. Env chỉ cho cấu hình triển khai, không dùng làm công tắc nghiệp vụ.

## Câu hỏi chưa chốt
1. "Diễn biến trận đấu" sếp thấy là mục nào: "Tóm tắt", "Đường đến trận này", hay bản thiết kế (chưa code)?
2. Tách đơn vị theo gì: CLB của VĐV hay Đoàn đăng ký theo từng giải (Hà Nội, Quân Đội…)? Hai thứ có thể khác nhau.
3. Hội viên tính theo năm dương lịch hay theo hạn? Có áp cho đồng đội trong nội dung đôi/đồng đội?
4. CCCD: ai được xem, che số ra sao?
5. Bên 1/bên 2 trong vòng tròn có ý nghĩa (ABC/XYZ, giao bóng) không — có cần theo đúng thứ tự in trong bảng ITTF?
6. Trôi lịch: theo giờ bắt đầu/kết thúc thực tế, hay BĐH nhập độ trễ?
