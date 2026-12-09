# Phase 09b — Cách xếp hạng ELO (P3 lane B, `RankingList.method`)

**Status:** merged/pushed into main `9193c5aa` (2026-12-09; review 7.5 → 9.2 READY sau vòng sửa, `reports/code-reviewer-261209-p09b.md`; gate xanh; merge/push verified 2026-12-09) · **Priority:** P3 (gap C8: "ELO sau, sếp nói chưa cần" → bật theo từng bảng, mặc định tắt) · **Effort:** ~2–2,5 ngày · **Migration:** 1, slot `20261209130000` (dự phòng `20261209130001` không dùng)
Cook: `/ck:cook f:\wtt\plans\261204-1108-vttf-boss-feedback-priorities\phase-09b-elo-ranking-method.md`
Blocked by: phase 08 trên `main` (b9aecec: `rankings.prisma` có tùy chọn BXH CLB). Chạy song song lane A (admin EN), C (`sport`), D (05b theme) — xem "File dùng chung".

## Context Links
- Gap analysis C8 (`reports/gap-analysis-261204-boss-notes-vs-code.md:42`), plan.md dòng P3, [decisions.md](decisions.md) (nguyên tắc công tắc).
- Mẫu: [phase-06a](phase-06a-club-unit-ranking-table.md) (luật đóng băng trên snapshot, rollback), [phase-08](phase-08-owner-decisions-umpire-lock-on-club-rules-reveal-stage.md) (migration `20261208140000` cùng kiểu).
- Code: `packages/db/prisma/schema/rankings.prisma`; engine `packages/ranking-engine/src/{snapshot-builder.ts,competition-rank.ts,types.ts}`; worker `apps/worker/src/processors/ranking-snapshot-processor.ts`, `apps/worker/src/ranking/{load-snapshot-ledger.ts,write-snapshot-rows.ts}`; API `apps/api/src/modules/ranking-lists/*`, `apps/api/src/modules/public-rankings/*`, `apps/api/src/modules/public-players/public-player-ranks.query.ts`; Match: `draws-and-matches.prisma` (`ResultType` NORMAL|WALKOVER|RETIRED|DISQUALIFIED|BYE, `games1/games2`, `isVoided`, `status OFFICIAL`).
- UI: [ui-consistency-checklist-p09b.md](ui-consistency-checklist-p09b.md).

## Overview
Thêm `RankingList.method` = `PLACEMENT` (mặc định, như hôm nay) | `ELO`. Bảng ELO: khi dựng bản nháp, worker đọc mọi trận **đơn** đã có kết quả của các nội dung gắn bảng, phát lại theo thứ tự cố định, tính điểm ELO từng VĐV, ghi vào **cùng bảng `RankingSnapshotRow`** (`points` = điểm ELO làm tròn, `resultsCounted` = số trận tính, `breakdown` = thay đổi theo từng giải). Duyệt/công bố/khóa bất biến/trang công khai giữ nguyên luồng; chỉ nhãn "Điểm" → "Điểm ELO" khi kỳ chốt đó là ELO. Không đụng sổ điểm (ledger), luật điểm theo vòng, recompute.

## Key Insights
- Trang công khai chỉ đọc snapshot PUBLISHED → ELO cũng phải là snapshot (đóng băng, công bố như cũ). Tính live bị loại (06a, insight 1).
- `RankingSnapshotRow` đủ chỗ: `points Int`, `resultsCounted Int`, `breakdown Json`. Không cần bảng mới → không trigger mới; trigger bất biến đang có tự áp.
- `buildSnapshotRows` + `competitionRank` dùng lại: ELO chỉ thay **nguồn số** (trận thay vì ledger). Ranking 1,2,2,4 giữ nguyên.
- Phương pháp phải đóng băng trên `RankingSnapshot` (như luật BXH CLB ở 06a/08): đổi bảng sang ELO không được làm kỳ PLACEMENT đã công bố hiện nhãn "Điểm ELO".
- `publicBreakdown` chỉ kiểm `points` là số, `earnedAt/expiresAt` là chuỗi, và bỏ khóa lạ → mục breakdown ELO cùng hình `BreakdownItem` đi qua serializer cũ không cần sửa.
- `SubEvent.rankingListId` là liên kết duy nhất → một nội dung chỉ thuộc một bảng; không chạy song song PLACEMENT và ELO cho cùng nội dung ở MVP (E9).
- Đội (TEAM) không có bảng xếp hạng (W7); `RankingList.competitorKind` chỉ SINGLES|DOUBLES.

