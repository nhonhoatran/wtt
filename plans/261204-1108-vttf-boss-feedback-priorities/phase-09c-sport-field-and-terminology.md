# Phase 09c — Trường `sport` và bộ từ ngữ theo môn (P3, lane C)

**Status:** merged/pushed into main `9193c5aa` (2026-12-09; review 9/10, `reports/code-reviewer-261209-p09c.md`; gate xanh; merge/push verified 2026-12-09)
**Priority:** P3 · **Size:** S (~1 ngày dev, 7–8 h) · **Migration:** 1 (slot `20261209130100_add_event_sport`)
Cook: `/ck:cook --auto F:/wtt/plans/261204-1108-vttf-boss-feedback-priorities/phase-09c-sport-field-and-terminology.md`
Worktree `F:/wtt-wt/p09c`, branch `v9/p09c`, base `main`. Chạy song song lane A (admin EN), B (ELO), D (05b theme).

## Context Links
- Gap analysis dòng **C10** ([báo cáo](reports/gap-analysis-261204-boss-notes-vs-code.md)): "Không có trường `sport`; nhãn 'ván', 'bàn' rải ~45 chỗ"; tỷ số đã generic qua `MatchFormat` (`bestOf`, `pointsPerGame`, `winBy`).
- Tiền lệ cờ theo giải: `Event.liveScoringMode` (enum Prisma `LiveScoringMode` ở `packages/db/prisma/schema/live-scoring.prisma`, hằng `LIVE_SCORING_MODES` ở `packages/shared/src/live-scoring-contract.ts`, DTO `apps/api/src/modules/events/event-dtos.ts:83`, view `event-view.ts:40`).
- Từ điển client: `apps/client/src/i18n/get-dictionary.ts` (`getDictionary(locale)`, `format()` chỉ thay `{\w+}`), `apps/client/src/lib/event-page.ts` (`loadEventPage`, điểm vào chung của 7 trang giải), trang trận `apps/client/src/app/[locale]/events/[slug]/matches/[matchNo]/page.tsx:40`.
- Quy ước: [code-standards](../../docs/code-standards.md) (Frontend client), [quyết định](decisions.md), checklist UI [p09c](ui-consistency-checklist-p09c.md).

## Overview
Chuẩn bị nền đa môn, không đổi gì người dùng thấy. Thêm `Event.sport` (mặc định `TABLE_TENNIS`), một bộ từ ngữ theo môn trong `packages/shared`, và cho 16 nhãn dễ thấy nhất trên trang giải công khai ("Ván", "Bàn") đi qua bộ từ này. Với bóng bàn, mọi chữ hiển thị giữ nguyên từng byte. Không sửa file admin nào, nên lane A không đụng.

