# Project Changelog — lưu trữ 2026-11-27 đến 2026-11-30

> Tách từ [Project Changelog](./project-changelog.md) ngày 2026-12-07 (nội dung giữ nguyên). Các mục từ 2026-11-27 đến 2026-11-30 (match-day hardening nhóm A–E, liên kết VĐV, tài khoản người xem, trả nợ 2026-11-27). File đã đóng, không thêm mục mới. Mục hiện hành: [project-changelog.md](./project-changelog.md) · Lộ trình: [development-roadmap.md](./development-roadmap.md).

## 2026-11-30 — Match-day hardening, nhóm D và E: nhập tỷ số, làm mới danh sách, cảnh báo job, sao lưu, CI Playwright (đã commit)

Plan: `plans/261130-0948-match-day-hardening-and-feature-program/` (nhóm D: phase 10–12; nhóm E: phase 13–14). Commit: `7691364` (phase 10, làm mới danh sách và thứ tự server), `1a538fb` (phase 11, nhập tỷ số), `405bb52` (phase 12, theo dõi lỗi và cảnh báo job), `6e8eb5c` (phase 13, sao lưu và khôi phục), `66bd539` (phase 14, job `client-e2e`). Gate tổng hợp phase 15 đang chạy. Chưa deploy staging.

### Thêm
- **Lưu ván tự bắt đầu trận** (`1a538fb`): `save-progress` với ≥1 ván trên trận `SCHEDULED` đặt `LIVE` trong cùng transaction. Nút "Bắt đầu" là hành động chính. Hàng danh sách có nút "Bắt đầu" hoặc "Nhập"/"Xem".
- **Bản nháp và đối chiếu** (`1a538fb`): tỷ số đang nhập giữ trong `localStorage` theo trận và phiên bản, hết hạn 24 giờ, xóa khi xác nhận, khi bỏ và khi đăng xuất chủ động. Khi mất phản hồi, ghi đã vào thì báo "Đã lưu tạm"; lưu tự động của chính mình được gửi lại đúng một lần.
- **Xác nhận an toàn** (`1a538fb`): xác nhận dùng phiên bản đang thấy lúc mở hộp xác nhận. Người khác sửa sau đó thì nhận 409 và không bị ghi đè. Thêm banner "Trận đã đổi trên máy khác", lỗi bỏ trận trong modal, và hộp sao chép được "Báo quản trị viên mở lại trận" cho người không có quyền `reopen`.
- **Danh sách làm mới** (`7691364`): danh sách nhập tỷ số và lưới session hôm nay đọc lại mỗi 15 giây khi giải đang diễn ra, và khi quay lại tab. Yêu cầu nền không gia hạn phiên. Hết phiên thì dừng và yêu cầu đăng nhập lại.
- **Thứ tự từ server** (`7691364`): `GET /admin/events/:id/matches` nhận `sort` cho cả `filter[sessionId]`. `include=none` bỏ `conflicts[]`. Danh sách nhập tỷ số dùng `include=none`.
- **Theo dõi lỗi, tùy chọn** (`405bb52`): Sentry-compatible cho api, worker, client và admin. Tắt khi không có DSN. Scrubber allowlist, không tracing, không trace header, không session trình duyệt, unhandled rejection strict ở Node.
- **Cảnh báo job** (`405bb52`): `GET /api/v1/health/jobs` (monitor nội bộ), `GET /api/v1/admin/job-health` và thẻ "Hàng đợi xử lý" trên dashboard. Worker có heartbeat, `/health` trả 503 khi Redis không sẵn sàng quá 30 giây, và dừng song song có deadline 20 giây.
- **Sao lưu và khôi phục** (`6e8eb5c`): `pnpm db:backup`, `pnpm db:restore` (có `--drill`), giữ 7 bản mới nhất theo `--keep`, `backups/` đã gitignore.
- **CI** (`66bd539`): job `client-e2e` trong `.github/workflows/ci.yml`. Chạy `tests/e2e` với `CSP_MODE=enforce` và build production.

### Breaking và lưu ý
- Env mới, đều tùy chọn: `ERROR_TRACKING_DSN`, `ERROR_TRACKING_BROWSER_DSN`, `JOB_ALERT_*`, `WORKER_HEARTBEAT_*`, `WORKER_SHUTDOWN_DEADLINE_MS`. Không đặt DSN thì hành vi như trước. `APP_ENV` là bắt buộc trong compose cho api, worker và client.
- Không có migration mới trong nhóm D và E. Lockfile thêm `@sentry/node` và `@sentry/browser` ở 11.13.0.
- `save-progress` lần đầu trên trận `SCHEDULED` bắt đầu trận. Danh sách ván rỗng trên `SCHEDULED` vẫn trả 409.
- Worker `/health` có thể trả 503 (trạng thái `down`) khi Redis không sẵn sàng quá 30 giây. Trước đây chỉ có `degraded` với 200.
- Compose đặt `stop_grace_period: 30s` cho worker.

