# Bốc thăm, hạt giống, vòng bảng (phase 06)

> Cập nhật quyết định: 2026-11-27 · Code phase 06 đã commit, chưa deploy staging. Người dùng đã duyệt G1a/G1b trong phiên: giữ mẫu seed/pot hiện tại, không tránh CLB, `KEEP_PLAYED_RESULTS`; default seed mới được triển khai/kiểm riêng, không ghi đè rule cũ. [Bản quyết định](../plans/261127-debt-closure/btc-consent-decisions.md).
> Nguồn đối chiếu: `packages/competition-engine/src/`, `apps/api/src/modules/{draws,groups,matches}/`, `packages/db/prisma/schema/{draws-and-matches,groups-and-standings}.prisma`, `packages/db/src/domain/draw-locks.ts`, `packages/shared/src/tournament-settings.ts`.
> Bổ sung 2026-11-30: khóa luật thi đấu sau bốc thăm (phase 02, commit `fce65bb`). Xem [Khóa luật sau bốc thăm](#khóa-luật-sau-bốc-thăm-phase-02).
> Bổ sung 2026-12-02 (W5 thể thức, plan 261130, nhóm P–T, đã commit trên `main`): đi tiếp 1–4 mỗi bảng, suất tốt nhất (API, xếp hạng, gán vào nhánh), xếp hạng 3–4 vào nhánh, trận tranh hạng Ba (API, mở lại, admin). Xem [Thể thức đi tiếp và trận tranh hạng Ba (W5)](#thể-thức-đi-tiếp-và-trận-tranh-hạng-ba-w5). Site công khai (27e, `0289ca3`) đã có trên `main`: bảng suất tốt nhất, trận 3P trên nhánh và đường đi, xem [public-site](./public-site.md#bảng-suất-tốt-nhất-và-trận-tranh-hạng-ba-w5-p27e). Gate W5 đang chạy, chưa có kết quả xanh.
> Bổ sung 2026-12-06 (V2 nhóm B, phase 02b, plan 261204-1108): hạt giống rắn (`Draw.groupSeedingMode`) và tách đơn vị (`Draw.separateByUnit`) cho vòng bảng, cả hai tắt mặc định. Xem [Tách đơn vị và hạt giống rắn (V2, 02b)](#tách-đơn-vị-và-hạt-giống-rắn-v2-02b). Trạng thái: đã merge vào `main` (`9be245e`).
> Bổ sung 2026-12-06 (V2 nhóm C, phase 02c, plan 261204-1108): ghim hạt giống trước khi bốc (`Draw.pins`), nút số hạt giống 2/4/8/16, tách đơn vị cho nhánh chính (MAIN), chia đều BYE theo nửa nhánh (`Draw.balanceByesByHalf`). Xem [Ghim hạt giống và tách đơn vị nhánh chính (V2, 02c)](#ghim-hạt-giống-và-tách-đơn-vị-nhánh-chính-v2-02c). Trạng thái: đã code và review, cổng xanh ngày 2026-12-07 (`97c48c8`), **đã merge vào `main` `6c35f6b` ngày 2026-12-07**.
> Tổng quan kiến trúc: [system-architecture](./system-architecture.md). Quy ước code: [code-standards](./code-standards.md#bốc-thăm-và-vòng-bảng-phase-06).

## Contents
- [Phạm vi](#phạm-vi)
- [Engine: `@kamito/competition-engine`](#engine-kamitocompetition-engine)
- [Mô hình dữ liệu](#mô-hình-dữ-liệu)
- [API](#api)
- [Xem trước và thao tác sau công bố (dryRun)](#xem-trước-và-thao-tác-sau-công-bố-dryrun)
- [Vòng loại và nhánh chính](#vòng-loại-và-nhánh-chính)
- [Vòng bảng](#vòng-bảng)
- [Nhãn vòng (phase 05)](#nhãn-vòng-phase-05)
- [Walkover treo](#walkover-treo)
- [Khóa và đồng thời](#khóa-và-đồng-thời)
- [Khóa luật sau bốc thăm (phase 02)](#khóa-luật-sau-bốc-thăm-phase-02)
- [Truất quyền, bốc thăm tự động và xếp tay (V2, 02d)](#truất-quyền-bốc-thăm-tự-động-và-xếp-tay-v2-02d)
- [Tách đơn vị và hạt giống rắn (V2, 02b)](#tách-đơn-vị-và-hạt-giống-rắn-v2-02b)
- [Ghim hạt giống và tách đơn vị nhánh chính (V2, 02c)](#ghim-hạt-giống-và-tách-đơn-vị-nhánh-chính-v2-02c)
- [Thể thức đi tiếp và trận tranh hạng Ba (W5)](#thể-thức-đi-tiếp-và-trận-tranh-hạng-ba-w5)
- [Màn hình bốc thăm trực quan (V5a)](#màn-hình-bốc-thăm-trực-quan-v5a)
- [Mã lỗi](#mã-lỗi)
- [Chưa làm](#chưa-làm)

## Phạm vi

Một nội dung (`SubEvent`) có tối đa một nhánh mỗi loại (`MAIN`, `QUALIFYING`, `GROUP`). Phase 06 làm:
- Sinh nhánh loại trực tiếp, vòng loại (nhiều nhánh con), vòng bảng (lịch vòng tròn).
- Xếp hạt giống, BYE, đổi chỗ (swap) khi còn là nháp.
- Công bố. Sau công bố: bỏ công bố, thay VĐV, rút VĐV, phá hòa tay, xếp suất vòng loại và nhất/nhì bảng vào nhánh chính.

Nhập, chốt, sửa và mở lại tỷ số: xem [match-results](./match-results.md). Lịch thi đấu: xem [scheduling](./scheduling.md). Chưa có (phase sau): bảng xếp hạng và điểm đầy đủ (phase 09). `POST /sub-events/:id/entries/suggest-seeds` trả `{available: false, suggestions: []}` tới phase 09.

## Engine: `@kamito/competition-engine`

Nguồn: `packages/competition-engine/src/index.ts` (export mọi module).

- **Hàm thuần.** Nhận dữ liệu, trả kết quả. Không import Prisma, Nest hay I/O. Phụ thuộc duy nhất là `@kamito/shared` (`TiebreakCriterion`, `isPlayedMatch`). Không dùng `Math.random` hay đồng hồ hệ thống.
- **RNG có hạt.** `createRng(seed)` (`seeded-random.ts`) băm chuỗi bằng cyrb128 rồi sinh số bằng sfc32. Cùng seed cho cùng kết quả trên mọi runtime. Mỗi nhánh lưu `randomSeed` (32 ký tự hex từ `randomBytes(16)`). Bốc lại = sinh seed mới.
- **Lỗi nghiệp vụ.** Engine ném `DrawParamsError(code)`. API đổi thành 422 giữ nguyên `code` (`runEngine` trong `draw-errors.ts`).
- **Giới hạn cấu trúc.** `MIN_GROUP_SIZE = 3`, `MAX_GROUPS = 26` (`group-allocation.ts`). Advance mỗi bảng 1 đến 4 (DTO `draw-dtos.ts`; engine `placeGroupsInKnockout` cũng từ chối ngoài 1–4).

| Nhóm | File chính | Việc làm |
|---|---|---|
| Kích thước và BYE | `bracket-size.ts`, `bye-allocation.ts` | Kích thước nhánh (lũy thừa 2), số vòng, vị trí BYE |
| Hạt giống | `seed-positions.ts` | Vị trí hạt giống trong nhánh |
| Loại trực tiếp | `knockout-generator.ts`, `derive-matches.ts`, `round-codes.ts` | Sinh trận, liên kết trận kế tiếp, mã vòng (R64…F, QF-1/QF-2) |
| Vòng loại | `qualifying-generator.ts`, `fill-placeholder-positions.ts` | Nhiều nhánh con, điền ô `QUALIFIER` và `GROUP_PLACE` |
| Vòng bảng | `group-allocation.ts`, `round-robin-generator.ts` | Chia bảng theo pot, lịch vòng tròn |
| Hạt giống rắn và tách đơn vị (V2, 02b) | `group-snake-allocation.ts`, `group-pot-unit-allocation.ts`, `unit-spread.ts`, `group-unit-attempts.ts` | Xếp `SNAKE`, rải VĐV cùng đơn vị, thử lại lấy kết quả ít va chạm nhất |
| Điểm và BXH | `group-match-scoring.ts`, `group-standings-calculator.ts`, `tiebreak-resolvers.ts`, `ratio-compare.ts` | Tính điểm, phá hòa theo tiêu chí, so tỷ lệ không chia |
| Bảng sang nhánh | `group-to-knockout-placement.ts`, `group-places-layout.ts`, `group-place-regions.ts`, `group-place-search.ts` | Xếp suất bảng 1–4 và suất tốt nhất vào nhánh chính (W5) |
| Suất tốt nhất | `best-placed-ranking.ts`, `best-placed-assignment.ts`, `best-placed-slot-cost.ts`, `min-cost-assignment.ts` | Xếp hạng suất tốt nhất qua các bảng, gán vào ô (W5) |
| Trận tranh hạng Ba | `derive-matches.ts` (`addThirdPlaceMatch`), `packages/shared/src/knockout-round-codes.ts` | Thêm trận 3P từ hai bán kết (W5) |
| Rút lui giữa bảng | `group-withdrawal-plan.ts` | Kế hoạch theo `KEEP_PLAYED_RESULTS` hoặc `VOID_ALL_RESULTS` |
| Xem trước | `draw-preview.ts` | Số ô, số BYE, số VĐV mỗi nửa nhánh |

Kiểm thử: 18 file, 178 test, độ phủ dòng 99.57% (`plans/reports/tester-261113-phase-06-full-suite.md`).

## Mô hình dữ liệu

Nguồn: `draws-and-matches.prisma`, `groups-and-standings.prisma`. Migration: `20261113030544_add_draws_rounds_matches_games`, `20261113030600_add_groups_and_standings`. Cả hai chỉ thêm bảng, cột nullable và FK. Migration W5 `20261202150000_add_knockout_formats` (cột, enum, CHECK, rollback): [architecture-data-and-media](./architecture-data-and-media.md#migration-w5-2026-12-02). Migration V2 nhóm A `20261205130100_add_group_rule_dq_points_and_lots` thêm `GroupScoringRule.pointsDisqualifiedLoss`, `GroupScoringRule.autoDrawLots` và `GroupStanding.byLot`: [architecture-data-and-media](./architecture-data-and-media.md#migration-v2-nhóm-a-2026-12-05). Migration V2 nhóm B `20261206100000_add_draw_group_seeding` thêm `Draw.groupSeedingMode` và `Draw.separateByUnit`: [architecture-data-and-media](./architecture-data-and-media.md#migration-v2-nhóm-b-2026-12-06).

| Model | Vai trò | Ràng buộc chính |
|---|---|---|
| `Draw` | Một nhánh của nội dung | unique `(subEventId, kind)`. `status` DRAFT/PUBLISHED. `version` tăng mỗi lần ghi. `randomSeed`, `size`, `seedCount`, `qualifierCount`, `groupCount`, `advancePerGroup`, `bestPlacedCount` (W5, xem [mục W5](#thể-thức-đi-tiếp-và-trận-tranh-hạng-ba-w5)), `groupSeedingMode`, `separateByUnit` (02b, xem [mục 02b](#tách-đơn-vị-và-hạt-giống-rắn-v2-02b)), `pins` (02c, JSONB, `null` = không ghim), `balanceByesByHalf` (02c, mặc định `false`, xem [mục 02c](#ghim-hạt-giống-và-tách-đơn-vị-nhánh-chính-v2-02c)). Không lưu cờ khóa |
| `BracketPosition` | Một ô trong nhánh | unique `(drawId, section, position)`. `source`: ENTRY, BYE, QUALIFIER, GROUP_PLACE, BEST_PLACED (W5). `sourceRef` (JSON) cho ô chưa biết VĐV; `BEST_PLACED` có `{place, index}` |
| `Round` | Một vòng | unique `(drawId, scopeKey, number)`. `scopeKey` là `S1..Sk` (nhánh loại trực tiếp) hoặc `G-<mã bảng>` (vòng bảng). `matchFormatId` có thể ghi đè theo vòng |
| `Match` | Một trận | unique `(eventId, matchNo)`. `side1/2EntryId`, `side1/2Source` (JSON: `WINNER_OF`, `LOSER_OF` (W5), `QUALIFIER`, `GROUP_PLACE`), `nextMatchId`/`nextMatchSide`, `loserNextMatchId`/`loserNextMatchSide` (W5: đường của người thua bán kết tới trận 3P). `status` SCHEDULED/LIVE/OFFICIAL, `resultType`, `winnerSide`, `isVoided`, `version`. Các cột lịch (`sessionId`, `tableId`, `scheduledAt`…) để trống tới phase 07 |
| `Game` | Ván trong trận | unique `(matchId, number)`. Có trong schema, phase 06 chưa ghi |
| `EventMatchCounter` | Bộ đếm `matchNo` theo giải | `allocateMatchNumbers` upsert dưới khóa dòng. Bộ đếm không lùi khi sinh lại nháp, nên số trận có thể hở. Đây là chủ ý |
| `Group` | Một bảng | unique `(drawId, code)`. `version` để khóa lạc quan khi nhập hạng tay |
| `GroupMember` | VĐV trong bảng | PK `(groupId, entryId)`, `slot` |
| `GroupStanding` | Dòng BXH | PK `(groupId, entryId)`. Tính lại toàn bộ khi recompute, không sửa tăng dần. `rank`, `qualified`, `needsManualTiebreak`, `manualRank`, `byLot` (V2: hạng do bốc thăm tự động quyết, xem [mục V2](#truất-quyền-bốc-thăm-tự-động-và-xếp-tay-v2-02d)) |

**Khóa cấu trúc (derived).** `isStructureLocked(tx, drawId)` trả true khi có trận `LIVE` hoặc `OFFICIAL` không phải BYE. Không lưu cột. Khi bị khóa: không sinh lại, không swap, không bỏ công bố (`DRAW_STRUCTURE_LOCKED`).

## API

Base `/api/v1/admin`. Quyền theo `PERMISSION_MATRIX` (`packages/shared/src/permissions.ts`): `tournaments` với `list`/`read` cho RESULTS_OPERATOR, và `create`/`update`/`publish`/`delete` cho ADMIN. Thành công `{data: ...}`, lỗi `{error: {code, message, ...}}`.

| Method và đường dẫn | Quyền | Ghi chú |
|---|---|---|
| `GET /events/:eventId/draws` | `tournaments.list` | Tóm tắt nhánh theo nội dung |
| `POST /sub-events/:id/draws/preview` | `tournaments.create` | Xem trước, không ghi. Nhánh GROUP nhận `groupSeedingMode`, `separateByUnit` và trả thêm `unitOutlook` (02b). Nhận `pins` và `balanceByesByHalf` (02c); không trả `warnings` |
| `POST /sub-events/:id/draws` | `tournaments.create` | Sinh nháp (201). Có nháp cùng loại thì bắt buộc `expectedVersion`. Nhánh GROUP lưu `groupSeedingMode`, `separateByUnit`; có thể trả `warnings` `UNIT_SEPARATION_*` (02b). Nhận và lưu `pins`, `balanceByesByHalf`; có thể trả `warnings` `PIN_OFF_PATTERN`, `PIN_OUTSIDE_TIER`, `UNIT_SEPARATION_FIRST_ROUND` (02c) |
| `GET /draws/:id/bracket` | `tournaments.read` | Ô, vòng, trận. `randomSeed` chỉ trả khi caller có `tournaments.update` |
| `GET /draws/:id/groups` | `tournaments.read` | Bảng, thành viên, BXH, trận, `bestPlaced` (W5, `null` khi không có suất tốt nhất). Cùng quy tắc `randomSeed` |
| `POST /draws/:id/swap` | `tournaments.update` | Đổi chỗ hai ô cùng nhánh con, chỉ khi nháp |
| `POST /draws/:id/swap-group-members` | `tournaments.update` | Đổi chỗ hai VĐV của vòng bảng nháp (xem mục dưới) |
| `POST /draws/:id/publish` | `tournaments.publish` | Kiểm VĐV còn hiệu lực, hoàn tất walkover treo |
| `DELETE /draws/:id?expectedVersion=N` | `tournaments.delete` | Chỉ nháp. Nút “Xóa bản nháp” ở tab Bốc thăm gọi route này. Khi nội dung không còn nhánh nào thì mở khóa luật |
| `POST /draws/:id/place-qualifiers` | `tournaments.update` | Xếp suất vòng loại vào MAIN |
| `POST /draws/:id/place-group-qualifiers` | `tournaments.update` | Xếp nhất/nhì bảng vào MAIN (ô `GROUP_PLACE`). Nhánh bảng có `bestPlacedCount` thì xếp thêm suất tốt nhất (ô `BEST_PLACED`). Xem [Xếp người đi tiếp vào nhánh chính](#xếp-người-đi-tiếp-vào-nhánh-chính-w5) |
| `POST /draws/:id/unpublish` | `tournaments.update` | Về nháp. Hỗ trợ `dryRun` |
| `POST /draws/:id/replace-entry` | `tournaments.update` | Thay VĐV ở một ô. Chỉ nhánh đã công bố. Hỗ trợ `dryRun` |
| `POST /draws/:id/withdraw-entry` | `tournaments.update` | Rút VĐV khỏi nhánh. Hỗ trợ `dryRun` |
| `PATCH /rounds/:id` | `tournaments.update` | Đổi thể thức của vòng (`matchFormatId` hoặc `null`) |
| `PATCH /groups/:id/manual-ranks` | `tournaments.update` | Nhập hạng tay cho khối hòa. Body `{ranks, reason, expectedVersion}` |
| `POST /groups/:id/recompute` | `tournaments.update` | Tính lại BXH bảng. Idempotent, không cần version |
| `POST /sub-events/:id/entries/suggest-seeds` | `tournaments.create` | Trả rỗng tới phase 09 |

Đổi stage của VĐV đang nằm trong nhánh đã công bố (`PATCH /entries/:id`, bulk `setStage`) bị chặn bằng 409 `ENTRY_IN_PUBLISHED_DRAW`.

## Đổi chỗ thành viên vòng bảng (nháp)

`POST /admin/draws/:id/swap-group-members`, quyền `tournaments.update`. Nguồn: `apps/api/src/modules/draws/group-member-swap.service.ts`.

- Body: `{ entryA, entryB, expectedVersion }` (`entryA`, `entryB` là UUID của entry; `expectedVersion` là version nhánh hiện tại). Thành công trả `{ data: <tóm tắt nhánh> }` với version đã tăng.
- Hai VĐV đổi nhóm và ô (`slot`) cho nhau, có thể khác bảng hoặc cùng một bảng. BXH khởi tạo (`GroupStanding`) đi theo VĐV.
- Trận vòng bảng đã sinh được hoán VĐV theo: `Match.groupId` giữ nguyên, hai phía của các trận có hai VĐV này được đổi chỗ, mỗi trận tăng `version`. Trận đã xếp lịch giữ nguyên lịch nên sẽ mang lịch của VĐV mới. Xung đột lịch (nếu có) chỉ hiện khi đọc ở tab Lịch, không cảnh báo ngay lúc đổi.
- Chạy trong một transaction: khóa SubEvent rồi Draw, so `expectedVersion`, ghi audit `draw.swapGroupMembers` (có trước và sau của cả hai VĐV).

| Mã lỗi | HTTP | Khi nào |
|---|---|---|
| `DRAW_VERSION_CONFLICT` | 409 | `expectedVersion` đã cũ |
| `DRAW_NOT_DRAFT` | 409 | Nhánh đã công bố |
| `DRAW_STRUCTURE_LOCKED` | 409 | Đã có trận bắt đầu |
| `KIND_NOT_ALLOWED` | 422 | Nhánh không phải vòng bảng |
| `INVALID_PARAMS` | 422 | `entryA` trùng `entryB` |
| `ENTRY_NOT_IN_DRAW` | 422 | Một trong hai VĐV không thuộc vòng bảng này |

## Xem trước và thao tác sau công bố (dryRun)

Áp dụng cho `unpublish`, `replace-entry`, `withdraw-entry`. Nguồn: `apps/api/src/modules/draws/draw-impact.ts` (`executeOperation`).

- **Cùng một đoạn code.** Dry run chạy đúng luồng thật trong transaction, rồi ném `DryRunAbort` để rollback. Audit và walkover đã settle cũng bị rollback. Xem trước không thể lệch với thao tác thật.
- **Kết quả dry run.** HTTP 200 với `{allowed: true, impacts}`. Nếu bị chặn nghiệp vụ (409/422 có `code`) thì `{allowed: false, blockedCode, impacts: []}`. Riêng `DRAW_VERSION_CONFLICT` và `VALIDATION_FAILED` vẫn trả lỗi thật.
- **Chạy thật.** Trả `{draw, impacts}`. Mỗi lần ghi một bản audit cùng transaction.
- **Lý do.** Bắt buộc khi chạy thật, 3–500 ký tự sau khi trim (`packages/shared/src/draw-limits.ts`). Dry run không bắt buộc, để admin xem trước rồi mới nhập lý do.

`impacts[]` có `type`:

| `type` | Ý nghĩa | Trường đi kèm |
|---|---|---|
| `WALKOVER` | Trận thành walkover cho đối thủ | `matchId`, `matchNo`, `roundCode`, `beneficiary` |
| `VOID_MATCH` | Trận bảng bị loại khỏi BXH (rút lui, policy `VOID_ALL_RESULTS`) | `matchNo`, `groupCode` |
| `REPLACE_SIDE` | Thay VĐV ở một phía trận | `matchNo`, `removed`, `added` |
| `STANDINGS_RECOMPUTE` | BXH bảng được tính lại | `groupCode` |
| `UNPUBLISH` | Nhánh về nháp | — |

Entry trong `impacts` được chuyển thành `EntryBrief` (`hydrateImpacts`). UI tự dựng câu tiếng Việt từ `type`.

## Vòng loại và nhánh chính

- Nhánh `QUALIFYING` gồm nhiều nhánh con (section). Mỗi nhánh con cho ra `qualifierCount` suất.
- `place-qualifiers` chỉ chạy khi mọi section đã có trận chung kết `OFFICIAL` (409 `QUALIFYING_NOT_FINISHED {pendingSections}`).
- Thứ tự ô được điền bằng RNG có seed mới (`placementSeed`, ghi audit). Không dùng `randomSeed` của nhánh, để ai biết seed cũng không đoán trước được ô.
- Người thắng vòng loại đã rút vẫn được xếp vào ô. Trận đầu của họ ở MAIN thành walkover cho đối thủ ngay. Không có lucky loser (xem [Chưa làm](#chưa-làm)).
- Rút VĐV ở `QUALIFYING` mà VĐV đã nằm trong MAIN đã công bố: walkover ở MAIN được xử lý trong cùng transaction (`cascadeToMain`), impacts gộp chung.

## Vòng bảng

- **Chia bảng.** Số bảng lấy từ `groupCount`, hoặc từ `groupSize` (mặc định `draw.defaultGroupSize`). Mỗi bảng có 3..20 VĐV (`MIN_GROUP_SIZE`, `MAX_GROUP_SIZE`), tối đa 26 bảng; bảng lớn nhất `ceil(số VĐV / số bảng)` vượt 20 thì từ chối 422 `GROUP_TOO_LARGE` (cả khi đặt `groupCount` tay), `groupSize` > 20 bị DTO từ chối `VALIDATION_FAILED`. Pot xếp theo hạt giống rồi điểm (`byStrength`). Pot đầu giữ thứ tự, các pot sau xáo trộn bằng RNG.
- **Lịch.** Vòng tròn trong mỗi bảng. Vòng mã `GR1…`, `scopeKey = G-<mã bảng>`.
- **BXH.** `GroupStandingsService` tính lại toàn bộ từ trận của bảng. Trận bị `isVoided` và trận BYE không tính. Phá hòa theo tiêu chí của `GroupScoringRule`. So tỷ lệ bằng `compareRatio` (không chia, mẫu số 0 được xử lý). Ở các tiêu chí phá hòa (`tiebreak-resolvers.ts`), tỷ lệ 0/0 (chưa có gì để so, ví dụ chỉ có walkover khi luật là `COUNT_PLAYED_ONLY`) được tính bằng 0, thấp hơn mọi tỷ lệ có số liệu và không bao giờ thắng một tỷ lệ hữu hạn; n/0 (n > 0) vẫn thắng mọi tỷ lệ hữu hạn, hai n/0 bằng nhau. Quy tắc **0/0 = 0** áp dụng cho nội dung đơn và đồng đội, và cho tỷ lệ ván, tỷ lệ điểm của xếp hạng suất tốt nhất (`compareContestedRatio` trong `ratio-compare.ts`); `compareRatio` giữ nguyên. Đây là quyết định của trưởng nhóm kỹ thuật ngày 2026-12-04 theo chỉ thị --auto của chủ dự án, chủ dự án có thể phủ quyết. Chỉ khác kết quả khi luật là `COUNT_PLAYED_ONLY` hoặc có tiêu chí tỷ lệ tổng; luật `AWARD_REMAINING_TO_WINNER` không sinh 0/0 ở bảng đã đấu xong. Trước khi triển khai, chạy `scripts/check-group-standings-drift.mjs` (xem [deployment-guide](./deployment-migration-runbooks.md#kiểm-tra-lệch-bxh-bảng-w8)).
- **Hòa không tự phá được.** Đặt `needsManualTiebreak`. Admin nhập hạng tay bằng `PATCH /groups/:id/manual-ranks`. Hạng phải phủ đúng khối hòa, mỗi VĐV một hạng, liên tiếp từ hạng cao nhất của khối (422 `INVALID_MANUAL_RANKS`). Nếu luật bật tự bốc thăm và bảng đã đấu xong, khối đó được bốc thay vì xếp tay: xem [mục V2](#truất-quyền-bốc-thăm-tự-động-và-xếp-tay-v2-02d).
- **Sang nhánh chính.** Sinh MAIN bằng `POST /sub-events/:id/draws {kind: MAIN}` sau khi nhánh GROUP đã công bố (409 `GROUP_DRAW_NOT_PUBLISHED` nếu chưa). Nhì bảng được đặt vào nửa nhánh đối diện với nhất cùng bảng, để hai người cùng bảng không gặp nhau trước chung kết (`group-to-knockout-placement.ts`). Khi mọi bảng đã đấu xong và không còn hòa, gọi `place-group-qualifiers`.
- **Rút lui giữa bảng.** Theo `GroupScoringRule.withdrawalPolicy`:

| Policy | Trận đã chốt `OFFICIAL` | Mọi trận chưa `OFFICIAL` (kể cả `LIVE`) |
|---|---|---|
| `KEEP_PLAYED_RESULTS` | Giữ nguyên | Thành walkover cho đối thủ |
| `VOID_ALL_RESULTS` | Mọi trận bảng của VĐV bị `isVoided` | Không đấu |

  G1 chốt `KEEP_PLAYED_RESULTS` ngày 2026-11-27: trận đang dở cho **đối thủ của người rút** thắng walkover, không xét ai đang dẫn. Rule cũ chưa chọn policy vẫn trả 409 `WITHDRAWAL_POLICY_MISSING`; seed idempotent không cập nhật row đã có. VĐV rút vẫn giữ hạng hiển thị, `qualified = false`; suất đi tiếp dồn cho người kế tiếp. Không tự backfill rule/giải cũ.
- **Sau khi đã xếp vào MAIN** (có ô `GROUP_PLACE`): không recompute, không nhập hạng tay, không rút VĐV của bảng đó (409 `GROUPS_ALREADY_PLACED`). Sửa tỷ số vẫn được khi thứ hạng không đổi; đổi thứ hạng thì 409 `AMEND_CHANGES_PLACED_RANKS`. Khi đã có suất tốt nhất trong nhánh chính, khóa áp dụng cho mọi bảng. Chi tiết: [Đóng băng khi đã xếp](#đóng-băng-khi-đã-xếp-w5).

## Nhãn vòng (phase 05)

Mã vòng do engine sinh (`knockoutRoundCode`, `qualifyingRoundCode`, `groupRoundCode` trong `packages/competition-engine/src/round-codes.ts`). `describeRoundCode(code)` là hàm nghịch đảo: mã không do các hàm này sinh ra trả `null`. Admin dùng `roundTitle` (`apps/admin/src/pages/event-hub/draw-labels.ts`), client dùng `roundLabel` (`apps/client/src/i18n/render-bracket-labels.ts`). Quy ước code: [code-standards](./code-standards.md#bốc-thăm-và-vòng-bảng-phase-06).

| Mã | Admin (vi) | Client vi | Client en |
|---|---|---|---|
| `F`, `SF`, `QF` | Chung kết, Bán kết, Tứ kết | Chung kết, Bán kết, Tứ kết | Final, Semifinals, Quarterfinals |
| `R16`, `R32`… (`R{n}`, n ≥ 16 và là lũy thừa 2) | Vòng {n} | Vòng {n} | Round of {n} |
| `QF-1` (lượt quyết định vòng loại) | Vòng loại · Lượt quyết định. Trong mục "Vòng loại" chỉ hiện "Lượt quyết định" | Lượt quyết định | Qualifying final |
| `QF-k`, k > 1 (vòng loại) | Vòng loại · Lượt {roundNumber}. Trong mục: "Lượt {roundNumber}". Thiếu `roundNumber`: "Vòng loại" | Lượt {number} | Round {number} |
| `GR{n}` (lượt bảng) | Lượt {n} | Lượt {n} | Matchday {n} |
| `R{n}` tự khai, không khớp parser (R8, R24…) | Vòng {n} | Vòng {n} | Round of {n} |
| `3P` (trận tranh hạng Ba, W5) | Tranh hạng Ba | Tranh hạng Ba | Third-place match |
| Mã khác | Hiện nguyên mã | Hiện nguyên mã | Hiện nguyên mã |

- **Vòng loại đếm từ chung kết.** `QF-k` là vòng cách chung kết của mục vòng loại k vòng. `QF-1` luôn là lượt quyết định, bất kể mục có bao nhiêu vòng.
- **`roundNumber` trong payload admin.** Danh sách trận, phiếu trận và dashboard trả `roundNumber` (thứ tự vòng trong nhánh, tính từ đầu). Admin truyền số này vào `roundTitle(code, roundNumber)` để đánh số lượt vòng loại.
- **Admin bảng xếp hạng** dùng `stageLabel` riêng (`apps/admin/src/pages/ranking/ranking-stage-labels.ts`), ví dụ "Vòng loại – trước vòng cuối N vòng". Không đi qua `roundTitle`.
- **Giới hạn đã biết (ghi cho W8):** bảng xếp hạng phía client (`apps/client/src/i18n/ranking-stage-label.ts`) đọc mã qua cùng `describeRoundCode` từ phase 40d, nhưng vẫn khác thẻ trận: bảng QF-3 là "Lượt 3", còn thẻ trận cùng vòng là "Lượt 1", vì thẻ đánh số theo thứ tự trong nhánh. Đổi chữ là quyết định của chủ dự án (chưa làm). Chi tiết: [public-site](./public-site.md#nhãn-vòng-trên-site-phase-05).

## Walkover treo

Trận có `resultType = WALKOVER`, `status = SCHEDULED`, và `winnerSide` trỏ vào phía còn trống là **walkover treo** (`knockout-walkover.ts`).

- VĐV rút vẫn đứng ở phía của mình. Người thắng là ai được đẩy vào phía trống.
- Khi đối thủ được đẩy vào, `settleDeferredWalkover` chuyển trận sang `OFFICIAL` (có `officialAt`), đẩy người thắng lên trận kế, và lặp lại nếu trận kế cũng treo.
- Walkover treo chưa tính là đã đấu. `publish` hoàn tất các walkover còn treo (`settlePendingWalkovers`).
- Bỏ công bố rồi đổi chỗ: walkover treo đi theo VĐV đã rút, không ở lại ô cũ (`draw-derived-sync.ts`).
- **Phase 07.** `advanceWinner` (chốt tỷ số) gọi `settleDeferredWalkover` khi đẩy người thắng vào trận kế. Trận treo không nhận kết quả nhập tay (409 `MATCH_NOT_READY`). Đoạn code mới nào đưa VĐV vào một phía trận cũng phải gọi hàm này.

## Khóa và đồng thời

Thứ tự khóa cố định, mọi đường ghi phải đi theo:

| Thứ tự | Khóa | Ai lấy |
|---|---|---|
| 1 | Advisory lock theo import (phase 05) | Commit import |
| 2 | Dòng `SubEvent`, `FOR UPDATE` | Mọi thao tác ghi draw (`loadDrawLocked`, `generate`), ghi entry, bulk, merge, sửa luật nội dung |
| 3 | Dòng `Draw`, `FOR UPDATE` (`lockDraw`) | Mọi thao tác ghi nhánh. `loadDrawLocked` kiểm `expectedVersion` sau khi khóa |
| 4 | Dòng `Group` theo `id` tăng dần (`lockGroups`) | Thao tác bảng, rút lui bảng, phá hòa, recompute |
| 5 | Dòng `Player` (phase 05) | Entry và merge. Draw không lấy khóa Player |
| 6 | `PlayerClaim` / `Registration` (`lockPlayerClaimForUpdate`, `lockRegistrationForUpdate`, `lockApprovedClaimsForShare`) | Duyệt, từ chối, hủy đăng ký trực tuyến và merge VĐV. Sau khóa Player (share). Xem [online-registration](./online-registration.md#khóa-và-đồng-thời) |
| 7 | `EventMatchCounter` (upsert, khóa dòng) | Cấp `matchNo`. Lấy sau cùng, không tạo vòng chờ |

- `lockPublicUserForUpdate` (`PublicUser`) chỉ là khóa đầu tiên của giao dịch tạo yêu cầu nhận hồ sơ của người xem. Không lấy khóa này sau khóa Draw.
- Duyệt đăng ký trực tuyến vào nội dung có bất kỳ `Draw` nào không ở `DRAFT` (đã công bố) bị từ chối 409 `SUB_EVENT_DRAW_LOCKED`. Nội dung chỉ có nháp thì được duyệt, admin thấy cảnh báo phải bốc thăm lại.

- **Phase 06 không khóa dòng `Match`.** Trận chỉ được ghi trong lúc đang giữ khóa `Draw` (hoặc `Group` với trận bảng). Phase 07 khóa `Match` sau `Group`, xem [match-results](./match-results.md#khóa-và-đồng-thời).
- Rút VĐV ở QUALIFYING có thể khóa thêm nhánh MAIN (`cascadeToMain`). Lấy sau khóa SubEvent và Draw của nhánh gốc, nên không tạo chu trình.
- Lỗi xung đột phiên bản: 409 `DRAW_VERSION_CONFLICT` kèm `currentVersion` (xem [code-standards](./code-standards.md#bốc-thăm-và-vòng-bảng-phase-06)).

## Khóa luật sau bốc thăm (phase 02)

Khi một nội dung đã có nhánh, luật thi đấu của nội dung và của các danh mục nó dùng không đổi được nữa. Trận đã đấu hoặc sắp đấu theo luật đang có, nên đổi luật giữa chừng sẽ làm sai kết quả đã ghi.

**Nội dung thi đấu** (`PATCH /admin/events/:eventId/sub-events/:id`). Trường luật gồm `format`, `matchFormatId`, `groupScoringRuleId`, `hasQualifying`.

| Tình trạng nội dung | Gửi trường luật khác giá trị đang lưu |
|---|---|
| Chưa có nhánh | Được. Server resolve thể thức và luật mặc định như trước |
| Có nhánh nháp (kể cả sau “Bỏ công bố” hoặc “Bốc thăm lại”) | 409 `SUB_EVENT_HAS_DRAFT_DRAW` |
| Có nhánh đã công bố | 409 `SUB_EVENT_RULES_LOCKED` |

- Các trường khác (tên, tên tiếng Anh, thứ tự, số VĐV tối đa, bảng xếp hạng) vẫn sửa được.
- Gửi đúng giá trị đang lưu không bị 409: server so sánh giá trị, không xét việc có gửi trường hay không.
- Khi khóa, server bỏ trường luật khỏi dữ liệu ghi, nên giá trị `null` cũ không bị resolve lại.
- Lỗi trả `fields` theo từng trường bị đổi, cùng một lý do.
- Sửa luật đồng thời với sinh nhánh: server khóa dòng `SubEvent` (`FOR UPDATE`) trước, đọc lại nhánh rồi mới ghi. Thứ tự này khớp với sinh nhánh (xem [Khóa và đồng thời](#khóa-và-đồng-thời)).

**Đường đi khi cần đổi luật:**
- **Chỉ có nháp:** bấm “Xóa bản nháp” ở tab Bốc thăm (`DELETE /draws/:id?expectedVersion=N`, quyền `tournaments.delete`). Bản nháp bị xóa hẳn. Sau đó sửa thể thức rồi bốc thăm lại. Bốc thăm lại không mở khóa, vì nhánh nháp vẫn còn.
- **Đã công bố:** không đổi luật của nội dung. Muốn đổi thể thức cho một vòng, dùng thể thức ghi đè theo vòng (`PATCH /rounds/:id`) trên tab Bốc thăm, với vòng loại trực tiếp. Đây là đường đổi thể thức giữa giải.

**Danh mục dùng chung:** một thể thức hoặc luật đang được dùng (nội dung có nhánh, nhánh có `matchFormatId`/`groupScoringRuleId`, hoặc vòng ghi đè) bị khóa các trường tính kết quả:

| Danh mục | Trường bị khóa | Mã 409 |
|---|---|---|
| Thể thức trận (`MatchFormat`) | `bestOf`, `pointsPerGame`, `winBy` | `MATCH_FORMAT_LOCKED` |
| Luật vòng bảng (`GroupScoringRule`) | `pointsWin`, `pointsLoss`, `pointsWalkoverLoss`, `pointsUnfinishedLoss`, `pointsDisqualifiedLoss`, `unfinishedMatchScoring`, `awardedGamePoints`, `tiebreakers`, `autoDrawLots` | `GROUP_SCORING_RULE_LOCKED` |

- Các trường còn lại vẫn sửa được. Hết khóa khi không còn nội dung hay nhánh nào dùng.
- API trả `rulesLocked: true|false` cho admin. Admin hiện một cảnh báo chung và vô hiệu hóa các ô luật; nút Lưu vẫn còn.
- Xóa thể thức đang được nội dung, nhánh hoặc vòng ghi đè dùng → 409 `IN_USE` với `dependants: { subEvents, draws, rounds }`. Một thể thức chỉ dùng cho vòng ghi đè không còn bị xóa lặng lẽ làm vòng đó quay về thể thức của nội dung.

Trong code: `sub-event-rules-lock.ts` (`resolveRuleUpdate`) và `common/crud/rule-catalog-lock.ts` (catalog). Chi tiết quy ước: [code-standards](./code-standards.md#khóa-luật-khi-đã-bốc-thăm-phase-02).

## Truất quyền, bốc thăm tự động và xếp tay (V2, 02d)

Hai công tắc trên luật vòng bảng (`GroupScoringRule`). Luật có sẵn không đổi hành vi: mặc định là `null` và `false`, và deploy không sửa luật nào.

| Trường (nhãn trong admin) | Mặc định | Tác dụng |
|---|---|---|
| `pointsDisqualifiedLoss` (Điểm khi bị truất quyền) | `null`: tính như trận dang dở (`pointsUnfinishedLoss`, như trước V2) | Điểm của bên thua trận `DISQUALIFIED`. Luật ITTF/VN đặt `0`. Giới hạn 0–100 |
| `autoDrawLots` (Tự bốc thăm khi vẫn hòa) | `false`: BTC xếp tay | Khối còn hòa sau mọi tiêu chí được bốc thăm, khi bảng đã đấu xong |

**Bốc thăm chỉ chạy khi đủ bốn điều kiện:**
- Bảng đã đấu xong: mọi trận không bị hủy và không phải BYE đều `OFFICIAL`, và có ít nhất một kết quả được tính. Bảng mà mọi trận đều bị hủy vẫn xếp tay.
- Luật có tiêu chí `DRAW_OF_LOTS`, đứng cuối danh sách. Bật `autoDrawLots` mà thiếu tiêu chí, hoặc tiêu chí không đứng cuối, thì API trả 422 kèm `fields.autoDrawLots`, với một trong hai thông báo: “Thêm tiêu chí “Bốc thăm” vào danh sách tiêu chí trước” hoặc “Đưa tiêu chí “Bốc thăm” xuống cuối danh sách, vì các tiêu chí sau nó không còn được xét”. Kiểm trên luật sau khi gộp với dữ liệu hiện có.
- Công tắc `autoDrawLots` đang bật.
- Khối không có thứ hạng nhập tay hợp lệ. Thứ hạng nhập tay thắng bốc thăm.

**Kết quả:**
- **Bảng chưa đấu xong:** không bốc. Khối hòa giữ hạng tạm dùng chung và cờ `needsManualTiebreak`, BTC xếp tay như trước.
- **Bảng đã đấu xong và đủ điều kiện:** mỗi VĐV của khối có một hạng liên tiếp và `GroupStanding.byLot = true`. Thứ tự bốc là hàm thuần của `randomSeed` của nhánh, mã bảng, hạng đầu của khối và tập VĐV trong khối (cùng cách với xếp hạng suất tốt nhất ở [mục W5](#xếp-hạng-suất-tốt-nhất-q4-q5)), nên cùng dữ liệu cho cùng kết quả, và thứ tự nhập không ảnh hưởng.
- **Audit `group.autoLot`** (nhãn “Bốc thăm tự động thứ hạng bảng”) ghi thứ tự bốc theo hạng. Chỉ ghi khi kết quả bốc khác lần trước; tính lại mà không đổi thì không ghi thêm. Audit không chứa seed.

**Điểm xếp hạng.** Hạng bốc thăm được ghi vào `GroupStanding.rank` và đi vào điểm xếp hạng `GROUP-n` như mọi hạng khác. Trước đây một khối hòa không tranh suất đi tiếp giữ hạng chung và cùng điểm; nay mỗi người có hạng và điểm riêng theo kết quả bốc. Đây là cách ITTF. Chủ dự án chưa xác nhận (câu hỏi M1, còn mở).

**Xếp tay (admin).** Thẻ bảng ở `group-card.tsx` hiện dòng “Có thứ hạng đang xếp bằng bốc thăm tự động” khi các khối đã được bốc và không còn khối nào cần xếp tay. Nút “Xếp tay” mở `manual-tiebreak-modal.tsx`:
- Hộp thoại chỉ liệt kê khối bốc thăm và khối còn hòa. Mỗi khoảng hạng liền nhau được kiểm riêng.
- Nhập hạng khác để thay kết quả bốc. Hạng tay hợp lệ thắng bốc thăm, và `byLot` của khối đó tắt.
- Các dòng không hiện trong hộp (đã có hạng tay từ trước) được gửi lại kèm hạng cũ. Lưu một khối không làm mất thứ tự tay của khối khác.

**Hiển thị công khai.** Nhãn “Bốc thăm” (`groups.lotMark`) nằm trong ô hạng khi màn hình rộng hơn 640 px, và dưới tên VĐV khi 640 px trở xuống. Bảng có nhãn có chú thích “Có thứ hạng xếp bằng bốc thăm tự động.” (`groups.lotNote`). Bảng suất tốt nhất chỉ hiện nhãn khi đã chốt; bảng tạm không có nhãn.

**Giới hạn đã biết:**
- Hai khối bốc thăm liền nhau cùng điểm hiện thành một khoảng hạng (ví dụ “hạng 1–4”). Lưu thứ tự xếp chéo giữa hai khối bị API từ chối (`INVALID_MANUAL_RANKS`); xếp lại từng khối riêng thì được.
- Seed của nhánh nằm trong audit của nhánh. Ai đọc được audit nhánh đoán được kết quả bốc. Cùng mô hình với bảng suất tốt nhất; chấp nhận vì chỉ người có quyền audit đọc được.

**Triển khai.** BTC chọn luật ITTF/VN cho nội dung trước khi bốc thăm. Luật đã khóa sau bốc thăm (xem [khóa luật](#khóa-luật-sau-bốc-thăm-phase-02)), nên đổi công tắc phải làm trước đó. Các bước deploy: [deployment-guide](./deployment-migration-runbooks.md#migration-v2-nhóm-a-2026-12-05).

## Tách đơn vị và hạt giống rắn (V2, 02b)

Hai công tắc của nhánh `GROUP`, cả hai tắt mặc định. Khi tắt, `allocateGroups` chạy vòng lặp cũ với cùng lượt gọi RNG, nên bốc lại theo seed cũ cho cùng kết quả (được khóa bằng golden test).

| Công tắc | Cột | Mặc định | Ý nghĩa |
|---|---|---|---|
| Cách xếp hạt giống | `Draw.groupSeedingMode`: `POT_ORDER` hoặc `SNAKE` | `POT_ORDER` | `POT_ORDER`: pot 1 vào A..G theo thứ tự, các pot sau xáo trộn. `SNAKE`: hạt giống đi theo hàng rắn |
| Tách đơn vị | `Draw.separateByUnit` | `false` | Rải VĐV cùng `Entry.unitId` qua các bảng |

**Hạt giống rắn.** Mỗi bậc hạt giống bốc ngẫu nhiên trong các bảng của bậc đó. Bậc là 1 | 2 | 3–4 | 5–8 | 9–16… và bị cắt ở cuối hàng rắn (`tiersOf` trong `group-snake-allocation.ts`), để mỗi bảng có đúng một hạt giống mỗi hàng. Ví dụ G = 3: 1 | 2 | 3 | 4 | 5–6 | 7–8 | 9 | 10–12. Hạt giống không rời bậc của mình. VĐV không có hạt giống được xếp vào các ô còn lại.

**Tách đơn vị.** Chỉ VĐV có đơn vị mới va chạm. Mức tối thiểu (floor) là `Σ max(0, n_u − G)`, với `n_u` là số VĐV của đơn vị `u` và `G` là số bảng (`unitCollisionFloor` trong `unit-spread.ts`). Số va chạm của một bảng là tổng `c − 1` với mỗi đơn vị có `c` VĐV trong bảng.

- `POT_ORDER`: `group-pot-unit-allocation.ts` xếp từng pot; pot 1 giữ A..G, pot cuối lẻ được nhắm tới mọi bảng.
- `SNAKE`: `allocateSnake` rải VĐV trong bậc của hạt giống (và các ô còn lại với VĐV không hạt giống).
- Thử lại: `bestOfUnitAttempts` (`group-unit-attempts.ts`) chạy tối đa 16 lần trên cùng RNG, số lần = `clamp(floor(2000 / số VĐV), 2, 16)`. Dừng khi đạt floor, giữ kết quả ít va chạm nhất. Thứ tự lượt gọi RNG cố định nên seed vẫn tái lập được.

**Xem trước và cảnh báo.** Nhánh GROUP trả `unitOutlook` (`draw-unit-outlook.ts`): `total`, `withUnit`, `floor`, và `crowded` (đơn vị có nhiều VĐV hơn số bảng, lớn nhất trước). Admin hiện cảnh báo khi công tắc tách đơn vị bật. Sau khi bốc, `unitWarnings` chỉ phát khi công tắc bật và có va chạm:

| Mã | Điều kiện | Nghĩa |
|---|---|---|
| `UNIT_SEPARATION_RELAXED` | Va chạm bằng floor | Không tránh được: có đơn vị nhiều VĐV hơn số bảng |
| `UNIT_SEPARATION_INCOMPLETE` | Va chạm lớn hơn floor | Còn tránh được, nhưng hạt giống hoặc vị trí cố định chặn |

Bản ghi audit bốc thăm ghi thêm `unitCollisions` và `unitCollisionFloor`. Trong admin, thẻ bảng hiện "Trùng đơn vị" (mọi VĐV trùng đều có đơn vị), "Trùng đơn vị / CLB" (lẫn lộn) hoặc "Trùng CLB" (`same-club-groups.ts`).

**Giới hạn đã biết.** Với `POT_ORDER` và tách đơn vị, pot 1 giữ cố định trên A..G theo spec, nên kết quả có thể cao hơn floor và cảnh báo là `UNIT_SEPARATION_INCOMPLETE`. Chủ dự án đã quyết định (2026-12-06) giữ pot 1 cố định như spec; muốn tách đơn vị tốt nhất thì dùng `SNAKE`.

## Ghim hạt giống và tách đơn vị nhánh chính (V2, 02c)

Bốn phần: ghim hạt giống trước khi bốc, nút số hạt giống 2/4/8/16, tách đơn vị cho nhánh chính (MAIN), chia đều BYE theo nửa nhánh. Khi không bật công tắc và không ghim, bốc thăm cho cùng kết quả như trước 02c. Migration 37 `20261206110000_add_draw_pins_and_bye_balance` chỉ thêm cột (xem [architecture-data-and-media](./architecture-data-and-media.md#migration-v2-nhóm-c-2026-12-06)).

| Thiết lập | Cột | Mặc định | Áp dụng cho |
|---|---|---|---|
| Ghim hạt giống | `Draw.pins` (JSONB) | `null` | MAIN (không lấy từ bảng) và GROUP chỉ khi `SNAKE` |
| Chia đều BYE cho hai nửa nhánh | `Draw.balanceByesByHalf` | `false` | MAIN không lấy từ bảng |
| Tách đơn vị | `Draw.separateByUnit` | `false` | Thêm MAIN (02b đã có GROUP) |

QUALIFYING không nhận pin và bỏ qua cả ba công tắc; phản hồi trả `pins: null` và `balanceByesByHalf: false`.

### Ghim hạt giống

Body của xem trước và bốc thăm nhận `pins` (tối đa 64). Mỗi pin là một trong hai dạng:

| Dạng | Áp dụng | Ý nghĩa |
|---|---|---|
| `{ entryId, position }`, `position` nguyên từ 1 | MAIN | Đặt hạt giống vào ô `position` của nhánh |
| `{ entryId, group }`, `group` một chữ in hoa `A`–`Z` | GROUP, `SNAKE` | Đặt hạt giống vào bảng `group` |

Kiểm tra trước khi bốc (`draw-pins.ts`):

| Mã | HTTP | Khi nào | Thông báo |
|---|---|---|---|
| `PINS_NOT_SUPPORTED` | 422 | Nhánh vòng loại, hoặc MAIN lấy người đi tiếp từ bảng | "Nhánh này không ghim hạt giống được." |
| `PINS_REQUIRE_SNAKE` | 422 | GROUP không chọn cách xếp `SNAKE` | "Ghim vào bảng chỉ dùng với cách xếp Rắn (ITTF)." |
| `INVALID_PIN` | 422 | Có pin sai; lỗi gắn vào `fields["pins.<i>"]` | "Có hạt giống được ghim không hợp lệ." |

Lỗi từng pin (`fields["pins.<i>"]`):

| Thông báo | Điều kiện |
|---|---|
| "VĐV không có trong danh sách bốc thăm" | VĐV không phải VĐV đã xác nhận của nội dung này |
| "Chỉ ghim được hạt giống" | VĐV không có hạt giống; MAIN cần số hạt giống trong `seedCount` |
| "VĐV được ghim hai lần" | Một VĐV xuất hiện hai lần |
| "Vị trí ngoài nhánh (1–{size})" | MAIN: `position` lớn hơn kích thước nhánh |
| "Hai hạt giống cùng một vị trí" | MAIN: hai pin cùng `position` |
| "Không có bảng {code}" | GROUP: bảng không tồn tại |
| "Bảng {code} vượt số VĐV vì ghim quá nhiều hạt giống" | GROUP: ghim làm bảng vượt sức chứa |

**Trong bốc thăm.** Pin không dùng thêm số ngẫu nhiên, nên không ghim thì bốc y như trước.

- MAIN: hạt giống được bốc theo luật rồi mới áp pin như một phép đổi chỗ. Nếu ô ghim không nằm trong các ô theo luật của hạt giống đó (`seedTierPositions`), hạt giống vẫn vào ô ghim, ô theo luật của nó được trả lại cho phần bốc còn lại, và sinh cảnh báo `PIN_OFF_PATTERN`.
- GROUP `SNAKE`: hạt giống ghim vào một bảng còn chỗ trong bậc của mình. Nếu bảng ghim nằm ngoài bậc, hoặc đã có một hạt giống cùng bậc khác ghim vào bảng đó, hạt giống bỏ mục tiêu của chính nó và sinh `PIN_OUTSIDE_TIER`. Ghim quá số VĐV của một bảng bị từ chối `INVALID_PIN`.
- Pin được lưu vào `Draw.pins` và ghi trong audit `draw.generate`. Bản nháp có pin được mở lại với pin đã điền sẵn.

**Bỏ pin khi không còn hợp lệ (admin).** Wizard bỏ pin mà người dùng không tự bỏ trong ba trường hợp, rồi hiện một thông báo:

- Đổi thông số làm pin không còn vừa (số hạt giống nhỏ hơn hạt giống đã ghim, hoặc số bảng nhỏ hơn bảng đã ghim): bỏ trước khi xem trước (`keepFittingPins`).
- Xem trước bị từ chối `INVALID_PIN` khi không ở bước hạt giống: bỏ đúng các pin bị nêu trong `fields` (hoặc tất cả), rồi xem trước lại.
- Mở lại từ bản nháp: nếu lần xem trước đầu bị từ chối vì `INVALID_PIN`, `INVALID_SEED` hoặc `PINS_REQUIRE_SNAKE`, wizard thử lại một lần không kèm pin và số hạt giống của bản nháp. Lỗi `GROUP_TOO_LARGE` cũng bỏ pin cùng số bảng (`draw-preview-fallback.ts`).

Thông báo: "Đã bỏ ghim của {tên} vì không còn hợp lệ với thông số mới." (hoặc "Đã bỏ các ghim không còn hợp lệ." khi không rõ tên). Khi mở lại bỏ cả số hạt giống của bản nháp, thêm " Số hạt giống trở về mặc định.".

### Nút số hạt giống nhanh

Chỉ MAIN. Bốn nút "2", "4", "8", "16" nằm dưới ô "Số hạt giống", `aria-label` là "Đặt {n} hạt giống". Nút bị tắt khi `n` lớn hơn `max(1, kích thước nhánh / 2)` hoặc lớn hơn số VĐV. Ô số vẫn nhập được số khác. Không có trường mới trong API: đây chỉ là lối tắt trên giao diện.

### Tách đơn vị nhánh chính (MAIN)

Công tắc "Tách VĐV cùng đơn vị" (`Draw.separateByUnit`) nay áp dụng cho MAIN không lấy từ bảng. Thứ tự: hạt giống (và pin) trước, rồi mới tách đơn vị; BYE đặt sau đó.

- Hạt giống từ 3 trở lên được bốc lại trong các ô của chính bậc của họ (`separateSeedTiers`). Hạt giống 1–2 và hạt giống đã ghim không đổi chỗ.
- VĐV không có hạt giống được xếp vào ô trống theo chi phí: mỗi cặp cùng đơn vị tốn `4^(R − meetRound)`, với `R` là số vòng và `meetRound(p, q)` là vòng đầu tiên hai ô gặp nhau (vòng 1 là vòng đầu). Cặp cùng đơn vị gặp nhau càng sớm càng tốn. Sau đó đổi chỗ để giảm chi phí (`spreadInBracket`).
- Audit ghi `unitCost` và `unitFirstRoundPairs`.
- Nếu còn cặp cùng đơn vị gặp nhau ở vòng đầu, sinh cảnh báo `UNIT_SEPARATION_FIRST_ROUND`.

Với nhánh chính lấy người đi tiếp từ bảng (group-fed), công tắc cùng tên làm việc khác: khi điền suất nhất/nhì bảng lần đầu, hai ô `GROUP_PLACE` cùng suất, cùng nửa nhánh, khác bảng được đổi chỗ cho nhau, nhưng chỉ khi không làm xấu bố cục bảng (`groupLayoutIssues`) và giảm chi phí đơn vị. Suất 1 (nhất bảng) không đổi. Các đổi chỗ được ghi `unitExchanges` trong audit `draw.placeGroupQualifiers`. Nhánh này hiện: "Hạt giống và luật nhất–nhì cùng bảng được ưu tiên trước, rồi mới tách đơn vị." Nhánh chính thường hiện: "Hạt giống được ưu tiên trước, rồi mới tách đơn vị."

### Cảnh báo sau khi bốc

| Mã | Nhánh | Điều kiện | Nhãn trong admin |
|---|---|---|---|
| `PIN_OFF_PATTERN` | MAIN | Có hạt giống ghim ngoài ô theo luật | "Có hạt giống được ghim ngoài vị trí theo luật" |
| `PIN_OUTSIDE_TIER` | GROUP | Có hạt giống ghim vào bảng ngoài bậc của mình | "Có hạt giống được ghim vào bảng ngoài nhóm hạt giống của mình" |
| `UNIT_SEPARATION_FIRST_ROUND` | MAIN | Còn cặp cùng đơn vị gặp nhau ở vòng đầu | "Có VĐV cùng đơn vị gặp nhau ngay ở vòng đầu nhánh chính" |

GROUP giữ `UNIT_SEPARATION_RELAXED` và `UNIT_SEPARATION_INCOMPLETE` của 02b. Cảnh báo chỉ có trong phản hồi của bốc thăm thật và trong audit `draw.generate`; xem trước không trả cảnh báo.

### Chia đều BYE theo nửa nhánh (MAIN)

Công tắc "Chia đều BYE cho hai nửa nhánh" (`Draw.balanceByesByHalf`), chỉ MAIN không lấy từ bảng. Mỗi nửa nhận tối đa `ceil(số BYE / 2)`. BYE vẫn dành cho hạt giống cao nhất; khi một nửa đã đủ, BYE chuyển sang hạt giống kế tiếp của nửa còn lại. Kết quả: hai nửa chênh nhau tối đa 1 BYE.

Khi bật công tắc và có pin, nếu pin làm không đặt được BYE theo mức này thì trả 422 `CANNOT_PLACE` với thông báo "Không chia đều BYE được với các ghim này; bỏ bớt ghim hoặc tắt chia đều BYE.". Không có pin thì không có thông báo riêng này.

### Giới hạn đã biết (02c)

- Pin chỉ nhận VĐV có hạt giống. Ghim VĐV không hạt giống bị từ chối.
- Với bật chia đều BYE và pin, một số bố cục bị từ chối (xem trên) dù không có pin thì vẫn đặt được.
- Nhánh chính lấy từ bảng: nếu mở lại làm trống mọi ô `GROUP_PLACE`, lần xếp sau sẽ chạy đổi chỗ đơn vị lại trên nhánh đã công bố. Chấp nhận, chưa có chặn.
- `FIRST_ROUND_REMATCH` được đếm trước khi đổi chỗ, nên có thể báo cao hơn thực tế.

## Thể thức đi tiếp và trận tranh hạng Ba (W5)

Phạm vi trên `main` (plan 261130, nhóm P–T: đủ 10 phase 27a–29c, 27d, 27e, 28b, 29b). Phần site công khai (27e) ghi ở [public-site](./public-site.md#bảng-suất-tốt-nhất-và-trận-tranh-hạng-ba-w5-p27e).

### Đi tiếp và suất tốt nhất

| Thiết lập | Ý nghĩa | Kiểm tra |
|---|---|---|
| `advancePerGroup` (1–4) | VĐV đi tiếp mỗi bảng: 1 = nhất bảng, 2 = thêm nhì, 3 = thêm hạng 3, 4 = thêm hạng 4 | DTO 1–4. `ADVANCE_TOO_LARGE` khi không nhỏ hơn số VĐV của bảng nhỏ nhất |
| `bestPlacedCount` (chỉ nhánh GROUP) | Số suất “hạng kế tiếp” tốt nhất (hạng `advancePerGroup + 1`) đi tiếp, xếp hạng qua mọi bảng | Từ 0 đến số bảng − 1. `BEST_PLACED_TOO_MANY` khi vượt |

- Số suất vào nhánh chính = số bảng × `advancePerGroup` + `bestPlacedCount`.
- `bestPlacedCount` lưu trên nhánh GROUP. Nhánh MAIN sinh từ bảng đọc giá trị đó; cột `bestPlacedCount` của MAIN để `NULL`, còn `params` của MAIN vẫn ghi số này.
- Giá trị “không có suất tốt nhất” là `NULL`, không lưu `0`. Cột có CHECK `> 0` (xem [code-standards](./code-standards.md#database-và-migration)).
- Mặc định `draw.defaultAdvancePerGroup` (1–4, mặc định 2, [auth-and-rbac](./auth-and-rbac.md#cài-đặt-vận-hành-settings)) chỉ là giá trị khởi đầu. Khi request không gửi `advancePerGroup`, server dùng `min(cài đặt, số VĐV của bảng nhỏ nhất − 1)`, tối thiểu 1 (`clampDefaultAdvance`). Bảng nhỏ hơn 3 VĐV thì không kẹp. Giá trị gửi tường minh không bị kẹp: vượt quá thì 422.

### Xếp suất bảng vào nhánh chính

Quy tắc (Q6, `placeGroupsInKnockout`):

| Quy tắc | Nội dung |
|---|---|
| Nửa nhánh | Nhất và hạng 4 của một bảng cùng nửa nhánh; nhì và hạng 3 nằm nửa còn lại |
| Quý | Khi nhánh đủ lớn (từ 8 ô), các VĐV cùng bảng nằm ở quý khác nhau nếu có thể. Nếu không giữ được, kết quả đánh dấu `relaxed` và audit ghi `separationRelaxed` |
| Vòng đầu | Hai VĐV cùng bảng không gặp nhau ở vòng đầu. Quy tắc này không áp dụng khi chỉ có một bảng |
| BYE | Nhất bảng được BYE trước. Hình 2 bảng × 3 suất không có cách nào vừa giữ quy tắc vừa cho nhất bảng BYE (đã kiểm toàn bộ), nên ở hình đó quy tắc được giữ và nhất bảng không có BYE |
| Suất tốt nhất | Đặt đối diện với nhất bảng khi có thể. Chỉ ở các hình đã chứng minh bắt buộc thì suất tốt nhất mới đối mặt BYE |
| Replay | Một hoặc hai suất và không có suất tốt nhất: giữ nguyên cách sinh cũ, cùng seed cho cùng kết quả (golden test) |

- Khi engine không tìm được cách xếp, khi sinh nhánh API trả 422 `CANNOT_PLACE_GROUPS` với dòng “Không xếp được các bảng vào nhánh với thể thức này (bảng A, B). Hãy bốc thăm lại.” (phần “(bảng …)” chỉ có khi engine nêu được tên bảng). Tên bảng lấy từ trường có kiểu `DrawParamsError.details.groups` của engine, không đọc từ câu tiếng Anh, và được trả lại trong khóa `groups` của phản hồi. Preview chỉ kiểm số lượng, nên không báo lỗi này. Ví dụ đã kiểm: 2 bảng × 3 suất, nếu cả hai nhất bảng cùng có BYE thì các quy tắc không giữ được (nhì và hạng 3 phải gặp nhau). Engine tránh cách bố trí đó, nên lỗi này chỉ xảy ra khi không còn cách xếp nào khác.
- Nhánh sinh ở quy mô lớn (từ 129 VĐV, nhánh 256 ô): trước W5 lỗi 500 vì liên kết trận không hoãn được FK. Sửa: ghi các dòng trận theo chunk từ sau ra trước (`draw-persistence.service.ts`).

### Xếp hạng suất tốt nhất (Q4, Q5)

Engine `rankBestPlaced` được API gọi qua `loadBestPlaced` (`apps/api/src/modules/groups/best-placed-loader.ts`):

1. Đã đấu xếp trước; chưa đấu xếp sau.
2. Điểm trung bình mỗi trận đã đấu (so sánh trên mỗi trận, nên bảng khác số VĐV vẫn công bằng).
3. Tỷ lệ ván, rồi tỷ lệ điểm, rồi số ván thắng trên mỗi trận. Thứ tự này cố định (Session 4, Q4), không theo luật của bảng, vì các VĐV ở các bảng khác nhau chưa gặp nhau.
4. Còn hòa: bốc thăm tự động (Q5). Khóa bốc thăm lấy từ `randomSeed` của nhánh GROUP, ghép thêm `:best-placed`. Cùng đầu vào cho cùng thứ tự.
5. Cột “bốc thăm” (`byLot`) chỉ đánh dấu khi mọi bảng đã đấu xong và quyết định xong (`final`). Khi chưa xong, thứ tự chỉ là tạm.

Ứng viên và hiển thị:

- Ứng viên của một bảng là VĐV đứng hạng `advancePerGroup + 1` theo BXH mới tính. VĐV đã rút không là ứng viên, trừ khi đã giữ suất tốt nhất trong nhánh chính (xem [Đóng băng khi đã xếp](#đóng-băng-khi-đã-xếp-w5)).
- Bảng chưa tính BXH lần nào (mọi hạng lưu đều `NULL`) chưa có ứng viên.
- Bảng xếp hạng suất tốt nhất chỉ hiện dòng khi mọi bảng đã có ứng viên (`visibleBestPlacedRows`). Admin và site dùng cùng quy tắc.
- `qualified` được lưu trên dòng BXH của ứng viên đã chọn (`best-placed-sync.ts`), chạy sau mỗi lần tính lại bảng. `true` khi bảng đã chốt và VĐV được chọn, `false` ở các trường hợp còn lại.
- Nhãn “Bốc thăm” (`byLot`) chỉ có khi đã chốt. Chưa chốt thì mọi thứ tự chỉ là tạm.

### Gán suất tốt nhất vào ô

Engine `assignBestPlaced` được gọi từ `fillBestPlaced` (`apps/api/src/modules/draws/best-placed-fill.ts`), khi xếp người đi tiếp:

- Gán theo nghiệm chi phí nhỏ nhất. Thứ tự ưu tiên chi phí: gặp lại vòng đầu, rồi sai nửa nhánh với bảng của VĐV, rồi chung quý.
- Một lần đổi chỗ (`exchanges`) chỉ có ở lần xếp đầu tiên, khi chưa có VĐV nào của bảng nằm trong ô bảng (`allowExchange`). Đổi chỗ chỉ được chấp nhận nếu không còn gặp lại vòng đầu và không lệch nửa nhánh của suất bảng. `exchanges[].from` có thể là ô bảng (đổi chỗ cùng hạng), không chỉ ô tốt nhất (theo báo cáo review P28a).
- Nếu vẫn còn gặp lại vòng đầu không khắc phục được (`firstRoundClashes > 0`), API trả cảnh báo `FIRST_ROUND_REMATCH`. Các hình M = 1 không khắc phục được được ghim trong `best-placed-real-layouts.test.ts`: N = 1 với G = 2/4/8/16; N = 2 với G = 2/3/4/8/16; N = 3 với G = 2/3; N = 3 với G = 6/11 tùy seed. Muốn kiểm đổi chỗ thì dùng hình khả thi, ví dụ N = 2, G = 5/6/7/9/10.

### Xếp người đi tiếp vào nhánh chính (W5)

`POST /draws/:id/place-group-qualifiers` (`group-qualifier.service.ts`). Khóa theo thứ tự: nhánh MAIN, rồi các bảng (xem [Giới hạn đã biết](#giới-hạn-đã-biết-w5) về thứ tự khóa).

**Từ chối trước khi ghi:**

| Điều kiện | Mã | HTTP |
|---|---|---|
| Nhánh không phải MAIN, hoặc nội dung không có vòng bảng | `KIND_NOT_ALLOWED` | 422 |
| Nhánh chính không còn ô `GROUP_PLACE` hoặc `BEST_PLACED` | `NO_GROUP_PLACE_SLOTS` | 409 |
| Chưa có nhánh bảng | `GROUP_DRAW_MISSING` | 409 |
| Còn bảng chưa đấu xong, không có suất tốt nhất | `GROUPS_NOT_FINISHED` (`pendingGroups`) | 409 |
| Còn bảng chưa đấu xong, có suất tốt nhất | `BEST_PLACED_NOT_FINAL` (`pendingGroups`) | 409 |
| Còn bảng hòa cần xếp tay ở suất đi tiếp (áp dụng cả khi có suất tốt nhất) | `MANUAL_TIEBREAK_PENDING` (`groups`) | 409 |
| Có suất tốt nhất, mọi bảng đã đấu xong nhưng hạng tốt nhất còn hòa chưa chốt (bảng `undecidedGroups`) | `BEST_PLACED_NOT_FINAL` (`groups`) | 409 |
| Không đủ ứng viên để lấp suất tốt nhất | `BEST_PLACED_SHORT` | 409 |

- Lời `BEST_PLACED_NOT_FINAL`: “Chưa xếp được hạng {N} tốt nhất: {lý do}.” Lý do là “còn bảng chưa đấu xong” hoặc “bảng A, C còn hòa cần xếp tay”. Chỉ xếp khi suất tốt nhất đã chốt (`final`), nên bảng chưa xong không được xếp theo thứ tự tạm.
- Lời `BEST_PLACED_SHORT`: “Không đủ VĐV hạng {N} tốt nhất để lấp {k} suất (còn {m}) và không thể bỏ trống thêm suất nào mà không gặp suất trống khác”. Phản hồi kèm `slots` và `candidates` (số suất và số ứng viên còn lại) vì hai khóa này nằm trong `DETAIL_KEYS` (`http-exception.filter.ts`).

**Khi ghi:**

1. Mọi ô `BEST_PLACED` được trả về ô trống trước. Lần xếp lại (refill) không giữ VĐV cũ.
2. Suất trống (ô tốt nhất không đủ ứng viên, tức `spareByeSlots`) thành BYE. Không bao giờ có BYE gặp BYE, kể cả với BYE đã có sẵn. Nếu thêm BYE làm nhánh phải dựng lại và nhánh đã khóa cấu trúc, trả 409 `DRAW_STRUCTURE_LOCKED`.
3. Trận vòng đầu thành BYE thì giải phóng ô lịch (`releaseScheduleSlots`, `resultType: 'BYE'`). Nhánh đã công bố thì hoàn tất walkover treo.
4. Ghi audit `draw.placeGroupQualifiers` trong cùng transaction. Nội dung: `version`, `groupDrawId`, `places` (khóa `"A:1"` → `entryId`), và khi có suất tốt nhất: `bestPlaced` (`entryId`, `group`, `rank`, `byLot`), `exchanges` (`from`, `to`), `placementSeed`, `firstRoundClashes`, `spareByeSlots`, `warnings` (khi có).
5. Khi `firstRoundClashes > 0`, phản hồi và audit có `warnings: ["FIRST_ROUND_REMATCH"]`. Admin hiện nhãn “Có VĐV cùng bảng gặp lại nhau ngay ở vòng đầu nhánh chính, thể thức này không tránh được”.

### Đóng băng khi đã xếp (W5)

- Bảng đã có VĐV trong nhánh chính (ô `GROUP_PLACE`) bị khóa: không tính lại BXH, không nhập hạng tay, không rút VĐV của bảng đó. Mã 409 `GROUPS_ALREADY_PLACED`. Kiểm rút VĐV làm dưới khóa bảng, để không lọt khi đang xếp.
- Khi đã có suất tốt nhất trong nhánh chính, mọi bảng của nhánh GROUP bị đóng băng (không chỉ bảng có người vào nhánh): rút VĐV, nhập hạng tay, tính lại đều 409 `GROUPS_ALREADY_PLACED`. Sửa tỷ số làm đổi thứ hạng bảng đã đưa vào, hoặc đổi danh sách suất tốt nhất đã chọn, thì 409 `AMEND_CHANGES_PLACED_RANKS`. Sửa tỷ số không đổi gì vẫn được.
- VĐV đã giữ suất tốt nhất trong nhánh chính, sau đó rút khỏi nhánh chính: vẫn giữ suất đó, không thay bằng ứng viên kế tiếp.
- Mở lại trận bảng: gỡ mọi suất của bảng khỏi nhánh chính, kể cả suất tốt nhất đã vào. Ô trả về `BEST_PLACED`, và xem trước ghi `via: 'SEAT'`.

### Trận tranh hạng Ba

- **Công tắc:** `SubEvent.hasThirdPlaceMatch`, mặc định tắt. Đổi qua `PATCH` nội dung. Được đổi khi chưa có nhánh MAIN. Khi có MAIN nháp: 409 `SUB_EVENT_HAS_DRAFT_DRAW` với “Không đổi được trận tranh hạng Ba khi đã có nhánh chính nháp. Xóa bản nháp nhánh chính ở tab Bốc thăm, đổi cài đặt rồi bốc lại.”. Khi MAIN đã công bố: 409 `SUB_EVENT_RULES_LOCKED` với “Không đổi được trận tranh hạng Ba khi nhánh chính đã công bố. Hủy công bố và xóa nhánh chính trước.”.
- **Cấu trúc:** vòng mã `3P` (`THIRD_PLACE_ROUND_CODE`, nhãn “Tranh hạng Ba”). Số vòng là số vòng cuối + 1. Số trận đặt ngay trước chung kết, nên chung kết vẫn có số trận cao nhất. Hai nguồn `LOSER_OF` lấy từ hai bán kết (bán kết đầu vào vị trí 1, bán kết sau vào vị trí 2).
- **Xuất ra API công khai:** `sections[].thirdPlace`, tách khỏi `rounds` để chung kết vẫn là phần tử cuối của `rounds`.
- **Điều kiện:** nhánh có ít nhất 4 ô và hai bán kết thật. Nhánh 4 ô có BYE thì không đủ. Vi phạm: 422 `THIRD_PLACE_TOO_SMALL` với “Nhánh cần đủ 4 VĐV ở bán kết mới có trận tranh hạng Ba. Tắt “Có trận tranh hạng Ba” trong cài đặt nội dung.”.
- **Xếp hạng:** trận 3P không ảnh hưởng điểm hay giai đoạn. Hai người thua bán kết giữ điểm bán kết. Người rút ở bán kết vẫn là không đấu (no-show), kể cả khi trận 3P có kết quả (`packages/ranking-engine/src/stage-reached.ts`). Xem [architecture-competition-and-public](./architecture-competition-and-public.md#trận-tranh-hạng-ba-và-giai-đoạn-đạt-được-w5).
- **Lịch:** khi xếp tự động, trận 3P được sắp sau hai bán kết và trước chung kết; xem [scheduling](./scheduling.md#trận-tranh-hạng-ba-trong-xếp-tự-động-w5).

### Người thua bán kết và trận 3P khi thi đấu (W5)

- **Xác nhận bán kết:** người thua vào ô `LOSER_OF` của trận 3P (`advanceLoser`). Bán kết kết thúc bằng walkover cũng đưa người thua vào 3P (`settleDeferredWalkover`).
- **Người thua đã rút:** khi vào 3P, người đó bị đánh dấu thua bằng walkover. Nếu đối thủ còn lại chưa rút thì được xử thắng và nhận hạng 3.
- **Cả hai người thua đã rút:** không ai nhận hạng 3. Trận 3P không chuyển sang `OFFICIAL`. Nếu trận có ô lịch, ô được giải phóng và ghi audit `match.schedule.release` với `reason` `THIRD_PLACE_NO_ELIGIBLE_PLAYER`. Trận không có ô lịch thì không có bản ghi audit này.
- **Mở lại bán kết:** người thua gỡ khỏi 3P và ô trở về `LOSER_OF {matchNo}`, không phải `WINNER_OF`. Xem trước trả `via: 'LOSER'`. Mở lại bị chặn khi trận 3P đã đấu (`reopen-impact.ts`).

### Giao diện admin (27d)

- **Thông số bốc thăm (nhánh bảng):** “Số VĐV đi tiếp mỗi bảng” gồm bốn lựa chọn: “Nhất bảng (1)”, “Nhất và nhì bảng (2)”, “Nhất đến hạng 3 (3)”, “Nhất đến hạng 4 (4)”.
- **Số suất tốt nhất:** nhãn “Số suất {hạng N} tốt nhất” (“Số suất nhì bảng tốt nhất” khi đi tiếp 1). Dòng mô tả: “VĐV/cặp đứng thứ {N} có thành tích tốt nhất giữa các bảng được đi tiếp thêm. Để 0 nếu không dùng.”. Nhập từ 0 đến số bảng − 1.
- **Cảnh báo 3P:** khi nhánh bảng có công tắc 3P bật và số người đi tiếp (bảng × đi tiếp + suất tốt nhất) nhỏ hơn 4: “Nội dung có trận tranh hạng Ba, nhưng với thông số này nhánh chính chỉ có {n} người đi tiếp. Cần ít nhất 4 người.”. Không hiện khi xem trước đang lỗi.
- **Công tắc nội dung** (sửa nội dung): “Có trận tranh hạng Ba”, đặt dưới “Có vòng loại”. Chú thích: “Khóa khi nội dung đã có nhánh chính.”, và khi đã khóa “Đã khóa vì nội dung đã có nhánh chính.”. Danh sách nội dung ghi “Có tranh hạng Ba”.
- **Thẻ suất tốt nhất** (dưới các thẻ bảng): tiêu đề “Hạng {N} tốt nhất” hoặc “Nhì bảng tốt nhất”, phải “{k} suất đi tiếp”. Trước khi chốt: “Chốt khi mọi bảng đấu xong.”. Chưa có dòng: “Chưa có xếp hạng”. Dòng được chọn có thẻ “Đi tiếp” (xanh). Dòng xếp bằng bốc thăm có thẻ “Bốc thăm” và chú thích “Bằng chỉ số, xếp bằng bốc thăm.”. Khi các bảng có số VĐV khác nhau: “Bảng có số VĐV khác nhau được so theo điểm và tỷ lệ trên mỗi trận.”.
- **Sơ đồ nhánh:** cột “Tranh hạng Ba” nằm sau “Chung kết”. Nguồn của ô thua bán kết hiện “Thua #{n}”.
- **Mở lại:** ô bán kết thua hiện “trận tranh hạng Ba #{n}” kèm “(người thua bán kết)”.
- **Cảnh báo:** `FIRST_ROUND_REMATCH` có nhãn riêng (`apps/admin/src/api/write-warnings.ts`).
- **Dòng cuối trình chỉnh kết quả:** “và người thắng được đưa vào vòng sau” chỉ hiện khi trận có trận sau. Không hiện ở trận bảng, chung kết hay tranh hạng Ba.

### Mã lỗi W5

| Mã | HTTP | Khi nào |
|---|---|---|
| `ADVANCE_TOO_LARGE` | 422 | `advancePerGroup` không nhỏ hơn số VĐV của bảng nhỏ nhất |
| `BEST_PLACED_TOO_MANY` | 422 | `bestPlacedCount` ≥ số bảng. Thông báo “Số suất {nhì bảng hoặc hạng N} tốt nhất phải ít hơn số bảng.” |
| `THIRD_PLACE_TOO_SMALL` | 422 | Nhánh chưa đủ 4 ô ở bán kết, hoặc bán kết là BYE. Xem trên |
| `CANNOT_PLACE_GROUPS` | 422 | Sinh nhánh từ bảng không xếp được. Chỉ khi sinh, không khi preview |
| `CANNOT_PLACE` | 422 | Lỗi engine (tiếng Anh) khi nhánh không sinh từ bảng. Giữ nguyên mã |
| `INVALID_PARAMS` | 422 | Engine từ chối `advancePerGroup` ngoài 1–4 hoặc `bestPlacedCount` ngoài 0 đến số bảng − 1 |
| `SUB_EVENT_HAS_DRAFT_DRAW`, `SUB_EVENT_RULES_LOCKED` | 409 | Đổi công tắc 3P khi đã có MAIN nháp hoặc đã công bố. Xem trên |
| `NO_GROUP_PLACE_SLOTS`, `GROUP_DRAW_MISSING` | 409 | Xếp người đi tiếp khi nhánh chính không còn ô chờ, hoặc chưa có nhánh bảng |
| `BEST_PLACED_NOT_FINAL` | 409 | Chưa xếp được suất tốt nhất: còn bảng chưa đấu xong (`pendingGroups`) hoặc bảng còn hòa (`groups`) |
| `BEST_PLACED_SHORT` | 409 | Không đủ ứng viên để lấp suất tốt nhất |
| `AMEND_CHANGES_PLACED_RANKS` | 409 | Sửa tỷ số làm đổi thứ hạng bảng hoặc suất tốt nhất đã vào nhánh. Dùng “Mở lại” |

Thông báo `CANNOT_PLACE_GROUPS` có “Hãy bốc thăm lại.”. Nếu các bảng không xếp được ở lần bốc này, phải bốc lại để có seed khác.

### Giới hạn đã biết (W5)

Các mục dưới đây chưa khắc phục trên `main`. Theo dõi ở [development-roadmap](./development-roadmap.md#việc-kế-tiếp).

- Sửa tỷ số trong bảng của người nhất bảng đã rút có thể đổi cờ `qualified` của dòng đó khi BXH tính lại.
- Xếp lại suất tốt nhất sau khi mở lại một trận bảng, rồi rút thêm một VĐV, có thể gặp `DRAW_STRUCTURE_LOCKED`.
- Lỗi từ chối khi hòa (tie refusal) chưa có test e2e.
- Sau khi mở lại một trận bảng, xếp lại suất cho bảng có người nhất đã rút khỏi MAIN sẽ đưa VĐV xếp kế tiếp vào suất của người đã rút (đúng chữ của quy tắc “người rút được nhường suất cho người xếp kế”). Việc này mâu thuẫn với ý của “không có lucky loser” và “người giữ suất tốt nhất đã rút vẫn giữ suất”, vì mở lại đã gỡ ghế đó khỏi MAIN. Hành vi hiện tại được giữ nguyên và ghi lại ở `apps/api/test/draw-placement-reopen-contention.e2e-spec.ts`; cần quyết định nghiệp vụ trước khi đổi.
- Màn admin (`apps/admin/src/api/http-client.ts`) chưa giữ các khóa chi tiết `groups`, `slots`, `candidates` của phản hồi lỗi; chưa có màn nào dùng chúng.

Thứ tự khóa (đã kiểm, không đổi mã): mọi đường ghi nhánh đều mở bằng khóa SubEvent. Xếp người đi tiếp khóa SubEvent, nhánh MAIN, rồi các dòng `Group` (không khóa dòng nhánh GROUP). Mở lại trận bảng khóa SubEvent, rồi lần lượt nhánh vòng loại, nhánh bảng (cùng các bảng) và MAIN (`loadMatchLockedAcrossDraws`). Vì cả hai bắt đầu bằng khóa SubEvent nên bên đến sau chờ ở khóa đầu mà chưa giữ khóa nào, không có chu trình. `apps/api/test/draw-placement-reopen-contention.e2e-spec.ts` chạy hai giao dịch chồng nhau theo cả hai chiều với `lock_timeout`, và dùng `pg_stat_activity` để thấy bên chờ bị chặn ở câu lệnh khóa SubEvent. `DrawParamsError` mang chi tiết có cấu trúc (`details.groups`, `advancePerGroup`, `bestPlacedCount`).

## Màn hình bốc thăm trực quan (V5a)

Hướng dẫn cho BĐH: [huong-dan-boc-tham-truc-quan](./huong-dan-boc-tham-truc-quan.md). Không có migration.

- Công tắc `draw.revealScreen.enabled` (AppSetting, nhóm `draw`, mặc định `false`). `GET /admin/draws/:id/groups` và `/bracket` trả thêm `revealScreen: boolean` (chỉ thêm trường; `toDrawSummary` và các phản hồi sinh, công bố không đổi). Tắt thì nút ẩn và trang `/events/:eventId/draws/:drawId/reveal` báo "đang tắt".
- Trang chỉ đọc, ngoài `AdminLayout`, quyền `tournaments.read`. Công bố kết quả đã lưu: không chạy lại engine, không dùng `randomSeed`. Nhóm bốc = `GroupMember.slot` (vòng bảng) hoặc bậc hạt giống (nhánh). Thứ tự trong nhóm: hạt giống tăng dần, VĐV không hạt giống xáo theo khóa `{draw.id}:{draw.version}:reveal`, nên chỉ phụ thuộc bản bốc. Code: `apps/admin/src/pages/draw-reveal/` (`draw-reveal-plan.ts` dựng kế hoạch, thuần).
- Bước hiện tại nằm ở `?step=n`. Trang ghim `version` và `status` lúc mở; version khác thì hiện cảnh báo và chỉ đổi dữ liệu khi bấm "Tải lại".
- Chưa làm: phát lại công khai cho người xem (V5a-2), ceremony bốc cạnh đội 02e.

## Mã lỗi

Lỗi 409 và 422 mang thêm khóa chi tiết (whitelist trong `common/filters/http-exception.filter.ts`): `currentVersion`, `pendingSections`, `pendingGroups`, `groups`, `entryIds`, `withdrawnEntryIds`, `missingEntryIds`, `dirtySubEvents`, `preview`, `slots`, `candidates`.

| Mã | HTTP | Khi nào |
|---|---|---|
| `DRAW_VERSION_CONFLICT` | 409 | `expectedVersion` lệch hoặc thiếu khi đã có nháp. Có `currentVersion` |
| `DRAW_ALREADY_PUBLISHED` | 409 | Sinh lại, xóa hoặc sửa nhánh đã công bố |
| `DRAW_NOT_DRAFT` | 409 | Thao tác chỉ dành cho nháp (swap, xóa) |
| `DRAW_NOT_PUBLISHED` | 409 | Thao tác chỉ dành cho nhánh đã công bố |
| `DRAW_STRUCTURE_LOCKED` | 409 | Có trận LIVE hoặc OFFICIAL không phải BYE |
| `DRAW_EMPTY` | 409 | Công bố nhánh chưa có cấu trúc |
| `DRAW_STALE_ENTRIES` | 409 | Danh sách VĐV đã đổi so với lúc bốc. Có `withdrawnEntryIds`, `missingEntryIds`. UI: "Bốc lại trước khi công bố" |
| `QUALIFIER_COUNT_MISMATCH` | 409 | Số suất vòng loại không khớp nhánh vòng loại |
| `QUALIFYING_NOT_FINISHED` | 409 | Còn section chưa xong. Có `pendingSections` |
| `QUALIFYING_DRAW_MISSING` | 409 | Chưa có nhánh vòng loại |
| `NO_QUALIFIER_SLOTS` | 409 | MAIN không còn ô suất vòng loại |
| `GROUP_DRAW_NOT_PUBLISHED` | 409 | Sinh MAIN khi nhánh bảng chưa công bố |
| `GROUPS_NOT_FINISHED` | 409 | Còn bảng chưa đấu xong. Có `pendingGroups` |
| `MANUAL_TIEBREAK_PENDING` | 409 | Còn bảng hòa cần nhập hạng tay. Có `groups` |
| `GROUPS_ALREADY_PLACED` | 409 | Bảng đã xếp vào MAIN, không đổi được |
| `GROUP_VERSION_CONFLICT` | 409 | `Group.version` lệch khi nhập hạng tay. Có `currentVersion` |
| `WITHDRAWAL_POLICY_MISSING` | 409 | Bảng chưa chọn cách xử lý khi rút lui |
| `ROUND_STARTED` | 409 | Vòng có trận LIVE hoặc OFFICIAL không phải BYE |
| `POSITION_ALREADY_PLAYED` | 409 | Thay VĐV ở ô đã đấu |
| `POSITION_ENTRY_WITHDRAWN` | 409 | VĐV tại ô đã rút (đi qua walkover) |
| `ENTRY_ALREADY_WITHDRAWN` | 409 | Rút lần nữa khi không còn việc để xử lý |
| `ENTRY_IN_PUBLISHED_DRAW` | 409 | Đổi stage VĐV đang nằm trong nhánh đã công bố |
| `ADVANCEMENT_CONFLICT` | 409 | Trận kế đã có VĐV khác ở vị trí đó |
| `MATCH_IN_PROGRESS` | 409 | Rút VĐV khi trận của họ đang LIVE |
| `DEPENDENT_DRAW_EXISTS` | 409 | Bỏ công bố bảng khi đã có MAIN từ bảng đó |
| `SUB_EVENT_HAS_DRAFT_DRAW` | 409 | Đổi luật nội dung (`PATCH` sub-event) khi đã có nhánh nháp. Có `fields`. [Chi tiết](#khóa-luật-sau-bốc-thăm-phase-02) |
| `SUB_EVENT_RULES_LOCKED` | 409 | Đổi luật nội dung khi đã có nhánh công bố. Có `fields` |
| `MATCH_FORMAT_LOCKED` | 409 | Sửa `bestOf`, `pointsPerGame`, `winBy` của thể thức đang dùng. Có `fields` |
| `GROUP_SCORING_RULE_LOCKED` | 409 | Sửa trường tính điểm của luật vòng bảng đang dùng. Có `fields` |
| `KIND_NOT_ALLOWED` | 422 | Thao tác không áp dụng cho loại nhánh này |
| `CROSS_SECTION_SWAP` | 422 | Đổi chỗ khác nhánh con |
| `BYE_VS_BYE`, `QUALIFIER_VS_BYE` | 422 | Đổi chỗ làm BYE gặp BYE, hoặc suất vòng loại gặp BYE |
| `ENTRY_NOT_ELIGIBLE` | 422 | VĐV thay thế không đủ điều kiện (chưa CONFIRMED, khác nội dung, đã có trong nhánh) |
| `ENTRY_NOT_IN_DRAW` | 422 | Rút VĐV không nằm trong nhánh |
| `INVALID_MANUAL_RANKS` | 422 | Hạng tay không phủ đúng khối hòa |
| `PINS_NOT_SUPPORTED` | 422 | Ghim hạt giống ở nhánh vòng loại hoặc nhánh chính lấy người đi tiếp từ bảng (02c) |
| `PINS_REQUIRE_SNAKE` | 422 | Ghim vào bảng khi cách xếp không phải `SNAKE` (02c) |
| `INVALID_PIN` | 422 | Một pin không hợp lệ, chi tiết ở `fields["pins.<i>"]` (02c) |
| `NOT_ENOUGH_ENTRIES`, `INVALID_SEED`, `INVALID_SIZE`… | 422 | Mã từ engine, giữ nguyên khi trả về |

## Chưa làm

| Hạng mục | Phase | Ghi chú |
|---|---|---|
| Lịch thi đấu, sửa và mở lại tỷ số | Đã làm (phase 07, đợt 2) | Lịch: [scheduling](./scheduling.md). Sửa và mở lại: [match-results](./match-results.md#mở-lại-trận) |
| Lucky loser khi người thắng vòng loại đã rút | Đã chọn 2026-11-27: không bổ sung | Giữ walkover ở MAIN |
| Quy tắc đặt hạt giống | G1a đã duyệt trong phiên 2026-11-27 | Hạt 1/2 hai đầu; 3/4 bốc vào `S/2` hoặc `S/2+1`; các tầng sau vào biên phân đoạn; mỗi nhánh vòng loại nhận một seed tốt nhất (`seed-positions.ts`) |
| Chia bảng, phá hòa, rút lui giữa bảng | G1b đã duyệt trong phiên 2026-11-27 | Giữ pot, điểm/tiêu chí hiện tại, hạng tay tuyệt đối; KEEP cho rút giữa bảng, không tránh CLB; đối chiếu rule cũ khi rollout, không tự ghi đè |
| Gợi ý hạt giống từ bảng xếp hạng | 09 | `suggest-seeds` trả rỗng |
| Revalidate sau xếp suất vòng loại và nhất/nhì bảng vào nhánh MAIN đã công bố | Đã làm (2026-11-14) | Hai route gửi `draw.placeQualifiers` khi nhánh đã công bố. Xem [cache-revalidation](./cache-revalidation.md#mutation-và-tag) |
| Giao diện công khai của W5 còn lại: trang trận 3P khi cả hai người thua đã vào không có khối đường đi; điện thoại không có `?round=` thì vòng mặc định bỏ qua trận 3P; nhánh 16 trận sau sửa vị trí 3P chưa đo | 27e | Chấp nhận, không làm trong 27e. Hành vi và giới hạn: [public-site, mục W5](./public-site.md#bảng-suất-tốt-nhất-và-trận-tranh-hạng-ba-w5-p27e) |
