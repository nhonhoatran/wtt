# Nhập, chốt, sửa và mở lại tỷ số (phase 07)

> Bổ sung 2026-12-03 (W7, P32b `de2fd32`): trận đồng đội nhập theo đội hình và trận con, tự chốt khi đủ đa số. Xem [Trận đồng đội (W7)](#trận-đồng-đội-w7). Drawer trận đồng đội của admin (P33b): [Drawer trận đồng đội](#drawer-trận-đồng-đội-admin-p33b).
> Cập nhật: 2026-12-01 (W3: P17 cảnh báo bận khi bắt đầu trận, `startedAt` trong danh sách; P22 nhập trên điện thoại, panel xung đột 409, `officialBy`/`officialAt`) · 2026-11-30 (nhóm D: lưu ván tự bắt đầu trận, bản nháp, làm mới danh sách; nhóm C: ghi sau commit, tổng ván LIVE) · Trạng thái: đã commit (`7691364`, `1a538fb`, `4d64837`, `315d31a`, `d32ad96`, `3e068d8`, `a356255`, `4fb7505`, `07f2500`, `3853154`, `8173f28`, `d0b8e8a`), chưa deploy staging. Lịch và session: [scheduling](./scheduling.md).
> Bổ sung 2026-12-06 (V2 nhóm B, phase 02e): trận đồng đội có thể bốc thăm bên A-B-C và đặt sức chứa đội. Xem [Bên A-B-C và sức chứa đội (V2, 02e)](#bên-a-b-c-và-sức-chứa-đội-v2-02e). Trạng thái: đã merge vào `main` (`9be245e`).
> Bổ sung 2026-12-07 (V4, plan 261204-1108, phase 04a, 04b, 04c-1, 04c-2): link trực tiếp của từng trận, kết thúc trận, chấm điểm từng quả trên điện thoại trọng tài. Đã gộp `main` (`e7870f5`, 2026-12-08). Xem [Link trực tiếp](#link-trực-tiếp-của-trận-v4-04a), [Kết thúc trận](#kết-thúc-trận-v4-04b), [Chấm điểm từng quả](#chấm-điểm-từng-quả-v4-04c-1-và-04c-2).
> Nguồn đối chiếu: `apps/api/src/modules/match-results/`, `apps/api/src/modules/matches/`, `packages/competition-engine/src/{match-score-validator,reopen-impact}.ts`, `packages/shared/src/match-limits.ts`, `packages/shared/src/permissions.ts`, `apps/admin/src/pages/results/`.
> Kiến trúc chung: [system-architecture](./architecture-competition-and-public.md#nhập-lịch-và-revalidate-phase-07). Nhánh và walkover: [draws-and-groups](./draws-and-groups.md). Tag cache: [cache-revalidation](./cache-revalidation.md).
> Hợp đồng API theo màn admin (tóm tắt): [phase-07-api-contract](../plans/261111-1512-kamito-table-tennis-tournament-platform/ui/phase-07-api-contract.md).

## Contents
- [Phạm vi](#phạm-vi)
- [Vòng đời trận](#vòng-đời-trận)
- [API](#api)
- [Kiểm tỷ số](#kiểm-tỷ-số)
- [Bắt đầu, hủy bắt đầu, lưu tạm](#bắt-đầu-hủy-bắt-đầu-lưu-tạm)
- [Cảnh báo bận khi bắt đầu trận](#cảnh-báo-bận-khi-bắt-đầu-trận)
- [Chốt kết quả](#chốt-kết-quả)
- [Sửa tỷ số đã chốt](#sửa-tỷ-số-đã-chốt)
- [Mở lại trận](#mở-lại-trận)
- [Trọng tài (W6)](#trọng-tài-w6)
- [Trận đồng đội (W7)](#trận-đồng-đội-w7)
- [Bên A-B-C và sức chứa đội (V2, 02e)](#bên-a-b-c-và-sức-chứa-đội-v2-02e)
- [Link trực tiếp của trận (V4, 04a)](#link-trực-tiếp-của-trận-v4-04a)
- [Kết thúc trận (V4, 04b)](#kết-thúc-trận-v4-04b)
- [Chấm điểm từng quả (V4, 04c-1 và 04c-2)](#chấm-điểm-từng-quả-v4-04c-1-và-04c-2)
- [Khóa và đồng thời](#khóa-và-đồng-thời)
- [Revalidate cache công khai](#revalidate-cache-công-khai)
- [Màn hình nhập tỷ số](#màn-hình-nhập-tỷ-số)
- [Nhập trên điện thoại và xung đột](#nhập-trên-điện-thoại-và-xung-đột)
- [Mã lỗi](#mã-lỗi)
- [Chưa làm và việc còn mở](#chưa-làm-và-việc-còn-mở)

## Phạm vi

Đã có:
- Bắt đầu (`start`), hủy bắt đầu (`un-start`), lưu tiến độ ván đang đấu (`save-progress`), chốt (`confirm`).
- Sửa tỷ số đã chốt mà không đổi người thắng (`amend-scores`).
- Mở lại trận đã chốt (`reopen-preview`, `reopen`), có xem trước ảnh hưởng và bước xác nhận mật khẩu (step-up). Cưỡng chế mở lại chỉ ADMIN.
- Bốn loại kết quả: `NORMAL`, `WALKOVER` (không đến), `RETIRED` (bỏ cuộc giữa trận), `DISQUALIFIED` (truất quyền).
- Đẩy người thắng vào trận kế (loại trực tiếp), tính lại bảng xếp hạng bảng (vòng bảng).

Không có migration riêng cho phần này. Dùng cột `Match` và bảng `Game`.

## Vòng đời trận

```
SCHEDULED ──start──────────────────────────> LIVE
SCHEDULED ──save-progress (≥1 ván)────────> LIVE   (tự bắt đầu: startedAt, audit match.start)
LIVE ──un-start──> SCHEDULED                  (xóa ván đã lưu)
LIVE ──save-progress──> LIVE                  (ghi lại ván, ván cuối có thể dở)
SCHEDULED | LIVE ──confirm──────────────────> OFFICIAL
OFFICIAL ──amend-scores──> OFFICIAL           (sửa tỷ số, giữ người thắng)
OFFICIAL ──reopen──> LIVE                     (xóa kết quả; trận kế và suất vòng loại liên quan được gỡ)
```

Trận không nhập được (409 `MATCH_STATE_INVALID` hoặc `MATCH_NOT_READY`):

| Trường hợp | Mã |
|---|---|
| Trận BYE | `MATCH_STATE_INVALID` |
| Trận đã hủy (`isVoided`, VĐV rút khỏi bảng) | `MATCH_STATE_INVALID` |
| `start` khi không ở `SCHEDULED`; `un-start` khi không ở `LIVE` | `MATCH_STATE_INVALID` |
| `save-progress` khi không ở `LIVE` và không phải `SCHEDULED` có ≥1 ván; `save-progress` `SCHEDULED` với danh sách ván rỗng | `MATCH_STATE_INVALID` |
| `confirm` khi đã `OFFICIAL` | `MATCH_STATE_INVALID` |
| `amend-scores` khi không ở `OFFICIAL` | `MATCH_STATE_INVALID` |
| `reopen` khi trận không `OFFICIAL`, là BYE, đã hủy, hoặc là walkover do hệ thống tự xử | `MATCH_STATE_INVALID` |
| Thiếu một bên | `MATCH_NOT_READY` |
| Walkover treo, chờ đối thủ ([draws-and-groups](./draws-and-groups.md#walkover-treo)) | `MATCH_NOT_READY` |

## API

Base `/api/v1/admin/matches`. Thành công `{data: <chi tiết trận>, warnings?}`. Lỗi `{error: {code, message, fields?, issues?, currentVersion?, preview?}}`. Mọi mutation cần `expectedVersion` (số nguyên không âm, lấy từ `version` của chi tiết trận).

| Method và đường dẫn | Quyền | Body | Ghi chú |
|---|---|---|---|
| `GET /events/:eventId/matches` | `matches.list` | — | Danh sách trận để nhập tỷ số. Chỉ nhánh đã công bố, không gồm BYE và trận bảng đã hủy. Lọc session và bàn: xem [scheduling](./scheduling.md#danh-sách-trận-của-giải) |
| `GET /matches/:id` | `matches.read` | — | Chi tiết: ván, `format` (thể thức đang áp dụng), `version`, `scheduleVersion` |
| `POST /matches/:id/start` | `matches.update` | `{expectedVersion}` | `SCHEDULED` → `LIVE` |
| `POST /matches/:id/un-start` | `matches.update` | `{expectedVersion}` | `LIVE` → `SCHEDULED`, xóa ván đã lưu |
| `POST /matches/:id/save-progress` | `matches.update` | `{expectedVersion, games: [{score1, score2}]}` | Ghi lại ván của trận `LIVE`. Ván cuối được dở |
| `POST /matches/:id/confirm` | `matches.confirm` | `{expectedVersion, resultType, winnerSide?, games[]}` | `SCHEDULED` hoặc `LIVE` → `OFFICIAL` |
| `POST /matches/:id/amend-scores` | `matches.amend` | `{expectedVersion, games, reason}` | Sửa tỷ số trận `OFFICIAL`, không đổi người thắng |
| `GET /matches/:id/reopen-preview` | `matches.reopen` | — | Xem trước ảnh hưởng. Chỉ đọc |
| `POST /matches/:id/reopen` | `matches.reopen` + step-up | `{expectedVersion, reason, force?, expectedBlockingIds?}` | Mở lại trận `OFFICIAL` |
| `PUT /matches/:id/lineup` | `matches.update` | `{expectedVersion, side, slots}` | Đội hình một bên của trận đồng đội (W7) |
| `PUT /matches/:id/rubbers/:number` | `matches.update` (chốt cần thêm `matches.confirm`) | `{expectedVersion, games, resultType, winnerSide?, confirm}` | Lưu hoặc chốt trận con thứ `number` (W7) |
| `POST /matches/:id/finish` | `matches.update` (trọng tài: trận của mình) | — | Đánh dấu bàn đã xong `LIVE` (V4). Không tăng `version` |
| `DELETE /matches/:id/finish` | `matches.update` | — | Hủy đánh dấu xong (V4) |
| `PUT /matches/:id/stream` | `matches.amend` | `{streamUrl: string \| null, streamLabel?: string \| null}` | Link trực tiếp của trận (V4). Không tăng `version` |
| `POST /matches/:id/points` | `matches.update` (trọng tài: trận được phân) | `{items: [1..50]}` | Ghi từng điểm của trận ở chế độ `POINT` (V4). Trả `AdminLiveState` |
| `GET /matches/:id/live` | `matches.read` (trọng tài: trận được phân) | — | Trạng thái điểm để điện thoại đồng bộ (V4) |

Đường dẫn đầy đủ có tiền tố `/api/v1`, ví dụ `/api/v1/admin/matches/:id/points`. Route `stream` nằm ở `matches/match-stream.controller.ts`, các route còn lại ở `match-results/` và `live-scoring/`.

Chi tiết body:
- `resultType`: `NORMAL`, `WALKOVER`, `RETIRED`, `DISQUALIFIED`. `winnerSide`: `1` hoặc `2` (1 = `side1`), bắt buộc với các loại không `NORMAL`.
- `games`: tối đa 15 ván, mỗi điểm là số nguyên 0 đến 999.
- `reason` (`amend-scores`, `reopen`): từ `MATCH_REASON_MIN_LENGTH` (3) đến `MATCH_REASON_MAX_LENGTH` (500) ký tự, cắt khoảng trắng hai đầu. Hằng số trong `@kamito/shared`. Sai → 422 `VALIDATION_FAILED` kèm `fields.reason`.
- `force: true` bắt buộc đi kèm `expectedBlockingIds` (danh sách id trận bị chặn đã xem trước, tối đa 200). Thiếu → 422 `VALIDATION_FAILED`.

Quyền theo `PERMISSION_MATRIX` (`packages/shared/src/permissions.ts`):

| Quyền | ADMIN | RESULTS_OPERATOR | UMPIRE | CHIEF_REFEREE |
|---|---|---|---|---|
| `matches.list`, `read`, `update`, `confirm` | có | có | có, chỉ trận được phân | có |
| `matches.amend` (sửa tỷ số) | có | có | không | có |
| `matches.reopen` (xem trước, mở lại) | có | không | không | có |
| Cưỡng chế mở lại (`force`) | có | không | không | không |

Trọng tài (`UMPIRE`) chỉ ghi được trận mình được phân, và không xử thắng hay truất quyền. Chi tiết: [auth-and-rbac](./auth-and-rbac.md#trọng-tài-và-tổng-trọng-tài-w6) và [Trọng tài (W6)](#trọng-tài-w6).

Route `reopen` có `@RequireStepUp()`: người dùng phải nhập lại mật khẩu trong `auth.stepUp.ttlMinutes` (mặc định 5 phút). Xem [auth-and-rbac](./auth-and-rbac.md#mật-khẩu-tạm-đổi-mật-khẩu-step-up).

Nguồn: `matches/admin-matches.controller.ts` (list, detail), `match-results/admin-match-results.controller.ts` (các route ghi).

## Kiểm tỷ số

Hàm thuần `validateMatchScore` (`packages/competition-engine/src/match-score-validator.ts`). Server gọi khi chốt và sửa, là nguồn chính. Admin dùng cùng logic để báo lỗi trước khi gửi.

Thể thức gồm `bestOf`, `pointsPerGame`, `winBy`. Thể thức đang áp dụng lấy theo `round.matchFormat ?? draw.matchFormat ?? subEvent.matchFormat`, qua một hàm duy nhất `pickMatchFormat` (`apps/api/src/modules/draws/round-format-view.ts`). Hàm này dùng chung cho chốt, thời lượng xếp lịch và BXH bảng. Ván kết thúc khi một bên đạt `pointsPerGame` và hơn đối thủ ít nhất `winBy`. Nếu tỷ số đã vượt điểm kết thúc (ví dụ 12–10 với `winBy` 2), phải hơn đúng `winBy`. Thắng trận khi đủ `ceil(bestOf / 2)` ván.

| Loại | Ván | Bên thắng |
|---|---|---|
| `NORMAL` | Mọi ván phải hoàn chỉnh. Không có ván sau khi đã đủ ván thắng | Lấy từ tỷ số. `winnerSide` gửi lên mà khác tỷ số → `WINNER_MISMATCH` |
| `WALKOVER` | Không được có ván (`WALKOVER_HAS_GAMES`) | Bắt buộc `winnerSide` |
| `RETIRED` | Ván cuối được dở (chưa đủ điểm). Không được vượt điểm kết thúc | Bắt buộc `winnerSide` |
| `DISQUALIFIED` | Như `RETIRED` | Bắt buộc `winnerSide` |

Với `RETIRED` và `DISQUALIFIED`, nếu các ván đã đủ để kết thúc trận thì phải chọn `NORMAL` (`MATCH_ALREADY_DECIDED`).

Trong BXH bảng, ván dở cuối của `RETIRED` và `DISQUALIFIED` không được tính là ván thắng, khớp với `validateMatchScore` (`packages/competition-engine/src/group-match-scoring.ts`, sửa 2026-11-14, commit `c449c75`). Test: `group-match-scoring.test.ts`.

Điểm của bên thua trận `DISQUALIFIED` trong BXH bảng lấy từ `pointsDisqualifiedLoss` của luật (V2 nhóm A). Để trống thì tính như trận dang dở. Chi tiết: [truất quyền và bốc thăm](./draws-and-groups.md#truất-quyền-bốc-thăm-tự-động-và-xếp-tay-v2-02d).

Lưu tiến độ (`save-progress`) dùng `validateProgressGames`: kiểm từng ván như trên, cho phép ván cuối chưa kết thúc, và không cho ván vượt quá số ván đã đủ để quyết định.

Mã trong `issues[].code` (422 `SCORE_INVALID`): `GAME_SCORE_INVALID`, `GAME_NOT_FINISHED`, `GAME_MARGIN`, `GAME_OVERRUN`, `GAME_AFTER_DECIDED`, `MATCH_NOT_DECIDED`, `WINNER_MISMATCH`, `WINNER_REQUIRED`, `MATCH_ALREADY_DECIDED`, `WALKOVER_HAS_GAMES`, `TOO_MANY_GAMES`.

## Bắt đầu, hủy bắt đầu, lưu tạm

- **`start`** (`match-result.service.ts`): khóa trận, kiểm `SCHEDULED` và đủ điều kiện (hai bên có mặt, không walkover treo), đặt `LIVE`, ghi `startedAt`, tăng `version`, ghi audit `match.start`.
- **`un-start`** (`match-progress.service.ts`): dùng để hoàn tác khi bấm nhầm. Xóa mọi ván đã lưu, đặt `SCHEDULED`, xóa `startedAt`, tăng `version`, ghi audit `match.unStart` với ván cũ trong `before`.
- **`save-progress`**: thay toàn bộ ván của trận bằng danh sách gửi lên, tăng `version`, ghi audit `match.saveProgress` (ván cũ và mới). Dùng để không mất tỷ số đang nhập khi tải lại trang. Trận `SCHEDULED` có ít nhất một ván được tự bắt đầu trong cùng transaction: đặt `LIVE`, ghi `startedAt`, ghi audit `match.start` (`via: saveProgress`), rồi `match.saveProgress`; chỉ tăng `version` một lần. Trận thiếu một bên hoặc walkover treo trả `MATCH_NOT_READY` và không lưu gì. Danh sách ván rỗng không bao giờ bắt đầu trận.

Với trọng tài, ba thao tác này (và `un-start`) kiểm trong khóa ghi rằng trận là của mình (`assertMayWrite`). Trận khác trả 403 `MATCH_NOT_ASSIGNED`.

Ba thao tác này không đổi kết quả và không đẩy người thắng. Chúng gửi tag cache của trận và `results-strip`, nên dải kết quả trên site làm mới cùng lúc (W3, P16; trước đó không gửi). Lưu tạm không ghi `games1` và `games2`; trên site, tổng ván của trận `LIVE` được tính từ ván đã lưu ([public-site](./public-site.md#tổng-số-ván-trên-site-nhóm-c)). Tag gửi đi: [cache-revalidation](./cache-revalidation.md#mutation-và-tag).

Cảnh báo khi trận bắt đầu (mục sau) không chặn thao tác và không đổi trạng thái.

## Cảnh báo bận khi bắt đầu trận

Khi trận chuyển sang `LIVE` (`start`, hoặc `save-progress` tự bắt đầu), API kiểm hai điều kiện trong cùng giải và trả thêm `warnings` (mã, không có chữ). Trận vẫn `200` và vẫn bắt đầu.

| Mã | Điều kiện | Nhãn trong admin |
|---|---|---|
| `PLAYER_BUSY` | Một VĐV của trận (cả hai người của cặp đôi) đang trong một trận `LIVE` khác của cùng giải | "Có VĐV đang đấu ở bàn khác" |
| `TABLE_BUSY` | Bàn của trận đang có một trận `LIVE` khác | "Bàn này đang có trận đang đấu" |

- Phạm vi là **cùng giải**. Trận giải khác không gây cảnh báo.
- Cảnh báo chỉ là gợi ý. Hai trận đồng thời có thể cùng không thấy cảnh báo nếu bắt đầu gần như cùng lúc.
- Danh sách trận trong admin trả `startedAt` (thời điểm bắt đầu, `null` nếu chưa đấu). Tab "Bàn" của hub giải dùng trường này để hiện "Đang đấu từ HH:mm" (xem [scheduling](./scheduling.md#tab-bàn-của-hub-giải)).
- Nguồn: `apps/api/src/modules/match-results/busy-match-warnings.ts`, gọi từ `match-result.service.ts` và `match-progress.service.ts`.

## Chốt kết quả

`POST /matches/:id/confirm`, trong một transaction:
1. Khóa trận và kiểm `expectedVersion` ([Khóa và đồng thời](#khóa-và-đồng-thời)).
2. Kiểm phạm vi trọng tài (`assertMayWrite`) và loại kết quả (`RESULT_TYPE_NOT_ALLOWED`), rồi trạng thái và điều kiện (`assertReady`). `RETIRED` của trọng tài cần trận `LIVE` và có điểm (`RETIRED_NEEDS_PLAY`). Sau đó `validateMatchScore` với thể thức đang áp dụng.
3. Xóa ván cũ, ghi ván mới. Cập nhật trận: `resultType`, `winnerSide`, `games1`, `games2`, `status = OFFICIAL`, `officialAt`, `officialById`, `version + 1`. `startedAt` giữ nguyên. Nếu chưa có thì gán thời điểm chốt. Với `NORMAL` và `RETIRED`, trọng tài hiệu lực được đóng băng vào `umpireUserId` (xem [Trọng tài (W6)](#trọng-tài-w6)). `WALKOVER` và `DISQUALIFIED` không ghi trường này.
4. Trận loại trực tiếp: đẩy người thắng vào trận kế (`advanceWinner`, `bracket-advance.ts`). Nếu trận kế đang treo, `settleDeferredWalkover` chạy và có thể lan tiếp. Ô trận kế đã có VĐV khác → 409 `ADVANCEMENT_CONFLICT`.
5. Trận vòng bảng: tính lại bảng xếp hạng (`GroupStandingsService.recompute`, tăng `Group.version`).
6. Ghi audit `match.confirm` (trước và sau).
7. Sau commit: đọc lại chi tiết trận và gửi tag cache.

## Sửa tỷ số đã chốt

`POST /matches/:id/amend-scores` (`match-amend.service.ts`), chỉ với trận `OFFICIAL`:
- Dùng để sửa lỗi nhập tỷ số ván, không để đổi người thắng. Kết quả mới phải có cùng `winnerSide` như trước. Khác → 400 `MATCH_WINNER_CHANGED`, hướng dẫn dùng "Mở lại".
- Tỷ số mới phải qua `validateMatchScore` với cùng `resultType`.
- Xóa ván cũ, ghi ván mới, cập nhật `games1`, `games2`, `version + 1`.
- Trận bảng: tính lại bảng xếp hạng. Nếu thứ hạng của bảng đã được xếp vào nhánh chính đổi thì trả 409 `AMEND_CHANGES_PLACED_RANKS`. Khi đó phải mở lại trận.
- Ghi `amendedAt` và `amendedById` (người sửa gần nhất). `officialAt` và `officialById` không đổi. Trên màn nhập tỷ số, dòng "Sửa lúc 15:10 bởi Hà" hiện bên cạnh dòng "Chốt lúc … bởi …" (xem [Màn hình nhập tỷ số](#màn-hình-nhập-tỷ-số)).
- Ghi audit `match.amend` kèm lý do.

## Mở lại trận

Mở lại là thao tác nặng nhất của phase 07. Nó xóa kết quả của trận và gỡ những chỗ mà người thắng đã được đưa tới. Cần `matches.reopen` (ADMIN và tổng trọng tài) cùng step-up. Chỉ ADMIN được cưỡng chế.

### Ảnh hưởng

Hàm thuần `computeReopenImpact` (`packages/competition-engine/src/reopen-impact.ts`) đi từ trận sắp mở lại, theo từng bước, và liệt kê mọi nơi người thắng đang nằm:

| Hiệu ứng (`effect`) | Nghĩa | Chặn mở lại thường |
|---|---|---|
| `CLEAR_SIDE` | Trận kế chưa đấu. Chỉ VĐV rời khỏi ô | Không |
| `REVERT_AUTO` | Trận kế là BYE hoặc walkover do hệ thống tự xử. VĐV rời ô, và người thắng mà họ đã đưa đi cũng rời theo | Không |
| `RESET_RESULT` | Trận kế đã đấu (`LIVE` hoặc `OFFICIAL`). Phải có quyết định của ADMIN | Có: chặn. Cưỡng chế thì xóa kết quả của trận đó |

Vị trí (`via`):
- `ADVANCE`: người thắng nằm ở trận kế.
- `LOSER` (W5): người thua bán kết nằm ở trận tranh hạng Ba (`LOSER_OF`).
- `SEAT`: người thắng nằm ở suất vòng loại, vị trí bảng hoặc suất tốt nhất (`BEST_PLACED`) đã được điền vào nhánh chính khác.

Với trận bảng, mở lại gỡ **mọi** suất của bảng đó khỏi nhánh chính. Đây là chủ ý: thứ hạng bảng đã đổi nên các suất cũ không còn đúng. Preview phải nêu rõ điều này.

### Quy trình

1. **Xem trước** (`GET reopen-preview`): chỉ đọc. Trả `{affected: Cell[], blocking: Cell[]}`. Mỗi ô: `matchId`, `matchNo`, `side`, `entryId`, `entryName`, `status`, `effect`, `via`.
2. **Mở lại** (`POST reopen`), với step-up:
   - Khóa mọi nhánh của nội dung rồi mới khóa trận (xem [Khóa và đồng thời](#khóa-và-đồng-thời)). Kiểm `expectedVersion`.
   - Tính lại ảnh hưởng dưới khóa. Nếu có ô bị chặn mà không có `force` → 409 `REOPEN_BLOCKED` kèm `preview` mới.
   - Nếu có `force`: danh sách trận bị chặn đã xem trước (`expectedBlockingIds`) phải khớp đúng danh sách hiện tại. Lệch → 409 `REOPEN_IMPACT_CHANGED` kèm `preview` mới. Người xem phải xác nhận lại.
   - `force` từ người không phải ADMIN → 403 `FORCE_REOPEN_ADMIN_ONLY` (`canForceReopen`). Tổng trọng tài có `matches.reopen` nên lớp này là chốt thật cho họ. `RESULTS_OPERATOR` và `UMPIRE` bị guard quyền chặn trước đó.
   - Áp dụng các ô (`reopen-apply.ts`): mọi ô bỏ VĐV khỏi ô và trả ô về nguồn đang chờ (trận nguồn `WINNER_OF`, người thua bán kết `LOSER_OF`, hoặc suất vòng loại, vị trí bảng và suất tốt nhất `BEST_PLACED`). Ô `REVERT_AUTO` của walkover tự động chuyển về `SCHEDULED`. Ô `RESET_RESULT` (chỉ khi `force`) xóa ván và kết quả, xóa cả `startedAt`, và đưa trận về `SCHEDULED`.
   - Trận được mở lại: `status = LIVE`, xóa `resultType`, `winnerSide`, `games1`, `games2`, `officialAt`, `officialById`, `amendedAt`, `amendedById`, và `umpireUserId` (trọng tài đóng băng bị bỏ, trận theo lại bàn), tăng `version`. Trận vẫn giữ `startedAt`.
   - Trận bảng: tính lại bảng xếp hạng.
   - Ghi audit: `match.reopen` (hoặc `match.forceReopen` khi có cưỡng chế) cho trận gốc, kèm `preview` và danh sách ô đã reset. Mỗi trận bị reset ghi thêm `match.resetByReopen`.
   - Sau commit: gửi tag cho trận gốc và các trận bị chạm tới.

Response: `{data: <chi tiết trận>, impact: <preview đã áp dụng>, warnings?}`.

### Ghi chú

- Không mở lại được trận walkover do hệ thống tự xử (không có `officialById`). Kết quả đó đi theo việc VĐV rút, xem [draws-and-groups](./draws-and-groups.md#walkover-treo).
- Sau mở lại, trận ở `LIVE` chứ không ở `SCHEDULED`. Người xếp phải chốt hoặc `un-start` nếu cần.
- Trận được mở lại giữ nguyên `startedAt` và ô lịch. Trận bị reset do cưỡng chế mất `startedAt` nhưng giữ ô lịch. Lịch chỉ đổi khi người xếp thao tác (xem [scheduling](./scheduling.md)).

## Trọng tài (W6)

Trọng tài (`UMPIRE`) và phạm vi ghi của họ: [auth-and-rbac](./auth-and-rbac.md#trọng-tài-và-tổng-trọng-tài-w6). Phần này mô tả trọng tài được lưu và tính ra thế nào.

| Lớp | Lưu ở | Ai đặt | Hiệu lực |
|---|---|---|---|
| Trọng tài của bàn trong buổi | `EventSessionTable.umpireUserId` | `PUT …/sessions/:sessionId/tables/:tableId/umpire` (`officials.update`) | Mọi trận chưa chốt của bàn đó trong buổi, kể cả trận xếp sau |
| Trọng tài riêng của trận | `Match.umpireUserId` | `PUT /admin/matches/:id/umpire` (`officials.update`) | Thắng trọng tài của bàn. `{userId: null}` trả trận về bàn |
| Trọng tài đóng băng | `Match.umpireUserId` | Tự động khi chốt `NORMAL` hoặc `RETIRED` | Giữ đến khi mở lại |

Thứ tự tính trọng tài hiệu lực (`effective-umpire.ts`):
1. Trọng tài riêng của trận, nếu có.
2. Nếu không và trận chưa `OFFICIAL`: trọng tài của bàn trong buổi.
3. Trận `OFFICIAL` không có trọng tài riêng: không có trọng tài. Không kế thừa bàn.

Quy tắc:
- Một người chỉ làm trọng tài một bàn trong một buổi. Trùng → 409 `UMPIRE_ALREADY_AT_TABLE`. Ràng buộc duy nhất `(sessionId, umpireUserId)` là chốt cuối cho hai thao tác đồng thời.
- Người không tồn tại, đã khóa hay `userId` sai định dạng → 422 `OFFICIAL_INACTIVE`.
- Trận đã chốt không đổi trọng tài riêng: 409 `MATCH_STATE_INVALID` ("Trận đã chốt kết quả, không đổi trọng tài"). Trận hủy hoặc BYE không có trọng tài để chỉ định: 422 `MATCH_STATE_INVALID`.
- Gán trọng tài không đổi `Match.version`, nên người đang nhập tỷ số không bị báo xung đột. Không gửi tag cache công khai, vì trọng tài không hiện ra site công khai.
- Chốt `NORMAL` hoặc `RETIRED` ghi `umpireUserId` = trọng tài hiệu lực lúc chốt (với trọng tài đang chốt là chính họ). Có thể là `null` nếu chưa phân ai. `WALKOVER` và `DISQUALIFIED` không ghi trường này, nên trọng tài riêng đã đặt (nếu có) vẫn còn trên trận.
- Mở lại luôn xóa `umpireUserId`. Trận theo lại bàn, và tổng trọng tài đặt lại trọng tài riêng nếu cần.
- `officialById` không liên quan đến trọng tài. Vẫn là người chốt. `null` nghĩa là walkover do hệ thống tự xử, nên không mở lại được.

Nguồn: `packages/db/prisma/migrations/20261203090000_add_match_officials/`, `apps/api/src/modules/officials/` (`umpire-assignment.service.ts`, `effective-umpire.ts`), `apps/api/src/modules/match-results/match-write-scope.ts`.

## Trận đồng đội (W7)

Một trận đồng đội là một `Match` có hai bên là đội. Kết quả nhập theo từng trận con (`TeamRubber`), không theo ván. `games1/games2` của trận là số trận con thắng. Mô hình dữ liệu và thể thức: [Migration W7](./architecture-data-and-media.md#migration-w7-2026-12-03). Đội và danh sách thành viên: [Nội dung đồng đội](./architecture-players-and-imports.md#nội-dung-đồng-đội-w7).

Nguồn: `apps/api/src/modules/match-results/` (`tie-lineup.service.ts`, `tie-rubber.service.ts`, `tie-guards.ts`, `match-official-apply.ts`), `apps/api/src/modules/matches/tie-view.ts`, `packages/shared/src/{team-tie-formats,team-tie-score,team-contract}.ts`.

Cả hai route dùng cùng guard với ghi trận: `matches.update`, phạm vi trọng tài W6 (trọng tài hiệu lực của trận đồng đội, kiểm trong khóa), `expectedVersion` của **trận đồng đội**. Mỗi lần ghi tăng `Match.version` đúng một lần. Response là chi tiết trận như mọi route ghi.

### Đội hình

`PUT /matches/:id/lineup` thay đội hình của một bên (ô bỏ trống bị xóa). Bàn nhập hoặc trọng tài của trận nhập trong drawer.
- Chỉ trận đồng đội (422 `NOT_A_TEAM_ENTRY`), chưa `OFFICIAL` (409 `TIE_DECIDED`), đủ hai bên (409 `MATCH_NOT_READY`).
- Ô phải thuộc thể thức của bên đó, VĐV phải là thành viên của đội, một VĐV chỉ một ô đơn, `D1` khác `D2` (422 `LINEUP_INVALID`, `fields["slots.<ô>"]`). Thành viên được đọc `FOR SHARE` dưới khóa trận, nên thao tác bỏ thành viên đồng thời phải chờ.
- Ô đã dùng trong một trận con đã bắt đầu (`LIVE` hoặc `OFFICIAL`) không đổi được: 409 `LINEUP_SLOT_LOCKED`. Lưu một phần được: cặp đôi tự do (`D1`, `D2`) nhập ngay trước trận con đôi.
- Mỗi lần lưu tạo các dòng `TeamRubber` còn thiếu (`SCHEDULED`). Đội hình rỗng của cả hai bên không tạo trận con.
- Audit `match.lineup.save` (ô trước và sau). Tag như `match.saveProgress`.

### Trận con

`PUT /matches/:id/rubbers/:number`, `number` từ 1 đến số trận con của thể thức (khác: 404 `RUBBER_NOT_FOUND`).
- Trận con chơi theo thứ tự: lưu hoặc chốt trận con `n` cần mọi trận con trước đó đã `OFFICIAL` (409 `RUBBER_OUT_OF_ORDER`). Cần đủ VĐV hai bên của trận con theo đội hình (409 `LINEUP_MISSING`).
- `confirm: false` (lưu tạm): kiểm như `save-progress`. Trận con thành `LIVE` (kể cả với danh sách ván rỗng), trận đồng đội `SCHEDULED` thành `LIVE`. Lần đầu trận con bắt đầu thì trả cảnh báo bận như `start` (bận tính theo cả danh sách đội). Trận con đã chốt không lưu tạm được (409 `MATCH_STATE_INVALID`). Audit `match.rubber.save`.
- `confirm: true`: cần thêm `matches.confirm` (403 `FORBIDDEN`). `validateMatchScore` với thể thức trận của nội dung. `resultType` của trận con: `NORMAL`, `RETIRED`, `WALKOVER` (không có `DISQUALIFIED`). Trọng tài không chốt `WALKOVER` (403 `RESULT_TYPE_NOT_ALLOWED`), và chốt `RETIRED` cần trận con đang `LIVE` có điểm. Audit `match.rubber.confirm` kèm tỷ số trận đồng đội.
- Chốt lại một trận con đã `OFFICIAL` (sau khi mở lại trận đồng đội) cần `matches.amend` (403 `FORBIDDEN`).

### Quyết định trận đồng đội

- Khi một đội đủ đa số (`tieMajority` = số trận con / 2 + 1), trận đồng đội tự thành `OFFICIAL` qua `applyOfficialResult`, cùng đường với `confirm` thường: `resultType = NORMAL`, đóng băng trọng tài, đẩy người thắng và người thua như chốt thường, tính lại BXH bảng, đưa nội dung vào hàng xếp hạng (worker bỏ qua nội dung đồng đội: không có điểm xếp hạng). Audit `match.confirm` với `via: "rubbers"`. Tag như `match.confirm`.
- Trận con `LIVE` còn lại lúc quyết định được trả về `SCHEDULED` (ghi trong `resetRubbers` của audit). Trận con chưa đấu hiện `NOT_PLAYED` ("Không thi đấu").
- Sau khi đã quyết định, mọi ghi trận con chưa `OFFICIAL` và mọi lưu đội hình trả 409 `TIE_DECIDED` ("Mở lại trận để sửa").
- Chưa quyết định: `games1/games2` của trận cập nhật theo số trận con đã thắng sau mỗi lần chốt.

### Thao tác trận thường trên trận đồng đội

| Thao tác | Kết quả |
|---|---|
| `start`, `un-start`, `save-progress`, `amend-scores` | 409 `TIE_USE_RUBBERS` |
| `confirm` `NORMAL` hoặc `RETIRED` | 409 `TIE_USE_RUBBERS` |
| `confirm` `WALKOVER` hoặc `DISQUALIFIED` (xử thắng cả đội) | Chỉ khi chưa có trận con nào rời `SCHEDULED`, và không có ván (422 `VALIDATION_FAILED`, `fields.games`). Đội hình đã nhập vẫn giữ nhưng không công khai |
| `reopen`, `reopen-preview` | Như trận thường, xem dưới |

### Mở lại

- Trận đồng đội được mở lại về `LIVE` và **giữ nguyên trận con**. Sửa sai bằng cách chốt lại đúng trận con sai (cần `matches.amend`). Nếu đa số vẫn còn sau khi mở lại, cách đóng lại duy nhất là chốt lại một trận con đã `OFFICIAL`. Lần chốt quyết định kế tiếp áp kết quả và đẩy người thắng lại.
- Trận phía sau mất một bên (`CLEAR_SIDE`): đội hình chưa đấu của bên đó bị xóa. Trận phía sau bị reset khi cưỡng chế (`RESET_RESULT`): xóa mọi đội hình và trận con, và lưu chúng trong `before.rubbers` và `before.lineups` của audit `match.resetByReopen`.
- Rút, thay entry và bỏ thành viên cũng xóa đội hình chưa đấu liên quan và tăng `version` trận (xem [thứ tự khóa W7](./architecture-data-and-media.md#thứ-tự-khóa-w7)).

### Drawer trận đồng đội (admin, P33b)

Nguồn: `apps/admin/src/pages/results/` — `match-score-drawer.tsx` mở `TieDrawerBody` khi trận có `tie`; còn lại là drawer trận thường. Các file của tie: `tie-drawer-body.tsx`, `tie-lineup-editor.tsx`, `tie-rubbers-table.tsx`, `tie-rubber-score-panel.tsx`, `use-tie-actions.ts`, `tie-rubber-labels.ts`.

| Khối (từ trên xuống) | Nội dung |
|---|---|
| Tỷ số đội | Hai đội, số trận con thắng; caption "Tính theo số trận thắng" |
| Thứ tự thi đấu | Hai cột, mỗi đội một ô "Chọn VĐV" cho từng vị trí và nút "Lưu thứ tự thi đấu" |
| Bảng trận con | Một dòng mỗi trận con: số, thứ tự (`A – X`, `Đôi`), VĐV hai bên, trạng thái, tỷ số, nút "Nhập" hoặc "Xem" |
| Panel trận con | Chỉ một trận mở cùng lúc: lưới ván, ô người thắng, nút "Lưu" và "Chốt trận {số}" |
| Thao tác cả đội | "Cả đội không đấu đủ…" và "Mở lại" |

Trạng thái trận con: "Chưa đấu", "Đang đấu", "Đã chốt", và "Không thi đấu" khi trận con còn lại sau khi đội đã quyết định.

**Quyền và điều kiện**
- Nhập được khi có `matches.update`, trận chưa `OFFICIAL`, trận không ngoài phạm vi người đang đăng nhập (`ForeignMatchAlert`), và hai bên đã đủ. Đội hình sửa bằng `matches.update`; ghi ván cần `matches.confirm`.
- Trận con `OFFICIAL` chỉ nhập lại khi trận đồng đội chưa quyết định và có `matches.amend` (sau mở lại).
- Người không đủ quyền chỉ xem: trận con hiện tỷ số và "Người thắng: …" dạng chữ, không có nút.
- "Mở lại" hiện khi trận `OFFICIAL` và có `matches.reopen`. Sau khi mở lại, drawer tải lại và báo "Chốt lại một trận con để đóng trận đồng đội" (khi đã đủ đa số và người dùng có `matches.amend`).

**Thứ tự thi đấu**
- Mỗi vị trí đơn chọn một VĐV trong danh sách đội. Một VĐV không được chọn cho hai vị trí đơn hoặc hai nửa của đôi (`D1`, `D2`, hiện là "Đôi 1", "Đôi 2"); VĐV đã chọn ở vị trí khác bị ẩn khỏi danh sách.
- Vị trí đã khóa (`lockedSlots`) hiện tên và không sửa được.
- "Lưu thứ tự thi đấu" chỉ bật khi có thay đổi; ghi xong báo "Đã lưu thứ tự thi đấu". Ghi gửi `{side, slots, expectedVersion}`.
- Chưa đủ VĐV đơn của hai bên: "Nhập thứ tự thi đấu của hai đội trước khi nhập tỷ số". Thứ tự chưa lưu chặn trận con chưa đấu: "Lưu thứ tự thi đấu trước khi nhập trận con mới".
- Trận con kế tiếp là đôi chưa có cặp: "Chọn cặp đôi (Đôi 1, Đôi 2) của hai đội trước trận {số}". Trận đó không mở panel nhập.

**Nhập trận con**
- Trận con chơi theo thứ tự: chỉ trận kế tiếp (`nextRubber`) hoặc trận đang `LIVE` mở được để nhập.
- "Lưu" ghi tạm (`confirm: false`), báo "Đã lưu tạm"; tắt khi không có thay đổi hoặc còn ván thiếu điểm một bên.
- "Chốt trận {số}" mở hộp "Xác nhận kết quả?" (nút "Xác nhận"), rồi báo "Đã chốt trận {số}".
- Mở trận khác khi còn tỷ số chưa lưu: hộp "Bỏ tỷ số đang nhập?" với nút "Bỏ và chuyển trận". Chỉ bản nháp tỷ số bị bỏ; thứ tự chưa lưu vẫn nằm trong ô chọn.
- Chốt trận con không quyết định: drawer **ở lại trận đồng đội** và mở trận con kế tiếp. `onConfirmed` không được gọi.
- Chốt trận con quyết định: trận đồng đội thành `OFFICIAL`, báo "Đã chốt trận đồng đội {a}–{b}", và chỉ lúc đó `onConfirmed` được gọi (drawer đóng, như trận thường). Đây là chỗ lệch có chủ ý so với spec phase 33b.
- Panel "Trận không đấu đủ…" chỉ có loại `RETIRED` và `WALKOVER`, ghi với `confirm: true`. Hộp tên hai bên là VĐV của trận con.
- "Cả đội không đấu đủ…" chỉ có loại `WALKOVER` và `DISQUALIFIED`. Chỉ hiện khi chưa trận con nào `LIVE` hoặc `OFFICIAL`, chưa có ván, không có panel trận con đang mở, và người dùng không phải người chỉ được gán trận.

**Lỗi và xung đột**
- Ghi bị 409 `MATCH_VERSION_CONFLICT`: alert "Trận vừa được cập nhật bởi người khác" với nút "Tải lại" (bỏ bản nháp và tải bản mới nhất). Trong hộp "Trận không đấu đủ…" thì thông báo hiện ngay trong hộp.
- Lỗi khác: toast với câu của API.
- Mất phản hồi khi ghi: client đọc lại trận, nếu bản mới cho thấy ghi đã có hiệu lực thì coi là thành công.
- Trận ghi từ thiết bị khác khi panel còn bản nháp: "Trận đã được cập nhật trên thiết bị khác; bản nháp chưa lưu vẫn được giữ lại." kèm "Tải lại, bỏ bản nháp".
- Rời drawer khi còn thứ tự hoặc tỷ số chưa lưu: hộp "Bỏ tỷ số đang nhập?" với nội dung theo phần chưa lưu (tỷ số, thứ tự, hoặc cả hai).

**BXH và phiếu** (tóm tắt, chi tiết ở các mục dưới)
- Card nhóm đồng đội có cột "Trận con" (`rubbersFor-rubbersAgainst`) sau "Thắng-Thua". Card suất tốt nhất không có cột này.
- Phiếu in của trận đồng đội: bảng một dòng mỗi trận con (cột Trận, Thứ tự, Ván 1…n để trống, Thắng để trống) và dòng "Thứ tự thi đấu: A ____ / X ____ …".

### Lịch, phiếu và BXH

- Thời lượng dự kiến của trận đồng đội = `estimatedMinutes` × số trận con của thể thức. Cảnh báo bận, xung đột lịch và xếp lịch tự động coi cả danh sách đội là VĐV của trận. Fingerprint xếp lịch tự động lên v4 (thêm danh sách đội). Xem [scheduling](./scheduling.md#trận-đồng-đội-w7).
- Phiếu trận đồng đội có `rubbers: [{number, label}]` (nhãn `A – X`, `BC – YZ`, `Đôi`) và không có lưới ván.
- BXH bảng đồng đội: chỉ trận con `OFFICIAL` 1..n được tính, ghi `rubbersFor`/`rubbersAgainst`. Thứ tự ITTF: điểm trận đồng đội; giữa các đội bằng điểm thì điểm đối đầu, tỷ số trận con, ván, điểm. Không có vòng loại và suất tốt nhất cho nội dung đồng đội v1.
- Walkover đội do rút lui khỏi bảng lưu `games1/games2` là null và không có trận con; BXH suy ra từ luật (`AWARD_REMAINING_TO_WINNER`: đội thắng được tính đủ đa số trận con 3-0). Trận đồng đội được mở lại có `games1/games2` null, các trận con `OFFICIAL` giữ nguyên, trận rời BXH tới khi chốt lại. Sau khi lật một trận con, các trận con `OFFICIAL` sau điểm quyết định vẫn được lưu và tính (ví dụ 3-2 thành 4-1). Chốt lại trận con không đổi không cần lý do. Bỏ bắt đầu hay sửa VĐV của trận con đã bắt đầu vẫn là giới hạn v1. Đây là các quyết định v1 chưa đổi, có test ở `team-tie-scoring-policy.e2e-spec.ts`.
- Chi tiết trận admin có `isTie` (danh sách) và `tie` (`TieView`: thể thức, đa số, tỷ số, `nextRubber`, đội hình, `lockedSlots`, danh sách hai đội có `hasPlayed`, trận con theo thể thức).

### Giới hạn v1 (quyết định của lead, ứng viên W8)

- Không có hủy bắt đầu trận con: một trận con đã `LIVE` chỉ trở về `SCHEDULED` khi trận đồng đội được quyết định.
- Không sửa được VĐV sai trong đội hình của trận con đã bắt đầu.
- Sau mở lại, bàn đóng lại trận bằng cách chốt lại một trận con (drawer P33b cho người có quyền sửa).
- Sau mở lại và đổi kết quả, trận con `OFFICIAL` nằm sau điểm quyết định mới vẫn được ghi và tính vào BXH.
- Trận đồng đội vừa mở lại có `games1/games2` = `null` tới lần chốt trận con kế tiếp, nên danh sách admin không hiện tỷ số.

## Bên A-B-C và sức chứa đội (V2, 02e)

Nội dung đồng đội có thể bốc thăm bên A-B-C: `SubEvent.teamSideByLot`, mặc định tắt. Khi tắt, bên 1 là A-B-C như trước. Khi bật, đội bốc thăm chọn bên trước khi xếp đội hình.

- **Ghi kết quả bốc.** `PUT /admin/matches/:id/tie-sides` với body `{abcSide, expectedVersion}` (`setTieSidesBody` trong `packages/shared/src/team-contract.ts`; `abcSide` là 1 hoặc 2). Quyền và phạm vi trọng tài như ghi trận. Lưu vào `Match.teamAbcSide`, audit `match.tieSides.set`, tag `match.saveProgress`.
- **Khi không ghi được.** 409 `TIE_SIDES_NOT_ENABLED` nếu nội dung không bật bốc thăm; 409 `TIE_DECIDED` nếu trận đã `OFFICIAL`; 409 `TIE_SIDES_LOCKED` nếu đã có dòng đội hình (muốn đổi thì xóa thứ tự của cả hai đội trước).
- **Bắt buộc trước đội hình.** Nội dung bốc thăm mà trận chưa có bên A-B-C thì lưu đội hình trả 409 `TIE_SIDES_REQUIRED`.
- **Chữ A-B-C.** Ô, trận con, bảng trận đồng đội và phiếu in theo bên A-B-C. Kết quả, người thắng và tỷ số vẫn tính theo bên của trận (`side1`, `side2`). Khi chưa ghi kết quả bốc, chữ theo thứ tự đăng ký (`sidesPending` trong `TieView`, `abcPending` trên phiếu).
- **Mở lại.** Khi mở lại xóa hết đội hình của trận, bên A-B-C của trận bị xóa và phải bốc lại (`clearReopenedTieRows`).
- **Sức chứa đội** (`SubEvent.teamRosterMax`). Để trống thì theo mức tối đa của thể thức (`effectiveRosterMax` trong `team-tie-formats.ts`, ví dụ 4 với thể thức 4 đơn 1 đôi); nhập từ 2 đến 8 (CHECK trong DB, `TEAM_ROSTER_MAX_LIMIT`). Thêm VĐV quá mức: 409 `TEAM_FULL`. Đặt mức thấp hơn số VĐV đang có: 409 `TEAM_ROSTER_MAX_TOO_LOW`.
- **Giới hạn đã biết.** Trang công khai và phiếu in ghi chữ A-B-C theo thứ tự đăng ký cho đến khi có kết quả bốc thăm.

## Link trực tiếp của trận (V4, 04a)

Ban tổ chức dán link livestream vào từng trận. Trận chưa có link thì công khai không hiện gì (mặc định, như trước V4).

- **Ai ghi:** `matches.amend` (ADMIN, RESULTS_OPERATOR, CHIEF_REFEREE). Trọng tài không ghi được (403).
- **Body:** `{streamUrl, streamLabel?}`. `streamUrl` là `null` hoặc chuỗi rỗng thì xóa link. Ghi là thay thế: bỏ `streamLabel` thì nhãn cũ bị xóa. Xóa link thì nhãn cũng bỏ.
- **Link hợp lệ:** https, không có userinfo, không có cổng. Chuẩn hóa xong không quá 2048 ký tự.

| Loại | Host | Hiển thị |
|---|---|---|
| Nhúng được | `youtube.com`, `m.youtube.com`, `youtu.be`, `facebook.com`, `fb.watch` (theo `VIDEO_EMBED_HOSTS`) | Khung nhúng bấm mới tải, cộng nút "Mở trên trang gốc" |
| Chỉ mở link | `tiktok.com`, `vt.tiktok.com`, `vm.tiktok.com`; YouTube `/@kênh/live`; Facebook `/share/v/…` hoặc `/share/r/…` | Liên kết mở tab mới, `rel="noopener noreferrer"`, không tạo iframe |

- Dạng YouTube `/live/<id>` và Facebook `/watch/live/?v=<id>` được đổi sang dạng `watch` trước khi nhúng.
- Nhãn (`streamLabel`) tối đa 60 ký tự và qua `isSafeText`, ví dụ "Kênh VTTF".
- **Lỗi:** 422 `VALIDATION_FAILED` với `fields.streamUrl` (thông báo "Chỉ nhận link YouTube, Facebook hoặc TikTok (https://)") hoặc `fields.streamLabel`. Trận BYE: 409 `MATCH_STATE_INVALID`. Không có trận: 404 `MATCH_NOT_FOUND`.
- **Không tăng `Match.version`**, nên không gây xung đột tỷ số. Lưu giá trị không đổi thì 200, không ghi audit, không enqueue.
- **Audit:** `match.stream.set`, `before`/`after` gồm `streamUrl` và `streamLabel`.
- **Tag:** `match.stream` (`revalidation/match-stream-tags.ts`) gồm event, schedule, draw, groups (trận bảng), match và `player-*` của VĐV hai bên.
- **Công khai:** thẻ trận có `hasStream: true` khi có link. Chi tiết trận có `stream: {url, label, embed}`, với `embed` là `{provider, embedId}` hoặc `null`. `embed` tính lại mỗi lần đọc, không lưu. Nếu host bị gỡ khỏi `VIDEO_EMBED_HOSTS`, link tự thành link mở ngoài, không bao giờ thành iframe ngoài CSP.
- **Giới hạn:** một link cho mỗi trận. Chưa có link theo bàn hay theo buổi.

## Kết thúc trận (V4, 04b)

"Kết thúc trận" là đánh dấu bàn đã xong trước khi có kết quả chốt. Lịch dùng mốc này để giải phóng bàn (xem [dự kiến giờ](./scheduling.md#thời-lượng-bàn-trễ-và-buổi-nhanh-v4-04b)).

- `POST /matches/:id/finish` đặt `Match.finishedAt`. `DELETE` xóa. Chỉ áp dụng cho trận `LIVE`, không voided. Gọi lại không đổi gì (idempotent).
- Không tăng `version`. Audit `match.finish` và `match.unfinish`. Tag `match.finish` (vòng đời trận).
- Trọng tài chỉ đánh dấu được trận của bàn mình (403 `MATCH_NOT_ASSIGNED` nếu không); các vai trò bàn điều hành giữ nguyên. Trang bấm điểm của trọng tài (`/umpire/matches/:id`) có nút này dưới hàng nút, dùng đúng hai route trên; nút mờ khi còn điểm chưa gửi (hàng đợi phải rỗng, tránh đóng dấu trước khi điểm cuối được lưu).
- `finishedAt` cũng được đặt khi ván quyết định được lưu (save-progress hoặc chấm điểm). Nó bị xóa khi `un-start`, khi mở lại trận, và khi thao tác hoàn tác hay sửa khiến trận không còn quyết định.
- Admin hỏi xác nhận trước khi đánh dấu, vì bàn sẽ hiện trống trên trang công khai. Trận vẫn chờ chốt kết quả.
- Khóa điểm sau khi kết thúc: `AppSetting` `liveScoring.refuseTapsAfterFinish`, mặc định bật (quyết định BTC 2026-12-08; tắt thì vẫn ghi điểm được như trước). Bật thì `POST /matches/:id/points` với `POINT` hoặc `SET` trên trận chưa đủ ván thắng mà `finishedAt` đã đặt trả 409 `MATCH_FINISHED` (kèm `state`, cả lô bị hủy). `UNDO` vẫn nhận. Điện thoại hiện thông báo và tắt +1 cùng nút sửa ván tới khi bấm **Hủy kết thúc**.

## Chấm điểm từng quả (V4, 04c-1 và 04c-2)

Chế độ thay thế cho việc nhập tỷ số theo ván. Trọng tài bấm +1 trên điện thoại cho mỗi pha bóng, và BĐH vẫn sửa được tỷ số bất cứ lúc nào.

### Công tắc

| Khóa | Mặc định | Ý nghĩa |
|---|---|---|
| `Event.liveScoringMode` | `GAME` | `GAME`: nhập theo ván như cũ, route điểm trả 409 `LIVE_SCORING_OFF`. `POINT`: trọng tài bấm điểm |

- Đây là cột của giải (`Event`), không phải `AppSetting`. Chỉnh ở form giải, mục "Cập nhật tỷ số trực tiếp" (`PATCH /admin/events/:id`, `tournaments.update`, audit `event.update`).
- **Không đổi được khi có trận `LIVE` không voided của giải**: 409 `LIVE_SCORING_MODE_LOCKED`. Lý do: đổi giữa trận làm nhật ký điểm và các ván đã lưu lệch nhau.

### Luồng

1. Trọng tài mở `/umpire/matches/:id` (quyền `matches.update`, trang toàn màn hình ngoài khung admin).
2. Mỗi lần bấm +1 tạo một dòng `MatchPoint` (chỉ thêm, `seq` tăng dần). Điểm thường không tăng `version`, không audit, không gửi tag. Khán giả đọc điểm bằng polling.
3. Khi kết thúc ván, lõi lưu tiến độ (`applyProgressGames`, cùng lõi với save-progress) ghi `Game`, tăng `version` một lần và ghi audit `match.saveProgress`.
4. Điểm đầu tiên của trận `SCHEDULED` tự bắt đầu trận (audit `match.start` với `via: 'points'`), cùng kiểm tra bận như bắt đầu thường.

### API

**`POST /matches/:id/points`** body `{items}`, 1 đến 50 thao tác, toàn bộ hoặc không gì:

| Trường | Kiểu | Ghi chú |
|---|---|---|
| `clientKey` | uuid | Khóa phía điện thoại. Trùng khóa đã ghi của trận thì bỏ qua (idempotent) |
| `expectedSeq` | số nguyên ≥ 0 | `seq` cuối mà điện thoại đã thấy |
| `gameNo` | 1–15 | Ván đang đấu |
| `action` | `POINT`, `UNDO`, `SET` | `POINT` cần `side` (1 hoặc 2). `SET` cần `score1`, `score2` (0–99) |

Một lần gửi có `clientKey` trùng nhau thì 422 `VALIDATION_FAILED`.

**`GET /matches/:id/live`** trả `AdminLiveState`: `mode`, `status`, `version`, `format` (`bestOf`, `pointsPerGame`, `winBy`), `games` (ván đã lưu), `current` (`gameNo`, `score1`, `score2`; `null` khi trận đã quyết định hoặc không mở để chấm điểm), `lastSeq`, `decided`, `canEnter`, `recentKeys`, `finishedAt` (dấu `Match.finishedAt`, `null` nếu chưa có; điện thoại dùng nó để nút kết thúc luôn đúng khi BĐH kết thúc hoặc hủy), `lockedAfterFinish` (chỉ có và bằng `true` khi khóa ở trên đang bật).

**`recentKeys`** là danh sách tối đa 200 `clientKey` mới nhất của dòng do điện thoại ghi (`POINT`, `UNDO`, `SET`), theo thứ tự `seq`. Dòng của BĐH (khóa `desk:…`) không nằm trong danh sách. Danh sách có trong mọi phản hồi của GET, POST và trong `state` của mọi 409. Điện thoại dùng nó để không cộng một điểm hai lần sau khi tải lại trang. Hằng số: `LIVE_RECENT_KEYS_MAX` (`packages/shared/src/live-scoring-contract.ts`).

### Quy tắc và lỗi

| Mã | HTTP | Khi nào |
|---|---|---|
| `LIVE_SCORING_MODE_LOCKED` | 409 | Đổi `liveScoringMode` khi có trận `LIVE` không voided |
| `LIVE_SCORING_OFF` | 409 | Ghi điểm khi giải đang `GAME` |
| `LIVE_SCORING_UNSUPPORTED` | 409 | Trận đồng đội (tie). Chưa chấm từng quả được, nhập theo trận con |
| `MATCH_STATE_INVALID` | 409 | Trận đã `OFFICIAL`, BYE hoặc voided (có `state`) |
| `POINT_SEQ_CONFLICT` | 409 | `expectedSeq` cũ, hoặc `gameNo` không khớp ván đang đấu, hoặc điểm sau khi ván đã kết thúc theo nhật ký. Kèm `state` |
| `MATCH_ALREADY_DECIDED` | 409 | Điểm sau khi trận đã đủ ván thắng. Kèm `state` |
| `NOTHING_TO_UNDO` | 409 | `UNDO` không còn dòng để hủy, hoặc dòng gần nhất là SET của BĐH. Kèm `state` |
| `MATCH_FINISHED` | 409 | Khi `liveScoring.refuseTapsAfterFinish` bật (mặc định): `POINT` hoặc `SET` sau "Kết thúc trận" khi trận chưa đủ ván thắng. Kèm `state` |
| `SCORE_INVALID` | 422 | `SET` sai, hoặc ván không thể đạt bằng từng điểm. `issues[0].code` là `GAME_SCORE_INVALID`, `GAME_OVERRUN` hoặc `GAME_SCORE_UNREACHABLE` |
| `MATCH_NOT_ASSIGNED` | 403 | Trọng tài gọi điểm hoặc `GET live` cho trận không được phân |

Sau khi mở lại một trận đã quyết định, điện thoại không hoàn tác được điểm quyết định; BĐH sửa ván ở màn nhập tỷ số.

Không có mã `POINT_GAME_MISMATCH`. Ván không khớp dùng chung `POINT_SEQ_CONFLICT`.

Quy tắc khác:
- Không tự chốt khi trận đã quyết định. Trọng tài bấm "Chốt kết quả", đi qua `POST /matches/:id/confirm` như thường.
- `UNDO` hủy dòng `POINT` hoặc `SET` gần nhất chưa hoàn tác của nhật ký. Hoàn tác điểm kết thúc ván thì xóa dòng `Game` và mở lại ván.
- `SET` chỉ đặt điểm của ván đang đấu. Audit `match.point.set` (`before`, `after`).
- Ván kết thúc theo nhật ký mà chưa có dòng `Game` (do drift) thì điện thoại phải gửi `SET` để sửa, không tự đồng bộ lặp lại.

### Phía BĐH

- Drawer trận hiện "Trọng tài đang bấm điểm · Ván n: a–b", cập nhật mỗi 5 giây khi mở, và nút "Bấm điểm" khi `canEnter`.
- Save-progress, un-start và mở lại trận vẫn chạy trong chế độ `POINT` (BĐH ghi đè). Mỗi thao tác đó thêm một dòng `SET` (`desk:…`) để `seq` tăng. Điện thoại lần gửi sau nhận 409 `POINT_SEQ_CONFLICT` và hiện số của BĐH.
- Khi BĐH không sửa ván đang đấu, `SET` giữ điểm đang đấu trong nhật ký. Nếu không, đặt 0–0.
- Trong `POINT`, save-progress từ chối ván đang đấu mà điểm không thể đạt được (422 `SCORE_INVALID`, `GAME_SCORE_UNREACHABLE`). Chỉ áp dụng khi chế độ là `POINT`.

### Điện thoại trọng tài

- Mỗi điểm được lưu vào `localStorage` trước, rồi gửi theo lô (tối đa 50), một yêu cầu tại một thời điểm. Lỗi mạng thì thử lại sau 1, 2, 4, 8, 15 giây. Bấm điểm không bao giờ bị chặn bởi mạng.
- Hàng đợi tự xóa điểm sau 24 giờ. Khi lô được nhận, điểm bị xóa theo `clientKey`, không theo số lượng, vì hàng đợi có thể đã đổi trong lúc gửi.
- Một trận chỉ có một tab "chủ" (Web Locks; tab khác chỉ hiện thông báo).
- Hoàn tác một điểm đã gửi nhưng chưa có phản hồi thì vẫn đúng: gửi `UNDO`, server bỏ qua hoặc áp dụng theo `clientKey`.
- Sau 409 `POINT_SEQ_CONFLICT`, hàng đợi bị bỏ, hiện số của server và số điểm đã bỏ. Muốn sửa phải bấm "Sửa tỷ số ván".
- 403 hoặc 404 khi đọc: màn hình dừng và hiện thông báo, không gửi tiếp.

## Khóa và đồng thời

Thứ tự khóa của mọi thao tác trận (`match-lock.ts`), khớp với lịch và sửa nhánh:

| Thứ tự | Khóa | Khi nào |
|---|---|---|
| 1 | Dòng `SubEvent` (`FOR UPDATE`) | Mọi trận |
| 2 | Dòng `Draw` (`FOR UPDATE`), kiểm `status = PUBLISHED` | Mọi trận |
| 3 | Dòng `Group` của nhánh, theo `id` tăng dần | Trận bảng. Khóa mọi bảng của nhánh |
| 4 | Dòng `Match` (`FOR UPDATE`), rồi kiểm `expectedVersion` trên dòng vừa khóa | Mọi trận |

Riêng `reopen` (`loadMatchLockedAcrossDraws`): khóa **mọi nhánh** của nội dung theo thứ tự `QUALIFYING`, `GROUP`, `MAIN`, rồi mới khóa trận. Nhánh bảng khóa thêm các bảng của nó. Lý do: mở lại có thể chạm suất ở nhánh khác.

Luồng nhập tỷ số không khóa `Player`. Đọc tên VĐV để tạo tag là đọc thường.

Trận đồng đội (W7) dùng cùng thứ tự. Ghi danh sách đội lấy sub-event → entry → các trận của đội; ghi trận không bao giờ lấy khóa sub-event hay entry khi đang giữ khóa trận. Chi tiết: [thứ tự khóa W7](./architecture-data-and-media.md#thứ-tự-khóa-w7).

- `MATCH_WRITE_TIMEOUT_MS` = 30 giây cho transaction nhập tỷ số, vì phải khóa nhiều dòng. Việc đọc chi tiết trận trả về cũng nằm trong transaction này, nên nằm trong cùng giới hạn.
- Hai người cùng chốt một trận với cùng `expectedVersion`: người vào sau nhận 409 `MATCH_VERSION_CONFLICT` kèm `currentVersion`. Có e2e cho trường hợp này (`apps/api/test/match-concurrency.e2e-spec.ts`).
- Tranh chấp khóa (Postgres `40P01`, `40001`, Prisma `P2034`) → 409 `CONCURRENT_UPDATE_RETRY`, thông báo "thử lại".
- `scheduleVersion` của lịch tách riêng, không bị nhập tỷ số làm lệch.

## Revalidate cache công khai

Tag do `CACHE_TAGS` (`apps/api/src/modules/revalidation/cache-tags.ts`) dựng từ ngữ cảnh của trận. Toàn bộ bảng mutation và route: [cache-revalidation](./cache-revalidation.md).

| Mutation | Tag |
|---|---|
| `match.start`, `match.unStart`, `match.saveProgress` | `event-<slug>`, `schedule-<slug>`, `draw-<slug>-<code>`, `match-<slug>-<n>` của trận và các trận bị chạm tới, `groups-<slug>-<code>` nếu là trận bảng, `player-<slug>` của VĐV hai phía |
| `match.confirm`, `match.amend`, `match.reopen` | Như trên, cộng `results-strip`. `match.reopen` gồm mọi trận bị chạm tới (trận kế được reset) |
| `match.finish` (V4) | Vòng đời trận: `event-*`, `schedule-*`, `draw-*`, `groups-*`, `match-*` |
| `match.stream` (V4) | Event, schedule, draw, groups (trận bảng), match và `player-*` của VĐV hai bên. Xem [Link trực tiếp](#link-trực-tiếp-của-trận-v4-04a) |

Điểm từng quả (V4, `POST /matches/:id/points`) chỉ gửi `match.saveProgress` khi lượt ghi bắt đầu trận hoặc lưu xong một ván. Điểm thường không gửi tag: khán giả đọc tỷ số trực tiếp qua route có TTL 2 giây, không có tag.

Trận đồng đội (W7): lưu đội hình, lưu trận con và chốt trận con chưa quyết định gửi tag `match.saveProgress`; trận con quyết định trận đồng đội gửi `match.confirm`. Bên là đội không góp slug VĐV (hồ sơ VĐV chưa liệt kê trận con).

Quy tắc:
- Enqueue chạy sau commit, không nằm trong transaction. Lỗi enqueue (Redis lỗi, quá 2 giây) không làm hỏng thao tác đã commit. API trả kèm `warnings: ["PUBLIC_REFRESH_DELAYED"]`.
- Tag sai bị bỏ, các tag còn lại vẫn gửi, kèm `PUBLIC_REFRESH_DELAYED`.
- Mọi ghi trận đi qua `MatchWriteRunner`, rồi `CommittedWriteRunner`. Dựng chi tiết và đánh dấu xếp hạng trong cùng transaction. Sau commit, gửi tag và enqueue xếp hạng trong hai guard độc lập. Lỗi xếp hạng trả `RANKING_RECOMPUTE_DELAYED`. Chi tiết: [code-standards](./code-standards.md#ghi-sau-commit-và-committedwriterunner-nhóm-c).

## Màn hình nhập tỷ số

Route `/results` trong admin, cần quyền `matches.list`. Mục menu "Nhập tỷ số" nằm trong nhóm Giải đấu. Sau đăng nhập, `RESULTS_OPERATOR` vào thẳng màn này.

- **Chọn giải**: nhớ lựa chọn lần trước (localStorage), mặc định là giải đang diễn ra. Ô tìm giải gửi `q` lên API để lọc phía server, nên không còn giới hạn 100 giải (sửa 2026-11-14, ghi nợ L13 đã đóng).
- **Session và bàn**: session mặc định là session hiện tại của giải đang diễn ra, cho tới khi người dùng chọn hoặc xóa lựa chọn (`use-results-schedule-filter.ts`). Bàn được nhớ theo giải (`kamito.admin.results.tableId.<eventId>`). Lọc trạng thái được nhớ chung (`kamito.admin.results.status`, mặc định `OPEN`).
- **Danh sách trận**: phân trang, lọc trạng thái, session, bàn và nội dung, tìm theo số trận hoặc tên. Phân trang và lọc chạy ở server. Hàng trận `SCHEDULED` có nút "Bắt đầu"; hàng khác có nút "Nhập" hoặc "Xem".
- **Thứ tự và số liệu**: danh sách gửi `include=none` nên server không tính xung đột. Thứ tự do server sắp (`sort`): `orderInSession:asc` khi chọn cả session và bàn, `scheduledAt:asc` khi chỉ chọn session hoặc bàn, `matchNo:asc` khi không lọc. Khi chọn session, danh sách đọc trọn một lần (trang 1, không phân trang ở server, antd phân trang phía client). "Trận kế tiếp" và nút trước/sau dùng thứ tự này. Dòng "Cập nhật HH:mm:ss" theo múi giờ của giải.
- **Tự làm mới 15 giây**: khi giải đang diễn ra (`ONGOING`), danh sách đọc lại mỗi 15 giây (`RESULTS_REFRESH_MS`, `results-list-order.ts`) và khi quay lại tab. Giải khác không tự làm mới. Yêu cầu nền gửi header `x-kamito-background`, nên không gia hạn phiên ([code-standards](./code-standards.md#theo-dõi-lỗi-và-job-nhóm-d-e)). Khi phiên hết, việc làm mới dừng và yêu cầu đăng nhập lại.
- **Drawer nhập ván** (`match-score-drawer.tsx`): nút "Bắt đầu" (hành động chính của trận `SCHEDULED`), "Hủy bắt đầu" (`un-start`), "Lưu tạm" (`save-progress`), "Chốt kết quả" (`confirm`, sau hộp xác nhận). Ván đầu được lưu cũng bắt đầu trận. Khi 409 `MATCH_VERSION_CONFLICT`, drawer hiện panel so bản đã lưu với bản đang nhập ([xung đột](#nhập-trên-điện-thoại-và-xung-đột)). Các lỗi khác hiện trong drawer kèm nút "Tải lại". Trên điện thoại, drawer là một dòng mỗi ván ([nhập trên điện thoại](#nhập-trên-điện-thoại-và-xung-đột)).
- **Focus khi mở khối nhập ván** (`game-score-inputs.tsx`): khi bật autofocus, ô đầu nhận focus sau hiệu ứng mở; nếu người dùng đã chọn một ô điểm hoặc control nhập nhanh trong cùng khối thì giữ focus ở đó, tránh nhập vào ô khác ngoài ý muốn.
- **Sửa tỷ số** (`amend-scores-modal.tsx`): chỉ hiện cho trận đã chốt. Lý do bắt buộc.
- **Mở lại** (`reopen-preview-modal.tsx`): hiện xem trước các ô bị ảnh hưởng và ô bị chặn. ADMIN và tổng trọng tài; cưỡng chế chỉ ADMIN và có thêm bước xác nhận. Step-up hiện trên dialog. Khi tổng trọng tài bị chặn mà không có cưỡng chế, dialog ẩn ô lý do và chỉ còn "Hủy".
- **Không đến / Bỏ cuộc** (`match-abandon-modal.tsx`): chọn `WALKOVER`, `RETIRED` hoặc `DISQUALIFIED`. Lỗi hiện ngay trong modal. Trọng tài chỉ thấy "Bỏ cuộc giữa trận" (`RETIRED`), và chỉ khi trận đang `LIVE` có điểm.
- **Trọng tài** (`match-umpire-field.tsx`): ô "Trọng tài" trong drawer chỉ hiện cho người có `officials.update` (ADMIN, tổng trọng tài) và ẩn khi trận đã chốt. Ô hiện trọng tài riêng của trận. Khi trận theo bàn, placeholder là "Theo bàn: {tên}". Xóa lựa chọn trả trận về bàn, toast "Đã trả về trọng tài của bàn". Chọn người khác, toast "Đã phân trọng tài".
- **Dòng thông tin trận** (`match-conflict-text.ts`): "Bàn T1 · 14:00 · Trọng tài Lan · Thắng 3/5 ván". Trọng tài đứng sau bàn và giờ. Không có lịch thì "Chưa xếp lịch". Dòng "Chốt lúc 14:05 bởi An" và "Sửa lúc 15:10 bởi Hà" nằm riêng, đều bỏ tên khi chưa có.
- **Trọng tài đăng nhập**: danh sách chỉ có trận của mình. Ô lọc "Trọng tài" ẩn với `UMPIRE`. Khi trận không phải của mình, drawer chỉ đọc và có cảnh báo, không có nút "Bắt đầu" hay nhập ván. Khi danh sách trống, dòng chữ là "Chưa có trận nào được phân cho bạn" nếu đang ở mặc định (trạng thái "Chưa chốt", không lọc gì), còn lại "Không có trận nào cần bạn nhập". Vai trò khác thấy "Không có trận nào".

Nguồn: `apps/admin/src/pages/results/` (`results-entry-page.tsx`, `match-score-drawer.tsx`, `match-action-bar.tsx`, `use-match-actions.ts`, `use-results-schedule-filter.ts`, `use-stored-status-filter.ts`, `match-draft-storage.ts`, `use-stored-score-draft.ts`, `use-auto-save-progress.ts`, `match-write-reconcile.ts`, `results-list-order.ts`, `use-results-list.ts`). API: `match-progress.service.ts`, `match-snapshot.ts` (`assertReady`).

### Bản nháp, lưu tự động và xung đột

- **Bản nháp.** Tỷ số đang nhập được giữ trong `localStorage`, theo từng trận và phiên bản (`match-draft-storage.ts`). Mở lại trận có bản nháp cùng phiên bản, đủ số ván và khác bản đã lưu trên server thì hỏi "Khôi phục tỷ số đang nhập?" với nút "Khôi phục". Chọn hủy thì bản nháp bị xóa. Bản nháp hết hạn sau 24 giờ; bản hỏng hoặc không đọc được coi như không có. Bản nháp bị xóa khi xác nhận thành công, khi bỏ (nút "Bỏ và đóng" hoặc chuyển trận) và khi đăng xuất chủ động. Hết phiên do không thao tác thì giữ lại để đăng nhập lại.
- **Lưu tự động.** Chỉ ván đã xong được gửi; ván đang dở để nguyên trên màn. Gửi khi rời một ván đã xong sang ô của ván khác, không gửi khi bấm nút. Một request tại một thời điểm, luôn dựa trên bản đã lưu mới nhất.
- **Mất phản hồi.** Khi yêu cầu ghi không có phản hồi (timeout, offline, conflict), app đọc lại trận. Nếu ghi đã vào (phiên bản tăng và trạng thái đúng) thì báo "Đã lưu tạm", không báo xung đột giả. Riêng lưu tự động của chính mình đã vào nhưng phản hồi bị mất thì gửi lại đúng một lần trên phiên bản mới, không ghi đè thay đổi của người khác.
- **Xác nhận.** `expectedVersion` là phiên bản đang thấy khi hộp xác nhận được mở. Nếu người khác sửa trận sau đó, server trả 409 `MATCH_VERSION_CONFLICT` và hiện "Trận vừa được cập nhật bởi người khác". "Tải lại" thay tỷ số đang nhập bằng bản đã lưu.
- **Đổi trên máy khác.** Khi trận đổi ở server lúc đang có tỷ số chưa lưu, banner "Trận đã đổi trên máy khác" hiện với nút "Tải lại". Bấm nút sẽ thay tỷ số đang nhập.
- **Ván dở.** Khi có ván chưa xong, màn hiện ngay "Ván n chưa xong…" và chặn xác nhận tới khi ván xong hoặc chọn "Trận không đấu đủ…".
- **Người không có quyền mở lại.** Khi sửa tỷ số cần mở lại trận (hoặc đổi người thắng), người không có quyền `reopen` thấy hộp "Báo quản trị viên mở lại trận #n" với liên kết sao chép được.

## Nhập trên điện thoại và xung đột

Nguồn: `apps/admin/src/pages/results/` (`game-score-inputs.tsx`, `game-score-phone-rows.tsx`, `game-quick-entry.ts`, `match-conflict-panel.tsx`, `match-conflict-text.ts`, `use-drawer-back-guard.ts`, `results-filters-phone.tsx`).

### Nhập ván trên điện thoại

- Dưới breakpoint `sm` của Ant Design, drawer ván hiện **một dòng mỗi ván** với ô lớn. Từ `sm` trở lên giữ lưới cũ.
- Ô điểm đầy đủ thì tự chuyển sang ô kế tiếp (`shouldAdvance`). Ô cuối dùng `enterKeyHint` "done", các ô khác "next".
- **Nhập nhanh** (chỉ điện thoại, công tắc "Nhập nhanh"): chạm người thắng ván, gõ điểm của người thua. Điểm người thắng = `max(điểm mỗi ván, điểm thua + chênh lệch tối thiểu)`. Trạng thái nhớ theo thiết bị trong `localStorage` khóa `kamito.admin.results.quick-entry`.
- Dán hoặc gõ cả ván vào một ô (`11-5`, `11 5`, `11:5`, `9–11`, `12:10`) điền cả hai bên. Chuỗi không khớp thì không điền.
- **Chống mất dữ liệu:** nút Back, đóng drawer hoặc đóng tab khi bản nháp còn thay đổi hiện hộp "Bỏ tỷ số đang nhập?" (nút "Bỏ và rời đi").
- Bộ lọc danh sách trên điện thoại: ô tìm kiếm và chip "Bộ lọc (n)" mở bottom sheet. Chip hiện "Bàn {tên}" khi đã chọn bàn.

### Panel xung đột (409)

Khi lưu bị 409 (`MATCH_VERSION_CONFLICT`), panel so hai bản:

| Dòng | Nội dung |
|---|---|
| Đã lưu | "Đã lưu: …" với tên người và giờ lưu. Trận `LIVE` ghi "Đã lưu tạm" |
| Bạn nhập | "Bạn nhập: …" |

| Nút hoặc thông báo | Điều kiện | Hành động |
|---|---|---|
| "Giữ bản đã lưu" | Luôn có | Bỏ bản đang nhập, tải bản đã lưu |
| "Sửa theo bản của tôi" | Trận `OFFICIAL` kết quả `NORMAL` và có quyền sửa | Mở form sửa tỷ số, điền sẵn bản đang nhập |
| "Mở lại trận để sửa" (thông tin) | Trận `OFFICIAL` có kết quả walkover hoặc bỏ cuộc | Phải mở lại trận trước |
| "Báo quản trị viên mở lại trận #N" (thông tin) | Trận `OFFICIAL` và không có quyền sửa | Người dùng nhờ quản trị viên mở lại |

- Trận đã chốt hiện "Chốt lúc HH:mm bởi {tên}". Tên là người chốt gốc, kể cả sau khi đã sửa tỷ số.
- API admin chi tiết trận trả `officialBy: { name } | null`; danh sách trả `officialAt`.

## Mã lỗi

| Code | HTTP | Khi nào |
|---|---|---|
| `VALIDATION_FAILED` | 422 | Body sai schema, `reason` ngoài khoảng, thiếu `expectedBlockingIds` khi `force`. `fields` theo tên trường |
| `MATCH_NOT_FOUND` | 404 | Không có trận |
| `DRAW_NOT_PUBLISHED` | 409 | Nhánh chưa công bố |
| `MATCH_VERSION_CONFLICT` | 409 | `expectedVersion` cũ, kèm `currentVersion` |
| `MATCH_STATE_INVALID` | 409 | Sai trạng thái (xem [bảng ở đầu](#vòng-đời-trận)) |
| `LIVE_SCORING_MODE_LOCKED` | 409 | Đổi `liveScoringMode` khi có trận LIVE (V4, 04c-1). [Chi tiết](#chấm-điểm-từng-quả-v4-04c-1-và-04c-2) |
| `LIVE_SCORING_OFF` | 409 | Ghi điểm khi giải đang `GAME` (V4) |
| `LIVE_SCORING_UNSUPPORTED` | 409 | Trận đồng đội chưa chấm từng quả (V4) |
| `POINT_SEQ_CONFLICT` | 409 | Nhật ký điểm lệch so với điện thoại. Kèm `state` (V4) |
| `MATCH_ALREADY_DECIDED` | 409 | Ghi điểm sau khi trận đã quyết định (V4) |
| `NOTHING_TO_UNDO` | 409 | Không còn điểm để hoàn tác (V4) |
| `MATCH_NOT_READY` | 409 | Thiếu một bên, hoặc walkover treo |
| `SCORE_INVALID` | 422 | Tỷ số không hợp lệ, `issues` liệt kê từng lỗi. Khi chấm từng quả, `issues[].code` có thể là `GAME_SCORE_UNREACHABLE` (ván không đạt được bằng điểm, V4) |
| `MATCH_WINNER_CHANGED` | 400 | Sửa tỷ số làm đổi người thắng. Dùng "Mở lại" |
| `AMEND_CHANGES_PLACED_RANKS` | 409 | Sửa tỷ số làm đổi thứ hạng đã đưa vào nhánh. Dùng "Mở lại" |
| `REOPEN_BLOCKED` | 409 | Có trận phía sau đã đấu, không có `force`. Kèm `preview` |
| `REOPEN_IMPACT_CHANGED` | 409 | Danh sách ô bị chặn đổi từ lúc xem trước. Kèm `preview` mới |
| `FORCE_REOPEN_ADMIN_ONLY` | 403 | `force` từ người không phải ADMIN. Tổng trọng tài gặp lỗi này khi cố cưỡng chế |
| `MATCH_NOT_ASSIGNED` | 403 | Trọng tài ghi trận không được phân cho mình (W6) |
| `RESULT_TYPE_NOT_ALLOWED` | 403 | Trọng tài chốt `WALKOVER` hoặc `DISQUALIFIED` (W6) |
| `RETIRED_NEEDS_PLAY` | 422 | Trọng tài chốt `RETIRED` khi trận chưa `LIVE` có điểm (W6) |
| `STEP_UP_REQUIRED` | 403 | `reopen` khi chưa nhập lại mật khẩu trong thời hạn |
| `FORBIDDEN` | 403 | Thiếu quyền, ví dụ `RESULTS_OPERATOR` gọi `reopen` |
| `ADVANCEMENT_CONFLICT` | 409 | Ô trận kế đã có VĐV khác |
| `CONCURRENT_UPDATE_RETRY` | 409 | Tranh chấp khóa (deadlock, serialization, quá `lock_timeout`) |
| `DB_BUSY_RETRY` | 503 | Hết chỗ trong pool, hoặc truy vấn quá `statement_timeout` (SQLSTATE 57014). Kèm `Retry-After: 2`. Thử lại sau vài giây (W3, P16) |
| `NOT_A_TEAM_ENTRY` | 422 | Route đội hình hoặc trận con trên trận không phải đồng đội (W7) |
| `TIE_USE_RUBBERS` | 409 | Thao tác trận thường trên trận đồng đội, hoặc xử thắng cả đội khi đã có trận con bắt đầu (W7) |
| `TIE_DECIDED` | 409 | Trận đồng đội đã phân thắng thua; mở lại để sửa (W7) |
| `LINEUP_INVALID` | 422 | Ô không thuộc thể thức, VĐV không thuộc đội, trùng VĐV đơn, `D1` = `D2`. Kèm `fields["slots.<ô>"]` (W7) |
| `LINEUP_SLOT_LOCKED` | 409 | Đổi VĐV của ô đã thi đấu (W7) |
| `LINEUP_MISSING` | 409 | Chưa đủ đội hình cho trận con (W7) |
| `RUBBER_OUT_OF_ORDER` | 409 | Trận con trước chưa chốt (W7) |
| `RUBBER_NOT_FOUND` | 404 | Số trận con ngoài thể thức (W7) |

Nguồn: `match-result-errors.ts`, `match-result-dtos.ts`, `tie-guards.ts`, `scheduling-errors.ts`, `draw-errors.ts`.

Filter lỗi chỉ giữ các khóa chi tiết trong whitelist `DETAIL_KEYS` (`common/filters/http-exception.filter.ts`): `currentVersion`, `preview`, và các khóa khác của nhánh. `preview` là khóa mới của phase 07.

## Chưa làm và việc còn mở

| Hạng mục | Trạng thái | Ghi chú |
|---|---|---|
| Lịch thi đấu, session, bàn | Đã làm | Xem [scheduling](./scheduling.md) |
| Hằng vận hành viết cứng: timeout enqueue 2 giây, 5 lần thử, backoff 2 giây, `MATCH_WRITE_TIMEOUT_MS` 30 giây, `SEARCH_DEBOUNCE_MS` 300 ms | Giữ cứng có chủ đích | Hằng độ tin cậy nội bộ, không phải tham số nghiệp vụ hay vận hành. Có comment lý do trong code (quyết định 2026-11-14) |
| `settleDeferredWalkover` không tăng `version` của trận được điền | Đã sửa | Sửa tại `apps/api/src/modules/draws/knockout-walkover.ts:32` (ghi nợ phase 06 L10) |
| Màn nhập tỷ số chưa chạy thử trên trình duyệt với API thật ở 1024 px | Chưa kiểm | Báo cáo `ui-verifier-261114-phase-07` chỉ đọc code |
| Mở lại trận bảng gỡ mọi suất của bảng khỏi nhánh chính | Cố ý | Preview phải nêu rõ. Chưa có thao tác gán lại từng suất riêng |
| Bản nháp chỉ nằm trong `localStorage` của một trình duyệt | Cố ý | Không đồng bộ giữa máy hoặc tab khác. Máy khác thấy bản đã lưu trên server |
| Cờ "Trận kế tiếp" khi trận đầu của danh sách phân trang chưa `ready` | Đã biết | Truy vấn trận mở kế lấy một dòng (`pageSize=1`) và API không lọc `ready`, nên nhãn có thể mất. Hiếm |

Nguồn: `plans/reports/code-review-and-test-261113-phase-07-slice.md`, `plans/reports/ui-verifier-261114-phase-07.md`.

## Liên quan

- [scheduling](./scheduling.md): session, xếp lịch, phiếu trận, xuất file.
- [draws-and-groups](./draws-and-groups.md): nhánh, walkover, bảng, suất vòng loại.
- [cache-revalidation](./cache-revalidation.md): tag và route.
- [auth-and-rbac](./auth-and-rbac.md#ma-trận-quyền): quyền `matches.*`, step-up.