## Quyết định (lead chọn; đề xuất in đậm)
| # | Câu hỏi | Đề xuất | Phương án khác và hệ quả |
|---|---|---|---|
| D1 | Model nào mang `sport` | **`Event`** (repo không có model Tournament; Event = một giải; cạnh `liveScoringMode`) | `EventType` (danh mục): một loại giải gắn một môn, nhưng đổi môn phải sửa danh mục. `SubEvent`/`Discipline`: cho giải hỗn hợp nhiều môn, phức tạp gấp nhiều lần, chưa ai cần |
| D2 | Enum hay string | **Enum Prisma `Sport`** + hằng `SPORTS` ở shared (giống `LiveScoringMode`); DB tự chặn giá trị lạ | `String` + zod: thêm môn không cần migration, nhưng DB nhận rác nếu ghi ngoài API. Thêm giá trị enum sau này là `ALTER TYPE ... ADD VALUE` (chỉ thêm, hợp nguyên tắc 3) |
| D3 | Giá trị nào ngay bây giờ | **Chỉ `TABLE_TENNIS`**. Môn thứ hai là phase riêng khi owner gọi tên môn | Thêm `PICKLEBALL` ngay (+0,5 ngày): cần owner duyệt từ ngữ tiếng Việt ("game"/"ván", "sân"), chặn `liveScoringMode = POINT` (pickleball tính điểm kiểu đổi giao, 04c giả định rally), hiện ô chọn ở admin (đụng lane A). `BADMINTON` còn cần trần điểm 30 (`MatchFormat` chưa có `maxPoints`) nên không chọn |
| D4 | Admin form | **Chưa hiện ô chọn** khi `SPORTS` chỉ có 1 giá trị; không AppSetting (YAGNI; cờ theo giải đã là công tắc). 0 file admin | Hiện `Select` "Môn thi đấu" trong Card "Thông tin chung" sau AppSetting `event.sportPicker.enabled` (false): +2 file admin (`event-form-sections.tsx`, `event-labels.ts`) trùng vùng lane A sẽ dịch, phải chạy sau lane A |
| D5 | Cơ chế đưa từ vào chữ client | **Token `{@Game}` trong `vi.json`/`en.json`, thay một lần khi nạp từ điển theo (locale, sport), có memo**. Không component nào phải sửa | Truyền tham số ở từng lời gọi `format()` (~15 component, dễ sót). File ghi đè theo môn (lặp chữ, lệch dần) |
| D6 | Phạm vi nhãn | **16 khóa trên các trang dưới `/events/[slug]/**`** (bảng dưới) | Thêm: dải kết quả đầu trang (`strip.table`, liên giải), tài khoản (`account.matches.tableChanged`), mô tả SEO "bóng bàn" (site VTTF là bóng bàn), admin, lỗi API, PDF/Excel: để phase sau |
| D7 | Ghép với lane A (admin i18n) | **Lane A giữ chữ "Ván"/"Bàn" nguyên văn trong từ điển admin.** Shared xuất `fillSportTerms`/`fillSportTermsDeep`; khi có môn thứ hai, phase 09c-2 (sau lane A) đổi chữ admin sang token và cho loader admin gọi cùng hàm | Lane A dùng token ngay: lane A phụ thuộc 09c, tăng ràng buộc thứ tự |
| D8 | Chặn đổi môn giữa giải | **Chưa** (chỉ 1 giá trị) | Khi có môn thứ hai: chặn đổi khi giải đã có trận có điểm, theo mẫu `assertModeSwitchable` |

## Key Insights
- `format()` chỉ khớp `\{(\w+)\}`; `@` không phải `\w`, nên `{@Game}` không bao giờ bị `format` đụng tới, và không trùng `{n}`, `{code}`. Nếu quên thay, chữ lộ ra `{@Game}` → test "không còn `{@`" bắt được.
- Mọi trang giải lấy từ điển qua `loadEventPage()` → sửa 1 chỗ. Trang trận dùng `match.event` → cần `sport` trong `PublicMatchDetail.event`.
- Component dùng chung (match-card ở trang chủ, hồ sơ VĐV) chỉ đọc chuỗi đã thay; trang ngoài giải dùng từ điển mặc định = bóng bàn.
- `sport` trong hợp đồng công khai để **optional** (`sport?: Sport`): JSON cũ đang nằm trong cache Redis vẫn hợp lệ (thiếu = bóng bàn), fixture test của gói khác không vỡ typecheck.
- Postgres ≥ 11: `ADD COLUMN ... NOT NULL DEFAULT 'TABLE_TENNIS'` không ghi lại bảng.
- Client component đã import giá trị từ `@kamito/shared` gốc (vd `formatVnd`), nên `get-dictionary.ts` import từ shared không thêm rủi ro bundle mới.

## Switch
| Khóa | Mặc định | Đọc ở đâu | Hiệu lực |
|---|---|---|---|
| `Event.sport` (enum `Sport`) | `TABLE_TENNIS` | API view admin, `PublicEventDetail.sport`, `PublicMatchDetail.event.sport` → `getDictionary(locale, sport)` | `TABLE_TENNIS` = chữ y hệt hôm nay. Giá trị khác chưa tồn tại |
Không có AppSetting (D4). Không đổi hành vi nào khi deploy.

## Requirements
- R1 `packages/shared/src/sport-terminology.ts` (≤ 80 dòng): `SPORTS = ['TABLE_TENNIS'] as const`, `type SportCode`, `DEFAULT_SPORT`, `type SportTerms = { sportName; Game; game; Games; games; Court; court }`, `sportTerms(sport: string | null | undefined, locale: 'vi' | 'en'): SportTerms` (lạ/null → mặc định), `fillSportTerms(template, terms)` (thay `{@Key}`, giữ nguyên token lạ), `fillSportTermsDeep<T>(obj: T, terms): T` (đi sâu object/array, trả bản mới).
  - vi: `Bóng bàn`, `Ván`, `ván`, `Ván`, `ván`, `Bàn`, `bàn`. en: `Table tennis`, `Game`, `game`, `Games`, `games`, `Table`, `table`.
