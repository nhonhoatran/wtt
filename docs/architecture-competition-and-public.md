# Kiến trúc: bốc thăm, nhập tỷ số và site công khai

> Cập nhật: 2026-11-30 · Nguồn đối chiếu: nội dung tách nguyên văn từ [system-architecture](./system-architecture.md) tại `206ec6b`; chỉ đổi đường dẫn liên kết.
> Mục đích: bốc thăm và vòng bảng (phase 06), nhập tỷ số, lịch và revalidate (phase 07), site công khai (phase 08), xếp hạng và hồ sơ công khai (phase 10).
> Xem tổng quan: [system-architecture.md](./system-architecture.md)

## Bốc thăm và vòng bảng (phase 06)

Phạm vi: sinh nhánh `MAIN`, `QUALIFYING`, `GROUP` cho một nội dung, hạt giống, BYE, công bố, thao tác sau công bố có xem trước (`dryRun`). Chi tiết API, engine, walkover treo và mã lỗi: [draws-and-groups.md](./draws-and-groups.md).

### Mô hình dữ liệu

Nguồn: `draws-and-matches.prisma`, `groups-and-standings.prisma`.

| Model | Vai trò | Ràng buộc chính |
|---|---|---|
| `Draw` | Nhánh của một nội dung | unique `(subEventId, kind)`; `status` DRAFT/PUBLISHED; `version` cho khóa lạc quan; `randomSeed` để tái lập; `groupSeedingMode`, `separateByUnit` cho vòng bảng (02b, [chi tiết](./draws-and-groups.md#tách-đơn-vị-và-hạt-giống-rắn-v2-02b)); `pins` (JSONB, null = không ghim) và `balanceByesByHalf` (02c, [chi tiết](./draws-and-groups.md#ghim-hạt-giống-và-tách-đơn-vị-nhánh-chính-v2-02c)) |
| `BracketPosition` | Ô trong nhánh | unique `(drawId, section, position)`; `source` ENTRY/BYE/QUALIFIER/GROUP_PLACE |
| `Round` | Vòng | unique `(drawId, scopeKey, number)`; `scopeKey` là `S1..Sk` hoặc `G-<mã bảng>` |
| `Match` | Trận | unique `(eventId, matchNo)`; nguồn hai phía lưu JSON; cột lịch để trống tới phase 07 |
| `Game` | Ván | Có trong schema, phase 06 chưa ghi |
| `EventMatchCounter` | Cấp `matchNo` theo giải | Upsert dưới khóa dòng; không lùi khi sinh lại nháp (số có thể hở) |
| `Group`, `GroupMember`, `GroupStanding` | Bảng vòng tròn | BXH tính lại toàn bộ, không sửa tăng dần |

Trạng thái khóa cấu trúc không lưu cột. `isStructureLocked` trả true khi có trận LIVE hoặc OFFICIAL không phải BYE (`packages/db/src/domain/draw-locks.ts`).

### Module API

| Module (`apps/api/src/modules/`) | Việc làm | Quyền |
|---|---|---|
| `draws` | Preview, sinh nháp, swap, publish, xóa nháp, xếp vòng loại và bảng vào MAIN, unpublish, thay và rút VĐV, sửa thể thức vòng | `tournaments.*` |
| `groups` | Nhập hạng tay, tính lại BXH | `tournaments.update` |
| `dashboard` | Số liệu trang Tổng quan, chỉ đọc, tính ở DB. `GET /admin/dashboard/summary`: số giải đang diễn ra, trận hôm nay (chưa chốt, quá giờ, đã chốt), số VĐV đang thi đấu, tiến độ từng giải (tối đa `dashboard.liveEventLimit` giải) và `recentActivityLimit`. `GET /admin/dashboard/pending-matches?page&pageSize`: trận chưa chốt hôm nay (`SCHEDULED` hoặc `LIVE`) của các giải đang diễn ra, sớm nhất trước, phân trang ở server. "Hôm nay" tính theo múi giờ từng giải; loại trận BYE, trận vô hiệu và nhánh chưa công bố | `summary`: `tournaments.list`; `pending-matches`: `matches.list` |
| `matches` | Đọc trận: danh sách của giải (`GET /events/:eventId/matches`, lọc session và bàn) và chi tiết (`GET /matches/:id`). `MatchQueryService`, `match-view.ts` | `matches.list`, `matches.read` |
| `match-results` | Bắt đầu, hủy bắt đầu, lưu tạm, chốt, sửa tỷ số, xem trước và mở lại (phase 07); bên A-B-C của trận đồng đội (02e, `tie-sides.service.ts`). `match-result.service.ts`, `match-progress.service.ts`, `match-amend.service.ts`, `match-reopen.service.ts`; khóa trong `match-lock.ts`; đẩy nhánh trong `bracket-advance.ts`. Chi tiết: [match-results](./match-results.md) | `matches.update`, `confirm`, `amend`, `reopen` (kèm step-up) |
| `scheduling`, `sessions` | Session, xếp lịch (`PATCH /admin/matches/:id/schedule`), xung đột, phiếu trận, giải phóng ô (phase 07). Chi tiết: [scheduling](./scheduling.md) | `tournaments.*`; phiếu trận dùng `matches.list` |
| `exports` | Xuất xlsx: đăng ký (phase 05), lịch và kết quả (phase 07) | `tournaments.list` |
| `public-scope` | Quy tắc hiển thị hồ sơ VĐV công khai dùng chung (40c): `public-player-privacy.ts` với `PUBLIC_PROFILE_WHERE`, `publicProfileSql`, `hasPublicProfile`, `PUBLIC_PLAYER_NAME_SELECT`. Không có route riêng | Không áp dụng |
| `revalidation` | Enqueue tag sau commit (`RevalidationEnqueueService`, global), tag theo mutation (`cache-tags.ts`), phủ route (`route-tag-coverage.ts`), nút làm mới trang công khai | `tournaments.update` (làm mới) |

Dịch vụ chính: `draws` có `DrawParamsService`, `DrawGenerationService`, `DrawEditService`, `DrawPublishService`, `DrawPostPublishService`, `GroupWithdrawalService`, `GroupQualifierService`, `RoundFormatService`. `groups` có `GroupStandingsService`, `GroupAdminService`, `GroupViewService`.

### Khóa và thao tác ghi

- Mọi thao tác ghi nhánh mở bằng `loadDrawLocked` (`apps/api/src/modules/draws/draw-lock.ts`): khóa `SubEvent`, khóa `Draw`, rồi mới kiểm `expectedVersion` trên dòng vừa khóa.
- Thứ tự: `SubEvent` → `Draw` → `Group` (theo `id`) → `Player` → `EventMatchCounter`. Draw không lấy khóa Player. Phase 06 không khóa dòng `Match`; phase 07 khóa `Match` sau `Group`, xem [Nhập, lịch và revalidate](#nhập-lịch-và-revalidate-phase-07).
- `dryRun` chạy đúng code thật trong transaction rồi rollback. Chi tiết: [draws-and-groups.md](./draws-and-groups.md#xem-trước-và-thao-tác-sau-công-bố-dryrun).
- Quy ước `expectedVersion` và mã 409 `DRAW_VERSION_CONFLICT`: [code-standards.md](./code-standards.md#bốc-thăm-và-vòng-bảng-phase-06).

## Nhập, lịch và revalidate (phase 07)

Chi tiết theo nhóm chức năng: [match-results](./match-results.md) (nhập, chốt, sửa, mở lại tỷ số), [scheduling](./scheduling.md) (session, xếp lịch, phiếu trận, xuất file), [cache-revalidation](./cache-revalidation.md) (tag và phủ route).

### Luồng ghi nhập tỷ số

```
admin ──POST /admin/matches/:id/confirm──> api
  transaction:
    khóa SubEvent → Draw → Group (trận bảng) → Match
    kiểm expectedVersion, trạng thái, validateMatchScore
    ghi Game, cập nhật Match thành OFFICIAL
    đẩy người thắng vào trận kế (nhánh loại trực tiếp) hoặc tính lại BXH (bảng)
    ghi audit match.confirm
  commit
  đọc lại chi tiết trận, gửi tag cache (ngoài transaction)
```

### Thứ tự khóa (phase 07)

| Thứ tự | Khóa | Dùng bởi |
|---|---|---|
| 1 | `SubEvent` (`FOR UPDATE`, theo `id` tăng dần khi có nhiều nội dung) | Trận, lịch, mở lại, áp dụng xếp tự động |
| 2 | `Draw` (`FOR UPDATE`), kiểm `PUBLISHED` | Trận, lịch. Mở lại khóa mọi nhánh của nội dung: QUALIFYING, GROUP, MAIN |
| 3 | `Group` theo `id` tăng dần | Trận bảng, mở lại khi có bảng |
| 4 | `EventSession` theo `id` tăng dần (`FOR UPDATE`) | Xếp lịch, sửa session, đổi múi giờ, giải phóng ô, áp dụng xếp tự động |
| 5 | `Match` (`FOR UPDATE`), rồi kiểm phiên bản | Mọi thao tác trên trận |

Luồng nhập tỷ số không khóa `Player`. Thứ tự khóa của đăng ký và nhánh ở phase 05 và 06 nằm ở [Thứ tự khóa](./architecture-players-and-imports.md#thứ-tự-khóa). Phase 07 chèn `EventSession` trước `Match`.

Áp dụng xếp tự động khóa `SubEvent` và `EventSession` theo thứ tự trên, nhưng chạy READ COMMITTED và đọc snapshot sau khi đã khóa. Chi tiết: [scheduling](./scheduling.md#xếp-tự-động-và-áp-dụng).

### Revalidate

Tag gửi sau commit qua queue `revalidate` (job `revalidate-tags`, tối đa 200 tag mỗi job). Worker gọi `client` `/api/revalidate`. Lỗi enqueue không hoàn tác thao tác đã commit: API trả `warnings: ["PUBLIC_REFRESH_DELAYED"]`. Mọi route ghi `/admin` phải có dòng trong `ROUTE_TAG_RULES`; test `apps/api/test/cache-tags-coverage.e2e-spec.ts` kiểm việc này. Bảng mutation, hằng số và khe hở: [cache-revalidation](./cache-revalidation.md).

### Route `/api/revalidate` ở client (phase 08)

| Bước | Kiểm | Khi sai |
|---|---|---|
| 1. Host | Khớp `REVALIDATE_ALLOWED_HOSTS` (host:port, không đọc `X-Forwarded-Host`). `proxy.ts` kiểm trước route | 404 |
| 2. Method | Chỉ `POST`. `GET` trả 404 | 404 |
| 3. Secret | Header `x-revalidate-secret` so với `REVALIDATE_SECRET` (SHA-256, `timingSafeEqual`) | 403 |
| 4. Body | `{tags}`: 1 đến `REVALIDATE_MAX_TAGS` (200) tag, mỗi tag qua `isValidCacheTag` | 400 `invalid tags` |

Thành công: vô hiệu phiên bản tag trong Redis response cache dùng chung, trả `{revalidated}`. Redis lỗi trả 503 để worker retry. Lớp Host là phòng thủ nhiều lớp. Quy tắc chặn ở Traefik cần kiểm trên hạ tầng thật; secret vẫn được kiểm trước invalidation.

## Ghi sau commit: CommittedWriteRunner (nhóm C)

Ghi trận (sáu mutation qua `MatchWriteRunner`) và CRUD danh mục dùng cùng một đường (`common/write/committed-write-runner.ts`):

```
runner.run(work, { timeout })
  transaction: work(tx) dựng data từ tx, đánh dấu rankingDirtyAt   (cùng commit)
  commit
  guard 1: revalidation.enqueue(tags)        lỗi → PUBLIC_REFRESH_DELAYED
  guard 2: ranking.enqueueRecompute(ids)     lỗi → RANKING_RECOMPUTE_DELAYED
  response: { data, ...extra, warnings? }
```

- Hai guard độc lập: guard 1 lỗi không bỏ qua guard 2. Không tail nào ném lỗi, nên kết quả đã commit không thành 500.
- Dựng `data` trong transaction nên không có đoạn đọc sau commit. Các tag đọc DB dùng hàm, chạy sau commit.
- Khóa dòng danh mục: update `FOR NO KEY UPDATE`, delete `FOR UPDATE` (chặn insert con đang chạy). Chi tiết: [code-standards](./code-standards.md#ghi-sau-commit-và-committedwriterunner-nhóm-c).
- Tail viết tay còn lại (ví dụ `AutoScheduleService.apply`) chuyển sang runner ở W8.

## Site công khai (phase 08)

Chi tiết route, API, cache, proxy, SEO, in ấn, CSP và việc còn mở: [public-site.md](./public-site.md).

Tóm tắt:
- Trang Server Component trong `apps/client/src/app/[locale]/` (vi, en). Mọi dữ liệu đọc qua `publicGet()` (`lib/public-data.ts`, `lib/api-client.ts`, chỉ server).
- Request từ client đến `api` mang header `x-internal-secret` (`SSR_INTERNAL_SECRET`). API không có domain công khai, nên secret là ranh giới thật.
- API `GET /api/v1/public/*`: `@Public()` + `SsrInternalGuard`, một predicate phạm vi `publicScope`, serializer whitelist. Không công khai thì 200 `{data: null}`, không 404.

```
Browser ──> client (Next SSR, proxy.ts: locale, rate limit, chặn /api/revalidate)
              publicGet(): header x-internal-secret, Redis response/tag cache (TTL theo policy), upstream no-store + timeout
client ──> api: GET /api/v1/public/*  (API_INTERNAL_URL, không qua Traefik)
api:   @Public + SsrInternalGuard ──> publicScope ──> serializer whitelist
```

Cache: tag chính xác theo mutation (`packages/shared/src/public-cache-tags.ts`), TTL dự phòng (`PUBLIC_REVALIDATE_SECONDS`, `MATCHDAY_REVALIDATE_SECONDS`), trang có `q` không cache. Bảng tag và mutation: [public-site.md](./public-site-cache-seo-security.md#dữ-liệu-và-cache).

Lịch công khai: `PublicScheduleQuery` trong `public-competition` đọc lịch phase 07, áp phạm vi công khai, gom session → bàn → trận và lọc bằng mã `session`/`table`. Hợp đồng `packages/shared/src/public-schedule-contract.ts`; client render ở tab Thông tin, gắn tag lịch và giải, in từng session/bàn trên trang riêng. Không thay đổi schema. Kiểm local đạt: API tích hợp, Playwright lịch (5 đạt/1 bỏ qua PDF mobile), client build/typecheck/lint (2026-11-15).

## Xếp hạng và hồ sơ công khai (phase 10)

`public-rankings` đọc bảng đang bật và kỳ `PUBLISHED` mới nhất; hạng, điểm, biến động và breakdown dùng `RankingSnapshotRow`, không tính lại từ sổ điểm sống. Breakdown mới lưu `eventId` nội bộ ổn định: kiểm phạm vi theo id, link theo slug hiện tại, tên/điểm giữ giá trị chốt; snapshot cũ thiếu id che nhãn/link, không sửa kỳ đã công bố. Overview giới hạn bằng setting `ranking.overviewTopN`; trang bảng lấy đủ breakdown của dòng trong trang bằng một truy vấn rows, cùng các truy vấn metadata/count/bộ lọc. API rankings hỗ trợ gzip của Node, SSR gửi `Accept-Encoding: gzip`. Ngân sách 80 KiB đo body HTTP đã nén; JSON thô có thể vượt, không cắt khoản điểm. Chi tiết phép đo: [public-site](./public-site.md#xếp-hạng-và-hồ-sơ-vđv-phase-10).

`public-players` lọc và sắp xếp tên/hạng tại PostgreSQL trước phân trang. Hồ sơ chuẩn dùng `p-<UUID>` (`publicPlayerSlug` trong shared), không lộ slug sinh từ tên thật. Query đệ quy giải chuỗi gộp có chống vòng lặp; slug cũ hoặc hồ sơ đã gộp trả `{redirectTo}` khi đích công khai. Proxy Next chuyển 301; đích ẩn/ngừng hoạt động trả null và trang Next 404. Hồ sơ chuẩn có 3 truy vấn SQL: thông tin + setting, hạng, giải đã đăng ký; lịch sử kết quả phân trang ở endpoint riêng, chỉ trận `OFFICIAL` không BYE/void trong giải và draw công khai.
Điều kiện hồ sơ công khai (`isActive`, `isPublicProfile`, chưa gộp) nằm ở một predicate dùng chung, `apps/api/src/modules/public-scope/public-player-privacy.ts` (40c). Danh sách, hồ sơ, kết quả, bảng đấu và yêu cầu liên kết VĐV đều dùng predicate này. Kết quả và thành tích tra `entryId` trước, rồi đếm và lấy trang trong một `$transaction` REPEATABLE READ, nên trang và tổng cùng một snapshot. `player-lookup-visibility.ts` vẫn là quy tắc rộng hơn, tách riêng. Đầu ra không đổi.
Serializer whitelist tôn trọng tên thay thế; hồ sơ ẩn không link/ảnh, vẫn có tên trong kết quả; không SĐT/email/ngày-năm sinh. Consent 2026-11-27: BTC giữ bằng chứng ngoài ứng dụng, chỉ bật hồ sơ mới sau xác nhận; giữ `player.showAge=false`, `noindex=true`, không Person/sitemap, không model consent/backfill. [Quyết định](../plans/261127-debt-closure/btc-consent-decisions.md). Cache gắn tag hồ sơ + `players/rankings/events/settings`; mutation gửi slug cũ và ID chuẩn. Điểm tab Thông tin lấy phiên bản tại `endDate`; `rankingRules.write` refresh sau lưu ma trận. Hợp đồng: `packages/shared/src/public-ranking-contract.ts`.

### Bảng xếp hạng đơn vị (V5, 06a)

- **Cấu hình:** `RankingList.unitTableEnabled` (mặc định `false`), `unitAggregation` (`ALL` | `TOP_N`), `unitTopN` (1–50, CHECK), `unitTableKind` (null = mọi loại), và (phase 08) `unitPairCounting` (`PER_PLAYER` | `ONCE_PER_UNIT`, mặc định `PER_PLAYER`), `unitKindFallback` (mặc định `false`), `unitIncludeHidden` (mặc định `true`). Schema: `packages/db/prisma/schema/rankings.prisma`. Migration: [V5](./deployment-migration-runbooks.md#migration-v5-2026-12-08).
- **Dựng:** `apps/worker/src/processors/ranking-snapshot-processor.ts` gọi `buildUnitSnapshotRows` (`packages/ranking-engine/src/unit-snapshot-builder.ts`, gán đơn vị và cộng điểm) với dữ liệu từ `apps/worker/src/ranking/load-unit-contributions.ts`. `replaceDraftSnapshot` (`apps/worker/src/ranking/write-snapshot-rows.ts`) ghi dòng VĐV và dòng đơn vị trong cùng giao dịch khi thay bản nháp. Chỉ thao tác công bố đổi trạng thái.
- **Bất biến:** `RankingSnapshotUnitRow` dùng lại trigger `ranking_snapshot_row_guard()`: dòng của kỳ đã công bố không sửa, không xóa.
- **Đóng băng luật:** `RankingSnapshot.unitAggregation`, `unitTopN`, `unitTableKind` (migration `20261208130101`) ghi lúc dựng bản nháp. Trang công khai đọc luật từ kỳ, không đọc từ cấu hình đang sửa; kỳ cũ hoặc khi tắt thì null.
- **Tùy chọn luật (phase 08):** engine `unit-snapshot-builder.ts` nhận `rule.pairCounting|kindFallback|includeHidden` (bỏ trống = hành vi cũ); `unit-pair-counting.ts` chọn VĐV tính của đôi cùng đơn vị (cần `UnitLedgerRow.entryId`; tên VĐV để phá hòa). Loader nạp lịch sử đơn vị của mọi VĐV khi bật `kindFallback`. Cột đóng băng trên `RankingSnapshot` (migration `20261208140000`). API đọc luật qua `public-rankings/unit-rule-resolver.ts` (kỳ → đóng băng; kỳ có `unitAggregation` mà cột mới null → mặc định; kỳ chưa có luật → bảng); hợp đồng công khai thêm `unitKind`, `pairCounting`, `kindFallback`, `includeHidden`.
- **Đọc:** `apps/api/src/modules/public-rankings/public-unit-rankings.query.ts` lấy kỳ `PUBLISHED` mới nhất, sắp theo `UNIT_ROW_ORDER` (`ranking-snapshots/ranking-unit-contributors.ts`, dùng chung với admin). `public-unit-ranking.serializer.ts` giới hạn 30 người đóng góp mỗi đơn vị, phần còn lại thành `hiddenContributors`.
- **Hiệu năng:** tắt bảng thì không có truy vấn đơn vị. Test `ranking-unit-table-performance.e2e-spec.ts` đo dựng bản nháp với 3000 VĐV và 60 đơn vị; mức chênh lệch đo được nhiễu, khoảng 5% thường gặp. Mục tiêu 10%.
- **Đã đóng (phase 08):** L2 (`unitKindFallback`), L6 (`unitIncludeHidden`) và đôi cùng đơn vị (`unitPairCounting`) thành tùy chọn từng bảng; mặc định giữ hành vi cũ.

### Bảng xếp hạng ELO (wave 9, 09b)

Mặc định mọi bảng là `PLACEMENT` (như trên). Bảng `ELO` đổi cách tính điểm, không đổi luồng duyệt, công bố và khóa bất biến.

- **Chọn và giới hạn:** `RankingList.method` (`PLACEMENT` | `ELO`, mặc định `PLACEMENT`). ELO chỉ cho bảng đơn (`competitorKind = SINGLES`): bảng đôi bị 422 `ELO_SINGLES_ONLY`. ELO không dùng bảng đơn vị: 422 khi `unitTableEnabled = true`, và form admin tự tắt công tắc khi chọn ELO. Đồng đội không có bảng xếp hạng.
- **Tham số:** `eloK` (mặc định 32, 1–100) và `eloInitialRating` (mặc định 1500, 100–3000), có CHECK trong DB. Đổi tham số hoặc phương pháp không đánh dấu dựng lại; bản nháp kế tiếp mới dùng.
- **Trận được tính** (`apps/worker/src/ranking/load-elo-matches.ts`, `isRatedResult` trong `packages/ranking-engine/src/elo-rating.ts`): trận đơn `OFFICIAL`, không bị hủy, thuộc nội dung gắn bảng, giải không hủy, `endDate` không sau ngày dựng. `NORMAL` được tính. `RETIRED` chỉ được tính khi đã có ít nhất một ván (`games1 + games2 ≥ 1`). Không tính: `WALKOVER`, `DISQUALIFIED`, `BYE`, thiếu một bên, hai bên cùng một VĐV. Điểm thủ công (`MANUAL`) không đi vào ELO.
- **Cách cập nhật:** `expectedScore(r, o) = 1 / (1 + 10^((o − r) / 400))`, mỗi trận đổi `K × (S − E)` cho mỗi bên. Các giải xếp theo `(endDate, startDate, eventId)`. Trong một giải mọi trận dùng điểm trước giải; phần thay đổi cộng dồn và áp cuối giải, trận trong giải xếp theo `(matchNo, matchId)`. Điểm giữ số thực khi tính và chỉ làm tròn khi ghi (`points = round(rating)`). Thay đổi của mỗi giải là `round(sau) − round(trước)`, nên tổng khớp điểm hiển thị.
- **Đóng băng:** bản nháp ghi `RankingSnapshot.method`, `eloK`, `eloInitialRating`. Trang công khai lấy phương pháp và tham số từ kỳ đang hiện, không từ cấu hình đang sửa. Kỳ `PUBLISHED` bất biến như các bảng khác.
- **So kỳ trước:** `previousRank` và biến động chỉ so với kỳ `PUBLISHED` gần nhất **cùng phương pháp** (`findPreviousSnapshot(..., { sameMethod: true })` ở tóm tắt và danh sách dòng của admin; worker lọc `method` khi dựng). Riêng bước công bố vẫn so với kỳ gần nhất của mọi phương pháp, vì danh sách cache cần làm mới là phần trang công khai đang hiện thực sự đổi.
- **Chi tiết theo giải:** tối đa 20 giải gần nhất, mới trước, cùng hình `BreakdownItem`: `ledgerId = "elo:<eventId>"`, `stageCode = null`, `points` là thay đổi đã làm tròn, thêm `matches`, `wins`, `ratingAfter`. Công khai gửi `matches` và `wins` khi đủ cả hai; `ratingAfter` chỉ có trong dữ liệu admin.
- **Công khai:** `PublicRankingListInfo.method` và `elo: { k, initialRating } | null` lấy từ kỳ đang hiện. Trang bảng có nhãn "Điểm ELO", ghi chú luật và panel chi tiết theo giải. Trang giải bỏ bảng ELO khỏi bảng điểm theo vòng (`method: 'PLACEMENT'`). Trang chủ và hồ sơ VĐV đổi nhãn theo phương pháp của kỳ hiện.
- **Quay về PLACEMENT:** đặt `method = PLACEMENT`, dựng bản nháp, công bố. Không cần SQL. Kỳ ELO đã công bố vẫn giữ nguyên trong lịch sử.
- **Giới hạn đã biết:** serializer công khai thiếu tham số trong snapshot (không xảy ra với kỳ ELO dựng bằng code hiện tại) sẽ lấy tham số hiện tại của bảng (ghi nhận L1 của review 09b, đã chấp nhận). Sửa kết quả sau khi dựng làm điểm dựng lại đổi; kỳ đã công bố không đổi. Không lọc VĐV lâu không đấu (`validityDays` không áp dụng cho ELO). Chưa có ELO đôi, K tạm thời hay sàn điểm.
- **Tham chiếu:** [phase 09b](../plans/261204-1108-vttf-boss-feedback-priorities/phase-09b-elo-ranking-method.md) (quyết định E1–E11), [runbook V9](./deployment-migration-runbooks.md#migration-v9-2026-12-09).

### Trận tranh hạng Ba và giai đoạn đạt được (W5)

`packages/ranking-engine/src/stage-reached.ts` (phase 29a, trên `main`):

- Trận 3P (`roundCode = 3P`) không tính vào giai đoạn đạt được và không tính là trận đã đấu. Hai người thua bán kết giữ giai đoạn bán kết và điểm bán kết; trận 3P chỉ quyết định hạng 3/4 trên nhánh.
- Người rút ở bán kết vẫn là không đấu (no-show), kể cả khi trận 3P có kết quả hoặc walkover. Khi trận duy nhất ngoài 3P của người đó là thua walkover, mặc định không có điểm giai đoạn bán kết (`ranking.awardPointsOnWalkoverLoss`, mặc định tắt; bật thì có điểm).
- Phân biệt: hai người thua bán kết thua thật (không rút) đều giữ điểm bán kết theo dòng trên. Người đã rút ở bán kết không có điểm bán kết, dù trận 3P của họ có kết quả.
- Trận 3P không đổi điểm xếp hạng. Không có điểm riêng cho hạng Ba và hạng Tư (quyết định Q2, phương án A trong plan 261130).
- Test: `stage-reached.test.ts` (các ca “giữ SF khi thua trận tranh hạng Ba”, “no-show khi rút ở bán kết”).

### Tính lại xếp hạng và queue (phase 06)

Thao tác đã commit đánh dấu `rankingDirtyAt` trên sub-event (trong cùng transaction, qua runner ở trên), rồi gọi `RankingEnqueueService.enqueueRecompute` (`apps/api/src/modules/ranking-jobs/ranking-enqueue.service.ts`). Hàm này không ném lỗi. Enqueue lỗi hoặc quá 2 giây thì response đã commit mang cảnh báo `RANKING_RECOMPUTE_DELAYED`, và dirty mark vẫn còn.

Job dựng lại có `jobId` duy nhất và dedupe theo sub-event (`deduplication.id = rank-se-<subEventId>`, `keepLastIfActive`):

| Khi enqueue mới đến | Kết quả |
|---|---|
| Job cùng sub-event đang chờ | Bỏ enqueue mới. Job chờ đọc DB lúc chạy nên đã bao gồm thay đổi |
| Job đang chạy | Xếp đúng một lần chạy tiếp theo, để thay đổi commit giữa lúc chạy vẫn được tính |
| Job đang chờ thử lại (backoff) | Enqueue mới được gộp vào job đó. Nếu job cuối cùng vẫn lỗi, quét dirty là lưới an toàn |

- **Bỏ qua khi sạch.** Queue handler gọi `recomputeSubEvent(..., { skipIfClean: true })` (`apps/worker/src/processors/ranking-recompute-processor.ts`). Nếu không còn dirty mark thì job trả `'clean'` mà không đọc ledger và không ghi. Chỉ queue handler opt-in.
- **Quét dirty.** Scheduler `ranking-dirty-sweep` chạy mỗi `RANKING_DIRTY_SWEEP_INTERVAL_MINUTES` (worker env, mặc định 10 phút). Nó xếp lại sub-event có dirty mark cũ hơn `ranking.dirtySweepAgeMinutes` (`/settings`, mặc định 5 phút). Đây là lưới an toàn khi enqueue bị mất.
- **Giới hạn đã biết (W8):** worker-side producer của revalidate (`import-worker.ts`, `publishing-worker.ts`) vẫn dùng kết nối chung, chưa qua factory fail fast.