## Quyết định (lead chọn; mỗi mục có phương án khuyến nghị ★)
| # | Câu hỏi | ★ Khuyến nghị | Phương án khác (đổi gì nếu chọn) |
|---|---|---|---|
| E1 | Đôi / đồng đội | ★ ELO chỉ cho bảng **SINGLES**; DOUBLES trả 422 `ELO_SINGLES_ONLY`; đồng đội không có bảng | ELO đôi theo từng VĐV (điểm cặp = trung bình): +0,5 ngày, thêm test cặp |
| E2 | Thứ tự phát lại | ★ **Theo giải (kỳ đánh giá kiểu FIDE)**: mọi trận trong một giải dùng điểm trước giải, cộng dồn rồi áp ở cuối giải. Giải xếp `(endDate, startDate, eventId)`; trong giải cộng theo `(matchNo, id)` để tổng số thực tất định | Từng trận theo `officialAt`: nhạy với giờ xác nhận/sửa kết quả |
| E3 | Loại kết quả | ★ NORMAL tính; RETIRED tính khi `games1+games2 ≥ 1` (đã xong ≥1 ván), không thì bỏ; WALKOVER, DISQUALIFIED, BYE, `isVoided`, chưa OFFICIAL, thiếu bên, cùng VĐV hai bên: **không tính** | DISQUALIFIED tính là thua: một dòng trong `isRatedResult` |
| E4 | Tham số | ★ Lưu trên bảng: `eloK` (mặc định 32, 1–100), `eloInitialRating` (1500, 100–3000). Không K tạm thời, không sàn điểm | K gấp đôi cho 10 trận đầu: thêm 1 cột + 1 nhánh engine |
| E5 | Đóng băng | ★ `RankingSnapshot.method` (NOT NULL, mặc định PLACEMENT) + `eloK`, `eloInitialRating` (null khi PLACEMENT). Công khai đọc từ snapshot. `previousRank` chỉ so với kỳ PUBLISHED **cùng phương pháp** | Khóa đổi `method` sau kỳ công bố đầu: buộc tạo bảng mới, phải gắn lại nội dung |
| E6 | VĐV lâu không đấu | ★ MVP không lọc; `validityDays` không dùng cho ELO (ghi trong hint) | Ẩn VĐV không có trận trong `validityDays`: +2h, thêm test |
| E7 | BXH CLB với ELO | ★ Không hỗ trợ: API 422 khi `method=ELO` và `unitTableEnabled=true`; worker bỏ qua bảng đơn vị khi ELO; form tự tắt công tắc | — |
| E8 | Chi tiết theo giải | ★ Đóng băng tối đa 20 giải gần nhất (mới trước), cùng hình `BreakdownItem`: `ledgerId="elo:<eventId>"`, `stageCode=null`, `points`=thay đổi (làm tròn), `earnedAt=expiresAt=endDate` giải, thêm `matches`, `wins`, `ratingAfter` | Không lưu chi tiết: bỏ panel, tiết kiệm ~3h |
| E9 | Nguồn trận | ★ Trận của nội dung gắn bảng (như PLACEMENT), giải không hủy, `endDate ≤ asOf`; điểm thủ công (MANUAL) bị bỏ qua với ELO | `eloSourceListId` để ELO đọc nội dung của bảng khác: sau này |
| E10 | Làm tròn | ★ Giữ số thực trong lúc phát lại; ra `Math.round`; thay đổi từng giải = `round(sau) − round(trước)` nên tổng khớp điểm hiển thị | — |
| E11 | Thứ tự hiển thị khi bằng điểm | ★ Dùng `competitionRank` như cũ (ít trận trước, rồi tên) | Nhiều trận trước: tham số mới cho `competitionRank` |