- R2 Prisma: `enum Sport { TABLE_TENNIS }` và `Event.sport Sport @default(TABLE_TENNIS)` (comment 1 dòng) trong `tournament-event.prisma`.
- R3 API: DTO `sport: z.enum(SPORTS).optional()`; view admin trả `sport`; public event detail và match detail trả `sport`.
- R4 Client: `getDictionary(locale, sport?: string | null)` trả `fillSportTermsDeep(raw, sportTerms(sport, locale))`, memo theo `${locale}:${sport}`; `loadEventPage` truyền `event.sport`, trang trận truyền `match.event.sport`. Mọi lời gọi `getDictionary(locale)` khác giữ nguyên.
- R5 Đổi 16 khóa (cả vi và en) sang token; chuỗi sau khi thay với bóng bàn phải **bằng đúng** chuỗi cũ:

| Khóa | vi mới | en mới |
|---|---|---|
| `bracket.tableCode` | `{@Court} {code}` | `{@Court} {code}` |
| `bracket.games` | `Điểm từng {@game}` | `{@Game} scores` |
| `bracket.gamesTotal` | `Tổng số {@game}` | `{@Games} won` |
| `matches.table.time` | `Giờ · {@Court}` | `Time · {@Court}` |
| `match.scoreTable` | `Điểm từng {@game}` | `{@Game} scores` |
| `match.game`, `match.live.gameLabel` | `{@Game} {n}` | `{@Game} {n}` |
| `match.games` | `{@Game} thắng` | `{@Games}` |
| `match.scoreCaption` | `Tỉ số {@game}` | `{@Games} won` |
| `match.table`, `schedule.table` | `{@Court}` | `{@Court}` |
| `groups.gameDiff` | `{@Game}` | `{@Games}` |
| `board.sessionPending` | `Chưa có trận tiếp theo ở {@court} này.` | `No further matches on this {@court}.` |
| `schedule.title` | `Lịch theo buổi / {@court}` | `Schedule by session / {@court}` |
| `schedule.tableCode` | `{@Court} {code}` | `{@Court} {code}` |
| `schedule.printHint` | thay "bàn" bằng `{@court}` | thay "table" bằng `{@court}` |
  Trước khi sửa, chép nguyên văn chuỗi cũ từ `main` vào test (R6) rồi mới đổi JSON.
- NF: mỗi file mới < 200 dòng, kebab-case; không xóa code; không đổi tên khóa JSON.

## Architecture
```
DB Event.sport ─▶ public-event-detail.query / public-matches.query ─▶ JSON { sport } (cache Redis, optional)
client loadEventPage / match page ─▶ getDictionary(locale, sport)
   └─ memo Map ─▶ fillSportTermsDeep(vi|en.json, sportTerms(sport, locale)) ─▶ Dictionary (cùng kiểu typeof vi)
        └─ component đọc t.match.game ("Ván {n}") ─▶ format(t.match.game, { n }) như cũ
admin (sau này, 09c-2): dictionary lane A ─▶ fillSportTermsDeep(…, sportTerms(event.sport, adminLang))
```

## Related Code Files
**Create**
- `packages/shared/src/sport-terminology.ts`, `packages/shared/src/sport-terminology.test.ts`
- `packages/db/prisma/migrations/20261209130100_add_event_sport/migration.sql` (rollback ghi trong comment cuối file)
- `apps/client/tests/unit/sport-dictionary.test.ts`
- `apps/api/test/event-sport.e2e-spec.ts` (dùng lại fixture tạo giải/trận của `public-matches.e2e-spec.ts`)