### Giới hạn đã biết
- Bản nháp chỉ ở một trình duyệt. "Trận kế tiếp" có thể mất khi trận đầu của danh sách phân trang chưa `ready` (hiếm).
- Các polling admin còn lại (ranking, import, tin liên hệ) chưa gắn header nền: W8.
- Dải kết quả công khai không làm mới khi bắt đầu và lưu ván: W3 P16 (xem mục 2026-11-30 nhóm C).
- Chưa có lượt GitHub Actions đầu tiên cho `client-e2e`. `actionlint` chưa chạy (docker qua WSL bị từ chối). `docker compose config` chưa kiểm trên máy này.
- Chưa đo số liệu first-load JS. Browser SDK nằm trong chunk động.
- Nhà cung cấp error tracking (sentry.io hoặc GlitchTip) và DSN: quyết định của chủ sở hữu.

### Kiểm chứng
- API: `match-progress-auto-start` 4/4 (HEAD 2 lỗi); `admin-match-list-order` 6/6 (HEAD 2 lỗi); `error-tracking` 3 và `job-health` 5 mới đạt.
- Admin: unit 155/155 (score draft, draft storage, reconcile); browser `score-drawer-hardening` 16/16 (HEAD 0/16); `results-refresh` 8/8; `failed-jobs-card` 8/8.
- Shared 170, worker 109, client 301, admin node 142 (báo cáo P12).
- Diễn tập sao lưu local (`tester-261130-backup-restore-drill.md`): backup, rồi `restore --drill` khớp migration và số dòng, DB tạm đã xóa.
- E2E CI tương đương (`tester-261130-client-e2e-ci-equivalent.md`): 170 ca, 154 đạt, 16 bỏ qua theo thiết kế, 0 lỗi, 297 giây.
- Review: `plans/261130-0948-match-day-hardening-and-feature-program/reports/code-reviewer-261130-p10-results-list.md` đến `code-reviewer-261130-p14-playwright-ci.md`. Các lỗi được review nêu trong P12 (strict rejection, deadline và grace) đã sửa trong code.

## 2026-11-30 — Match-day hardening, nhóm C: ghi sau commit, xếp tự động, tổng ván trực tiếp (đã commit)