## Requirements
Functional
1. `RankingList`: `method RankingMethod @default(PLACEMENT)`, `eloK Int @default(32)`, `eloInitialRating Int @default(1500)` (CHECK SQL).
2. Dựng nháp với `method=ELO`: dòng snapshot từ trận theo E2/E3; không ghi dòng đơn vị; snapshot lưu `method/eloK/eloInitialRating`.
3. `method=PLACEMENT`: hành vi, truy vấn, kết quả job **y như hôm nay** (chỉ thêm cột snapshot mặc định PLACEMENT).
4. API admin: DTO + kiểm tra E1/E7; đổi `method`/tham số **không** đánh dấu recompute (chỉ áp từ nháp sau).
5. Công khai: `PublicRankingListInfo.method` (của snapshot đang hiện; chưa có snapshot → của bảng) + `elo: { k, initialRating } | null`; nhãn "Điểm ELO"/"Số trận"; ghi chú luật trên trang bảng; panel chi tiết ELO; bảng "Điểm xếp hạng theo vòng" ở trang giải bỏ bảng ELO.
6. Admin: trường "Cách xếp hạng" + 2 tham số trên form; xem trước snapshot đổi nhãn cột và chi tiết khi ELO.

Non-functional: file <200 dòng; dựng nháp ELO 5.000 trận < 3 s trên DB test; payload trang bảng trong ngân sách 80 KiB hiện có; chữ tiếng Việt (client vi + en).

## Architecture
```
Match (OFFICIAL, đơn, nội dung gắn list, giải không hủy, endDate ≤ asOf)
  └─ load-elo-matches.ts (worker) ─► EloMatchInput[] + EloEventInfo map + playerNames
       └─ buildEloSnapshotRows (engine, thuần) = replayElo (E2/E3/E10) → competitionRank → SnapshotRowDraft[]
            └─ replaceDraftSnapshot(..., method: {kind:'ELO', k, initialRating}) ─► RankingSnapshot(method=ELO) + RankingSnapshotRow
                 └─ publish (không đổi) ─► public: list info.method từ snapshot → nhãn ELO
```
`buildSnapshot`: select thêm `method, eloK, eloInitialRating`. Nhánh `ELO`: vẫn chạy recompute sổ điểm như cũ (vô hại, giữ một đường), rồi `Promise.all([loadEloMatches, loadPreviousRanks(listId, 'ELO')])`, bỏ qua `loadUnitContributions`. Trả `{ outcome, snapshotId, rows, unitRows: 0, unitUnattributed: 0, method }`.

Engine contract (mới `packages/ranking-engine/src/elo-rating.ts` + `elo-snapshot-builder.ts`):
```ts
export interface EloParams { k: number; initialRating: number }
export interface EloMatchInput { matchId: string; matchNo: number; eventId: string; resultType: string; winnerSide: number | null;
  games1: number | null; games2: number | null; side1PlayerId: string | null; side2PlayerId: string | null }
export interface EloEventInfo { eventId: string; startDate: IsoDate; endDate: IsoDate; eventSlug: string | null;
  eventName: string | null; eventNameEn: string | null; eventTypeCode: string | null }
export function expectedScore(rating: number, opponent: number): number; // 1 / (1 + 10^((opp - r)/400))
export function isRatedResult(m: EloMatchInput): boolean;                 // E3
export interface EloPlayerState { rating: number; matches: number; history: EloBreakdownItem[] }
export function replayElo(matches: EloMatchInput[], events: ReadonlyMap<string, EloEventInfo>, params: EloParams): Map<string, EloPlayerState>;
export interface EloBreakdownItem extends BreakdownItem { matches: number; wins: number; ratingAfter: number }
export function buildEloSnapshotRows(input: { matches: EloMatchInput[]; events: ReadonlyMap<string, EloEventInfo>; params: EloParams;
  playerNames: ReadonlyMap<string, string>; previousRanks: ReadonlyMap<string, number> }): SnapshotRowDraft[];
export const ELO_BREAKDOWN_MAX = 20;
```
Shared (mới `packages/shared/src/ranking-method.ts`): `RANKING_METHODS = ['PLACEMENT','ELO'] as const`, `RANKING_METHOD_LABELS` ("Theo thành tích (vòng đạt)", "Điểm ELO (theo từng trận)"), `ELO_K_DEFAULT=32, ELO_K_MIN=1, ELO_K_MAX=100, ELO_INITIAL_DEFAULT=1500, ELO_INITIAL_MIN=100, ELO_INITIAL_MAX=3000`.
Contract (`public-ranking-contract.ts`, thêm): `PublicRankingListInfo.method: 'PLACEMENT' | 'ELO'`; `elo: { k: number; initialRating: number } | null`.

