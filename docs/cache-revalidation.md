# Revalidate cache công khai

> Bổ sung 2026-12-03 (W7): mutation `team.update`, route đội và trận đồng đội, tag của trang đội.
> Cập nhật: 2026-12-01 · W3 (P16): tag vòng đời trận bỏ `event-*`, thêm `players-list`, lịch gửi tag VĐV; thêm gộp lượt đọc API phía client (single-flight). Phase 11 thêm cache tags cho CMS; kiểm thử local và UI admin/công khai với API mẫu đã đạt. Chưa áp migration, chạy E2E dùng DB thật hoặc deploy staging. Các phần phase 07–10 đã có trong lịch sử và ghi chú bên dưới.
> Nguồn đối chiếu: `apps/api/src/modules/revalidation/` (`cache-tags.ts`, `route-tag-coverage.ts`, `revalidation-enqueue.service.ts`), `apps/api/test/cache-tags-coverage.e2e-spec.ts`, `packages/shared/src/{public-cache-tags,public-cache-tag-sets,revalidate-job-options,with-timeout}.ts`, `apps/worker/src/{revalidate-worker,publishing-worker,processors/revalidate-processor,processors/publishing-processors}.ts`, `apps/worker/src/import/import-revalidate-tags.ts`, `apps/admin/src/api/write-warnings.ts`.
> Tổng quan kiến trúc: [system-architecture](./architecture-competition-and-public.md#nhập-lịch-và-revalidate-phase-07). Cách thêm route mới: [code-standards](./code-standards.md#route-ghi-admin-mới-phải-đăng-ký-tag).

## Contents
- [Luồng](#luồng)
- [Quy tắc phủ route](#quy-tắc-phủ-route)
- [Tag công khai](#tag-công-khai)
- [Mutation và tag](#mutation-và-tag)
- [Bảng phủ route](#bảng-phủ-route)
- [Hàng đợi và thử lại](#hàng-đợi-và-thử-lại)
- [Gộp lượt đọc API phía client](#gộp-lượt-đọc-api-phía-client)
- [Cảnh báo hiện cho admin](#cảnh-báo-hiện-cho-admin)
- [Khe hở đã biết](#khe-hở-đã-biết)

## Luồng

```
api (sau commit)  ──> queue `revalidate`, job `revalidate-tags` {tags}, jobId `reval-<uuid>`
worker            ──> POST {CLIENT_INTERNAL_URL}/api/revalidate, header x-revalidate-secret
client            ──> kiểm Host, secret, body; vô hiệu tag trong Redis response cache dùng chung
```

- Tag gửi **sau commit**, ngoài transaction. Lỗi enqueue không rollback thao tác đã ghi. Response mang `warnings: ["PUBLIC_REFRESH_DELAYED"]`.
- Import Excel: worker gửi tag sau khi commit một lượt import (`import-revalidate-tags.ts`). Tag lấy từ `entryChangeTags` (cùng hàm với API) và danh sách VĐV.
- Client, route `/api/revalidate` và các bước kiểm: [system-architecture](./architecture-competition-and-public.md#route-apirevalidate-ở-client-phase-08).
- Bổ sung 2026-11-15: response API public đặt `fetch no-store`, TTL/tag nằm trong Redis dùng chung. Invalidation tăng generation và phiên bản tag nguyên tử; request bắt đầu trước invalidation không được ghi dữ liệu cũ trở lại. Redis lỗi đọc bỏ cache; invalidation lỗi trả 503 để worker retry. Hai Next production local đã kiểm invalidation qua một replica làm mới cả hai.

## Quy tắc phủ route

Mọi route ghi dưới `/admin` (POST, PUT, PATCH, DELETE) phải có một dòng trong `ROUTE_TAG_RULES` (`route-tag-coverage.ts`). Mỗi dòng là một trong hai:

| Loại | Ý nghĩa | Ví dụ |
|---|---|---|
| `tags(...)` | Route gửi các mutation trong `CACHE_TAGS` sau commit | `POST /admin/matches/:id/confirm` → `match.confirm` |
| `none(lý do)` | Route không làm đổi thứ mà trang công khai hiển thị. Lý do bắt buộc, dài hơn 5 ký tự | `POST /admin/imports` → "writes the import tables only" |

`apps/api/test/cache-tags-coverage.e2e-spec.ts` lấy danh sách route từ metadata của Nest rồi kiểm:
1. Mỗi route ghi `/admin/*` có trong `ROUTE_TAG_RULES`.
2. Không có dòng nào trong map mà route đã không còn.
3. Mỗi mutation trong map tồn tại trong `CACHE_TAGS` và xuất hiện trong mã nguồn (`'<mutation>'`). Mutation ghi trong map mà không ai gửi thì test rớt.
4. Mỗi `none` có lý do.

Test này chỉ kiểm có dòng hay không và có gọi mutation hay không. Nó **không** kiểm lý do `none` có đúng hay không. Xem [Khe hở đã biết](#khe-hở-đã-biết).

Thống kê lịch sử ngày 2026-11-14: 93 route ghi admin, 52 route `tags`, 41 route `none`. Phase 10 thêm `rankingRules.write`; danh sách hiện tại lấy từ `ROUTE_TAG_RULES` và test coverage, không dùng số lịch sử để kiểm đủ route.

## Tag công khai

Tag được dựng từ `publicCacheTags` (`packages/shared/src/public-cache-tags.ts`). Chỉ gồm `A-Z a-z 0-9 _ . -`, nối bằng `-`, không dùng ký tự đại diện. Tag hợp lệ theo `isValidCacheTag`: bắt đầu bằng chữ thường, tối đa 256 ký tự.

| Hàm | Tag | Trang dùng |
|---|---|---|
| `events()` | `events` | Danh sách giải, lịch giải, sitemap |
| `event(slug)` | `event-<slug>` | Tổng quan giải, thông tin, VĐV |
| `schedule(slug)` | `schedule-<slug>` | Trang trận, lịch giải |
| `draw(slug, code)` | `draw-<slug>-<code>` | Trang nhánh đấu |
| `groups(slug, code)` | `groups-<slug>-<code>` | Trang bảng đấu |
| `match(slug, matchNo)` | `match-<slug>-<matchNo>` | Trang trận |
| `resultsStrip()` | `results-strip` | Dải kết quả trên đầu trang |
| `players()` / `player(slug)` | `players`, `player-<slug>` | Danh sách VĐV, hồ sơ VĐV |
| `rankings()` / `ranking(code)` | `rankings`, `ranking-<code>` | Bảng xếp hạng công khai, hạng hiện tại trong hồ sơ/danh sách, sitemap bảng (phase 10) |
| `settings()` | `settings` | Cấu hình ảnh hưởng nhiều trang |
| `articles()` / `article(slug)` | `articles`, `article-<slug>` | Danh sách và chi tiết tin |
| `videos()` / `video(slug)` | `videos`, `video-<slug>` | Danh sách và chi tiết video |
| `pages()` / `page(slug)` | `pages`, `page-<slug>` | Trang tĩnh, footer và sitemap |
| `sponsors()` | `sponsors` | Dải tài trợ site và trang giải |
| `home()` | `home` | Trang chủ và nội dung các khối |

Tham số chỉ để xem (`round`, `round<nhánh>` ở trang nhánh đấu; `ranking` ở trang chủ) không đi vào `toQuery`, khóa cache hay tag: server luôn lấy cùng một bản bracket/trang chủ rồi chọn phần hiển thị. Trang trận lấy thêm bracket hoặc bảng đấu của đúng nội dung cho cột bên và "Đường đến trận này", dùng cùng hàm và tag `draw-*`/`groups-*` với hai trang đó, nên chốt trận làm mới cả ba. Tag `events` còn phủ `subEvent.*` (thẻ giải hiển thị nội dung) và bàn đổi tên (`venueTable.write`) làm mới trang trận, nhánh, bảng đấu và hồ sơ VĐV liên quan.

Trang đội công khai (W7, `GET /public/events/:slug/teams/:teamSlug`) không có tag riêng: dùng `event-<slug>` và `schedule-<slug>` (`PUBLIC_TEAM_PAGE_TAGS` trong `cache-tags.ts`; client `getTeam` dùng đúng hai tag này). Tiến độ trận con làm mới `schedule-<slug>`; kết quả, đăng ký, tên thành viên, nhánh và hiển thị làm mới `event-<slug>`. Bên là đội không góp `player-*` vào tag trận.

Entry dùng `entryChangeTags` (`packages/shared/src/public-cache-tag-sets.ts`): tag giải, `draw-*`, `groups-*` của các nội dung bị ảnh hưởng, `players` khi có VĐV mới, và `player-*` của các VĐV liên quan. Hàm này dùng chung cho API và worker.

Phase 10: mọi loader ngữ cảnh VĐV gửi cả `Player.slug` cũ và `publicPlayerSlug(id)` dạng `p-<UUID>`. Áp cho entry, sửa/gộp VĐV, chốt/sửa trận, thay đổi nhánh, công bố kỳ và commit import. Trang bảng/hồ sơ còn dùng tag chung `players`, `rankings`, `events`, `settings` theo `apps/client/src/lib/public-data.ts`, nên đổi quyền công khai/tên/ảnh, gỡ giải nguồn hoặc đổi tuổi/top N không giữ dữ liệu cũ tới hết TTL. Phạm vi breakdown kiểm bằng `eventId` nội bộ ổn định, không tin slug được tái sử dụng; snapshot cũ thiếu id che nhãn/link, vẫn giữ điểm/ngày.

## Mutation và tag

`CACHE_TAGS` (`cache-tags.ts`) ánh xạ mỗi mutation sang hàm dựng tag từ ngữ cảnh của thao tác. Các nhóm chính:

| Nhóm | Mutation | Tag gửi |
|---|---|---|
| Trận | `match.start`, `match.unStart`, `match.saveProgress` | Lịch (`schedule-*`), nhánh (`draw-*`), bảng (`groups-*`, nếu là trận bảng), `match-*`, `results-strip`, `player-*` của VĐV hai phía. Không gửi `event-*`: header giải chỉ đếm trận OFFICIAL, nên bắt đầu hoặc lưu tạm không đổi header |
| Trận | `match.confirm`, `match.amend`, `match.reopen` | Như trên, cộng `results-strip` và `player-*` của mọi VĐV hai phía |
| Trận (V4) | `match.finish` | Vòng đời trận: `event-*`, `schedule-*`, `draw-*`, `groups-*`, `match-*`. `POST` và `DELETE /admin/matches/:id/finish` |
| Trận (V4) | `match.stream` | Event, schedule, draw, groups (trận bảng), match, `player-*` của VĐV hai bên (`match-stream-tags.ts`). `PUT /admin/matches/:id/stream` |
| Trận (V4) | `POST /admin/matches/:id/points` | `match.saveProgress`, chỉ khi lượt ghi bắt đầu trận hoặc lưu xong một ván. Điểm thường không gửi tag. Tỷ số trực tiếp đọc qua route có TTL 2 giây, không tag |
| Trận (V4) | `match.duration` | Như lịch: `scheduleTags` của các trận bị tính lại giờ (`PUT /admin/matches/:id/duration`) |
| Nhánh | `draw.publish` | `events` (thẻ giải có cờ `hasPublicMatches`), `event`, `schedule`, `draw-*`, `groups-*` nếu nhánh có bảng, `match-*` của các trận trong nhánh |
| Nhánh | `draw.unpublish`, `draw.postPublishEdit` | Như trên (`events` chỉ ở `draw.unpublish`), `match-*` của cả nội dung (cả nhánh vòng loại và nhánh chính, vì rút có thể lan sang nhánh kia). `draw.postPublishEdit` thêm `player-*` của VĐV cũ và mới (khi thay) hoặc của VĐV bị rút |
| Nhánh | `draw.placeQualifiers` | Như `draw.publish`, nhưng chỉ cho các trận và VĐV vừa được xếp vào ô của nhánh MAIN đã công bố. Nhánh nháp không gửi tag |
| Bảng | `group.standings` | Như nhánh (bảng và nhánh). Dùng cho nhập hạng tay và tính lại BXH |
| Lịch | `schedule.update`, `session.create`, `session.update`, `session.delete` | Giải, lịch, `draw-*`, `groups-*`, `match-*` của các trận có giờ hoặc ô đổi, `player-*` của VĐV trong các trận đó. `session.update` đổi mã, tên hoặc tên tiếng Anh của buổi thì gửi `match-*` của mọi trận trong buổi, vì trang trận hiển thị nhãn buổi |
| Bàn (V4) | `session.tableDelay` | Như lịch (`scheduleTags`). `PUT /admin/events/:eventId/sessions/:sessionId/tables/:tableId/delay`. Giờ dự kiến trôi theo `now` nên TTL vẫn là lưới an toàn |
| Giải | `event.create`, `event.update`, `event.delete` | `events`, `event-*`, `schedule-*`, `draw-*`, `groups-*`, `match-*` |
| Giải | `event.publish`, `event.unpublish`, `event.cancel`, `event.uncancel` | Như `event.update`, cộng `results-strip` và các `match-*` của giải |
| `event.refresh` | Mọi tag của giải, gồm `player-*` của VĐV trong giải (nút "Làm mới trang công khai") |
| Nội dung thi đấu | `subEvent.create`, `subEvent.update`, `subEvent.delete` | `events` (thẻ giải hiển thị nội dung), `event-*`, `schedule-*`, `draw-*`, `groups-*` |
| Đăng ký | `entry.create`, `entry.update`, `entry.bulk` | Giải, `draw-*`, `groups-*`, `player-*` của VĐV liên quan. Tạo đội, thêm, bỏ thành viên và đổi đội trưởng (W7) cũng dùng nhóm này: trang đội và số VĐV nằm dưới `event-<slug>` |
| Đội (W7) | `team.update` | Đổi tên đội: như `entry.update` (không có `player-*`), cộng `schedule-<slug>`, `match-<slug>-<n>` của mọi trận có đội và `results-strip`, vì tên đội in trên mọi thẻ trận. Ngữ cảnh: `loadTeamTagContext` |
| VĐV | `player.create` | `players-list`, `player-*` của VĐV mới. Không gửi `players` (tag danh sách VĐV là `players-list`) |
| VĐV | `player.update`, `player.merge` | `players`, `rankings`, `player-*`, và tag giải và nội dung có đăng ký của VĐV |
| Danh mục | `tier.write`, `eventType.write`, `venue.write` | `events`, `event-*` của các giải dùng mục đó |
| Bàn | `venueTable.write` | Với mỗi trận công khai (giải đã công bố, nhánh đã công bố) chơi trên bàn: `event-*`, `schedule-*`, `draw-*`, `groups-*` nếu là trận bảng, `match-*`, `player-*` của VĐV hai phía (slug cũ và `p-<UUID>`), cộng `results-strip`. Trận của giải nháp không gửi tag. Bàn chưa có trận công khai thì không gửi gì |
| Ảnh | `media.update` | `events`, `event-*`, `players`, `rankings`, `articles`, `sponsors`, `home` để ảnh và alt text của hồ sơ, tin và nhà tài trợ được làm mới |
| Danh mục | `discipline.write`, `category.write` | `events`, các giải và trận dùng môn hoặc nhóm đó |
| Xếp hạng | `rankingList.write`, `ranking.publish` | `rankings`, `ranking-<code>`, `players`, `player-*` đổi thứ hạng |
| Quy tắc điểm | `rankingRules.write` | `events` và `event-*` của giải thuộc các hạng giải bị sửa; bảng điểm trong tab Thông tin đọc quy tắc theo ngày kết thúc giải |
| Cấu hình | `settings.update` | `settings` |
| CMS | `content.write` | `articles`, `videos`, `pages`, `sponsors`, `home`, `settings` |

Tag theo từng mutation không dùng wildcard. Tên mutation dùng camelCase có dấu chấm (`match.unStart`), không dùng kebab-case.

## Bảng phủ route

Bảng dưới đây liệt kê route theo mutation (cột "route") và theo lý do không gửi tag (cột "lý do"). Nguồn đầy đủ: `route-tag-coverage.ts`.

### Route gửi tag

| Mutation | Route |
|---|---|
| `event.create` | `POST /admin/events` |
| `event.update` | `PATCH /admin/events/:id` |
| `event.delete` | `DELETE /admin/events/:id` |
| `event.publish` | `POST /admin/events/:id/publish` |
| `event.unpublish` | `POST /admin/events/:id/unpublish` |
| `event.cancel` | `POST /admin/events/:id/cancel` |
| `event.uncancel` | `POST /admin/events/:id/uncancel` |
| `event.refresh` | `POST /admin/events/:id/revalidate` (nút "Làm mới trang công khai") |
| `subEvent.create` | `POST /admin/events/:eventId/sub-events`, `POST .../sub-events/bulk` |
| `subEvent.update` | `PATCH /admin/events/:eventId/sub-events/:id` |
| `subEvent.delete` | `DELETE /admin/events/:eventId/sub-events/:id` |
| `session.create` | `POST /admin/events/:eventId/sessions` |
| `session.update` | `PATCH /admin/events/:eventId/sessions/:id` |
| `session.delete` | `DELETE /admin/events/:eventId/sessions/:id` |
| `schedule.update` | `PATCH /admin/matches/:id/schedule` |
| `draw.publish` | `POST /admin/draws/:id/publish` |
| `draw.unpublish` | `POST /admin/draws/:id/unpublish` |
| `draw.postPublishEdit` | `POST /admin/draws/:id/replace-entry`, `POST /admin/draws/:id/withdraw-entry` |
| `draw.placeQualifiers` | `POST /admin/draws/:id/place-qualifiers`, `POST /admin/draws/:id/place-group-qualifiers` |
| `group.standings` | `PATCH /admin/groups/:id/manual-ranks`, `POST /admin/groups/:id/recompute` |
| `match.start` | `POST /admin/matches/:id/start` |
| `match.unStart` | `POST /admin/matches/:id/un-start` |
| `match.saveProgress` | `POST /admin/matches/:id/save-progress`, `PUT /admin/matches/:id/lineup` (W7), `PUT /admin/matches/:id/rubbers/:number` (W7, trận con chưa quyết định trận đồng đội) |
| `match.confirm` | `POST /admin/matches/:id/confirm`, `PUT /admin/matches/:id/rubbers/:number` (W7, trận con quyết định trận đồng đội) |
| `match.amend` | `POST /admin/matches/:id/amend-scores` |
| `match.reopen` | `POST /admin/matches/:id/reopen` |
| `entry.create` | `POST /admin/sub-events/:id/entries`, `POST /admin/registrations/:id/approve` (duyệt đăng ký trực tuyến), `POST /admin/sub-events/:subEventId/team-entries` (W7) |
| `entry.update` | `PATCH /admin/entries/:id`, `POST /admin/entries/:entryId/team-members`, `DELETE /admin/entries/:entryId/team-members/:playerId`, `PUT /admin/entries/:entryId/team-captain` (W7) |
| `team.update` | `PATCH /admin/entries/:entryId/team` (W7) |
| `entry.bulk` | `POST /admin/entries/bulk` |
| `player.create` | `POST /admin/players`, `POST /admin/player-claims/:id/create-player`, `POST /admin/registrations/:id/approve` khi body có `partner: { create }` (VĐV riêng tư, `noindex`; tag được gửi khi approve tạo VĐV, không gửi khi approve chỉ gắn `playerId`) |
| `player.update` | `PATCH /admin/players/:id` |
| `player.merge` | `POST /admin/players/merge` |
| `tier.write` | `POST /admin/tiers`, `PATCH /admin/tiers/:id`, `DELETE /admin/tiers/:id` |
| `eventType.write` | `POST /admin/event-types`, `PATCH /admin/event-types/:id`, `DELETE /admin/event-types/:id` |
| `venue.write` | `PATCH /admin/venues/:id` |
| `venueTable.write` | `PATCH /admin/venues/:id/tables/:tableId` |
| `category.write` | `PATCH /admin/categories/:id` |
| `discipline.write` | `PATCH /admin/disciplines/:id` |
| `media.update` | `PATCH /admin/media/:id` |
| `rankingList.write` | `POST /admin/ranking-lists`, `PATCH /admin/ranking-lists/:id`, `DELETE /admin/ranking-lists/:id` |
| `ranking.publish` | `POST /admin/ranking-snapshots/:id/publish` |
| `rankingRules.write` | `PUT /admin/ranking-rules/matrix` |
| `settings.update` | `PUT /admin/settings/:key`, `DELETE /admin/settings/:key` |
| `content.write` | `POST`, `PATCH`, `DELETE /admin/articles`, `/admin/videos`, `/admin/sponsors`, `/admin/static-pages` |
| `content.write` | `POST /admin/sponsors/reorder` |

### Route không gửi tag

| Lý do trong code | Route |
|---|---|
| Xóa khi đang được dùng, nên không có trang công khai nào hiển thị | `DELETE /admin/categories/:id`, `DELETE /admin/disciplines/:id`, `DELETE /admin/venues/:id` |
| Bảng điểm chỉ đổi khi tính lại (`group.standings`), không phải khi đổi thang | `PATCH` và `DELETE /admin/group-scoring-rules/:id` |
| Liên kết tài khoản người xem với VĐV, không có trang công khai nào hiển thị liên kết | `POST /admin/player-claims/:id/approve`, `.../link`, `.../reject`, `.../revoke` |
| Đăng ký chờ duyệt không bao giờ công khai | `POST /admin/registrations/:id/reject` |
| Thể thức không được API công khai và client hiển thị | `POST`, `PATCH`, `DELETE /admin/match-formats...`, `PATCH /admin/rounds/:id` |
| Bàn đang được dùng trong phiên hoặc trận thì không được xóa | `DELETE /admin/venues/:id/tables/:tableId` |
| Điểm danh VĐV không hiện trên trang công khai (W3, P21) | `POST /admin/events/:eventId/players/:playerId/check-in` |
| Mới tạo, chưa có giải nào dùng | `POST /admin/categories`, `POST /admin/disciplines`, `POST /admin/group-scoring-rules`, `POST /admin/match-formats`, `POST /admin/venues`, `POST /admin/venues/:id/tables`, `POST /admin/venues/:id/tables/bulk` |
| Chỉ đọc hoặc chỉ là gợi ý | `POST /admin/sub-events/:id/draws/preview`, `POST /admin/sub-events/:id/entries/suggest-seeds` |
| Nhánh nháp, chưa công bố | `DELETE /admin/draws/:id`, `POST /admin/sub-events/:id/draws`, `POST /admin/draws/:id/swap`, `POST /admin/draws/:id/swap-group-members` |
| Ghi bảng import, chưa đổi dữ liệu công khai (worker gửi tag khi commit) | `POST /admin/imports`, `PUT /admin/imports/:id/file`, `POST .../uploaded`, `POST .../validate`, `POST .../commit`, `PATCH .../rows/:rowNo` |
| Upload, tạo phiên tải ảnh; ảnh chỉ công khai khi giải tham chiếu tới | `POST /admin/media/intents`, `PUT /admin/media/:id/content`, `POST /admin/media/:id/complete` |
| Người dùng không hiển thị công khai | `POST`, `PATCH /admin/users...`, `POST /admin/users/:id/reset-password`, `POST /admin/users/:id/revoke-sessions` |
| Ranking nháp, chưa publish | `POST`, `DELETE /admin/ranking-points...`, `POST /admin/ranking-snapshots/drafts`, `DELETE /admin/ranking-snapshots/:id`, `POST /admin/ranking/recompute` |
| Hộp thư là dữ liệu riêng tư, đổi trạng thái không đổi trang công khai | `PATCH /admin/contact-messages/:id` |

Lý do ghi trong bảng theo `route-tag-coverage.ts`. Phase 10 đã chuyển lưu ma trận điểm sang `rankingRules.write`; không được coi thay đổi quy tắc chỉ ảnh hưởng dữ liệu nháp nữa.

## Hàng đợi và thử lại

Nguồn: `packages/shared/src/revalidate-job-options.ts`, `apps/api/src/modules/revalidation/revalidation-enqueue.service.ts`, `apps/worker/src/revalidate-worker.ts`, `apps/worker/src/processors/revalidate-processor.ts`.

| Mục | Giá trị | Ghi chú |
|---|---|---|
| Queue | `revalidate` (`QueueName.Revalidate`) | |
| Job | `revalidate-tags`, payload `{tags}` | `REVALIDATE_TAGS_JOB` |
| Chia lô | 200 tag mỗi job (`REVALIDATE_MAX_TAGS`) | Client từ chối quá 200 tag, và lỗi đó là vĩnh viễn nên không được gửi |
| `jobId` | `reval-<uuid>`, mỗi lần một id | Không dùng id cố định, vì BullMQ bỏ job mới khi job cũ cùng id còn được giữ |
| Thử lại | 5 lần, backoff mũ từ 2 giây | Trong `revalidateTagsJob`. Hằng cố định có chủ đích: đây là hằng độ tin cậy nội bộ, có comment lý do trong code |
| Giữ lại | 100 job xong, 500 job lỗi | |
| Timeout enqueue (API và worker import) | 2 giây | Hằng `REVALIDATE_ENQUEUE_TIMEOUT_MS` trong `@kamito/shared`, bọc bằng `withTimeout`. Lỗi enqueue chỉ thêm cảnh báo |
| Timeout gọi client | `REVALIDATE_TIMEOUT_MS` (mặc định 5000) | `AbortSignal.timeout` |
| Đồng thời | `REVALIDATE_WORKER_CONCURRENCY` (mặc định 2) | |
| Lỗi vĩnh viễn | Payload sai, tag sai, tên job lạ: `UnrecoverableError`, không thử lại | `PermanentRevalidateError` |
| Lỗi tạm | Non-2xx, lỗi mạng, timeout: thử lại theo backoff | |

Helper `withTimeout` (`packages/shared/src/with-timeout.ts`) từ chối promise khi quá `ms`. Công việc bên dưới vẫn chạy tiếp.

Revalidate là idempotent, nên job trùng vô hại. Nếu mọi lần thử đều lỗi, trang vẫn cập nhật khi cache hết TTL (`PUBLIC_REVALIDATE_SECONDS`, `MATCHDAY_REVALIDATE_SECONDS`).

### Lịch đăng bài và lưu trữ liên hệ (phase 11)

Queue `publishing` nhận job `publish-article` chỉ chứa `articleId`; worker đọc lại trạng thái và `publishAt` trong DB trước khi đăng. Job quét định kỳ đăng bù các bài đến hạn nếu delayed job bị mất. Khi bài đăng thành công, worker gửi `articles`, `article-<slug>` và `home` qua queue `revalidate`.

Chu kỳ `publishing.sweepIntervalMinutes` chỉnh trong `/settings`, mặc định mẫu 1 phút. Worker đọc lại và đồng bộ lịch sau mỗi lần sweep; thay đổi có hiệu lực sau lượt sweep kế tiếp, không cần khởi động lại. Worker cũng chạy `contact-retention` định kỳ và xóa thư cũ hơn setting `contact.retentionDays`.

Nếu DB đã công bố bài nhưng enqueue revalidate thất bại, retry `publish-article` trên bài `PUBLISHED` vẫn gửi lại invalidation. Sweep luôn gửi tag chung `articles` và `home`, kể cả khi không có dòng mới, để phục hồi các lần ghi DB đã xong nhưng mất invalidation trước đó.

Ghi CMS và audit metadata dùng chung transaction; audit không sao chép HTML hoặc PII từ hộp thư. `POST /admin/sponsors/reorder` khóa phạm vi giải/site-wide, cập nhật thứ tự và audit nguyên tử, rồi mới enqueue `content.write`; lỗi enqueue trả `PUBLIC_REFRESH_DELAYED` sau commit.

Kiểm thử local ngày 2026-11-19: 383 kiểm tra mã nguồn/script đạt (API `src` 177, worker 44, shared 101, client 50, admin 11); sáu package đều typecheck/lint/build đạt. [UI công khai với API mẫu](../plans/reports/tester-261119-phase-11-cms-mock-ui.md) đạt 14/14 lượt trang; [UI admin với API/media mẫu](../plans/reports/tester-261119-phase-11-admin-mock-ui.md) đạt 8/8 ca browser. Các lượt browser không kiểm queue/Redis/DB thật. Migration CMS chưa áp dụng; 16 ca API E2E và 18 ca Playwright dùng DB thật đã viết nhưng chưa chạy.

## Gộp lượt đọc API phía client

Nguồn: `apps/client/src/lib/api-client.ts`, `apps/client/src/lib/public-single-flight.ts`. Áp dụng cho đọc API công khai của client, không phải hàng đợi revalidate.

| Cơ chế | Quy tắc |
|---|---|
| Single-flight | Trong một process, request cùng key đang bay chung một lượt gọi API. Key ghép cache generation, nên request sau một lần revalidate không nhập lượt bay trước đó. Lỗi chia cho người đang chờ, không giữ lại |
| Ghi cache | Bỏ qua nếu generation đã đổi trong lúc gọi API |
| Micro-cache | Chỉ khi Redis không có generation: giữ kết quả thành công 2000 ms, tối đa 500 key (key cũ nhất bị bỏ trước). Lỗi không giữ |

## Cảnh báo hiện cho admin

Mutation có thể trả `warnings`. Admin hiện qua `apps/admin/src/api/write-warnings.ts`:

| Mã | Nhãn hiện cho người dùng |
|---|---|
| `PUBLIC_REFRESH_DELAYED` | "Đã lưu. Trang công khai sẽ cập nhật chậm hơn" |
| `ARTICLE_PUBLISHING_DELAYED` | "Đã lưu lịch đăng. Tác vụ đăng đang chậm; hệ thống sẽ kiểm tra lại tự động" |
| `RANKING_RECOMPUTE_DELAYED` | "Đã lưu. Bảng xếp hạng sẽ cập nhật chậm hơn" |
| `RANKING_SNAPSHOT_REBUILD_SUGGESTED` | "Nên tạo lại bản chụp xếp hạng mới vì VĐV đã được gộp" |
| `PLAYER_BUSY` | "Có VĐV đang đấu ở bàn khác". Cảnh báo không chặn, xem [match-results](./match-results.md#cảnh-báo-bận-khi-bắt-đầu-trận) |
| `TABLE_BUSY` | "Bàn này đang có trận đang đấu". Cảnh báo không chặn, xem [match-results](./match-results.md#cảnh-báo-bận-khi-bắt-đầu-trận) |

- Hàm `showWarnings(message, warnings)` hiện từng mã. Hàm `warningsOf(response)` đọc `warnings` từ response Refine.
- Mã chưa có nhãn thì hiện đúng chuỗi mã.
- Nhãn `PUBLIC_REFRESH_DELAYED` nói "Đã lưu". Nút "Làm mới trang công khai" không lưu gì, nên nhãn này không đúng với nút đó. Đã ghi nhận trong code (`schedule-actions.tsx`).

## Khe hở đã biết

| Mục | Hiện trạng | Hướng xử lý |
|---|---|---|
| Redis không sẵn sàng | Đọc API trực tiếp; rate limit fallback RAM cục bộ; invalidation trả 503 | Theo dõi Redis và queue retry; không coi fallback là bảo đảm hạn mức toàn cụm |
| Nhãn `PUBLIC_REFRESH_DELAYED` dùng cho nút "Làm mới" | Nhãn nói "Đã lưu" | Tách nhãn hoặc đổi nội dung |

Đã đóng 2026-11-14 (commit `a80dfb2`): `place-qualifiers` và `place-group-qualifiers` trên nhánh MAIN đã công bố gửi `draw.placeQualifiers`, nhãn coverage đổi từ `none` sang `tags`; `draw.publish` có tag `match-*`; rút và thay entry sau công bố có tag `player-*` của VĐV cũ và mới. Test: `apps/api/test/draw-publish-edit-tags.e2e-spec.ts`.

## Liên quan

- [system-architecture](./architecture-competition-and-public.md#nhập-lịch-và-revalidate-phase-07): tổng quan luồng.
- [public-site](./public-site-cache-seo-security.md#dữ-liệu-và-cache): cách trang công khai dùng tag và TTL.
- [match-results](./match-results.md#revalidate-cache-công-khai) và [scheduling](./scheduling.md#revalidate): tag theo nhóm chức năng.
- [code-standards](./code-standards.md#route-ghi-admin-mới-phải-đăng-ký-tag): quy tắc khi thêm route mới.
