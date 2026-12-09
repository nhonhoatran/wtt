# Kiến trúc: dữ liệu và media

> Bổ sung 2026-12-09 (wave 9, 09b, 09c): hai migration `20261209130000` (cách xếp hạng ELO trên bảng và snapshot) và `20261209130100` (môn thi đấu `Event.sport`). Thứ tự, rollback và bước 0: [runbook V9](./deployment-migration-runbooks.md#migration-v9-2026-12-09).
> Bổ sung 2026-12-07 (V4, 04a, 04b, 04c-1): ba migration `20261207130200`–`20261207130400` (link trực tiếp, nhật ký điểm `MatchPoint`, giờ kết thúc và bàn trễ). Xem [Migration V4](#migration-v4-2026-12-07).
> Bổ sung 2026-12-03 (W7): bảng đội và trận đồng đội, [Migration W7](#migration-w7-2026-12-03) kèm rollback và thứ tự khóa.
> Cập nhật: 2026-11-30 · Nguồn đối chiếu: nội dung tách nguyên văn từ [system-architecture](./system-architecture.md) tại `206ec6b`; chỉ đổi đường dẫn liên kết.
> Mục đích: mô hình dữ liệu và migration, danh mục cấu hình, giải và nội dung thi đấu, mô hình ảnh, upload ảnh (phase 04).
> Xem tổng quan: [system-architecture.md](./system-architecture.md)

## Dữ liệu

Migration theo thứ tự:
1. `packages/db/prisma/migrations/20261112015704_init_app_settings_audit_log` (phase 01)
2. `packages/db/prisma/migrations/20261112042429_add_users_and_auth_sessions` (phase 03)
3. `packages/db/prisma/migrations/20261112061544_add_tournament_master_data` (phase 04: danh mục, giải, nội dung thi đấu)
4. `packages/db/prisma/migrations/20261112061630_add_media_assets` (phase 04: ảnh)
5. `packages/db/prisma/migrations/20261112070130_add_single_default_partial_indexes` (phase 04: một mặc định duy nhất)
6. `packages/db/prisma/migrations/20261112074412_add_players_pairs_competitors` (phase 05: `Player`, `Pair`, `Competitor`; sequence `player_code_seq`; CHECK)
7. `packages/db/prisma/migrations/20261112074503_add_entries` (phase 05: `Entry`)
8. `packages/db/prisma/migrations/20261112074532_add_import_jobs` (phase 05: `ImportJob`, `ImportRow`)
9. `packages/db/prisma/migrations/20261112074553_add_player_merge` (phase 05: `Player.mergedAt`, gộp VĐV)
10. `packages/db/prisma/migrations/20261113030544_add_draws_rounds_matches_games` (phase 06: `Draw`, `BracketPosition`, `Round`, `Match`, `Game`, `EventMatchCounter`)
11. `packages/db/prisma/migrations/20261113030600_add_groups_and_standings` (phase 06: `Group`, `GroupMember`, `GroupStanding`)
12. `packages/db/prisma/migrations/20261113091254_add_ranking_lists_and_rules` (phase 09: bảng xếp hạng và luật; đã commit trước phiên cập nhật này)
13. `packages/db/prisma/migrations/20261113091336_add_ranking_ledger_and_snapshots` (phase 09: sổ điểm và snapshot)
14. `packages/db/prisma/migrations/20261114064027_add_sessions_and_match_scheduling` (phase 07: `EventSession`, `EventSessionTable`, cột lịch của `Match`)
15. `packages/db/prisma/migrations/20261114071907_add_match_schedule_indexes` (phase 07: index lịch)
16. `packages/db/prisma/migrations/20261115032757_add_player_public_name_key` (phase 08: khóa tên công khai, trigger/backfill/index; DB dev local đã áp dụng, staging chưa)
17. `packages/db/prisma/migrations/20261119090000_add_content_cms` (phase 11: tin/video/trang tĩnh/tài trợ/liên hệ)
18. `packages/db/prisma/migrations/20261119151407_add_content_english_fields` (phase 12: ba cột nullable `Article.categoryEn`, `StaticPage.footerGroupEn`, `Video.durationTextEn`)
19. `packages/db/prisma/migrations/20261127090000_add_discipline_color` (màu lịch admin: `Discipline.colorHex` TEXT nullable, không default/backfill; đã áp dụng DB test riêng, chưa áp dev/staging)
20. `packages/db/prisma/migrations/20261127110000_private_player_profile_default` (consent 2026-11-27: chỉ ALTER DEFAULT hồ sơ mới `false`, không UPDATE/backfill; đã áp DB test, chưa dev/staging; lúc áp có 0 VĐV cũ)
21. `packages/db/prisma/migrations/20261128130000_add_public_auth` (phase 09: `PublicUser`, `PublicSession`, `PublicAccount`, `PublicVerification`, outbox `PublicAuthMail`; enum `PublicAuthMailKind`; chỉ thêm bảng)
22. `packages/db/prisma/migrations/20261128140000_public_auth_expiry_indexes` (phase 09: index `expiresAt` cho ba bảng outbox/phiên/verification để job dọn hằng giờ; chỉ thêm index)
23. `packages/db/prisma/migrations/20261129110000_add_player_claims_and_registrations` (phase 16: `PlayerClaim`, `Registration`, cột cửa sổ đăng ký trên `Event`; chi tiết ở [deployment-guide](./deployment-guide.md#cổng-liên-kết-vđv-và-đăng-ký-trực-tuyến-phase-16))
24. `packages/db/prisma/migrations/20261129110100_add_account_link_constraints` (phase 16: index duy nhất từng phần và CHECK của liên kết tài khoản)
25. `packages/db/prisma/migrations/20261129120000_registration_entry_non_unique` (phase 16: bỏ unique `Registration.entryId`; không đổi dữ liệu)
26. `packages/db/prisma/migrations/20261201100000_add_event_check_ins` (W3, P21: bảng `EventCheckIn`, khóa `(eventId, playerId)`, cột `checkedInAt`, `checkedInById`; chi tiết và rollback ở [deployment-guide](./deployment-migration-runbooks.md#migration-w3-2026-12-01))
27. `packages/db/prisma/migrations/20261201120000_add_registration_payments` (W4, P23a: 11 cột trên `Registration`, `SubEvent.entryFeeVnd`, `Event.paymentDeadlineHours`, enum `RegistrationCancelReason`, 8 CHECK; chỉ thêm. Chi tiết và rollback ở [registration-payments](./registration-payments.md#vận-hành))
28. `packages/db/prisma/migrations/20261201130000_add_registration_proposed_partner` (W4, P25a: bốn cột nullable `partnerFullName`, `partnerGender`, `partnerBirthDate`, `partnerClub` trên `Registration`, và CHECK `Registration_partner_shape_check`; không đổi dữ liệu cũ. Rollback: [vận hành thanh toán](./registration-payments.md#rollback))
29. `packages/db/prisma/migrations/20261201140000_add_registration_questions` (W4, P26a: `Event.registrationQuestions` JSONB `NOT NULL` mặc định `[]`, `Registration.answers` JSONB nullable, và hai CHECK mảng tối đa 10 phần tử. CHECK quét bảng dưới khóa `ACCESS EXCLUSIVE` trên `Event` và `Registration`: chạy ngoài giờ thi đấu. Rollback: [vận hành thanh toán](./registration-payments.md#rollback), mất mọi đáp án đã lưu)
30. `packages/db/prisma/migrations/20261202150000_add_knockout_formats` (W5, P27a: cột, enum và CHECK của thể thức đi tiếp và tranh hạng Ba; chi tiết và rollback ở [Migration W5](#migration-w5-2026-12-02))
31. `packages/db/prisma/migrations/20261203090000_add_match_officials` (W6, P30a: vai trò trọng tài, trọng tài theo bàn và theo trận, `amendedAt`/`amendedById`; chi tiết và rollback ở [Migration W6](#migration-w6-2026-12-02))
32. `packages/db/prisma/migrations/20261203100000_add_team_events` (W7, P31a: giá trị enum `TEAM`, bảng `Team`, `TeamMember`, `TeamTieLineup`, `TeamRubber`, cột `Competitor.teamId`, `SubEvent.teamFormat`, `GroupStanding.rubbersFor/rubbersAgainst`; chi tiết và rollback ở [Migration W7](#migration-w7-2026-12-03))
33. `packages/db/prisma/migrations/20261205130000_add_units` (V2 nhóm A, 02a: enum `UnitKind`, bảng `Unit`, `PlayerUnitHistory`, cột `Entry.unitId` và `Team.unitId`, index unique từng phần và CHECK ngày; chỉ thêm. Chi tiết và rollback ở [Migration V2 nhóm A](#migration-v2-nhóm-a-2026-12-05))
34. `packages/db/prisma/migrations/20261205130100_add_group_rule_dq_points_and_lots` (V2 nhóm A, 02d: `GroupScoringRule.pointsDisqualifiedLoss`, `GroupScoringRule.autoDrawLots`, `GroupStanding.byLot`, CHECK điểm 0–100; chỉ thêm. Chi tiết và rollback ở [Migration V2 nhóm A](#migration-v2-nhóm-a-2026-12-05))
35. `packages/db/prisma/migrations/20261206100000_add_draw_group_seeding` (V2 nhóm B, 02b)
36. `packages/db/prisma/migrations/20261206100100_add_team_side_lot_and_roster_max` (V2 nhóm B, 02e)
37. `packages/db/prisma/migrations/20261206110000_add_draw_pins_and_bye_balance` (V2 nhóm C, 02c)
38. `packages/db/prisma/migrations/20261207130000_add_player_identity_and_player_imports` (V3, 03a: CCCD mã hóa, lượt import hồ sơ)
39. `packages/db/prisma/migrations/20261207130100_add_memberships` (V3, 03b: hội viên năm)
40. `packages/db/prisma/migrations/20261207130200_add_match_stream_link` (V4, 04a: link trực tiếp của trận)
41. `packages/db/prisma/migrations/20261207130300_add_live_point_scoring` (V4, 04c-1: nhật ký điểm `MatchPoint`, `Event.liveScoringMode`)
42. `packages/db/prisma/migrations/20261207130400_add_schedule_forecast_columns` (V4, 04b: thời lượng riêng, giờ kết thúc, bàn trễ)
43. `packages/db/prisma/migrations/20261208130100_add_ranking_unit_table` (V5, 06a: enum `UnitAggregation`, cột đơn vị trên `RankingList`, bảng `RankingSnapshotUnitRow`)
44. `packages/db/prisma/migrations/20261208130101_add_ranking_snapshot_unit_rule` (V5, 06a: 3 cột luật đơn vị null trên `RankingSnapshot`)
45. `packages/db/prisma/migrations/20261208140000_add_ranking_unit_rule_options` (phase 08: enum `UnitPairCounting`, 3 cột luật trên `RankingList` và `RankingSnapshot`)
46. `packages/db/prisma/migrations/20261209130000_add_ranking_method_elo` (wave 9, 09b: enum `RankingMethod` (`PLACEMENT`, `ELO`); `RankingList.method`, `eloK`, `eloInitialRating` có mặc định và CHECK; `RankingSnapshot.method` mặc định `PLACEMENT`, `eloK`, `eloInitialRating` null; chỉ thêm; runbook ở [migration V9](./deployment-migration-runbooks.md#migration-v9-2026-12-09))
47. `packages/db/prisma/migrations/20261209130100_add_event_sport` (wave 9, 09c: enum `Sport` (chỉ `TABLE_TENNIS`), cột `Event.sport` mặc định `TABLE_TENNIS`; chỉ thêm, runbook ở [migration V9](./deployment-migration-runbooks.md#migration-v9-2026-12-09))

Schema tách file: `base.prisma`, `app-setting.prisma`, `audit-log.prisma`, `auth.prisma`, `tournament-catalog.prisma`, `tournament-event.prisma`, `media.prisma`, `players-and-entries.prisma`, `imports.prisma`, `draws-and-matches.prisma`, `groups-and-standings.prisma`, `sessions.prisma`, `content.prisma`, `teams.prisma` (W7: đội, thành viên, đội hình và trận con), `online-registration.prisma` (`Registration`, `PlayerClaim`, cột thanh toán, cột đối tác tự nhập và `answers`; `Event.registrationQuestions` nằm trong `tournament-event.prisma`).

**`AppSetting`** — chỉ giá trị nghiệp vụ và tham số vận hành. Key, zod schema và default nằm trong `@kamito/shared` (`app-setting-registry.ts`).

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `key` | TEXT, PK | Ví dụ `auth.login.ipMaxAttempts` |
| `value` | JSONB | |
| `updatedById` | TEXT, nullable | |
| `updatedAt` | TIMESTAMP(3) | `@updatedAt` |

Registry gồm các nhóm dưới đây. Danh sách key, khoảng giá trị và nhóm: [auth-and-rbac](./auth-and-rbac.md#cài-đặt-vận-hành-settings).
- `site.name` (`siteName`, mặc định `vi` và `en`). Editor song ngữ trên `/settings`.
- 10 key `auth.*` và `list.defaultPageSize`. Sửa được trên `/settings`. Bảng đầy đủ xem [auth-and-rbac.md](./auth-and-rbac.md#cài-đặt-vận-hành-settings).
- 8 key phase 04 (`tournament-settings.ts`): `event.defaultTimezone`, `event.defaultDurationDays`, `venue.tablePrefix`, `header.resultsStrip.enabled`, `home.featuredEventId`, `media.maxImageMegabytes`, `media.intentTtlMinutes`, `media.processingTimeoutMinutes`. Sửa được trên `/settings`.
- 10 key phase 05 (`player-settings.ts`, `import-operational-settings.ts`): `player.codePrefix`, `player.codeDigits`, `player.defaultCountryCode`, `player.showAge`, `entry.maxBulkItems`, `category.ageCalculation`, `import.maxFileMegabytes`, `import.maxRows`, `import.retentionDays`, `import.uploadTtlHours`. Sửa được trên `/settings`. Bảng mặc định và khoảng xem [auth-and-rbac.md](./auth-and-rbac.md#cài-đặt-vận-hành-settings).
- 4 key phase 06 (`tournament-settings.ts`, nhóm `draw`): `draw.defaultSeedPercent` (25 %), `draw.defaultGroupSize` (4), `draw.defaultAdvancePerGroup` (2), `draw.defaultQualifierCount` (4). Đây là giá trị điền sẵn khi sinh nhánh; từng nội dung vẫn sửa được. Sửa được trên `/settings`.
- 2 key lịch (phase 07, `tournament-settings.ts`, nhóm `event`): `schedule.minRestMinutes` (20 phút), `schedule.sessionMatchCap` (500 trận). Chi tiết: [scheduling](./scheduling.md#cài-đặt).
- 5 key `publicAuth.*` (phase 09, `public-auth-settings.ts`, nhóm `publicAccounts`): giới hạn tài khoản người xem. Bảng: [auth-and-rbac](./auth-and-rbac.md#cài-đặt-vận-hành-settings).
- 3 key `payment.bank.*` (W4 P23a, `payment-settings.ts`, nhóm `payments`, chỉ ADMIN): tài khoản nhận lệ phí. Bảng: [auth-and-rbac](./auth-and-rbac.md#cài-đặt-vận-hành-settings) và [registration-payments](./registration-payments.md#cài-đặt-lệ-phí-hạn-và-tài-khoản-nhận).

**`AuditLog`** — ghi mọi thay đổi nghiệp vụ (xem bảng bên dưới).

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `id` | TEXT, PK | UUID |
| `actorType` | enum `AuditActorType` (`USER`, `SYSTEM`) | |
| `actorId` | TEXT | id người dùng, hoặc `system` |
| `action` | TEXT | Ví dụ `match.result.confirm` |
| `entity`, `entityId` | TEXT | |
| `before`, `after` | JSONB, nullable | đã mask PII |
| `reason` | TEXT, nullable | |
| `ip`, `userAgent`, `sessionId`, `requestId` | TEXT, nullable | lấy từ request context |
| `createdAt` | TIMESTAMP(3) | default `CURRENT_TIMESTAMP` |

Index: `(entity, entityId)` và `(actorId, createdAt)`.

**Bảng auth (migration phase 03)** — shape Better Auth yêu cầu, cộng cột riêng của dự án:

| Bảng | Cột riêng của dự án | Ghi chú |
|---|---|---|
| `User` | `role` (enum `UserRole`: `ADMIN`, `RESULTS_OPERATOR`, `UMPIRE`, `CHIEF_REFEREE` từ W6; mặc định `RESULTS_OPERATOR`), `isActive` (mặc định true), `mustChangePassword`, `tempPasswordExpiresAt`, `lastLoginAt` | Index `(role, isActive)`. Sign-up tắt, không có tài khoản mặc định trong code |
| `Session` | `lastSeenAt`, `stepUpAt` | Index `userId`. Hết hạn tuyệt đối và idle do api kiểm, không do Better Auth |
| `Account` | `password` (scrypt, không bao giờ trả ra API) | Provider `credential`. Index `userId` |
| `Verification` | — | Shape bắt buộc của Better Auth, dự án chưa dùng |

### Danh mục cấu hình (phase 04)

Các bảng danh mục do admin quản lý. Quy ước chung:
- Mã (`code`) là khóa duy nhất, kiểu chữ in hoa. Tên có `name` (tiếng Việt, bắt buộc) và `nameEn` (tùy chọn). Trang công khai đọc `nameEn ?? name`.
- Ẩn bằng `isActive = false`. Không xóa khi đang được dùng (xem [code-standards.md](./code-standards.md#danh-mục-danh-sách-và-xóa-phase-04)).
- Liên kết tới danh mục dùng `onDelete: Restrict`.

| Model | Khóa và ràng buộc | Liên kết và cột chính |
|---|---|---|
| `Tier` | `code` unique | `logoMediaId`, `backgroundMediaId` → `MediaAsset` (SetNull). `colorHex`, `order` |
| `EventType` | `code` unique; index `tierId` | `tierId` → `Tier` (Restrict). Logo và nền → `MediaAsset` (SetNull) |
| `Category` | `code` unique | `kind` (`AGE`, `SKILL`, `OPEN`), `minAge`, `maxAge` |
| `Discipline` | `code` unique | `competitorKind` (`SINGLES`, `DOUBLES`, `TEAM` từ W7; không đổi được khi đã có nội dung dùng môn, 409 `DISCIPLINE_IN_USE`), `genderRule` (`MEN`, `WOMEN`, `MIXED`, `OPEN`) |
| `MatchFormat` | Partial unique index `MatchFormat_single_default` trên `isDefault` (chỉ một dòng `true`) | `bestOf`, `pointsPerGame`, `winBy`, `estimatedMinutes` |
| `GroupScoringRule` | Partial unique index `GroupScoringRule_single_default` trên `isDefault` | Điểm thắng/thua/walkover/chưa xong, `unfinishedMatchScoring`, `awardedGamePoints`, `tiebreakers` JSON. `withdrawalPolicy` nullable (`null` vẫn chặn rút); G1 duyệt `KEEP_PLAYED_RESULTS` ngày 2026-11-27 cho seed mới, không ghi đè rule cũ |
| `Venue` | — | `address`, `city`, `mapUrl` (https) |
| `VenueTable` | `(venueId, code)` unique | `venueId` → `Venue` (Cascade). `displayName`, `order` |

Partial unique index không biểu diễn được trong Prisma schema, nên nằm trong SQL migration. Migration sau này không được sinh `DROP INDEX` cho hai index này (kiểm SQL trước khi `migrate deploy`).

### Giải và nội dung thi đấu (phase 04)

| Model | Khóa và ràng buộc | Ghi chú |
|---|---|---|
| `Event` | `slug` unique; index `startDate`, `eventTypeId`, `venueId` | `eventTypeId`, `venueId` → Restrict. `startDate`, `endDate` kiểu DATE. `timezone` (IANA). `publishStatus` (`DRAFT`, `PUBLISHED`), `publishedAt`, `isCancelled`, `isFeatured`. `ticketUrl` và `showTicket`. `bannerMediaId` → `MediaAsset` (SetNull). `summary`, `summaryEn`, `infoBody`, `infoBodyEn` (HTML đã sanitize), `showInfoTab` |
| `SubEvent` | `(eventId, code)` unique | `eventId` → `Event` (Cascade, nhưng API chặn xóa giải đang có nội dung thi đấu). `disciplineId`, `categoryId`, `matchFormatId`, `groupScoringRuleId` → Restrict. `format` (`KNOCKOUT`, `GROUP_KNOCKOUT`), `hasQualifying`, `maxEntries`, `order`. `teamFormat` (W7): mã thể thức đồng đội, bắt buộc với môn `TEAM`, cấm với môn khác |

Lifecycle của giải (sắp diễn ra, đang diễn ra, đã kết thúc, đã hủy) **không lưu cột**. Suy ra từ `startDate`, `endDate`, `timezone` của giải và `isCancelled`. Lọc danh sách theo lifecycle tính "hôm nay" theo múi giờ của từng giải (`lifecycle-filter.ts`).

### Ảnh (phase 04)

**`MediaAsset`**

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `purpose` | TEXT | Một trong `MEDIA_PURPOSES`: `tier-logo`, `tier-background`, `event-type-logo`, `event-type-background`, `event-banner` (kiểm bằng zod) |
| `incomingKey` | TEXT, unique | `incoming/<purpose>/<uuid>`. Không bao giờ được phục vụ |
| `publicKey` | TEXT, unique, nullable | Khóa của biến lớn nhất khi `READY` |
| `declaredMime`, `declaredSize` | TEXT, INT | Khai báo lúc tạo intent |
| `mime`, `size`, `width`, `height` | | Thông số của file WebP đã xử lý |
| `status` | enum `MediaStatus`: `AWAITING_UPLOAD`, `PROCESSING`, `READY`, `FAILED` | Index `(status, expiresAt)` |
| `failureReason` | TEXT, nullable | Xem [bảng lý do lỗi](#lỗi-và-mã-trả-về) |
| `variants` | JSONB, nullable | `[{ width, height, key }]`, các file WebP đã xử lý |
| `altText`, `altTextEn` | TEXT, nullable | |
| `createdById` | TEXT | Người tạo intent |
| `expiresAt` | TIMESTAMP | Hạn tải lên, lấy từ `media.intentTtlMinutes` |

Các cột `*MediaId` trên `Tier`, `EventType`, `Event` là FK tới `MediaAsset` với `onDelete: SetNull`. API kiểm trước khi ghi rằng ảnh đã `READY` (`assertReadyMedia`).

## Upload ảnh (phase 04)

Thiết kế đã chọn: **(b) ảnh đi qua API**. Trình duyệt không nhận URL ký và không ghi thẳng vào bucket. Chốt 2026-11-12 (xem [quyết định 18](./system-architecture.md#quyết-định-kiến-trúc)).

### Luồng

Chỉ vai trò có `media.create` (ADMIN) được tải lên. `RESULTS_OPERATOR` không có quyền `media`.

| Bước | Gọi | Việc làm | Trạng thái sau bước |
|---|---|---|---|
| 1 | `POST /api/v1/admin/media/intents` với `{ purpose, contentType, size }` | Kiểm `contentType` thuộc `UPLOAD_ALLOWED_IMAGE_TYPES` (422 `UNSUPPORTED_IMAGE_TYPE`), `size` ≤ trần hiệu lực (422 `IMAGE_TOO_LARGE`). Tạo bản ghi, ghi audit `media.create`. Trả `mediaId`, `uploadUrl`, `maxBytes`, `expiresAt` | `AWAITING_UPLOAD` |
| 2 | `PUT /api/v1/admin/media/:id/content` (body là byte ảnh) | `Content-Type` phải khớp `contentType` đã khai (415). Stream vào storage, đếm byte, dừng khi vượt trần (413). Hết hạn → 409 `INTENT_EXPIRED` | vẫn `AWAITING_UPLOAD` |
| 3 | `POST /api/v1/admin/media/:id/complete` | Kiểm file đã có trong storage (409 `UPLOAD_MISSING`). Chuyển `AWAITING_UPLOAD` → `PROCESSING` (chỉ một lần, lần hai 409), ghi audit `media.complete` cùng transaction với bước chuyển. Sau commit mới đưa job `process-image` vào queue `media`. Queue lỗi hoặc enqueue quá 2 giây → trả về `AWAITING_UPLOAD` kèm audit `media.complete.revert` (cùng transaction), 503 `QUEUE_UNAVAILABLE` (phase 06). Nếu chính bước hoàn tác lỗi, chỉ ghi log và vẫn trả 503; dọn dẹp định kỳ xử lý bản ghi kẹt | `PROCESSING` |
| 4 | Worker, job `process-image` | Đọc file gốc. Kiểm định dạng bằng sharp: phải thuộc allowlist và không quá 40 triệu điểm ảnh. Xoay theo EXIF, encode WebP (chất lượng 82, bỏ metadata). Ghi `public/<purpose>/<năm>/<uuid>-<width>.webp` cho mỗi bề rộng trong `MEDIA_IMAGE_VARIANT_WIDTHS`, không phóng to. Xóa file gốc | `READY` (kèm `variants`, `publicKey`) hoặc `FAILED` (`failureReason`) |
| 5 | `GET /api/v1/admin/media/:id` | Admin UI hỏi lại tới khi `READY` hoặc `FAILED`. Không có push | — |

Response của `GET` và `complete` có `status`, `failureReason`, `url` (biến lớn nhất), `variants[]` (mỗi phần tử có `url`).

### Retry và dọn dẹp

- Job `process-image`: tối đa 3 lần, backoff exponential bắt đầu 5 giây. Lỗi tạm thời (storage, DB) giữ file gốc để lần sau thử lại.
- Hết lượt thử → `failProcessing`: `FAILED` (`PROCESSING_ERROR`), xóa file gốc.
- Job lặp `cleanup-expired-intents` (scheduler `media-intent-cleanup`, chu kỳ `MEDIA_CLEANUP_INTERVAL_MINUTES`, mặc định 15 phút), mỗi lần quét tối đa 200 dòng:
  - `AWAITING_UPLOAD` đã quá `expiresAt` → `FAILED` (`INTENT_EXPIRED`), xóa file gốc.
  - `PROCESSING` quá `media.processingTimeoutMinutes` (mặc định 10 phút) → `FAILED` (`PROCESSING_TIMEOUT`), xóa file gốc. Bắt trường hợp job bị mất (worker crash, Redis bị xóa key).

### Storage và phục vụ ảnh

| `STORAGE_DRIVER` | Nơi lưu | Dùng cho | Ghi chú |
|---|---|---|---|
| `s3` (mặc định) | `public/` ở `S3_BUCKET`. `incoming/` ở `S3_INCOMING_BUCKET` nếu khai, nếu không thì chung `S3_BUCKET`. `private/payment-receipts/` chỉ ở `S3_INCOMING_BUCKET` ([biên lai](#biên-lai-thanh-toán-w4)) | staging, production | Bắt buộc đủ `S3_*`. Xem [bucket công khai](./deployment-env-reference.md#bucket-công-khai) |
| `local` | Thư mục `UPLOAD_LOCAL_DIR` (mặc định `apps/api/uploads`, tính từ thư mục chứa `pnpm-workspace.yaml`) | dev | Không có trong compose. `apps/api/uploads/` đã nằm trong `.gitignore` |

Phục vụ ảnh công khai:
- `MEDIA_PUBLIC_BASE_URL` có giá trị: URL trỏ tới prefix `public/` (ví dụ `https://<host-bucket>/<bucket>/public`). API ghép khóa sau `public/` vào base này.
- `MEDIA_PUBLIC_BASE_URL` trống (dev): API phục vụ `GET /api/v1/media/public/*` không cần đăng nhập. Chỉ nhận đúng mẫu `<purpose>/<năm>/<uuid>-<width>.webp`, trả `Cache-Control: public, max-age=31536000, immutable`. Không bao giờ đọc `incoming/`.

Trần upload, ba lớp (hiệu lực = giá trị nhỏ hơn):

| Lớp | Nguồn | Mặc định | Vai trò |
|---|---|---|---|
| Trần cứng | env `UPLOAD_MAX_IMAGE_BYTES` | — (bắt buộc) | Dùng cho api, worker và `client_max_body_size` của nginx admin |
| Tham số vận hành | setting `media.maxImageMegabytes` | 5 MB (1–50) | Admin đổi trên `/settings`, không vượt trần |
| Kiểm khi nhận | `Content-Length` và đếm byte khi stream | — | Vượt → 413 `PAYLOAD_TOO_LARGE` |

### Lỗi và mã trả về

| Mã | HTTP | Ở bước |
|---|---|---|
| `UNSUPPORTED_IMAGE_TYPE`, `IMAGE_TOO_LARGE` | 422 | 1 (intent) |
| `CONTENT_TYPE_MISMATCH` | 415 | 2 (nội dung) |
| `PAYLOAD_TOO_LARGE` | 413 | 2 |
| `EMPTY_UPLOAD` | 422 | 2 (body rỗng) |
| `NOT_AWAITING_UPLOAD`, `INTENT_EXPIRED`, `UPLOAD_MISSING` | 409 | 2, 3 |
| `QUEUE_UNAVAILABLE` | 503 | 3 |

Lý do `failureReason` (`MEDIA_FAILURE` trong `packages/shared/src/media/media-contract.ts`):

| Giá trị | Nguyên nhân |
|---|---|
| `NOT_AN_IMAGE` | Không đọc được hoặc không thuộc allowlist |
| `TOO_LARGE` | Vượt trần lúc xử lý, hoặc quá 40 triệu điểm ảnh |
| `MISSING_UPLOAD` | Không còn file gốc khi worker chạy |
| `INTENT_EXPIRED` | Hết hạn trước khi hoàn tất tải lên |
| `PROCESSING_ERROR` | Hết lượt thử |
| `PROCESSING_TIMEOUT` | Quá `media.processingTimeoutMinutes` |

## Biên lai thanh toán (W4)

Biên lai của đăng ký có lệ phí là ảnh riêng tư của người đăng ký. Không đi qua luồng ảnh công khai ở trên. Nghiệp vụ: [registration-payments](./registration-payments.md#biên-lai).

| Mục | Quy tắc |
|---|---|
| Khóa | `private/payment-receipts/<registrationId>/<uuid>` (`receiptKeyFor`, `PAYMENT_RECEIPT_PREFIX` trong `packages/shared/src/media/media-contract.ts`). Không bao giờ được phục vụ công khai |
| Bucket, driver `s3` | `S3ObjectStorage` gửi mọi khóa có tiền tố này sang `S3_INCOMING_BUCKET` (ghi, đọc, `HEAD`, xóa). Khóa `incoming/` cũng vào bucket này khi đã khai |
| Không có bucket riêng | `S3ObjectStorage` không có fallback: ghi, đọc hoặc xóa khóa biên lai khi chưa khai `S3_INCOMING_BUCKET` đều báo lỗi, không chạm `S3_BUCKET` |
| Fail closed | `hasPrivateStorage` là `false` khi driver là `s3` và `S3_INCOMING_BUCKET` trống hoặc trùng `S3_BUCKET`. Khi đó `canUploadReceipt` là `false`, và `PUT …/receipt` trả 503 `RECEIPT_UPLOAD_UNAVAILABLE`. Driver `local` luôn đạt điều kiện |
| Readiness | `ping()` của driver `s3` kiểm cả `S3_BUCKET` và `S3_INCOMING_BUCKET` (khi đã khai) |
| Import Excel | Vẫn ở `private/imports/` trong `S3_BUCKET`. Không đổi trong W4. Đưa sang bucket riêng là việc của W8 |
| Lưu giữ | Worker dọn biên lai 30 ngày sau ngày kết thúc giải, chỉ khóa có tiền tố trên. Worker cần cùng `S3_INCOMING_BUCKET` với API |

Cấu hình bucket, lifecycle rule và giới hạn proxy: [deployment-guide](./deployment-env-reference.md#bucket-công-khai) và [vận hành thanh toán](./registration-payments.md#lưu-trữ-và-proxy).

## Câu hỏi đăng ký và đáp án (W4, P26a, P26b)

Dữ liệu: `Event.registrationQuestions` (JSONB, tối đa 10 phần tử) và `Registration.answers` (JSONB, `NULL` khi không có câu hỏi). Nghiệp vụ và giao diện: [online-registration](./online-registration.md#câu-hỏi-đăng-ký-và-xuất-excel-p26a).

| Mục | Quy tắc |
|---|---|
| Schema dùng chung | `packages/shared/src/registration-questions.ts`. Nhãn, `labelEn` và lựa chọn đi qua `normalize('NFC')` trước `trim()`, rồi mới kiểm độ dài và trùng |
| Lý do NFC | Bộ gõ Unikey ở chế độ "Unicode tổ hợp" và văn bản dán vào thường là NFD. Không chuẩn hóa thì lựa chọn gõ kiểu tổ hợp không khớp với đáp án trình duyệt gửi lại, và hai lựa chọn chỉ khác dạng chuẩn hóa không bị coi là trùng |
| Consumer | `event-dtos` là nơi duy nhất dùng schema này, qua `.partial()` và `.refine()` của đối tượng ngoài. Editor admin và form người đăng ký dùng cùng quy tắc |
| Export của gói | `REGISTRATION_QUESTION_ID` (`/^[a-z0-9]{8}$/`, id API cấp) và `questionTextLimits` (`label` 200, `option` 100), để editor và form dùng cùng giới hạn |
| Đáp án | Mỗi đáp án lưu `questionId`, `label`, `labelEn`, `type`, `value`. Sửa câu hỏi sau đó không đổi đáp án cũ |

## Migration W5 (2026-12-02)

Một migration, chỉ thêm (không đổi dữ liệu cũ): `20261202150000_add_knockout_formats` (phase 27a). Nội dung thể thức đi tiếp và trận tranh hạng Ba: [draws-and-groups](./draws-and-groups.md#thể-thức-đi-tiếp-và-trận-tranh-hạng-ba-w5).

| Thay đổi | Chi tiết |
|---|---|
| Enum | `ALTER TYPE "PositionSource" ADD VALUE 'BEST_PLACED'`. Không dùng giá trị này trong cùng migration (PostgreSQL không cho dùng giá trị enum vừa thêm trong cùng transaction) |
| `Draw` | cột `bestPlacedCount INTEGER` (nullable). CHECK `Draw_bestPlacedCount_check`: `NULL` hoặc `> 0`. `NULL` là “không có suất tốt nhất”, không ghi `0` |
| `Draw` | CHECK `Draw_advancePerGroup_check`: `NULL` hoặc `BETWEEN 1 AND 4` |
| `SubEvent` | cột `hasThirdPlaceMatch BOOLEAN NOT NULL DEFAULT false` |
| `Match` | cột `loserNextMatchId TEXT` (FK tới `Match.id`, `ON DELETE SET NULL`, index `Match_loserNextMatchId_idx`), `loserNextMatchSide INTEGER`, CHECK `Match_loserNextMatchSide_check`: `NULL` hoặc `IN (1, 2)` |

- **Thời điểm:** chạy ngoài giờ thi đấu. FK và CHECK lấy khóa ngắn trên `Match` và `Draw`. Nên đặt `lock_timeout` ngắn trước khi chạy (khuyến nghị của review, không nằm trong file migration), để lệnh không xếp hàng sau các truy vấn đọc dài.
- **Kiểm tra trước khi deploy** (phải trả về 0):

```sql
SELECT count(*) FROM "Draw" WHERE "advancePerGroup" NOT BETWEEN 1 AND 4;
```

  API không ghi giá trị ngoài 1–4. Sửa tay có thể làm migration lỗi và chặn các lần deploy sau.
- **Thứ tự deploy:** migration, rồi api và worker, rồi client và admin. Code cũ đọc vòng `3P` như vòng cuối cùng, nên chỉ rollback code khi chưa có nội dung nào bật công tắc 3P và chưa có ô suất tốt nhất.
- **Rollback SQL** (phác thảo trong phase 27a, đã chạy thử trên DB `_test` qua `createPrismaClient`, vì máy kiểm không có `psql`). Chạy theo thứ tự:

```sql
ALTER TABLE "Match" DROP COLUMN "loserNextMatchSide", DROP COLUMN "loserNextMatchId";
ALTER TABLE "Draw" DROP CONSTRAINT "Draw_advancePerGroup_check", DROP CONSTRAINT "Draw_bestPlacedCount_check", DROP COLUMN "bestPlacedCount";
ALTER TABLE "SubEvent" DROP COLUMN "hasThirdPlaceMatch";
```

  Đổi enum chỉ khi không còn ô nào dùng `BEST_PLACED`. Kiểm tra trước:

```sql
SELECT count(*) FROM "BracketPosition" WHERE "source" = 'BEST_PLACED';
```

  Nếu kết quả là 0:

```sql
ALTER TYPE "PositionSource" RENAME TO "PositionSource_old";
CREATE TYPE "PositionSource" AS ENUM ('ENTRY', 'BYE', 'QUALIFIER', 'GROUP_PLACE');
ALTER TABLE "BracketPosition" ALTER COLUMN "source" TYPE "PositionSource" USING "source"::text::"PositionSource";
DROP TYPE "PositionSource_old";
```

  Cuối cùng xóa dòng `20261202150000_add_knockout_formats` trong `_prisma_migrations`.
- **Lưu ý:** trận vòng `3P` đã sinh vẫn còn sau khi bỏ cột `loserNextMatchId`, và code cũ đọc chúng sai. Chỉ rollback khi chưa có nhánh nào sinh trận 3P hoặc ô suất tốt nhất.

## Migration W6 (2026-12-02)

Một migration, chỉ thêm (không đổi dữ liệu cũ): `20261203090000_add_match_officials` (phase 30a). Nghiệp vụ: [auth-and-rbac](./auth-and-rbac.md#trọng-tài-và-tổng-trọng-tài-w6), [match-results](./match-results.md#trọng-tài-w6), [scheduling](./scheduling.md#trọng-tài-theo-bàn).

| Thay đổi | Chi tiết |
|---|---|
| Enum `UserRole` | `ADD VALUE 'UMPIRE'`, `ADD VALUE 'CHIEF_REFEREE'`. Migration không dùng hai giá trị này trong cùng transaction (PostgreSQL không cho dùng giá trị enum vừa thêm) |
| `Event` | cột `chiefRefereeName TEXT` (nullable), tên tổng trọng tài hiển thị công khai |
| `EventSessionTable` | cột `umpireUserId TEXT` (nullable), FK tới `User.id` `ON DELETE SET NULL`. Unique `(sessionId, umpireUserId)` (nhiều bàn chưa gán vẫn được, vì NULL không trùng nhau). Index `EventSessionTable_umpireUserId_idx` |
| `Match` | cột `umpireUserId TEXT` (nullable), FK tới `User.id` `ON DELETE SET NULL`, index `Match_umpireUserId_idx`. Cột `amendedAt TIMESTAMP(3)` và `amendedById TEXT`, không có FK (giống `officialById`) |

- **Thời điểm:** chạy ngoài giờ thi đấu, và đặt `lock_timeout` ngắn cho phiên chạy migration. Khuyến nghị của planner, không nằm trong file migration. Migration thêm FK và index trên `Match` và `EventSessionTable`, nên các lệnh này giữ khóa ngắn trên hai bảng.
- **Thứ tự deploy:** migration trước, rồi api và worker (code mới đọc các cột mới), rồi client và admin.
- **Tài khoản trọng tài:** tạo trong vòng 24 giờ sau khi đưa mật khẩu tạm. Hạn mặc định `auth.tempPassword.ttlHours` là 24 giờ, quá hạn thì cấp lại.
- **Kiểm chứng:** reviewer của phase 30a đã kiểm migration và rollback trong sentinel transaction. Bản rollback dưới đây (bước 0 theo phạm vi tài khoản được chuyển) chưa được chạy thử. Gate W6 chạy rehearsal trên DB `_test` riêng.

### Rollback

Chạy trong một transaction. Chỉ chạy khi cần lùi code.

**Bước 0 (bắt buộc trước khi lùi code).** Code cũ không đọc được hai giá trị enum mới. Bước này hạ các tài khoản `UMPIRE` và `CHIEF_REFEREE` xuống `RESULTS_OPERATOR` đã khóa, và thu hồi phiên của đúng các tài khoản đó. Một câu lệnh, nên danh sách người được chuyển được chốt trong cùng lệnh:

```sql
WITH converted AS (
  UPDATE "User" SET "role" = 'RESULTS_OPERATOR', "isActive" = false
  WHERE "role" IN ('UMPIRE', 'CHIEF_REFEREE')
  RETURNING "id"
)
DELETE FROM "Session" WHERE "userId" IN (SELECT "id" FROM converted);
```

Lưu ý: comment trong file migration ghi bước 0 rộng hơn (`DELETE FROM "Session" WHERE "userId" IN (SELECT "id" FROM "User" WHERE "isActive" = false)`). Bản đó thu hồi phiên của mọi tài khoản đã khóa từ trước W6, không chỉ các tài khoản được chuyển. File migration không được sửa vì sẽ đổi checksum của migration đã áp dụng. Bản thu hẹp trên là bản tài liệu này khuyến nghị. Gate W6 đã chạy rehearsal bằng SQL gốc trong comment, trên `kamito_tt_w1p30r_test`. Bản thu hẹp chưa chạy thử.

Các bước còn lại:

```sql
ALTER TABLE "Match" DROP CONSTRAINT "Match_umpireUserId_fkey";
DROP INDEX "Match_umpireUserId_idx";
ALTER TABLE "Match" DROP COLUMN "umpireUserId", DROP COLUMN "amendedAt", DROP COLUMN "amendedById";
ALTER TABLE "EventSessionTable" DROP CONSTRAINT "EventSessionTable_umpireUserId_fkey";
DROP INDEX "EventSessionTable_sessionId_umpireUserId_key";
DROP INDEX "EventSessionTable_umpireUserId_idx";
ALTER TABLE "EventSessionTable" DROP COLUMN "umpireUserId";
ALTER TABLE "Event" DROP COLUMN "chiefRefereeName";
ALTER TYPE "UserRole" RENAME TO "UserRole_old";
CREATE TYPE "UserRole" AS ENUM ('ADMIN', 'RESULTS_OPERATOR');
ALTER TABLE "User" ALTER COLUMN "role" DROP DEFAULT, ALTER COLUMN "role" TYPE "UserRole" USING "role"::text::"UserRole", ALTER COLUMN "role" SET DEFAULT 'RESULTS_OPERATOR';
DROP TYPE "UserRole_old";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261203090000_add_match_officials';
```

Sau đó mới triển khai code cũ.

- **Giới hạn khi lùi code:** cột mới bị bỏ kéo theo mất trọng tài theo bàn và theo trận, và mất `amendedAt`/`amendedById`. Nhật ký thao tác (`session.umpire.set`, `match.umpire.set`) vẫn còn.
- **Trước bước 0 không lùi code:** code cũ không đọc được tài khoản có vai trò mới. Cột mới thì code cũ bỏ qua được, nên chỉ riêng việc thêm cột không chặn lùi code.

## Migration W7 (2026-12-03)

Một migration, chỉ thêm: `20261203100000_add_team_events` (phase 31a). Nghiệp vụ: [đăng ký đội](./architecture-players-and-imports.md#nội-dung-đồng-đội-w7), [trận đồng đội](./match-results.md#trận-đồng-đội-w7), [site công khai](./public-site.md#đội-và-trận-đồng-đội-w7-p34b).

Thiết kế: **một trận đồng đội (tie) là một `Match` bình thường**, hai bên là entry của hai đội, `games1/games2` là số trận con thắng. Nhờ vậy nhánh, bảng, lịch, trọng tài, mở lại và trang nhánh công khai dùng lại nguyên. **Trận con (rubber) là dòng `TeamRubber`, không phải `Match`.** VĐV của từng trận con không lưu, mà suy ra từ đội hình (`TeamTieLineup`) và thể thức (`TEAM_TIE_FORMATS`).

| Thay đổi | Chi tiết |
|---|---|
| Enum | `CompetitorKind` và `CompetitorType` thêm `TEAM`. Migration không dùng giá trị mới trong cùng transaction (55P04): CHECK so `"type"::text` |
| `Team` | `id`, `slug` (unique, ASCII, không đổi khi đổi tên), `name`, `nameEn`, `club`, `captainPlayerId` (FK `Player`, `SET NULL`), `createdAt`, `updatedAt` |
| `TeamMember` | PK `(teamId, playerId)`. FK `Team` `CASCADE`, FK `Player` `RESTRICT`. Index `playerId` |
| `TeamTieLineup` | PK `(matchId, side, slot)`, `playerId`. FK `Match` `CASCADE`, FK `Player` `RESTRICT`. CHECK `side IN (1, 2)`. Ô (`slot`) theo thể thức: `A/B/C`, `X/Y/Z`, `D1/D2` (đôi tự do) |
| `TeamRubber` | `matchId` + `number` (unique, CHECK `>= 1`), `status` (`MatchStatus`), `resultType`, `winnerSide` (CHECK `NULL` hoặc 1, 2), `games1`, `games2`, `games` (JSONB `[{score1, score2}]`), `startedAt`, `officialAt`, `officialById`. FK `Match` `CASCADE`. Chỉ lưu kết quả |
| `Competitor` | cột `teamId` (unique, FK `Team` `RESTRICT`). CHECK `Competitor_type_matches_reference` thay bằng bản ba nhánh: `PLAYER` cần `playerId`, `PAIR` cần `pairId`, `TEAM` cần `teamId`, các cột còn lại `NULL` |
| `SubEvent` | cột `teamFormat TEXT` (mã thể thức, xem dưới) |
| `GroupStanding` | cột `rubbersFor`, `rubbersAgainst` (`INTEGER NOT NULL DEFAULT 0`) |

Thể thức (`packages/shared/src/team-tie-formats.ts`), số VĐV mỗi đội theo thể thức:

| Mã | Thứ tự trận con | Số VĐV |
|---|---|---|
| `FIVE_SINGLES` | A-X, B-Y, C-Z, A-Y, B-X | 3–5 |
| `FOUR_SINGLES_ONE_DOUBLES` | A-X, B-Y, đôi, A-Y, B-X | 2–4 |
| `DOUBLES_FIRST_FOUR_SINGLES` | BC-YZ, A-X, C-Z, A-Y, B-X | 3–4 |
| `SINGLES_DOUBLES_SINGLES` | A-X, đôi, B-Y | 2–3 |

- Trận con dùng thể thức trận của nội dung. Trận đồng đội dừng khi một đội đủ đa số (`tieMajority`); trận con còn lại là trạng thái suy ra `NOT_PLAYED` ("Không thi đấu"), không phải giá trị `MatchStatus` mới (`team-tie-score.ts`).
- Seed chỉ cho dev: môn `MT`, `WT`, `XT` và luật bảng "Đồng đội (ITTF)" (2/1/0/0, tiebreak `HEAD_TO_HEAD_POINTS`, `HEAD_TO_HEAD_RUBBER_RATIO`, `HEAD_TO_HEAD_GAME_RATIO`, `HEAD_TO_HEAD_POINT_RATIO`, `DRAW_OF_LOTS`). Production không có các môn này: BTC tự tạo trong admin.
- Hai tiêu chí mới trong `tiebreakers`: `RUBBER_RATIO` và `HEAD_TO_HEAD_RUBBER_RATIO`.

### Thứ tự khóa W7

Mọi ghi liên quan đến đội đi theo **sub-event → entry → match**:
- Ghi danh sách đội (thêm, bỏ thành viên, đội trưởng, đổi tên), rút và thay entry: khóa `SubEvent`, rồi entry của đội (`lockTeamEntry`), rồi các trận của đội theo id tăng dần (`lockEntryTies`) trước khi dọn đội hình chưa đấu.
- Ghi trận đồng đội (đội hình, trận con, chốt, mở lại): `loadMatchLocked` (`match-lock.ts`) như mọi trận (SubEvent → Draw → Group → Match). Lưu đội hình đọc `TeamMember` với `FOR SHARE` dưới khóa trận.
- Không bao giờ lấy khóa sub-event hay entry khi đang giữ khóa trận. Mọi thao tác đều xếp hàng ở dòng `SubEvent`, nên không có vòng chờ.
- Dọn đội hình tăng `Match.version` của trận bị chạm, nên drawer đang mở phải tải lại.
- Đổi loại môn (`competitorKind`) khóa dòng `Discipline` trước. Tạo nội dung khóa `Discipline` `FOR KEY SHARE` trước khi chèn `SubEvent`, nên thứ tự là Discipline → SubEvent. Chi tiết: [code-standards](./code-standards.md) (khóa dòng).

### Vận hành

- **Thời điểm:** chạy ngoài giờ thi đấu với `lock_timeout` ngắn. Đổi CHECK trên `Competitor` quét bảng dưới khóa `ACCESS EXCLUSIVE`; FK mới trên `Match` và `Player` lấy khóa ngắn.
- **Thứ tự deploy:** migration, rồi api và worker, rồi client và admin. Lùi code chỉ an toàn khi chưa có môn "Đồng đội" nào: code cũ không đọc được giá trị `TEAM` và từ chối hai tiêu chí trận con. Nếu đã có, chạy bước 0 dưới đây trước.
- **Bản gợi ý xếp lịch** tạo trước deploy (fingerprint v3) bị 409 `AUTO_SCHEDULE_STALE` một lần (W7 dùng v4). BTC chạy lại preview.
- **Kiểm chứng:** reviewer 31a đã chạy bước 0 trong một transaction (có nội dung đồng đội, entry và luật dùng tiêu chí trận con) sau khi sửa thứ tự xóa (Draw → Match → Entry trước, để tránh 23503). Gate W7 (2026-12-04) đã chạy lại trong một transaction trên DB `_test` riêng (`scripts/rehearse-w7-rollback.mjs`, 29 lệnh khớp với migration); bước 0 trên dữ liệu đồng đội thật chỉ được reviewer 31a kiểm.

### Rollback W7

Chạy trong một transaction, rồi mới triển khai code cũ. Bản gốc, mỗi câu một dòng, là khối comment cuối `migrations/20261203100000_add_team_events/migration.sql`.

**Bước 0 (chỉ khi đã có dòng TEAM, sau khi BTC xác nhận).** Xóa nhánh (kéo theo vòng, trận, đội hình, trận con), trận, entry, nội dung, competitor và môn đồng đội; bỏ hai tiêu chí trận con khỏi luật bảng (luật "Đồng đội (ITTF)" giữ các tiêu chí còn lại):

```sql
DELETE FROM "Draw" WHERE "subEventId" IN (SELECT s."id" FROM "SubEvent" s JOIN "Discipline" d ON d."id" = s."disciplineId" WHERE d."competitorKind"::text = 'TEAM');
DELETE FROM "Match" WHERE "subEventId" IN (SELECT s."id" FROM "SubEvent" s JOIN "Discipline" d ON d."id" = s."disciplineId" WHERE d."competitorKind"::text = 'TEAM');
DELETE FROM "Entry" WHERE "subEventId" IN (SELECT s."id" FROM "SubEvent" s JOIN "Discipline" d ON d."id" = s."disciplineId" WHERE d."competitorKind"::text = 'TEAM') OR "competitorId" IN (SELECT "id" FROM "Competitor" WHERE "type"::text = 'TEAM');
DELETE FROM "SubEvent" WHERE "id" IN (SELECT s."id" FROM "SubEvent" s JOIN "Discipline" d ON d."id" = s."disciplineId" WHERE d."competitorKind"::text = 'TEAM');
DELETE FROM "Competitor" WHERE "type"::text = 'TEAM';
DELETE FROM "Discipline" WHERE "competitorKind"::text = 'TEAM';
UPDATE "GroupScoringRule" SET "tiebreakers" = (SELECT jsonb_agg(c) FROM jsonb_array_elements("tiebreakers") c WHERE c #>> '{}' NOT IN ('RUBBER_RATIO', 'HEAD_TO_HEAD_RUBBER_RATIO')) WHERE "tiebreakers" ?| array['RUBBER_RATIO', 'HEAD_TO_HEAD_RUBBER_RATIO'];
```

**Bước 1 (schema):**

```sql
DROP TABLE "TeamRubber";
DROP TABLE "TeamTieLineup";
ALTER TABLE "Competitor" DROP CONSTRAINT "Competitor_type_matches_reference";
ALTER TABLE "Competitor" DROP CONSTRAINT "Competitor_teamId_fkey";
DROP INDEX "Competitor_teamId_key";
ALTER TABLE "Competitor" DROP COLUMN "teamId";
DROP TABLE "TeamMember";
DROP TABLE "Team";
ALTER TABLE "SubEvent" DROP COLUMN "teamFormat";
ALTER TABLE "GroupStanding" DROP COLUMN "rubbersFor", DROP COLUMN "rubbersAgainst";
ALTER TYPE "CompetitorType" RENAME TO "CompetitorType_old";
CREATE TYPE "CompetitorType" AS ENUM ('PLAYER', 'PAIR');
ALTER TABLE "Competitor" ALTER COLUMN "type" TYPE "CompetitorType" USING "type"::text::"CompetitorType";
DROP TYPE "CompetitorType_old";
ALTER TYPE "CompetitorKind" RENAME TO "CompetitorKind_old";
CREATE TYPE "CompetitorKind" AS ENUM ('SINGLES', 'DOUBLES');
ALTER TABLE "Discipline" ALTER COLUMN "competitorKind" TYPE "CompetitorKind" USING "competitorKind"::text::"CompetitorKind";
ALTER TABLE "RankingList" ALTER COLUMN "competitorKind" TYPE "CompetitorKind" USING "competitorKind"::text::"CompetitorKind";
ALTER TABLE "RankingPointsRule" ALTER COLUMN "competitorKind" TYPE "CompetitorKind" USING "competitorKind"::text::"CompetitorKind";
DROP TYPE "CompetitorKind_old";
ALTER TABLE "Competitor" ADD CONSTRAINT "Competitor_type_matches_reference" CHECK (
  ("type" = 'PLAYER' AND "playerId" IS NOT NULL AND "pairId" IS NULL) OR ("type" = 'PAIR' AND "pairId" IS NOT NULL AND "playerId" IS NULL));
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261203100000_add_team_events';
```

- **Mất khi lùi:** mọi đội, thành viên, đội hình, trận con và cột trận con của BXH bảng. Nhật ký thao tác (`team.*`, `match.lineup.save`, `match.rubber.*`) vẫn còn.

## Migration V2 nhóm A (2026-12-05)

Hai migration, đều chỉ thêm: không `DROP`, không đổi dữ liệu cũ, không đụng `GroupScoringRule_single_default`. Áp theo thứ tự `20261205130000_add_units`, rồi `20261205130100_add_group_rule_dq_points_and_lots`. Nghiệp vụ: [đơn vị thi đấu](./architecture-players-and-imports.md#đơn-vị-thi-đấu-v2-nhóm-a-02a), [truất quyền và bốc thăm](./draws-and-groups.md#truất-quyền-bốc-thăm-tự-động-và-xếp-tay-v2-02d).

| Migration | Thay đổi | Khóa và thời điểm | Rollback |
|---|---|---|---|
| `20261205130000_add_units` | Enum `UnitKind`; bảng `Unit` (`code` unique); bảng `PlayerUnitHistory` (FK tới `Player` là cascade, tới `Unit` là restrict); cột `Entry.unitId`, `Team.unitId` (nullable, không default); index `Entry_unitId_idx`; index unique từng phần `PlayerUnitHistory_open_key` (mỗi VĐV tối đa một dòng `toDate IS NULL`); CHECK `PlayerUnitHistory_dates_check` (`toDate >= fromDate`) | Ngoài giờ thi đấu. Index và FK trên `Entry` và `Team` giữ khóa ghi trong lúc tạo; các bảng mới còn trống | SQL trong file migration. Xuất `Unit`, `PlayerUnitHistory`, `Entry(id, unitId)`, `Team(id, unitId)` trước nếu đã có dữ liệu; lùi sẽ mất dữ liệu đơn vị đã nhập |
| `20261205130100_add_group_rule_dq_points_and_lots` | `GroupScoringRule.pointsDisqualifiedLoss` (INTEGER, null), `GroupScoringRule.autoDrawLots` (BOOLEAN, mặc định `false`), `GroupStanding.byLot` (BOOLEAN, mặc định `false`), CHECK `pointsDisqualifiedLoss` trong 0–100 | Ngoài giờ thi đấu. Khóa ngắn trên hai bảng luật và BXH bảng | SQL trong file migration. Lùi mất hai công tắc đã đặt và cờ `byLot`; các bảng phải tính lại |

- **Thứ tự triển khai:** `migrate deploy` trước, rồi api và worker. API kiểm migration chờ khi khởi động và tự dừng nếu còn (xem [system-architecture](./system-architecture.md)).
- **Thứ tự lùi:** rollback code trước, rồi SQL. Code cũ không đọc các cột này, nên sau khi lùi code có thể chạy SQL rollback an toàn. Lùi SQL khi code mới còn chạy làm API lỗi.
- **Dữ liệu đơn vị ban đầu** không đến từ migration mà từ script [backfill](./deployment-migration-runbooks.md#migration-v2-nhóm-a-2026-12-05), chạy sau khi đã có CSV đã duyệt.

## Migration V2 nhóm B (2026-12-06)

Hai migration, đều chỉ thêm: không `DROP` trên dữ liệu cũ, cột mới có mặc định nên dòng cũ giữ hành vi. Sau hai migration này, tổng là 36. Nghiệp vụ: [tách đơn vị và hạt giống rắn](./draws-and-groups.md#tách-đơn-vị-và-hạt-giống-rắn-v2-02b), [bên A-B-C và sức chứa đội](./match-results.md#bên-a-b-c-và-sức-chứa-đội-v2-02e).

| Migration | Thay đổi | Khóa và thời điểm | Rollback |
|---|---|---|---|
| `20261206100000_add_draw_group_seeding` | Enum `GroupSeedingMode` (`POT_ORDER`, `SNAKE`); `Draw.groupSeedingMode` (NOT NULL, mặc định `POT_ORDER`); `Draw.separateByUnit` (NOT NULL, mặc định `false`) | Ngoài giờ thi đấu. Khóa ngắn trên `Draw` | SQL trong file migration (bỏ hai cột, rồi bỏ enum). Lùi mất cài đặt SNAKE và tách đơn vị đã lưu; các nhánh GROUP đó đọc như `POT_ORDER` không tách |
| `20261206100100_add_team_side_lot_and_roster_max` | `Match.teamAbcSide` (INTEGER, null); `SubEvent.teamSideByLot` (BOOLEAN, mặc định `false`); `SubEvent.teamRosterMax` (INTEGER, null); CHECK `SubEvent_teamRosterMax_check` (2–8); CHECK `Match_teamAbcSide_check` (1 hoặc 2) | Ngoài giờ thi đấu. Khóa ngắn trên `Match` và `SubEvent` | SQL trong file migration. Trước khi lùi, nếu có trận đồng đội đã chọn bên 2 thì BTC xác nhận: giữ code mới, hoặc xóa đội hình chưa thi đấu của các trận đó. Lùi mất bên A-B-C và sức chứa đã đặt |

- **Thứ tự triển khai:** `migrate deploy` trước, rồi api và worker (như [nhóm A](#migration-v2-nhóm-a-2026-12-05)).
- **Thứ tự lùi:** rollback code trước, rồi SQL. Code cũ không đọc các cột này.
- **Kiểm tra:** `migrate status` phải báo 36 migration và không còn chờ áp dụng.

## Migration V2 nhóm C (2026-12-06)

**Đã merge vào `main`** (`6c35f6b`, 2026-12-07). Một migration, chỉ thêm; tổng 37. Nghiệp vụ: [ghim hạt giống và tách đơn vị nhánh chính](./draws-and-groups.md#ghim-hạt-giống-và-tách-đơn-vị-nhánh-chính-v2-02c).

| Migration | Thay đổi | Khóa và thời điểm | Rollback |
|---|---|---|---|
| `20261206110000_add_draw_pins_and_bye_balance` | `Draw.pins` (JSONB, null); `Draw.balanceByesByHalf` (BOOLEAN NOT NULL, mặc định `false`); CHECK `Draw_pins_array_check` (`pins` là null hoặc mảng JSON) | Ngoài giờ thi đấu. Khóa ngắn trên `Draw`. Cột boolean có mặc định nên không viết lại bảng | SQL nằm trong comment cuối file migration. Lùi mất pin đã lưu trên nhánh (còn đọc được từ audit `draw.generate`) và công tắc chia đều BYE |

- **Thứ tự triển khai:** `migrate deploy` trước, rồi api và worker.
- **Thứ tự lùi:** rollback code trước, rồi SQL. Code cũ không đọc các cột này.
- **Kiểm tra:** `migrate status` phải báo 37 migration, không còn chờ áp dụng.

## Migration V3 (2026-12-07)

**Đã gộp vào `main` (`e7870f5`, 2026-12-08).** Hai migration, chỉ thêm; tổng 39. Nghiệp vụ: [CCCD và import hồ sơ VĐV](./architecture-players-and-imports.md#cccd-của-vđv-v3-03a) và [hội viên](./membership-fees.md).

| Migration | Thay đổi | Khóa và thời điểm | Rollback |
|---|---|---|---|
| `20261207130000_add_player_identity_and_player_imports` | Enum `ImportKind` (`ENTRIES`, `PLAYERS`). `ImportJob.kind` (mặc định `ENTRIES`, không cần backfill). `ImportJob.eventId` cho phép NULL. Bảng `PlayerIdentity` (1:1 với `Player`, xóa theo CASCADE, `cccdHash` unique). CHECK `PlayerIdentity_last4_check`, `PlayerIdentity_key_version_check`, `ImportJob_kind_event_check` | Ngoài giờ thi đấu. Bảng mới và cột có mặc định | SQL trong comment cuối file. Mất mọi CCCD đã lưu, nên sao lưu DB trước |
| `20261207130100_add_memberships` | Enum `MembershipStatus` (`PENDING`, `PAID`, `WAIVED`). Bảng `Membership` (unique `(playerId, year)`, `paymentCode` unique, index `(year, status)`, khóa ngoại `RESTRICT` tới `Player`). 5 CHECK: năm, số tiền, `PAID` khi và chỉ khi có `paidAt`, dòng không `PENDING` phải có `confirmedById`, `WAIVED` phải có ghi chú từ 3 ký tự | Ngoài giờ thi đấu. Bảng mới | SQL trong comment cuối file. Mất mọi dòng hội viên và mã đã cấp, nên sao lưu DB trước |

- **Thứ tự triển khai:** `migrate deploy` trước, rồi api và worker, rồi client và admin. Chi tiết: [runbook V3](./deployment-migration-runbooks.md#migration-v3-2026-12-07).
- **Thứ tự lùi:** rollback code trước, rồi SQL theo thứ tự ngược. Mỗi migration có khối `ROLLBACK` trong comment cuối file, và khối đó đã được tập dượt trên DB `_test` bằng `scripts/rehearse-v3a-rollback.mjs` và `scripts/rehearse-v3b-rollback.mjs`: làm trong một transaction có dữ liệu mẫu, kiểm các CHECK từ chối đúng, rồi lùi.
- **Kiểm tra:** `migrate status` phải báo 39 migration, không còn chờ áp dụng.
- **Lưu ý lùi `20261207130100`:** sau khi lùi, code cũ chỉ tìm được mã `KMT`. Mã cấp theo tiền tố khác không còn tìm được bằng mã, nên ghi vào runbook trước khi lùi.

### Tối thiểu hóa dữ liệu CCCD trong import

| Thời điểm | Việc xảy ra |
|---|---|
| Lượt PLAYERS chạy xong (`DONE`) | `cccdHash` và `cccdLast4` bị xóa khỏi mọi `ImportRow` của lượt, trong cùng transaction |
| Lượt `FAILED` | Như trên. Thử lại sau đó không còn số cuối để xem trước |
| Quét lưu giữ file (`fileDeletedAt`) | Xóa hai trường trên cho lượt đó. Lượt đã `VALIDATED` mà file bị xóa thì không nhập được (`FILE_DELETED`) |
| Xóa CCCD của VĐV (`cccd: null`) | Không xóa dòng import cũ. Lượt nhập cũ giữ đến khi hết lượt, hoặc đến khi quét lưu giữ |

- Ghi chú: `ImportRow.data` không chứa số đầy đủ, ngày sinh, SĐT hay email. Các dòng khác của lượt chỉ có trạng thái, thông báo (không có chữ số CCCD) và quyết định.
- **Giới hạn đã biết:** nhập lại (resume) sau khi máy chủ dừng giữa chừng không làm mới cache công khai của các lô đã ghi trước đó. Hồ sơ không công khai, nên tác động thấp.
- Chưa có tìm hồ sơ theo CCCD trong admin, và chưa có công cụ xoay khóa.

## Migration V4 (2026-12-07)

**Đã gộp vào `main` (`e7870f5`, 2026-12-08).** Ba migration, chỉ thêm, không đổi dữ liệu cũ. Tổng sau V4: 42. Runbook: [V4](./deployment-migration-runbooks.md#migration-v4-2026-12-07).

| Migration | Thay đổi | Rollback |
|---|---|---|
| `20261207130200_add_match_stream_link` | `Match.streamUrl`, `Match.streamLabel` (TEXT, null). CHECK `Match_streamUrl_length_check` (≤ 2048), `Match_streamLabel_length_check` (≤ 60) | Mất link đã lưu. Không ảnh hưởng gì khác |
| `20261207130300_add_live_point_scoring` | Enum `LiveScoringMode` (`GAME`, `POINT`), `MatchPointKind` (`POINT`, `UNDO`, `SET`). `Event.liveScoringMode` (mặc định `GAME`). Bảng `MatchPoint`: `seq`, `gameNo`, `kind`, `side`, `score1`, `score2`, `targetSeq`, `clientKey`, `createdById`, `createdAt`, `undoneAt`. Unique `(matchId, seq)`, `(matchId, clientKey)`; index `(matchId, gameNo)`; FK tới `Match` `ON DELETE CASCADE`. CHECK `MatchPoint_shape_check` (hình dạng theo `kind`), `MatchPoint_seq_check` (`seq ≥ 1`, `gameNo` 1–15) | Mất nhật ký điểm và ván đang đấu của trận LIVE. Ván đã lưu vẫn còn trong `Game` |
| `20261207130400_add_schedule_forecast_columns` | `Match.finishedAt`, `Match.estimatedMinutesOverride` (CHECK 1–600 hoặc null), `EventSessionTable.delayMinutes` (NOT NULL, mặc định 0, CHECK 0–240) | Mất giờ kết thúc, thời lượng riêng, bàn trễ. Chạy một lần sửa lịch trước khi lùi |

Mô hình `MatchPoint`:
- Chỉ thêm, không sửa dòng. Trường duy nhất được cập nhật là `undoneAt`, khi `UNDO` hủy dòng.
- `clientKey` của điện thoại là uuid. Dòng do BĐH ghi có khóa `desk:<uuid>` và không nằm trong `recentKeys`.
- Ván đã kết thúc được ghi ở `Game` qua lõi lưu tiến độ, không lưu ở đây. Nhật ký chỉ giữ ván đang đấu và lịch sử điểm.
- Ước tính: khoảng 80 dòng mỗi trận. Xóa trận thì xóa cascade.

Ghi chú vận hành:
- Migration `20261207130300` được sửa trong nhánh trước khi gộp (CHECK `MatchPoint_shape_check` chặt hơn). DB nào đã áp dụng bản cũ phải lùi và áp lại. Hiện chỉ DB `_test` có trường hợp này.
- Prisma không báo lệch checksum, nên `migrate status` không cho biết DB đã chạy bản cũ hay chưa. `migrate diff` cũng không thấy CHECK, vì CHECK không nằm trong schema Prisma.

## Migration V5 (2026-12-08)

**Trên nhánh tích hợp `v5/int` `8490cc3`, chưa gộp `main`.** Hai migration (06a), chỉ thêm. Tổng sau V5: 44. Runbook: [V5](./deployment-migration-runbooks.md#migration-v5-2026-12-08). Các phase 05a, 05c và 07 không có migration.

| Migration | Thay đổi | Rollback |
|---|---|---|
| `20261208130100_add_ranking_unit_table` | Enum `UnitAggregation` (`ALL`, `TOP_N`). `RankingList`: `unitTableEnabled` (mặc định `false`), `unitAggregation` (mặc định `ALL`), `unitTopN` (null, CHECK 1–50), `unitTableKind` (null = mọi loại). Bảng `RankingSnapshotUnitRow` (khóa `snapshotId`+`unitId`, FK cascade tới kỳ, restrict tới `Unit`), trigger bất biến dùng lại `ranking_snapshot_row_guard()` | Xóa trigger, bảng, cột, enum theo thứ tự trong comment |
| `20261208140000_add_ranking_unit_rule_options` | Enum `UnitPairCounting`. `RankingList`: `unitPairCounting` (mặc định `PER_PLAYER`), `unitKindFallback` (mặc định `false`), `unitIncludeHidden` (mặc định `true`). `RankingSnapshot`: 3 cột tương ứng, null | Xóa 3 cột mỗi bảng và enum; SQL rollback nằm cuối file migration |
| `20261208130101_add_ranking_snapshot_unit_rule` | `RankingSnapshot.unitAggregation`, `unitTopN`, `unitTableKind` (đều null). Ghi khi dựng bản nháp; trang công khai đọc luật từ đây, không đọc từ danh sách đang sửa | Xóa 3 cột; chạy trước `130100` |

- **Luật đóng băng:** kỳ đã dựng giữ luật lúc dựng. Sửa `RankingList` sau đó chỉ áp dụng cho bản nháp kế tiếp. Kỳ cũ (`null`) không có bảng đơn vị.
- **Dòng VĐV và dòng đơn vị** được ghi trong cùng giao dịch khi thay bản nháp; chỉ thao tác công bố đổi trạng thái.