## Switch
| Key | Mặc định | Đọc ở | Hiệu lực |
|---|---|---|---|
| `RankingList.method` | PLACEMENT | worker `buildSnapshot`, API kiểm tra | ELO: bản nháp sau tính từ trận; kỳ đã công bố giữ nguyên |
| `RankingList.eloK` / `eloInitialRating` | 32 / 1500 | worker (chỉ khi ELO) | đổi → nháp sau phát lại toàn bộ với tham số mới |
| `RankingSnapshot.method` (+ `eloK`, `eloInitialRating`) | PLACEMENT | public list info, admin preview | nhãn và luật hiển thị theo kỳ chốt |
Quay về PLACEMENT: đặt lại `method`, dựng nháp mới, công bố. Không cần SQL.

## Related Code Files
- **Create:** `packages/db/prisma/migrations/20261209130000_add_ranking_method_elo/migration.sql`; `packages/ranking-engine/src/{elo-rating.ts,elo-snapshot-builder.ts,elo-rating.test.ts,elo-snapshot-builder.test.ts}`; `packages/shared/src/{ranking-method.ts,ranking-method.test.ts}`; `apps/worker/src/ranking/load-elo-matches.ts`; `apps/api/test/{ranking-elo-method.e2e-spec.ts,public-rankings-elo.e2e-spec.ts}`, `apps/api/test/support/ranking-elo-fixtures.ts`, `apps/api/test/playwright/ranking-elo.seed.ts`; `apps/admin/src/resources/ranking-lists/ranking-list-method-fields.tsx`, `apps/admin/test/browser/ranking-elo-method.browser.mjs`; `apps/client/src/i18n/ranking-score-labels.ts`, `apps/client/src/components/rankings/elo-breakdown-panel.tsx`, `apps/client/tests/e2e/rankings-elo.spec.ts`.
- **Modify:** DB `packages/db/prisma/schema/rankings.prisma`. Engine `packages/ranking-engine/src/index.ts` (2 dòng export). Shared `packages/shared/src/{index.ts (1 dòng),public-ranking-contract.ts}`. Worker `apps/worker/src/processors/ranking-snapshot-processor.ts`, `apps/worker/src/ranking/{write-snapshot-rows.ts (tham số method),load-snapshot-ledger.ts (loadPreviousRanks thêm `method?`)}`. API `apps/api/src/modules/ranking-lists/{ranking-list-dtos.ts,ranking-lists.service.ts}`, `apps/api/src/modules/public-rankings/{public-ranking.serializer.ts,public-rankings.query.ts,public-event-ranking-points.query.ts}`, `apps/api/src/modules/public-players/public-player-ranks.query.ts`, `apps/api/test/public-rankings.e2e-spec.ts` (kỳ vọng thêm `method`, `elo`), `apps/client/tests/e2e/support/api-world-runner.ts` (seed). Admin `apps/admin/src/resources/ranking-lists/ranking-list-form.tsx`, `apps/admin/src/pages/ranking/{snapshot-rank-table.tsx,snapshot-breakdown-table.tsx,snapshot-preview-page.tsx (2 dòng, file đang 194 dòng),ranking-snapshots-page.tsx (type)}`. Client `apps/client/src/app/[locale]/rankings/[listCode]/page.tsx`, `apps/client/src/components/rankings/{ranking-accordion-list.tsx,ranking-row-summary.tsx,ranking-table.tsx,ranking-top-card.tsx}`, `apps/client/src/components/home/home-top-rankings.tsx`, `apps/client/src/components/players/{player-current-ranks.tsx,player-hero-stats.tsx}`, `apps/client/src/i18n/{vi,en}.json`.
- **Delete:** không.
- **Must not touch:** `snapshot-builder.ts`, `competition-rank.ts`, ledger/recompute (`ranking-recompute-processor.ts`, `write-ledger-rows.ts`, `load-sub-event-results.ts`), `cache-tags.ts`, `route-tag-coverage.ts`, `app-setting-registry.ts`, `docs/**` (docs-manager sau).