Plan: `plans/261130-0948-match-day-hardening-and-feature-program/` (nhóm C: phase 07–09, cộng sửa test). Commit: `1c2ee2d` (phase 07, `CommittedWriteRunner`), `239bfa7` (phase 08, áp dụng xếp tự động một lượt ghi), `1e49206` (phase 09, tổng ván trực tiếp trên site), `4d876a6` (sửa test xếp hạng: chờ đúng job của burst). Tài liệu cập nhật: [code-standards](./code-standards.md#ghi-sau-commit-và-committedwriterunner-nhóm-c), [system-architecture](./system-architecture.md#ghi-sau-commit-và-committedwriterunner-nhóm-c), [architecture-competition-and-public](./architecture-competition-and-public.md#ghi-sau-commit-committedwriterunner-nhóm-c), [scheduling](./scheduling.md#xếp-tự-động-và-áp-dụng), [match-results](./match-results.md), [public-site](./public-site.md#tổng-số-ván-trên-site-nhóm-c).

### Thêm
- **Ghi sau commit thống nhất** (`1c2ee2d`): `CommittedWriteRunner` dựng response ngay trong transaction; sau commit, gửi revalidate và enqueue xếp hạng trong hai guard độc lập, không ném lỗi. Lỗi trả `PUBLIC_REFRESH_DELAYED` hoặc `RANKING_RECOMPUTE_DELAYED`. Ghi trận (sáu mutation) và CRUD danh mục đều dùng runner.
- **Khóa dòng danh mục** (`1c2ee2d`): update khóa dòng `FOR NO KEY UPDATE` và đọc ảnh cũ trong transaction. Delete khóa `FOR UPDATE`, nên insert con đang chạy (FK khóa `KEY SHARE`) xong trước, và kiểm tra "đang dùng" thấy được.
- **Xếp tự động một lượt ghi** (`239bfa7`): áp dụng chạy READ COMMITTED, khóa `SubEvent` → `EventSession` trước, rồi mới đọc snapshot và so fingerprint v2. Một `UPDATE ... FROM (VALUES ...)` và một lệnh ghi audit thay cho hai lệnh mỗi trận (30 trận: 93 → 34 lệnh SQL). Fingerprint v2 bỏ `Match.version`: lưu ván không làm bản gợi ý cũ thành STALE.
- **Tổng ván trên site cho trận LIVE** (`1e49206`): thẻ trận, chi tiết, bảng và nhánh tính số ván thắng từ các ván đã đấu xong, theo thể thức của vòng (có ghi đè). Trận chưa có tổng hiện "–" thay vì "0 – 0" giả. Giá trị lưu không đổi.

### Breaking và lưu ý
- Không có env mới và không có migration. Mã lỗi không đổi.
- Kết quả đã commit không còn trả 500 khi tail sau commit lỗi. Response có thêm `PUBLIC_REFRESH_DELAYED` hoặc `RANKING_RECOMPUTE_DELAYED` trong trường hợp đó.
- Áp dụng xếp tự động có thể trả 409 `CONCURRENT_UPDATE_RETRY` trong một cuộc đua hiếm: có sub-event mới vào session đích lúc đang chờ khóa. Admin nên xem lại gợi ý rồi thử lại. Màn xếp tự động chưa có thông báo riêng cho mã này (xem giới hạn).
- Tổng ván LIVE là số tính từ ván đã xong. Ván đang dở không được đếm; ván đầu chưa xong thì hiện 0 – 0 thật.

### Giới hạn đã biết (ghi cho W3 và W8)
- Dải kết quả đầu trang (`results-strip`) không nhận tag khi bắt đầu, hủy bắt đầu hay lưu ván. Trận mới bắt đầu hoặc tỷ số đang nhập chỉ hiện trên dải khi hết TTL. Sửa ở W3 P16.
- Các tail viết tay còn lại chuyển sang runner ở W8 (P35): `AutoScheduleService.apply` và nhiều service khác. Danh sách trong [phase 07](../plans/261130-0948-match-day-hardening-and-feature-program/phase-07-committed-write-runner.md).
- Màn xếp tự động (`auto-schedule-modal.tsx`) chưa có nhánh riêng cho `AUTO_SCHEDULE_STALE` và `CONCURRENT_UPDATE_RETRY` (W8).
- Walkover rút VĐV nhóm lưu tổng null, khác walkover xác nhận (lưu 0 – 0). Chưa thống nhất; quyết định ở W8.
- `pg` 8.x in cảnh báo deprecation trong e2e (`client.query()` khi client đang chạy). Ghim `pg` dưới 9 là việc W8.

### Kiểm chứng
- Review theo báo cáo `plans/261130-0948-match-day-hardening-and-feature-program/reports/code-reviewer-261130-p07-write-runner.md`, `code-reviewer-261130-p08-auto-schedule.md` (kèm mục "Re-review" sau sửa I1 sang READ COMMITTED), `code-reviewer-261130-p09-live-totals.md`.
- Báo cáo review ghi: P07 16/16 file e2e và 98/98 test, vitest `src` 293/293. P08 re-review 9 file spec, 54 test, gồm spec race mới. P09 API 10 file 73/73 test, client unit 51 file 299/299 test.
- Kết quả gate nhóm C của tester chưa có trong mục này. Ghi khi tester báo cáo.

## 2026-11-30 — Match-day hardening, nhóm B: request admin, nhãn vòng, queue producer (đã commit)

Plan: `plans/261130-0948-match-day-hardening-and-feature-program/` (nhóm B: phase 04–06). Commit: `f306186` (phase 04, request admin), `47f8aa9` (phase 05, nhãn vòng dùng chung), `25aac7f` (phase 06, queue producer và dedupe xếp hạng). Tài liệu cập nhật: [code-standards](./code-standards.md#request-và-ghi-ở-admin-phase-04), [auth-and-rbac](./auth-and-rbac.md#admin-hết-phiên-giữa-lúc-làm-việc), [draws-and-groups](./draws-and-groups.md#nhãn-vòng-phase-05), [public-site](./public-site.md#nhãn-vòng-trên-site-phase-05), [system-architecture](./system-architecture.md#queue-producer-và-request-admin-phase-04-06).

### Thêm
- **Request admin** (`f306186`): `apiFetch` có timeout (đọc 30 giây, ghi 75 giây, trong trận 20 giây), xử lý abort, và header nền `x-kamito-background` để API không gia hạn phiên khi polling. `useApiMutation` gom trạng thái bận, lỗi và cảnh báo; thử lại một lần sau khi đăng nhập lại.
- **Modal đăng nhập lại** khi hết phiên giữa lúc làm việc (`SESSION_IDLE_TIMEOUT`, `SESSION_EXPIRED`, `UNAUTHORIZED`). Form đang nhập được giữ. `ACCOUNT_DISABLED` về `/login` kèm lý do.
- **Banner "Mất kết nối"** ở layout admin khi request gần nhất không tới được máy chủ.
- **Nhãn vòng dùng chung** (`47f8aa9`): `describeRoundCode` trong `@kamito/competition-engine` là nghịch đảo của các hàm sinh mã. Admin và client cùng dùng parser. Nhãn: "Vòng loại · Lượt quyết định", "Vòng loại · Lượt n", "Lượt n" / "Matchday n". Mã `R{n}` tự khai giữ "Vòng n". Payload admin (danh sách trận, phiếu trận, dashboard) có thêm `roundNumber`.
- **Producer API fail fast** (`25aac7f`): `createProducerQueue` dùng cho bảy producer và bull-board. Không offline queue, một lần thử, enqueue trần 2 giây (`PRODUCER_ENQUEUE_TIMEOUT_MS`).
- **Dedupe xếp hạng** (`25aac7f`): job dựng lại dedupe theo sub-event (`keepLastIfActive`). Queue handler bỏ qua khi không còn dirty mark (outcome `'clean'`).

### Breaking và lưu ý
- Không có env mới và không có migration. `roundNumber` là trường thêm mới. Job xếp hạng có `deduplication` bị worker cũ bỏ qua, nên rollback không làm hỏng job.
- Import và xử lý ảnh khi Redis tắt trả 503 `QUEUE_UNAVAILABLE` trong khoảng 2 giây thay vì treo. Coi đây là lỗi tạm thời, như các mã 503 khác.
- Ghi admin mới phải dùng `useApiMutation`. Toast thành công và toast cảnh báo hiện cùng lúc.

### Giới hạn đã biết (ghi cho W8)
- Bảng xếp hạng phía client truyền k của `QF-k` làm số lượt: bảng hiện QF-3 là "Lượt 3", thẻ trận hiện "Lượt 1".
- Worker-side producer (revalidate từ import và publishing) chưa qua factory.
- Bull-board vẫn chờ nếu Redis không sẵn sàng từ lúc API khởi động.
- Polling admin còn lại chưa gắn header nền. Khoảng 30 ghi viết tay còn lại chưa chuyển sang `useApiMutation`.
- Khi job xếp hạng đang chờ thử lại sau lỗi, enqueue mới bị gộp. Quét dirty (10 phút) là lưới an toàn.

### Kiểm chứng
- Review theo báo cáo `plans/261130-0948-match-day-hardening-and-feature-program/reports/code-reviewer-261130-p04-admin-request.md`, `-p05-round-labels.md`, `-p06-queue-producers.md`.
- Kết quả suite test của nhóm B không nằm trong mục này. Ghi khi tester báo cáo.

## 2026-11-30 — Match-day hardening, nhóm A: tách docs, khóa luật sau bốc thăm, pool và lỗi DB (đã commit)

Plan: `plans/261130-0948-match-day-hardening-and-feature-program/` (nhóm A: phase 01–03). Commit: `1f69de4` (phase 01, tách tài liệu kiến trúc và changelog dưới 800 dòng), `fce65bb` (phase 02, khóa luật sau bốc thăm), `d53e579` (phase 03, pool, timeout và ánh xạ lỗi DB). Tài liệu cập nhật cùng nhóm này: [draws-and-groups](./draws-and-groups.md), [code-standards](./code-standards.md), [deployment-guide](./deployment-guide.md), [system-architecture](./system-architecture.md).

### Thêm
- **Khóa luật sau bốc thăm** (`fce65bb`): sửa `format`, `matchFormatId`, `groupScoringRuleId`, `hasQualifying` của nội dung đã có nhánh bị 409 `SUB_EVENT_HAS_DRAFT_DRAW` hoặc `SUB_EVENT_RULES_LOCKED`. Thể thức trận (`bestOf`, `pointsPerGame`, `winBy`) và luật vòng bảng (trường tính điểm) đang dùng bị 409 `MATCH_FORMAT_LOCKED` hoặc `GROUP_SCORING_RULE_LOCKED`. Admin thấy `rulesLocked`. Chi tiết: [draws-and-groups](./draws-and-groups.md#khóa-luật-sau-bốc-thăm-phase-02).
- Tab Bốc thăm có nút “Xóa bản nháp” (`DELETE /draws/:id`). Đây là đường để đổi luật nội dung khi chỉ có nháp.
- Thể thức đang được nội dung, nhánh hoặc vòng ghi đè dùng không xóa được: 409 `IN_USE` với `dependants` gồm `subEvents`, `draws`, `rounds`.
- **Pool và timeout DB theo env** (`d53e579`): `API_DB_*` (pool 10, chờ kết nối 2 s, `lock_timeout` 10 s, idle-in-transaction 60 s) và `WORKER_DB_*` (pool 8, chờ 120 s). Mặc định và checklist: [deployment-env-reference](./deployment-env-reference.md#kết-nối-database-api-và-worker).
- **Ánh xạ lỗi DB** (`d53e579`): 503 `DB_BUSY_RETRY` kèm `Retry-After: 2`; 409 `CONCURRENT_UPDATE_RETRY` cho deadlock, lock timeout và statement timeout; fallback 404 `NOT_FOUND`, 409 `IN_USE`, 409 `DUPLICATE`. Module mapper đi trước. Chi tiết: [code-standards](./code-standards.md#lỗi-database-phase-03).
- Worker dùng một Prisma client chung cho mọi worker.
- `AppSettingsService.getMany`: đọc nhiều setting trong một truy vấn. `/site` từ 15 truy vấn còn 1.
- `.env.example` ghi chú về PgBouncer, ngân sách kết nối và cách biến `API_DB_*`/`WORKER_DB_*` đi vào container.

### Breaking và lưu ý cấu hình
- Nội dung đã có nhánh không đổi được luật qua `PATCH`. Muốn đổi: nếu chỉ có nháp thì xóa bản nháp rồi bốc lại. Nếu đã công bố thì dùng thể thức ghi đè theo vòng.
- Không có env bắt buộc mới. Mọi `API_DB_*` và `WORKER_DB_*` là tùy chọn; để trống thì dùng mặc định.
- Trước deploy đầu tiên: làm [checklist kết nối database](./deployment-guide.md#checklist-kết-nối-database). Nếu có PgBouncer, các timeout khởi động phải về 0 và đặt trên role.
- Client cần xử lý 503 `DB_BUSY_RETRY` và 409 `CONCURRENT_UPDATE_RETRY` như lỗi tạm thời.

### Sửa sau code review
- Review P03 nêu: ánh xạ thêm `53300` và lỗi connect timeout của pg-pool sang 503; API chờ kết nối 2 s thay vì 5 s; cảnh báo PgBouncer và checklist trước deploy. Đã đối chiếu code: các điểm này có trong `d53e579`.
- Review P02 nêu: nút “Xóa bản nháp” và chặn xóa thể thức đang dùng bởi vòng hoặc nhánh. Đã đối chiếu code: có trong `fce65bb`.

### Kiểm chứng
- P02 (trước commit, theo báo cáo review): e2e khóa luật và race sửa luật đồng thời với sinh nhánh; e2e danh mục và bốc thăm; typecheck và lint `api`, `admin` đạt.
- P03 (trước commit, theo báo cáo review): test `shared`, `worker`, filter lỗi và hai e2e mới đều đạt; typecheck `api`, `worker`, `shared`, `db` đạt.
- Chưa kiểm: cap 8 kết nối dưới tải đột biến; pooler, `max_connections` và số replica production (plan Q3).

## 2026-11-29 — Liên kết VĐV và đăng ký trực tuyến: đã triển khai, chưa commit, chưa deploy

Plan: `plans/261129-1018-player-claim-and-online-registration/`. Người xem đã đăng nhập xin nhận hồ sơ VĐV có sẵn hoặc gửi hồ sơ VĐV mới, rồi đăng ký thi đấu trực tuyến trong cửa sổ đăng ký của giải. BTC duyệt mọi yêu cầu. Chi tiết: [online-registration](./online-registration.md).

### Thêm
- Schema: `PlayerClaim` (`kind` CLAIM_EXISTING | NEW_PROFILE, `proposed*`), `Registration`, cột `registrationOpensAt`/`registrationClosesAt` trên `Event`.
- API người xem: 8 route `/api/v1/public/account/*`. API admin: `/admin/player-claims/*`, `/admin/registrations/*`, `registrationWindow` trong `PATCH /admin/events/:id`.
- Hồ sơ VĐV mới: BTC duyệt bằng cách liên kết VĐV có sẵn hoặc tạo VĐV riêng tư (`noindex`) qua đường tạo của admin.
- Worker: thư quyết định (job chỉ có id) và job lặp `account-notice-redrive` mỗi 15 phút.
- Client: component tra cứu VĐV, hồ sơ mới, đăng ký, CTA giải. Admin: tab "Đăng ký trực tuyến" trong event hub, mục hồ sơ VĐV, thẻ trên dashboard.
- Setting: `publicAccount.lookup.userMaxRequests` (60), `publicAccount.write.userMaxRequests` (20).
- Tài liệu: `online-registration.md` (mới), cập nhật auth-and-rbac, public-site, draws-and-groups, system-architecture, deployment-guide, code-standards, cache-revalidation, development-roadmap.

### Breaking và lưu ý cấu hình
- Ba migration theo thứ tự: `20261129110000_add_player_claims_and_registrations`, `20261129110100_add_account_link_constraints`, `20261129120000_registration_entry_non_unique`. Không đổi dữ liệu có sẵn. Migration thứ ba chỉ bỏ unique `Registration.entryId`.
- `prisma migrate dev` có thể đề xuất `DROP INDEX` cho `PlayerClaim_player_approved_key` và `PlayerClaim_user_player_active_key`. Không áp migration sinh ra từ đề xuất đó.
- Không có env mới. Worker phải chạy để thư đi.
- Client đã gắn trang `/account/register/[eventSlug]`, các section tài khoản và CTA trang giải (noindex, đăng nhập qua `next`). CTA chỉ hiện theo cửa sổ đăng ký.

### Quyết định và giới hạn
- Hồ sơ mới cần ngày sinh đủ ngày/tháng/năm; tối đa 5 yêu cầu chờ mỗi người. Giới tính và ngày sinh bị xóa khi có quyết định. Tên và CLB đề xuất còn giữ.
- Giờ mở và đóng đăng ký nhập theo giờ treo tường của `Event.timezone`, đổi sang UTC khi lưu.
- Đăng ký của người khác trùng VĐV đang chờ vẫn được nhận, gắn cờ `DUPLICATE_PENDING` (ẩn với người xem).
- Gộp VĐV chỉ chuyển đăng ký `PENDING`. Thu hồi không gửi thư. Không có thanh toán.
- Hai người mới không liên quan không ghép đôi được trực tuyến. Lookup dùng `contains`, chấp nhận ở quy mô hiện tại. Audit `player.create` có ngày sinh như admin tạo tay. Xem [giới hạn đã biết](./online-registration.md#giới-hạn-đã-biết).

### Sửa sau code review
- M1: đăng ký trùng của người khác không bị 409 nữa, nhận và gắn cờ `DUPLICATE_PENDING`.
- I1: `Registration.entryId` không unique. Duyệt lại sau khi BTC rút entry không còn lỗi P2002.
- I2: `needsReview` của người xem chỉ tính cờ không liên quan VĐV đối tác. Không lộ tuổi hay giới tính của đối tác.
- I3: thêm job lặp gửi lại thông báo chưa gửi.
- M2, M3: duyệt đăng ký khóa claim APPROVED của người đăng ký (`FOR SHARE`), chặn đua với thu hồi.
- M4, M5, N3: sửa mã 401 khi mất phiên giữa chừng, đối tác của giải chưa công bố trả 404, lookup nhận input không phải object.

### Kiểm chứng
- W1 (spec phase 04–08) đạt.
- Gate 1 (root `pnpm test`): 13/13 task. API 882/882, chạy trước khi sửa sau review.
- Sau sửa, chạy đích: API 111/111, worker 93, client 286, shared 151.
- Gate cuối (P15): typecheck 14/14, lint 9/9. `pnpm test` (root) xanh: api 902/902 (148 file), client 286, worker 93, shared 151, competition-engine 230, ranking-engine 36, ui-tokens 10, admin 126, scripts 18 + 1 bỏ qua. Admin browser 47/47. Build client và admin đạt. Playwright `E2E_NEXT_MODE=start`: 148 đạt, 22 bỏ qua, 0 lỗi (online-registration 14/14, accessibility 8/8, public-account 10/10). Diff `apps/api/src/modules/auth` rỗng.
- Lỗi `ranking-date-context` của admin browser trước đó do `NODE_ENV=production` trong file env test; khi đặt lại `test` (hoặc unset) thì 47/47.

## 2026-11-28 — Tài khoản người xem (public-account MVP): đã triển khai, chưa commit, chưa deploy

Tài khoản email và mật khẩu cho khách truy cập site công khai: đăng ký, xác minh email bắt buộc, đăng nhập và đăng xuất, gửi lại xác minh, quên và đặt lại mật khẩu, `/account`. Kế hoạch: [public-account-mvp](../plans/261128-1036-public-account-mvp/plan.md). Trạng thái: đã có trong working tree, chưa commit, chưa áp migration ở môi trường nào.

### Thêm
- Better Auth 1.7.21 thứ hai cho người xem (`apps/api/src/modules/public-auth/`): secret `PUBLIC_AUTH_SECRET`, cookie `__Secure-kamito-public.session_token`, bảng `PublicUser`, `PublicSession`, `PublicAccount`, `PublicVerification` và outbox `PublicAuthMail`. Migration `20261128130000_add_public_auth` chỉ thêm bảng và enum.
- Chín route `/api/v1/public-auth/*` (sign-up, sign-in, sign-out, verify-email, resend-verification, forgot-password, reset-password, `me` GET và PATCH), đều qua `SsrInternalGuard`. Không mount Better Auth lên Express.
- Giới hạn tốc độ trong Redis dùng chung, bốn bucket, và năm setting `publicAuth.*` trong nhóm "Tài khoản người xem" của `/settings`.
- Worker `public-mail` (`apps/worker/src/public-mail-worker.ts`, `public-mail/`): gửi thư bằng nodemailer qua SMTP. Job chỉ mang `{ mailId }`.
- Client: sáu trang tài khoản, server actions và `getPublicSession()` (`apps/client/src/lib/public-auth/`), components (`components/auth/`), nút tài khoản ở header, checkbox quyền riêng tư, `noindex` và chặn trong `robots.txt` cho sáu trang, bucket `auth` ở proxy.
- Dev: Mailpit `axllent/mailpit:v1.34.0` trong `docker-compose.dev.yml` (SMTP 1025, giao diện 8025). CI job `build-test` có service Mailpit.

### Breaking và lưu ý cấu hình
- **Biến mới bắt buộc, phải có trước khi api và worker boot.** API: `PUBLIC_AUTH_SECRET`, khác bốn secret còn lại. Worker: `SMTP_HOST`, `SMTP_PORT`, `MAIL_FROM`, `PUBLIC_SITE_URL`. `SMTP_USER` và `SMTP_PASSWORD` phải đặt cùng lúc hoặc không đặt. Cập nhật `.env` local và biến Dokploy trước khi deploy. Chi tiết: [biến môi trường](./deployment-env-reference.md#biến-môi-trường-theo-service).
- Kiểm trùng secret của api nay đếm năm giá trị (trước đây bốn).
- Migration `20261128130000_add_public_auth` chỉ thêm 5 bảng và 1 enum; `20261128140000_public_auth_expiry_indexes` chỉ thêm index `expiresAt`. Không đụng bảng admin. Revert code thì bảng để lại không được dùng.
- Admin không đổi API, quyền, cookie hay bảng.
- Trước khi mở đăng ký ra công chúng: BTC công bố trang `chinh-sach-bao-mat` (vi và en), SMTP production có SPF, DKIM, DMARC. Xem [cổng tài khoản người xem](./deployment-guide.md#cổng-tài-khoản-người-xem).

### Quyết định và giới hạn
- Quyền riêng tư (Nghị định 13/2023): checkbox bắt buộc khi đăng ký, `privacyAcceptedAt` do server ghi.
- Chống liệt kê email: đăng ký, gửi lại và quên mật khẩu luôn trả 202 cùng một body.
- Redis tắt: đăng ký, gửi lại và quên mật khẩu trả 503. Đăng nhập, xác minh và đặt lại fail open.
- Chưa có: SMTP production, SPF/DKIM/DMARC, dọn tài khoản chưa xác minh, CAPTCHA, xóa tài khoản, liên kết VĐV, CI cho Playwright tài khoản người xem. Chi tiết: [giới hạn](./auth-and-rbac.md#giới-hạn-tài-khoản-người-xem).

### Sửa sau code review
- Lỗi tra cứu phiên trả 503 `SERVICE_UNAVAILABLE` thay vì 401, nên DB lỗi không còn hiện như đã đăng xuất.
- `public-auth-retention` (hằng giờ) xóa dòng hết hạn của `PublicAuthMail`, `PublicSession`, `PublicVerification`; thêm index `expiresAt`.
- IPv6 gom theo `/64` ở limiter API và client. Hàm dùng chung `@kamito/shared/rate-limit-key`.
- Thư không chứa tên hiển thị (lời chào chung). Lỗi SMTP chỉ mang mã đã lọc, không lộ người nhận vào BullMQ hay bull-board.
- Cookie relay luôn `HttpOnly`, `Secure`, `SameSite=Lax`, host-only.
- Ba server action thành `async` (sửa lỗi build). `use-auth-action` rethrow lỗi redirect, nên trạng thái lỗi không còn thoáng hiện khi chuyển trang.
- Trường form có `label htmlFor`, gợi ý và lỗi nằm trong `aria-describedby`.
- Giới hạn còn lại: [auth-and-rbac](./auth-and-rbac.md#giới-hạn-tài-khoản-người-xem). Báo cáo review: [code-review](../plans/261128-1036-public-account-mvp/reports/code-review-261128-public-account-w0-w1.md).

### Kiểm chứng
- Lượt chạy đầy đủ ([báo cáo tester](../plans/261128-1036-public-account-mvp/reports/tester-261128-public-account-full-run.md)): typecheck 18/18 và lint đạt (turbo, không cache); shared 134/134; worker 68/68; client unit 227/227; API 800/800 (135 file); `scripts` 18 đạt, 1 bỏ qua (win32, có chủ đích); build client đạt.
- Playwright với `E2E_NEXT_MODE=start`: 130 đạt, 22 bỏ qua theo thiết kế, 0 lỗi. CSP `CSP_MODE=enforce`: 6/6 đạt.
- Playwright mặc định (`next dev`): 5 ca desktop lỗi ở spec có sẵn (`accessibility` `/vi` và `/en`, `content-contact`, `content-home`, `content-pages`). Không tái hiện dưới `next start`. Không phải hồi quy: chạy lại cùng 4 spec ở dev mode đạt 11/11 trên HEAD và 11/11 trên bản có thay đổi; cả project desktop đạt 62/62. Là chập chờn của `next dev` đã ghi nhận trước đây, nguyên nhân chưa chứng minh. Cổng phát hành dùng `E2E_NEXT_MODE=start`. Báo cáo [debugger](../plans/261128-1036-public-account-mvp/reports/debugger-261128-dev-mode-e2e-failures.md).

## 2026-11-27 — Trả nợ ngày xếp hạng, mobile import, tracker, màu và search

[Plan hiện tại](../plans/261127-debt-closure/plan.md) đạt 7/9 workstream, đã đóng H/L5; E/F rộng và hai mục C11 còn mở. Các số bên dưới là kiểm có phạm vi, không phải nghiệm thu staging.

- API xếp hạng kiểm ngày quy tắc không hồi tố và điểm/kỳ chốt không ở tương lai, gồm bản nháp cũ khi publish. Admin dùng context ngày từ API theo `event.defaultTimezone`, refresh khi mở và mỗi phút, hiển thị date-only ổn định. Đã thêm hồi quy API/service và nhãn ngày admin; bỏ dòng nợ "chỉ admin chặn" khỏi quy ước hiện hành.
- E4: chỉ completed có `snapshotId` của đúng job mới thành công; lỗi worker/HTTP/network, 404 và thiếu result giữ hiện, có hỏi lại cùng job/lịch sử. Node 7/7, browser React 9/9, hai đối chứng HEAD rớt đúng hành vi cũ. [Báo cáo](../plans/reports/tester-261127-debt-closure-client.md).
- E2: popup chọn VĐV độc lập với cột bảng rộng, giới hạn viewport/480 px, tên đầy đủ xuống dòng, mục chạm mobile ≥44 px. Browser thật 320/390/1440 đạt 3/3, trước sửa mobile rớt geometry; đã kiểm pointer/bàn phím và mở ảnh. [Báo cáo](../plans/reports/tester-261127-import-colors-runner.md).
- G/L3: `Discipline.colorHex` nullable, API chuẩn hóa RGB, admin chọn/xóa màu; danh sách/chi tiết trận có metadata nội dung hiện tại, lịch có viền/chú giải và fallback trung tính, giữ cảnh báo. Migration 19 chỉ áp test DB đã xác nhận; API 5/5, DTO 6/6, helper 2/2, browser 2/2 đạt. [Hợp đồng](./scheduling.md#màu-theo-nội-dung).
- I: `/vi/search`, `/en/search` tìm giải và VĐV qua SSR/public serializers hiện có, không cache, rate limit cũ, noindex; header desktop/menu mobile có lối vào. Unit 8/8 và review đạt; production browser ghi riêng sau gate E. [Chi tiết](./public-site.md#tìm-kiếm), [review](../plans/reports/code-review-261127-debt-closure-search-runner.md).
- D: runner full-flow và helper chuyển vào `scripts/`, có command root, guard DB/port/lease, log/exit record, abort và cleanup sở hữu. Sau bổ sung metadata runtime/thời gian/mã thoát Windows: 14 đạt/1 POSIX-only skip; Linux container trước đó 14/14 là lượt riêng. T2 chưa tái hiện, không coi diagnostics hoặc hai lượt E2E sạch là sửa native crash. [Runbook](./deployment-e2e-testing.md#admin-full-flow-có-runner-trong-git), [điều tra T2](../plans/reports/debugger-261127-native-windows-t2.md).
- H/L5: preview/cancel/apply lịch tự động giữ ba trận xếp tay, kiểm phiên bản và áp dụng atomic; desktop/mobile mới đều đạt 8/8 bước và 60 kiểm cập nhật công khai, worker exit 0, cleanup sạch, `.env` không đổi. Desktop thêm 33 trận, mobile thêm 31. [Báo cáo E2E](../plans/reports/tester-261127-admin-full-flow-continuation.md).
- G1/G2/consent: người dùng duyệt G1 và cơ chế G2, BTC lưu bằng chứng consent ngoài ứng dụng. Seed rule mới dùng KEEP; hồ sơ mới mặc định ẩn ở schema/API/admin/import, giữ noindex. Migration20 chỉ ALTER DEFAULT, đã áp DB test; không backfill. API 61/61, worker 46/46, browser component 22/22, lint/typecheck API/worker/admin 6/6 và build 9/9 đạt. Mobile dùng default mới, desktop chạy trước đó. Còn bảng điểm chính thức và bằng chứng từng VĐV. [Quyết định](../plans/261127-debt-closure/btc-consent-decisions.md).
- Rà trước commit: sửa thêm modal ngày mở lại sau nửa đêm và lỗi tải/thử lại; đợi lần tải thành công của từng lần mở, giữ giá trị người dùng khi refresh nền lỗi. Tám ca browser route thật ở 390/1440 đạt sau các đối chứng đỏ. Toàn bộ API sau thay đổi default hồ sơ đạt 129 file/773 test trong 645,67 giây; các lượt full-stack phía trên có trước bản sửa hook cuối. [Review](../plans/reports/code-review-261127-admin-e2e-t2.md).
- C7: kiểm in 9/9, audit 8 PDF/40 trang và mở đủ mosaic/ảnh; sửa hai lỗi harness QA thay vì đổi sản phẩm. Sweep redesign 22 phase: 158 checked/2 open, cả hai thuộc C11 cuối. S1/S2/staging, bằng chứng consent thật, D1/D2 và T2 giữ mở.