**Modify**
- `packages/db/prisma/schema/tournament-event.prisma` (enum + cột)
- `packages/shared/src/index.ts` (thêm 1 dòng export cuối, hot file)
- `packages/shared/src/public-event-contract.ts` (`PublicEventDetail.sport?: Sport`)
- `packages/shared/src/public-competition-contract.ts` (`PublicMatchDetail.event` thêm `sport?: Sport`, chỉ dòng 55)
- `apps/api/src/modules/events/event-dtos.ts`, `apps/api/src/modules/events/event-view.ts`
- `apps/api/src/modules/public-events/public-event-detail.query.ts` (select riêng của detail, **không** sửa `PUBLIC_EVENT_CARD_SELECT`)
- `apps/api/src/modules/public-competition/public-matches.query.ts` (dòng 96/103)
- `apps/client/src/i18n/get-dictionary.ts`, `apps/client/src/i18n/vi.json`, `apps/client/src/i18n/en.json` (chỉ 16 giá trị, không đổi thứ tự)
- `apps/client/src/lib/event-page.ts`, `apps/client/src/app/[locale]/events/[slug]/matches/[matchNo]/page.tsx`
- Docs: `docs/architecture-data-and-media.md` (dòng Event), `docs/code-standards.md` (1 gạch đầu dòng: chữ trang giải nói về ván/bàn dùng token `{@…}`), `docs/deployment-migration-runbooks.md` (mục migration 09c), `docs/project-changelog.md` (append)

**Delete:** không. **Must not touch:** mọi file `apps/admin/**` (lane A), `packages/db/prisma/schema/rankings.prisma` và migration của lane B, CSS/token của lane D, `packages/competition-engine/**`, `strip.*`/`account.*`/`*.metaDescription` trong JSON, `boundary-copy.ts`.

## Implementation Steps
1. Đọc checklist [p09c](ui-consistency-checklist-p09c.md). Viết test F (bước 7) trước, xác nhận đỏ trên HEAD.
2. Shared: tạo `sport-terminology.ts` theo R1, export ở `index.ts`. Kiểu `Record<Sport, Record<'vi' | 'en', SportTerms>>` để thêm môn là lỗi compile nếu thiếu từ.
3. Schema + migration: sửa `tournament-event.prisma`; trong worktree sạch chạy `prisma migrate dev --create-only --name add_event_sport`, đổi tên thư mục sang `20261209130100_add_event_sport`. SQL chỉ được có:
   `CREATE TYPE "Sport" AS ENUM ('TABLE_TENNIS');` và `ALTER TABLE "Event" ADD COLUMN "sport" "Sport" NOT NULL DEFAULT 'TABLE_TENNIS';` — có dòng nào của lane B (rankings) thì xóa khỏi file này.
4. Tập dượt rollback trên DB `_test`: `migrate deploy` → tạo 1 giải → chạy rollback (dưới) bằng `prisma db execute --file <scratchpad>/rollback-09c.sql` → `migrate deploy` lại → giải cũ có `sport = TABLE_TENNIS`.
5. API: DTO + view + 2 query public. Prisma enum `Sport` và `SPORTS` phải khớp: test trong `event-sport.e2e-spec.ts` so `Object.values(Sport)` (từ `@kamito/db`) với `SPORTS`.
6. Client: `getDictionary(locale, sport?)` + memo; `loadEventPage` và trang trận truyền sport; đổi 16 khóa theo R5.
7. Test (F = đỏ trên HEAD):
   - **F** `sport-terminology.test.ts`: lạ/null → bóng bàn; `fillSportTerms('{@Game} {n}', vi)` = `Ván {n}`; token lạ `{@x}` giữ nguyên; `{n}` không đổi; `fillSportTermsDeep` không sửa object gốc; bộ từ giả `{ Game: 'Séc', … }` cho `Séc {n}` (chứng minh đường đi cho môn khác).
   - **F** `sport-dictionary.test.ts`: với vi/en, 16 khóa sau `getDictionary(l)` bằng đúng chuỗi cũ (ghi nguyên văn); `getDictionary(l, 'TABLE_TENNIS') === getDictionary(l)`; `getDictionary(l, 'XYZ')` ra chữ bóng bàn; duyệt toàn bộ từ điển không còn chuỗi chứa `{@`.
   - **F** `event-sport.e2e-spec.ts`: tạo giải không gửi `sport` → view admin `TABLE_TENNIS`; PATCH `sport: 'BADMINTON'` → 422 (mã lỗi kiểm tra dữ liệu của API); PATCH `TABLE_TENNIS` → 200; `GET /public/events/:slug` có `sport`; chi tiết trận có `event.sport`; parity enum.
   - Hồi quy không đổi: `public-events.e2e-spec.ts`, `public-matches.e2e-spec.ts`, client unit toàn bộ, Playwright công khai trang trận/nhánh/bảng/lịch (chữ "Ván 1", "Bàn T01" vẫn thấy).