### File dùng chung với lane khác
| File | 09b đổi | Rủi ro | Quy tắc |
|---|---|---|---|
| `packages/db/prisma/schema/rankings.prisma` + thư mục migrations | enum + 6 cột | lane C (`sport`) có thể thêm cột/migration | tạo migration **cuối**, trên `main` lúc merge; đọc SQL chỉ chứa đối tượng của 09b |
| `packages/shared/src/index.ts` | 1 dòng export cuối file | lane C thêm export | append, gộp thủ công |
| `apps/client/src/i18n/{vi,en}.json` | khóa trong `rankings.elo.*` | lane D (theme) / A ít khả năng | chỉ thêm trong `rankings`; chạy `i18n-keys.test.ts` |
| Admin `ranking-list-form.tsx`, `snapshot-rank-table.tsx`, `snapshot-breakdown-table.tsx` | nhãn + mount | **lane A (admin EN)** có thể dịch cùng chuỗi | lane A merge trước thì 09b dùng cơ chế dịch của A cho chuỗi mới; ngược lại A dịch thêm chuỗi 09b |
| Client CSS rankings | không đổi CSS | lane D đổi token | 09b không thêm CSS |

## Implementation Steps
1. **Tests trước (F = đỏ trên HEAD):** `elo-rating.test.ts`, `elo-snapshot-builder.test.ts`, `ranking-method.test.ts`, khung `ranking-elo-method.e2e-spec.ts`.
2. **Schema + migration:** `prisma migrate dev --create-only --name add_ranking_method_elo` trên `_test`, đổi tên thư mục `20261209130000_add_ranking_method_elo`. SQL chỉ gồm: `CREATE TYPE "RankingMethod"`, 3 cột `RankingList` (NOT NULL DEFAULT), 3 cột `RankingSnapshot` (`method` NOT NULL DEFAULT 'PLACEMENT', 2 cột null). Thêm tay: `CHECK ("eloK" BETWEEN 1 AND 100)`, `CHECK ("eloInitialRating" BETWEEN 100 AND 3000)`. ADD COLUMN có default hằng không ghi lại hàng, không kích trigger bất biến (kiểm bằng test trên DB có kỳ PUBLISHED). Thêm khối rollback (dưới).
3. **Engine:** `isRatedResult` (E3) → nhóm theo giải, xếp giải `(endDate, startDate, eventId)` → mỗi giải: chụp điểm trước giải (VĐV mới = `initialRating`), mỗi trận theo `(matchNo, matchId)`: `Δ = K·(S − E)` cộng vào tích lũy của cả hai → áp cuối giải, ghi lịch sử (matches, wins, round(after)−round(before), ratingAfter). Rows: `points=round(rating)`, `resultsCounted=matches`, `breakdown` = 20 giải mới nhất (mới trước); xếp hạng qua `competitionRank`; `previousRank/movement` như `buildSnapshotRows`.
4. **Shared:** hằng số + contract; export.
5. **Worker:** `load-elo-matches.ts`: `match.findMany({ where: { status:'OFFICIAL', isVoided:false, subEvent:{ rankingListId, discipline:{ competitorKind:'SINGLES' } }, event:{ isCancelled:false, endDate:{ lte } } }, select: id, matchNo, eventId, resultType, winnerSide, games1, games2, side{1,2}Entry.competitor.playerId, event{slug,name,nameEn,startDate,endDate,eventType.code} })` + tên VĐV một truy vấn. `loadPreviousRanks(prisma, listId, method?)` lọc `method` khi truyền. `replaceDraftSnapshot` nhận `method?: { kind: 'ELO'; k; initialRating }` (vắng = PLACEMENT, ghi như cũ). Processor rẽ nhánh (giữ đường PLACEMENT nguyên văn).
6. **API admin:** DTO `method?: enum`, `eloK?: int 1..100`, `eloInitialRating?: int 100..3000`. `prepare`: gộp với `existing`; ELO + kind ≠ SINGLES → `fieldError('method', 'ELO chỉ dùng cho bảng đơn')`; ELO + `unitTableEnabled` → `fieldError('unitTableEnabled', 'Tắt bảng xếp hạng đơn vị khi xếp hạng theo ELO')`; đổi kind sang DOUBLES khi đang ELO cũng chặn. `rankingTargets` không đổi.
7. **API công khai:** `PUBLIC_RANKING_LIST_SELECT` + `method, eloK, eloInitialRating`; `toPublicRankingList(list, snapshot?)` lấy `method/elo` từ snapshot nếu có. Overview/list thêm `method, eloK, eloInitialRating` vào select snapshot. `PUBLIC_LATEST_SNAPSHOTS` thêm `s.method, s."eloK", s."eloInitialRating"`; `publicPlayerRanks` thêm `'method'`, `'elo'` vào `jsonb list`. Trang giải: `rankingList: { isActive: true, method: 'PLACEMENT' }`.
8. **Admin UI** (checklist trước): `ranking-list-method-fields.tsx` gắn sau "Phân biệt hạng trong vòng bảng" (chỗ khối BXH đơn vị hiện nay); bọc `RankingListUnitTableFields` (chỉ hiện khi PLACEMENT); preview đổi nhãn theo `snapshot.method`.
9. **Client UI** (checklist trước): helper `rankingScoreLabels(t, method)` → `{ score, count }`; đổi nhãn ở 7 chỗ; `EloBreakdownPanel`; ghi chú luật dưới bộ chọn bảng.
10. **i18n** vi/en trong `rankings.elo`: `score` "Điểm ELO"/"Rating", `matches` "Số trận"/"Matches", `change` "Thay đổi"/"Change", `rule` "Xếp hạng theo điểm ELO: mỗi VĐV bắt đầu {initial} điểm, hệ số K {k}. Chỉ tính trận đơn đã có kết quả; bỏ cuộc trước khi đấu và truất quyền không tính."/"Ranked by Elo rating: every player starts at {initial}, K factor {k}. Only finished singles matches count; walkovers and disqualifications do not.", `breakdownTitle` "Điểm ELO theo từng giải – {name}"/"Rating by event – {name}", `record` "{wins} thắng / {matches} trận"/"{wins} wins / {matches} matches", `current` "Điểm hiện tại"/"Current rating", `noBreakdown` "Chưa có trận được tính."/"No rated matches yet.".
11. **Verify UI** `ui-consistency:verifying` (admin desktop + 390; client 390×844, 1440).
12. **Docs** (docs-manager sau merge): ranking section `architecture-competition-and-public.md`, `public-site.md`, runbook migration, changelog, hướng dẫn BTC.

## Rollback SQL (khối comment cuối migration; tập dượt `BEGIN … ROLLBACK` và một lần `COMMIT` + deploy lại trên `_test`)
```sql
-- 0. Nếu đã có kỳ ELO PUBLISHED: trước khi revert code, đặt isActive=false cho các bảng đó (code cũ sẽ hiện điểm ELO như "Điểm").
ALTER TABLE "RankingSnapshot" DROP COLUMN "method", DROP COLUMN "eloK", DROP COLUMN "eloInitialRating";
ALTER TABLE "RankingList" DROP CONSTRAINT "RankingList_eloK_check", DROP CONSTRAINT "RankingList_eloInitialRating_check",
  DROP COLUMN "method", DROP COLUMN "eloK", DROP COLUMN "eloInitialRating";
DROP TYPE "RankingMethod";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261209130000_add_ranking_method_elo';
```
Thứ tự: revert code trước, rồi SQL. Rollback mềm không SQL: đặt `method=PLACEMENT`, dựng + công bố kỳ mới.

## Todo List
- [x] F tests đỏ trên HEAD · [x] schema + migration + rollback tập dượt trên `_test`
- [x] engine ELO · [x] shared · [x] worker loader + nhánh processor + write method
- [x] API admin kiểm tra · [x] API công khai (list info, player ranks, trang giải)
- [x] admin form + preview · [x] client nhãn + panel + ghi chú + i18n (verifying bằng checklist: chờ gate lead)
- [x] viết admin browser spec và client Playwright (chưa chạy: gate lead) · [x] bàn giao docs-manager