8. Docs (step trên), rồi `ui-consistency:verifying` theo checklist, rồi review.

## Rollback SQL
```sql
ALTER TABLE "Event" DROP COLUMN "sport";
DROP TYPE "Sport";
DELETE FROM "_prisma_migrations" WHERE migration_name = '20261209130100_add_event_sport';
```
Code cũ không đọc cột này; rollback code chỉ cần revert merge commit. Client mới chạy với API cũ vẫn đúng (thiếu `sport` = bóng bàn).

## Checks
```bash
cd /f/wtt && : "${PHASE_TEST_ENV:?lead sets the per-phase test env file}" && set -a && . "$PHASE_TEST_ENV" && set +a
pnpm db:print-target; case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/db exec prisma migrate deploy && pnpm --filter @kamito/shared test
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api exec vitest run test/event-sport.e2e-spec.ts test/public-events.e2e-spec.ts test/public-matches.e2e-spec.ts
pnpm --filter @kamito/client typecheck && pnpm --filter @kamito/client test && pnpm --filter @kamito/client build
pnpm lint
```

## Todo
- [x] F test đỏ · [x] shared helper · [x] schema + migration · [x] rollback tập dượt · [x] API · [x] client dictionary + 16 khóa · [x] hồi quy xanh (unit và API e2e; Playwright chờ gate lead) · [x] docs · [x] verifying (Playwright: lane 86/86 + V9 gate; manual broader UI not implied) · [x] review

## Success Criteria
- Mọi trang công khai, vi và en, hiển thị chữ y như `main` (test chuỗi + Playwright hiện có xanh).
- `Event.sport` có trong DB, API admin, 2 payload công khai; giá trị lạ bị 422.
- Thêm một môn sau này chỉ cần: 1 migration `ADD VALUE`, 1 mục trong bảng từ, (tuỳ D4) ô chọn admin — compile báo thiếu từ.

## Risk Assessment
| Rủi ro | L×I | Giảm thiểu |
|---|---|---|
| Sai một chữ sau khi token hóa (dấu, hoa/thường) | M×M | test so nguyên văn 16 khóa × 2 locale, chép từ `main` trước khi sửa |
| Lời gọi `getDictionary` mới quên sport → vẫn bóng bàn | L×L | chấp nhận: đúng với dữ liệu hiện tại; 09c-2 rà lại |
| `migrate dev --create-only` nhặt thay đổi schema của lane B | M×M | tạo migration trong worktree sạch; soát SQL ở bước 3 |
| Xung đột `vi.json`/`en.json`, `shared/index.ts` với lane khác | M×L | chỉ sửa giá trị tại chỗ / thêm 1 dòng cuối; rebase tay |
| Cache Redis còn JSON cũ thiếu `sport` | L×L | field optional, thiếu = bóng bàn |

## Security Considerations
Không đổi quyền: `sport` đi qua DTO admin hiện có (cùng quyền sửa giải), zod enum chặn giá trị lạ; không có dữ liệu cá nhân.

## Next Steps
- 09c-2 (khi owner chọn môn thứ hai, sau lane A): `ALTER TYPE "Sport" ADD VALUE`, bộ từ môn mới (owner duyệt), ô chọn admin (D4), chặn đổi môn (D8), token hóa admin/umpire/PDF/lỗi API, SEO "bóng bàn" theo môn, chặn `POINT` nếu môn không tính điểm rally.
- 09c-2, trang ngoài giải vẫn dùng từ điển mặc định (bóng bàn) và cần nhận `sport` của giải khi có môn thứ hai: match-card trang chủ, `/players/[slug]`, tài khoản `my-matches-section.tsx:34`, trang tìm kiếm.

## Unresolved questions
- D3: owner muốn môn thứ hai nào (pickleball/cầu lông)? Nếu chọn thêm ngay → +0,5 ngày, D4 đổi sang hiện ô chọn và phase phải chạy sau lane A.
- Từ tiếng Việt cho môn mới ("game" hay "ván", "sân") cần owner duyệt.