## Success Criteria
Engine **F** `elo-rating.test.ts`: `expectedScore(1500,1500)=0.5`; thắng đều điểm K=32 → +16/−16; NORMAL tính; RETIRED 0 ván bỏ, ≥1 ván tính; WALKOVER/DISQUALIFIED/BYE/voided/không OFFICIAL/thiếu bên/cùng VĐV bỏ; trong một giải đảo thứ tự trận → kết quả y hệt; hai giải đảo thứ tự đầu vào → xếp theo `endDate` cho cùng kết quả; giải cùng `endDate` xếp theo `startDate` rồi `eventId`; tổng `Δ` theo giải + initial = điểm hiển thị. `elo-snapshot-builder.test.ts`: hạng 1,2,2,4; previousRank/movement; breakdown ≤20 mới trước; VĐV chỉ có trận không tính → không có dòng; danh sách rỗng → `[]`.
Regression: `snapshot-and-rank.test.ts`, `unit-snapshot-builder.test.ts`, `rule-and-points.test.ts` xanh, không sửa.

API e2e (Postgres thật + worker kit): **F** `ranking-elo-method.e2e-spec.ts`: PLACEMENT mặc định → rows và job result như cũ, snapshot `method=PLACEMENT`; ELO → điểm đúng ví dụ tay 3 VĐV/2 giải; walkover không đổi điểm; snapshot lưu `method/eloK/eloInitialRating`; PATCH ELO trên bảng DOUBLES 422; ELO + unit table 422; `eloK` 0/101 → 422, CHECK giữ ở SQL thô; đổi `method` không tạo dirty mark; kỳ ELO PUBLISHED bất biến; previousRank bỏ qua kỳ PLACEMENT trước đó. **F** `public-rankings-elo.e2e-spec.ts`: list info `method`/`elo` lấy từ snapshot (bảng chuyển ELO nhưng kỳ công bố là PLACEMENT → `PLACEMENT`); hồ sơ VĐV `ranks[].list.method`; trang giải bỏ bảng ELO; breakdown âm đi qua serializer. Regression: `public-rankings`, `public-ranking-payload`, `ranking-admin-snapshots`, `ranking-admin-lists-rules`, `ranking-snapshot-immutability`, `ranking-flow`, `ranking-unit-table`, `ranking-unit-rule-options`, `ranking-performance`, `cache-tags-coverage`.
Admin browser **F** `ranking-elo-method.browser.mjs`: chọn ELO hiện K + điểm khởi đầu (mặc định 32/1500) và ẩn khối BXH đơn vị, gửi `{method:'ELO', eloK, eloInitialRating, unitTableEnabled:false}`; bảng Đôi: lựa chọn ELO bị khóa có hint; preview ELO cột "Điểm ELO"/"Số trận"; PLACEMENT DOM như cũ; 390 px không cuộn ngang.
Client Playwright **F** `rankings-elo.spec.ts`: bảng ELO hiện "Điểm ELO", ghi chú luật, panel "Thay đổi" có dấu +/−; trang chủ + hồ sơ VĐV đổi nhãn; bảng PLACEMENT y như cũ; 390×844 không cuộn ngang; axe sạch. Regression `rankings-and-players.spec.ts`, `rankings-unit-table.spec.ts`, `i18n-keys.test.ts`.
Hiệu năng: test 5.000 trận / 300 VĐV dựng < 3 s (trong `ranking-elo-method.e2e-spec.ts`).

Gate (lead đặt env, chỉ DB `_test`):
```bash
: "${PHASE_TEST_ENV:?}" && set -a && . "$PHASE_TEST_ENV" && set +a
pnpm --filter @kamito/ranking-engine test && pnpm --filter @kamito/shared test && pnpm typecheck && pnpm lint
pnpm --filter @kamito/api exec vitest run test/ranking-elo-method.e2e-spec.ts test/public-rankings-elo.e2e-spec.ts test/public-rankings.e2e-spec.ts test/public-ranking-payload.e2e-spec.ts test/ranking-admin-snapshots.e2e-spec.ts test/ranking-admin-lists-rules.e2e-spec.ts test/ranking-snapshot-immutability.e2e-spec.ts test/ranking-flow.e2e-spec.ts test/ranking-unit-table.e2e-spec.ts test/ranking-unit-rule-options.e2e-spec.ts test/cache-tags-coverage.e2e-spec.ts
pnpm --filter @kamito/worker test && pnpm --filter @kamito/admin test && pnpm --filter @kamito/client test
node --test --test-concurrency=1 apps/admin/test/browser/ranking-elo-method.browser.mjs
pnpm --filter @kamito/client exec playwright test tests/e2e/rankings-elo.spec.ts tests/e2e/rankings-and-players.spec.ts
```

## Risk Assessment
| Rủi ro | L×I | Giảm thiểu |
|---|---|---|
| Kỳ PLACEMENT cũ bị đổi nhãn khi bảng chuyển ELO | M×H | E5: nhãn theo `RankingSnapshot.method`; test e2e riêng |
| Kết quả không tất định (thứ tự, số thực) | M×H | E2 khóa thứ tự; test đảo đầu vào; làm tròn chỉ ở đầu ra |
| Lịch sử sửa kết quả/gộp VĐV làm điểm cũ đổi khi dựng lại | M×M | Chấp nhận: ELO phát lại toàn bộ từ dữ liệu hiện tại; kỳ đã công bố bất biến; ghi trong hướng dẫn |
| Dữ liệu ít → điểm dao động lớn | H×L | Mặc định tắt; K chỉnh được; sếp chưa cần |
| Trận cũ thiếu `resultType` (null) | M×M | null = không tính (chỉ NORMAL/RETIRED tính); test |
| Hiệu năng khi nhiều năm dữ liệu | L×M | 1 truy vấn chọn cột tối thiểu, chỉ mục `subEventId`; test 5.000 trận |
| `public-rankings.e2e` `toEqual` vỡ vì trường mới | M×L | Chỉ sửa kỳ vọng |
| Xung đột lane A (chuỗi admin) / C (schema, index.ts) | M×M | Bảng "File dùng chung"; migration tạo cuối |
| Rollback sau khi đã công bố ELO | L×H | Bước 0 của rollback: ẩn bảng ELO trước |

## Security Considerations
- Không thêm route mới. Ghi cấu hình qua quyền ranking-lists hiện có + audit `ranking.list.update` (diff có trường mới). Không thêm khóa cache.
- Công khai chỉ đọc snapshot PUBLISHED; breakdown vẫn qua `publicBreakdown` (kiểm hình, không spread, ẩn tên giải không công khai). Không lộ `matchId` hay id VĐV.
- CHECK trong DB cho tham số; enum trong DB cho phương pháp.

## Next Steps
- Sau: docs-manager; BĐH thử một bảng ELO trên dữ liệu thật ở bản nháp (không công bố) rồi mới quyết.
- Ngoài phạm vi: ELO đôi, K tạm thời, lọc VĐV lâu không đấu, `eloSourceListId`, biểu đồ điểm theo thời gian, xuất PDF.

## Unresolved questions
- Hằng số E4 (K=32, 1500) và quy tắc RETIRED/DISQUALIFIED (E3) cần BTC xác nhận khi bật thật; đổi chỉ là tham số/1 dòng.
- Lane A (admin EN) có chuẩn dịch chuỗi admin chưa? Nếu có trước 09b, chuỗi admin mới theo cơ chế đó.

## PM sync — 2026-12-09

Merge candidate `e8a2b435` was rechecked by the priority tester: actual focused ELO production run 10/10, zero retry (raw `test-results/priority-v9-release-261209/elo-rerun.log`); merged/pushed as `9193c5aa`. Parameters and publication of a real ELO period still require BTC confirmation.
