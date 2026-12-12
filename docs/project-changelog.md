# Project Changelog — Kamito

> Cập nhật: 2026-12-12. Mục mới nhất ở trên. Trạng thái commit ghi theo lịch sử git tại ngày cập nhật. Dòng "chưa commit" trong các mục cũ là trạng thái tại thời điểm mục đó được viết. Các mục từ 2026-11-12 đến 2026-11-20 nằm ở [lưu trữ](./project-changelog-archive-2026-11-12-to-2026-11-20.md); các mục từ 2026-11-27 đến 2026-11-30 nằm ở [lưu trữ 2026-11](./project-changelog-archive-2026-11.md).
> Lộ trình và trạng thái phase: [development-roadmap.md](./development-roadmap.md).

## 2026-12-12 — Mobile CI qua browser gate, còn chặn ở audit dependency

- Bản sửa CI môi trường và route audit được push tại `aefe9523`. [Run `48919519835`](https://github.com/nhonhoatran/wtt/actions/runs/48919519835) đạt `mobile-browser`, Docker, secret-scan, client E2E và admin mobile. `build-test` thất bại ở audit vì GHSA-2756-j7rr-9464 liên quan `unzipper` ≤0.12.4 do ExcelJS dùng; admin desktop vẫn đang chạy ở lần kiểm gần nhất.
- Override và lockfile local đã nâng `unzipper` lên 0.12.5. Audit local không còn high/critical; ExcelJS worker test **4/4**, review độc lập đạt. Diff dependency ở hai file (`pnpm-workspace.yaml`, `pnpm-lock.yaml`) chưa commit/push; CI trên bản vá audit còn chờ.
- Lượt đầu `48808890114` vẫn được giữ trong mục bên dưới làm lịch sử: khi đó `mobile-browser` và `build-test` cùng lỗi trước khi bản sửa `aefe9523` được đẩy. Các kiểm native, HTTPS/staging, ký phát hành và M3/M4 vẫn mở.

## 2026-12-12 — Sửa lỗi CI mobile, chờ chạy lại trên source mới

- [CI đầu `48808890114`](https://github.com/nhonhoatran/wtt/actions/runs/48808890114) trên PR app có hai job thất bại: `mobile-browser` do runner không truyền đủ biến timeout/cache nên endpoint giải công khai trả 503; `build-test` do permission audit xem route đăng nhập mobile là public ngoài allowlist hiện có.
- Bản sửa local cung cấp giá trị mặc định cho môi trường test nhưng giữ override, và chỉ cho phép chính xác route sign-in mobile trong permission audit. Kiểm contract **2/2**, API permission/auth/umpire **30/30**, browser/backend thật **1/1 (16 bước)** đạt; review độc lập không tìm thấy blocker. Diff sửa lỗi và tài liệu đang ở worktree, chưa được đẩy, nên CI remote trên source đã sửa còn chờ.
- Web `main` vẫn có CI **6/6** trên `aef8bb69`; đây là pipeline khác. App chưa merge. Nghiệm thu Android/iPhone/iPad, HTTPS/staging, bản cài ký và M3/M4 còn mở. [Follow-up chẩn đoán và kiểm thử](../plans/261211-1040-vttf-mobile-app/reports/debugger-261211-mobile-ci-follow-up.md), [kế hoạch](../plans/261211-1040-vttf-mobile-app/plan.md).

## 2026-12-11 — CI mobile và runner browser với backend thật

- Đã push nhánh `feat/mobile-dev-continuation`, mở [draft PR #1](https://github.com/nhonhoatran/wtt/pull/1). Commit `63291803` bổ sung `pnpm test:mobile-browser`: kiểm target local `_test`, namespace/cổng trước spawn, tự mở Expo preview và probe Next/Nest/PostgreSQL/Redis, ghi receipt và dọn cây tiến trình của lượt chạy. Metro chỉ nhận env tối thiểu, không đọc dotenv của app hoặc nhận giá trị server.
- Root CI tiếp tục chạy unit/export mobile qua graph workspace; thêm HTTPS origin mẫu và kiểm bundle không chứa các giá trị server của env. Job browser riêng migrate/seed DB/Redis cô lập rồi chạy luồng GAME/POINT thật, giữ artifact khi lỗi. Bundle export vẫn chưa phải APK/IPA ký.
- Kiểm local bổ sung: **74 root script test đạt**, một ca POSIX-only skip trên Windows; **1/1 browser/backend thật, 16 bước**, export Web/iOS/Android và checker **79 file** đạt. DB trở về baseline, cổng sạch, `.env` dùng chung không đổi. Review độc lập **9,5/10**, không còn Critical/Important. [Tester](../plans/261211-1040-vttf-mobile-app/reports/tester-261211-mobile-ci.md), [review](../plans/261211-1040-vttf-mobile-app/reports/code-reviewer-261211-mobile-ci.md).
- [CI đầu `48808890114`](https://github.com/nhonhoatran/wtt/actions/runs/48808890114) trên source mới đã khởi chạy; probe Linux gặp lỗi đang điều tra. Chưa có remote gate xanh cho app, chưa merge/deploy; native/staging/ký app và M3/M4 giữ mở. [Hướng dẫn](./mobile-app.md), [journal](./journals/261211-mobile-ci-and-acceptance.md).

## 2026-12-11 — M2 trọng tài trong app VTTF trên dev

- Thêm tab trọng tài Việt/Anh: đăng nhập tài khoản được cấp, đổi mật khẩu tạm, danh sách theo quyền/phân công, GAME start/lưu điểm và POINT bấm/sửa/hoàn tác; kết thúc thi đấu riêng với màn kiểm tra/chốt kết quả. Trận đồng đội trong app chỉ xem; M3 hội viên/QR/thông báo chưa triển khai.
- Thêm API `/api/v1/mobile/auth` và `/api/v1/mobile/umpire/matches`, gateway `/api/mobile/staff/v1` allowlist. Chỉ nhận bearer session có chữ ký, từ chối Cookie; giữ guard phiên, idle, role và scope ghi hiện có. Native dùng SecureStore; preview giữ token trong bộ nhớ, không lưu mật khẩu, không migration hoặc mở rộng quyền web.
- Queue POINT lưu trước khi gửi, tách origin/tài khoản/trận, đối soát idempotency và sequence sau mất phản hồi, dừng trên blur/background/đăng xuất, giữ thao tác khi xung đột/mất phân công/kết thúc. Sửa race storage giữa hai màn và reload sau khi đổi chủ queue. Draft GAME giữ trong bộ nhớ khi polling đổi phiên bản; không hứa lưu qua đóng app.
- Sửa hai lỗi được phát hiện khi rà tiến độ: type narrowing UNDO trong queue và Content-Type gateway nhận nhầm `application/jsonp`. Bổ sung kiểm phiên có token sai hình dạng, status 401 không có JSON và kiểm số điểm/độ bền queue.
- Kiểm dev tại snapshot: **86/86 mobile**, **130/130 gateway**, **98/98 API liên quan**, **629/629 toàn client/91 file**; lint/typecheck mobile/API và lint/production build client đạt. Preview fixture **16/16** tách với **1/1 browser/backend thật, 16 bước UI** ở 390×844 và 820×1180. Probe thật xác nhận GAME/POINT OFFICIAL trong DB, điểm offline đồng bộ đúng một lần, public giải/chi tiết/lịch không gọi staff; dọn sạch fixture/namespace test, không ghi DB demo. Export Web/iOS/Android, API build, dependency check và kiểm ký tự ẩn đạt; audit 0 high/critical, còn 4 moderate/1 low. Review độc lập 9,5/10, không còn lỗi critical/important. [API + browser thật](../plans/261211-1040-vttf-mobile-app/reports/tester-api-m2-dev.md), [queue/gateway/UI fixture](../plans/261211-1040-vttf-mobile-app/reports/tester-debugger-m2-dev.md), [GAME/result](../plans/261211-1040-vttf-mobile-app/reports/ui-implementation-game-result-m2.md), [review cuối](../plans/261211-1040-vttf-mobile-app/reports/code-reviewer-m2-dev.md).
- Lát cắt dev nằm ở nhánh `feat/mobile-dev-continuation`, chưa merge/push; chưa có CI riêng trên source mới. Kiểm native Android/iPhone/iPad, accessibility/deep link, HTTPS/staging, APK/IPA ký và store vẫn mở. [Hướng dẫn chạy và giới hạn](./mobile-app.md).

## 2026-12-11 — M1 app VTTF cho người xem

- Thêm workspace `apps/mobile`: Expo/React Native/Expo Router, tên/icon VTTF, Việt/Anh lưu trên máy, giải/tìm kiếm/phân trang, lịch theo phiên/bàn, trận/điểm live/livestream, nhánh và bảng, BXH, hồ sơ/lịch sử VĐV và tóm tắt tin. Màn người xem không yêu cầu đăng nhập; chưa có tính năng ghi dữ liệu hoặc màn trọng tài native.
- Thêm cổng GET `/api/mobile/v1/[...parts]` ở website, dùng lại reader/cache/serializer công khai. Route/query dùng allowlist; giữ khóa SSR trên server, giới hạn trang/tìm kiếm và live, xử lý nội dung gỡ công bố/hồ sơ gộp. Không migration, không mở API backend nội bộ.
- Thêm test cổng đọc, rate limit/503 và cấu hình app; smoke preview có dữ liệu thật local, lỗi mạng/retry và live POINT giả lập trong trình duyệt. Expo Doctor 20/20, bundle Web/iOS/Android và build web đã kiểm local. [Bằng chứng và giới hạn](../plans/261211-1040-vttf-mobile-app/reports/implementation-and-validation.md).
- Nhánh `feat/mobile-public-mvp`, chưa merge/push; không thay đổi DB hoặc triển khai server. Chưa có APK/IPA ký hoặc nghiệm thu Android/iPhone/iPad thật. [Hướng dẫn](./mobile-app.md).

## 2026-12-10 — CI đạt 5/6 job; giữ focus đang nhập tỷ số

- [CI 48498637257](https://github.com/nhonhoatran/wtt/actions/runs/48498637257) trên `6ec619ac` đạt build-test, client-e2e, Docker, secret-scan và admin full-flow mobile. Full-flow desktop đạt, bước admin browser sau đó đạt 428/429; một ca sửa tỷ số nhận 11–5 thay vì 5–11 vì timer autofocus 80 ms lấy lại ô đầu giữa lúc chọn ô thứ hai và nhập.
- `GameScoreInputs` giữ focus của control đang hoạt động trong khối nhập điểm, vẫn focus ô đầu nếu chưa tương tác trong khối. Regression tại 390/1440 px đỏ 2/2 trên baseline; focused sau sửa 4/4, lint/typecheck/build admin đạt và review 9,5/10. Không đổi quyền mở lại hay quy tắc tỷ số. [QA](../plans/261204-1108-vttf-boss-feedback-priorities/reports/tester-261210-admin-autofocus.md), [review](../plans/261204-1108-vttf-boss-feedback-priorities/reports/code-reviewer-261210-admin-focus-ci.md).
- Bộ admin browser đầy đủ còn chạy tại snapshot 15:38:07 (113 test case đạt và 5 dòng suite, 0 lỗi quan sát, chưa có exit cuối); CI trên commit sửa mới còn chờ. Local Node 26/Windows không thay cổng Node 24/Linux của CI. Staging, thiết bị thật và production chưa được nghiệm thu.

## 2026-12-10 — Theme đã tích hợp; sửa hai lỗi CI và kiểm lại production

- Đã gộp theme `6a14e852` vào `main` qua merge `ed743f1f` và push, bao gồm bản sửa telemetry `1788dc64`, fixture đăng nhập `c51dc608` và dependency override. Các mục ngày 09/12 dưới đây giữ trạng thái tại snapshot trước tích hợp.
- [CI 48362898708](https://github.com/nhonhoatran/wtt/actions/runs/48362898708) thất bại ở `build-test` và `client-e2e`; Docker, secret scan, admin full-flow desktop/mobile đều đạt. Lỗi API nằm ở fixture buổi đấu khi CI chạy sát nửa đêm theo giờ sự kiện. Test nay cố định Date trước khi tạo fixture vào 11:00 ngày 01/05/2099 tại Việt Nam, giữ ca khác ngày và khôi phục đồng hồ trong `finally`; quy tắc dự kiến của sản phẩm không đổi.
- Bản tái hiện Linux khớp lỗi font CI: vị trí nội dung từ 388 về 372 px khi tải Be Vietnam Pro ở màn 390 px. Ngày và địa điểm đổi số hàng, còn chiều cao dòng tự động làm badge và phần thống kê đổi mỗi phần 1 px. Bản sửa NATIONAL dưới 768 px đặt ngày/địa điểm thành hai hàng và dùng `line-height: 1.5` cho đầu trang. Tái hiện Linux sau sửa giữ nguyên vị trí ở cả 390/412 px, nhãn dài không tràn hay bị cắt. [Chẩn đoán](../plans/261204-1108-vttf-boss-feedback-priorities/reports/debugger-261210-ci-fixes.md), [review](../plans/261204-1108-vttf-boss-feedback-priorities/reports/code-reviewer-261210-ci-fixes.md).
- Review cuối hai bản sửa đạt 9,5/10, không có phát hiện chặn. QA production-local trên source cuối hoàn tất: API liên quan 17/17 (forecast 7, tài khoản 1, kết thúc trận 9), unit theme/PWA 40/40, typecheck/lint API và client, build 8/8; browser theme/runtime 37 đạt, 1 skip Lighthouse trùng có chủ ý, 0 flaky; font 16/16 với độ dịch 0 px; diagnostic bổ sung 8/8; 72 axe audit không vi phạm và 4 audit live POINT cũng không vi phạm; bản in 9/9. Chín Lighthouse report có Performance 95–99, Accessibility/SEO 100, CLS lớn nhất 0,0005923. [QA cuối](../plans/261204-1108-vttf-boss-feedback-priorities/reports/tester-261210-ci-fixes.md).
- `run04` giữ `completed: false` vì runner diagnostic phụ trợ nạp cấu hình sai ngữ cảnh module. `run05-tail` sửa ngữ cảnh runner và hoàn tất diagnostic, axe, bản in trên cùng hash source, không đổi hay build lại sản phẩm. CI trên commit phát hành chứa hai bản sửa vẫn là cổng tích hợp còn mở. Staging/production, SMTP thật, backup off-site/RPO và thiết bị thật vẫn cần nghiệm thu.

## 2026-12-09 — Theme 05b “Quốc gia”: QA local đạt, chờ tích hợp

- Thêm `site.theme` (CLASSIC/NATIONAL, mặc định CLASSIC) qua setting ADMIN có audit; NATIONAL dùng màu đỏ/vàng, nền ấm, Be Vietnam Pro tự host và palette dùng chung cho viewport/manifest/offline. Không migration, env hay thư viện mới; admin giữ theme cũ.
- Sửa bố cục NATIONAL mobile: nhóm hạng/loại giải có chiều rộng giới hạn, trạng thái ở hàng riêng, đầu trang rút gọn xếp dọc để font swap không đổi số hàng. Review source 9,5/10; không đổi preload/font fallback, CLASSIC, desktop hoặc print.
- QA `run20-final` đạt: migration/seed, unit theme/PWA 40/40, typecheck, lint, build 8/8, API 12/12, Playwright 37 đạt + 1 skip Lighthouse mobile có chủ ý, axe 72 route/viewport không vi phạm, print 9/9. Chín Lighthouse report (4 CLASSIC, 4 NATIONAL, 1 long-title) đạt Performance 97–100, Accessibility/SEO 100; CLS lớn nhất 0,0012659687, long-title 0,000175907. Font-stability 16/16, không delta vị trí, không overflow. [QA](../plans/261204-1108-vttf-boss-feedback-priorities/reports/tester-261209-p05b-completion.md).
- Worker mới có thể chờ response điều hướng đang stream của worker cũ; kiểm cập nhật dùng đóng/mở trang trong cùng browser context, giữ cache/registration và kiểm phục hồi online. Không ép tải lại trang hoặc đổi chính sách cache để qua test. Theme chưa merge/push tại snapshot này; cần review chốt, tích hợp hai bản sửa CI và chạy CI trên HEAD cuối. Staging/production và cổng vận hành vẫn mở.

## 2026-12-09 — Wave 9 đã lên main; preflight và sửa cổng CI

- Phát hành: gộp `v9/int` `e8a2b435` vào `main` `9193c5aa` và push. Cây mã khớp candidate đã review 9,5/10. [Git](../plans/261204-1108-vttf-boss-feedback-priorities/reports/git-manager-261209-priority-release.md), [kiểm trước merge](../plans/261204-1108-vttf-boss-feedback-priorities/reports/tester-261209-priority-release.md).
- Gate wave 9: lint/typecheck/build, API 1.848 (+2 skip), worker 164, client 492 và full-flow desktop/mobile đạt. Giữ riêng lượt full browser có lỗi spec và các focused rerun sau sửa; ELO Playwright mới 10/10, 0 retry. Không gọi đây là một lượt full-suite mới hoàn toàn xanh.
- Preflight local: DB test mới áp 47/47 migration; dry-run drift kiểm hai nhóm có dữ liệu, phát hiện đúng drift cố tình tạo và không ghi DB. Backup/restore drill khớp migration cùng 16 bảng trong manifest; DB tạm đã dọn. Redis `noeviction`, Mailpit/RustFS health đạt. [Phạm vi và giới hạn](../plans/261204-1108-vttf-boss-feedback-priorities/reports/tester-261209-release-preflight.md).
- Sửa cổng audit: override riêng `exceljs>unzipper` lên 0.12.4 cho GHSA-2756-j7rr-9464, giữ ExcelJS 4.4.0. Audit mới 0 high/critical, còn 4 moderate và 1 low; không nới ngưỡng. [Tương thích import/export](../plans/261204-1108-vttf-boss-feedback-priorities/reports/tester-261209-dependency-compatibility.md): worker 35/35, API 70/70 và typecheck/build API+worker đạt.
- Sửa CI desktop: scope popup câu hỏi đăng ký bằng `aria-controls`; hàng action giữ điểm của trọng tài cho chữ xuống dòng trong nút, giữ cột điểm ở 360×640 với phông Linux rộng. Focused regression 10/10, không bỏ hoặc nới assertion. [Chẩn đoán và bằng chứng](../plans/261204-1108-vttf-boss-feedback-priorities/reports/debugger-261209-ci-desktop.md).
- Sửa ShellCheck: guard rõ ràng cho kiểm config không lộ secret và migration phải từ chối target sai; biến lặp không dùng đổi `_`. Full actionlint có ShellCheck đạt. Ba sửa audit/workflow/desktop đã push `eb40207f`; run mới bắt thêm hai lỗi dưới đây, không đổi trạng thái các run cũ bị đỏ.
- Telemetry Node: `1788dc64` bỏ ProcessSession và tắt HTTP sessions, giữ error integrations cùng unhandled rejection strict. Collector ép release để tái hiện hành vi CI có `GITHUB_SHA`; shared 440/440, collector 4/4 và typecheck/build ba app đạt. [Chẩn đoán](../plans/261204-1108-vttf-boss-feedback-priorities/reports/debugger-261209-sentry-release.md).
- Public fixture: `c51dc608` cô lập IP đăng nhập admin trong stack Playwright; giới hạn sản phẩm vẫn 5/60 giây. Regression chứng minh sáu fixture độc lập đạt và cùng IP vẫn bị 429 ở lần thứ sáu; affected Playwright 26/26, không skip/retry. [Bằng chứng](../plans/261204-1108-vttf-boss-feedback-priorities/reports/debugger-261209-ci-client-login-isolation.md). Hai commit này đang local, chờ push cùng lượt phát hành kế tiếp và CI trên HEAD cuối.
- Theme 05b: user chọn A “Quốc gia”; tại thời điểm wave 9 được ghi nhận, phần này đang triển khai riêng và chưa thuộc merge wave 9. Staging/production, SMTP thật, backup off-site/RPO và thiết bị thật chưa được nghiệm thu trong lượt này.

## 2026-12-09 — Phase 09c: trường môn thi đấu `Event.sport` và bộ từ ngữ theo môn

Plan: `plans/261204-1108-vttf-boss-feedback-priorities/phase-09c-sport-field-and-terminology.md`. Nhánh `v9/09c`. Một migration, chỉ thêm: `20261209130100_add_event_sport`.

- Thêm: `Event.sport` (enum `Sport`, hiện chỉ `TABLE_TENNIS`, mặc định `TABLE_TENNIS`); API admin nhận và trả `sport`, giá trị lạ bị từ chối; trang giải và trang trận công khai trả `sport`.
- Thêm: bộ từ ngữ theo môn ở `packages/shared` (`sportTerms`, `fillSportTerms`, `fillSportTermsDeep`). 16 nhãn "ván"/"bàn" trên các trang giải công khai (vi và en) đi qua token `{@…}`; với bóng bàn, chữ hiển thị giữ nguyên từng byte.
- Chưa làm: ô chọn môn ở admin, môn thứ hai, chặn đổi môn giữa giải (chỉ có một môn).
- Kiểm: test chuỗi so nguyên văn 16 khóa × 2 ngôn ngữ; API e2e; diễn tập lùi migration trên DB `_test`.

## 2026-12-09 — Phase 09b: cách xếp hạng ELO cho bảng đơn, mặc định PLACEMENT

Plan: `plans/261204-1108-vttf-boss-feedback-priorities/phase-09b-elo-ranking-method.md`. Nhánh `v9/09b`. Một migration, chỉ thêm: `20261209130000_add_ranking_method_elo`. Runbook: [Migration V9](./deployment-migration-runbooks.md#migration-v9-2026-12-09).

- Thêm: `RankingList.method` (`PLACEMENT` mặc định, đổi được sang `ELO`), `eloK` (mặc định 32, 1–100), `eloInitialRating` (mặc định 1500, 100–3000). Kỳ xếp hạng đóng băng phương pháp và tham số trên `RankingSnapshot`. Bảng ELO chỉ cho đơn: đôi trả 422 `ELO_SINGLES_ONLY`; bật bảng đơn vị trên bảng ELO trả 422.
- Thêm: engine ELO (`packages/ranking-engine/src/elo-rating.ts`, `elo-snapshot-builder.ts`) và worker dựng bản nháp từ trận đơn đã có kết quả. API công khai trả `method` và `elo`. Trang bảng có nhãn "Điểm ELO", ghi chú luật và panel chi tiết theo giải.
- Quyết định E1–E11 theo đề xuất: chỉ đơn; tính theo giải (cùng điểm trước giải, áp cuối giải); `NORMAL` và `RETIRED` có ít nhất một ván được tính; `WALKOVER`, `DISQUALIFIED`, `BYE` không tính; K 32, điểm khởi đầu 1500; so kỳ trước cùng phương pháp; chi tiết tối đa 20 giải gần nhất.
- Sửa (vòng review, 7.5 → 9.2): bảng admin hiểu ELO (nhãn, chi tiết); tóm tắt và danh sách dòng so kỳ trước cùng phương pháp; worker lọc phương pháp khi tính biến động; công khai trả số trận và số thắng theo giải; form tự chuyển về PLACEMENT khi chọn đôi.
- Chưa làm: ELO đôi, K tạm thời, lọc VĐV lâu không đấu, sàn điểm, biểu đồ theo thời gian.
- Ghi nhận: L1 (công khai lấy tham số của bảng khi snapshot thiếu) và L2 (hai lần lưu song song có thể để lại công tắc bảng đơn vị bật trên bảng ELO, trang công khai hiện lượt xem đơn vị trống; không ảnh hưởng số liệu) được chấp nhận. N1–N4 (chữ tiếng Anh, thứ hạng đơn vị kỳ trước chỉ lấy kỳ PLACEMENT, test lưu form) đã sửa ở `81bfee9a`.
- Chờ BTC: xác nhận K = 32, 1500 và quy tắc RETIRED/DISQUALIFIED trước khi công bố kỳ ELO đầu tiên.
- Kiểm (báo cáo của developer và vòng sửa): engine 89, shared 429, worker 164, admin unit 369, client vitest 486; API e2e ELO và hồi quy liên quan 56/56. Browser admin và Playwright client chưa chạy trong báo cáo, thuộc gate của lead.

## 2026-12-09 — Phase 09a: trang quản trị chọn được tiếng Anh

Plan: `plans/261204-1108-vttf-boss-feedback-priorities/phase-09a-admin-english-locale.md`. Nhánh `v9/09a`. Không có migration.

- Setting mới `admin.englishEnabled` (mặc định **tắt**, nhóm "Giao diện quản trị", đứng trước nhóm Thanh toán). `GET /auth/me` thêm `adminEnglishEnabled`.
- Khi bật: menu tài khoản ở header có mục "English" / "Tiếng Việt" (đứng đầu); lựa chọn nhớ theo trình duyệt (`kamito.admin.locale`), đổi ngay không tải lại trang, `html[lang]`, lịch và chữ của antd đổi theo. Trang đăng nhập theo lựa chọn đã nhớ. Tắt setting thì lần `/auth/me` kế tiếp mọi người về tiếng Việt và xóa lựa chọn đã nhớ.
- Đã dịch: menu, header, breadcrumb, thông báo mất kết nối, đăng nhập, đổi mật khẩu, nhập lại mật khẩu, nút và thông báo chung của Refine, khung trang Cài đặt, Tổng quan, danh sách Giải đấu ("Giải đấu" = Tournaments, "Nội dung" = Events). Chưa dịch: các màn khác, nhãn và mô tả từng setting, thông báo lỗi của API (vẫn tiếng Việt).
- Tắt (mặc định): giao diện và chữ y như trước; mọi chuỗi tiếng Việt giữ nguyên.
- Hoàn tác: tắt `admin.englishEnabled` ở `/settings`, không cần deploy. Người vừa lưu thấy hiệu lực ngay; người khác ở lần tải trang kế tiếp.

## 2026-12-08 — Phase 08 (làn E): khóa điểm sau kết thúc mặc định bật, trang trọng tài vừa màn 360×640

Plan: `plans/261204-1108-vttf-boss-feedback-priorities/phase-08-owner-decisions-umpire-lock-on-club-rules-reveal-stage.md`. Nhánh `v8/08e`. Không có migration.

- Đổi: `liveScoring.refuseTapsAfterFinish` mặc định **bật** (quyết định BTC). Sau "Kết thúc trận", điện thoại trọng tài không ghi thêm điểm cho tới khi bấm "Hủy kết thúc"; tắt công tắc thì vẫn ghi điểm như trước. Cập nhật [hướng dẫn trọng tài](./huong-dan-trong-tai-bam-diem.md) và [match-results](./match-results.md).
- Fix: trang bấm điểm của trọng tài không còn bị tràn 38px theo chiều dọc trên màn 360×640 ở mọi trạng thái (bình thường, giữ điểm khi mất mạng, trận đã báo kết thúc, banner đủ ván thắng). Máy cao hơn 700px giữ nguyên giao diện. Có test trình duyệt kiểm tra.

## 2026-12-08 — Phase 08 (F): tùy chọn luật bảng xếp hạng đơn vị

Nhánh `v8/08f`. Migration `20261208140000_add_ranking_unit_rule_options` (chỉ thêm, đã diễn tập lùi trên DB `_test`).

- Feat: từng bảng có `unitPairCounting` (`PER_PLAYER` mặc định | `ONCE_PER_UNIT`: đôi cùng đơn vị chỉ tính một lần, lấy điểm cao hơn, bằng nhau thì xếp trước theo tên; VĐV còn lại hiện "Không tính"), `unitKindFallback` (mặc định tắt: lọc loại đơn vị thì lấy đơn vị đúng loại theo lịch sử tại ngày đạt điểm), `unitIncludeHidden` (mặc định bật; tắt thì đơn vị ẩn không vào bản nháp mới). Mặc định giống hệt hành vi cũ.
- Form bảng xếp hạng: ba tùy chọn chỉ hiện khi bật bảng đơn vị (tùy chọn dự phòng chỉ hiện khi đã chọn loại đơn vị); chọn "Top N" tự điền gợi ý N = 5.
- Luật đóng băng trên kỳ cùng `unitAggregation`; trang công khai và trang xem kỳ trong admin đọc từ kỳ và nêu thêm tùy chọn khác mặc định.
- Test: engine từng tùy chọn, e2e API (dựng, đóng băng, kiểm tra đầu vào, luật công khai), trình duyệt admin.

## 2026-12-08 — Phase 08 (G): màn hình bốc thăm trực quan giao diện tối và logo

Plan: `plans/261204-1108-vttf-boss-feedback-priorities/phase-08-owner-decisions-umpire-lock-on-club-rules-reveal-stage.md` (mục 5). Nhánh `v8/08g`. Không có migration.

### Thêm
- Setting `draw.revealScreen.theme` (`light` mặc định | `dark`) và `draw.revealScreen.showLogo` (mặc định bật). `GET /admin/draws/:id/groups|bracket` thêm `revealOptions` (`theme`, `showLogo`, `logo`, `logoStyle`); `revealScreen` giữ nguyên.
- Trang reveal: giao diện tối (chữ đạt WCAG AA ≥ 4.5:1), nút Sáng/Tối và phím `T` đổi riêng màn hình đang mở, ghi vào `?theme=`; logo site ở đầu trang (ảnh đã tải, dự phòng logo chữ hoặc tên site). Hướng dẫn: [huong-dan-boc-tham-truc-quan](./huong-dan-boc-tham-truc-quan.md#5-giao-diện-sáng-hoặc-tối-và-logo).
- Mặc định giữ nguyên giao diện sáng như trước.

## 2026-12-08 — V5a: màn hình bốc thăm trực quan

Plan: `plans/261204-1108-vttf-boss-feedback-priorities/phase-05a-visual-lottery-draw-reveal.md`. Nhánh `v5/05a`, gộp `v5/int` `db40fe6` (review sẵn sàng). Chưa gộp `main`, gate chờ. Không có migration.

### Thêm
- Công tắc `draw.revealScreen.enabled` (mặc định tắt) và trường `revealScreen` trên `GET /admin/draws/:id/groups|bracket`.
- Trang toàn màn hình `/events/:eventId/draws/:drawId/reveal` công bố kết quả đã bốc theo từng nhóm bốc, từng VĐV; nút "Bốc thăm trực quan" ở tab Bốc thăm. Chi tiết: [draws-and-groups](./draws-and-groups.md#màn-hình-bốc-thăm-trực-quan-v5a), hướng dẫn: [huong-dan-boc-tham-truc-quan](./huong-dan-boc-tham-truc-quan.md).
- Tắt công tắc thì hành vi như trước.

## 2026-12-08 — Phase 07: đuôi việc (khóa điểm sau kết thúc trận, dọn hồ sơ chờ, sửa test)

Nhánh `v7/07-tail` (`967a75c`, sửa vòng 2 `f834d64`), gộp `v5/int`. Review 8.5. Chưa gộp `main`, gate chờ. Không có migration.

- Feat: tùy chọn `liveScoring.refuseTapsAfterFinish` (mặc định tắt, hành vi cũ giữ nguyên). Bật thì ghi điểm sau "Kết thúc trận" bị từ chối 409 `MATCH_FINISHED`; điện thoại hiện lý do. `AdminLiveState` thêm `finishedAt` nên nút kết thúc luôn đúng khi BĐH kết thúc hoặc hủy (không còn nhãn cũ).
- Fix: `applyProgressGames` trả dấu `finishedAt` mới để phản hồi của lô điểm quyết định không mang dấu cũ.
- Fix (điện thoại trọng tài): tab không có Web Locks gửi nhịp ngay khi thức dậy; chỉ cắt ván SET bị từ chối khi nó thuộc lô lỗi và đúng ván máy chủ nêu; 404 của proxy không còn làm dừng trang (chỉ `MATCH_NOT_FOUND`).
- Feat: job `pending-registration-retention` (6 giờ/lần), `dataRetention.pendingPurge.mode` mặc định `off` (`dry-run`, `apply`) và `dataRetention.pendingPurge.days` (mặc định 365, tạm). Chỉ đăng ký miễn phí và hồ sơ VĐV mới; không gửi email. Xem [deployment-env-reference.md](./deployment-env-reference.md).
- Test: `session-lifecycle` không còn phụ thuộc số admin khác trong DB test dùng chung.

## 2026-12-08 — V5 (05c): site công khai cài được như ứng dụng (PWA), mặc định tắt

Nhánh `v5/05c`, gộp `v5/int` `8490cc3` (review 8.5). Chưa gộp `main`, gate chờ. Không có migration.

### Thêm
- Setting `site.pwa.enabled` (tắt) và `site.pwa.shortName`; `GET /site` trả `pwa`. Khi bật: manifest, `theme-color`, worker `/sw.js` (chỉ lưu tài nguyên tĩnh có hash, biểu tượng và trang ngoại tuyến), nút "Cài ứng dụng" ở chân trang. Chi tiết: [public-site-cache-seo-security.md](./public-site-cache-seo-security.md#site-cài-được-như-ứng-dụng-v5-05c).
- Biến thể biểu tượng `maskable` và ba PNG ở `apps/client/public/pwa/`; CSP thêm `worker-src` và `manifest-src`.

## 2026-12-08 — V5 (06a): bảng xếp hạng CLB/đơn vị, mặc định tắt

Plan: `plans/261204-1108-vttf-boss-feedback-priorities/phase-06a-club-unit-ranking-table.md`. Nhánh `v6/06a`, gộp `v5/int` `ac3c407` (sửa vòng 2 `2da7694`). Review 8.5. **Chưa gộp `main`, gate chờ.** Hai migration, chỉ thêm, có rollback trong comment: `20261208130100_add_ranking_unit_table`, `20261208130101_add_ranking_snapshot_unit_rule`. Rollback đã tập dượt trên DB `_test`.

### Thêm
- Công tắc `unitTableEnabled` trên từng bảng xếp hạng (mặc định tắt), `unitAggregation` (`ALL` | `TOP_N`), `unitTopN` (1–50), `unitTableKind`. Các trường nằm trong form cấu hình bảng; bản chụp có tab đơn vị.
- Bảng đơn vị được dựng cùng bản nháp và công bố cùng kỳ với bảng VĐV. Luật cộng điểm đóng băng trên kỳ, nên đổi cấu hình sau khi công bố không đổi trang đã đăng.
- Trang công khai `/rankings/[listCode]/units` và `GET /rankings/:listCode/units`. Mỗi đơn vị liệt kê tối đa 30 người đóng góp, phần còn lại được đếm.
- Chi tiết: [public-site](./public-site.md#bảng-xếp-hạng-đơn-vị-v5-06a), [architecture-competition-and-public](./architecture-competition-and-public.md#bảng-xếp-hạng-đơn-vị-v5-06a), [runbook V5](./deployment-migration-runbooks.md#migration-v5-2026-12-08).

### Vận hành
- Trước khi bật: chạy backfill đơn vị (02a), bấm "Điền đơn vị" cho từng nội dung.

### Còn mở
- L2: lọc loại đơn vị không lùi về lịch sử đúng loại. L6: đơn vị đang ẩn vẫn vào bản nháp. Đôi cùng đơn vị đang tính cả hai VĐV (chờ owner xác nhận).
- Client Playwright (`rankings-unit-table.spec.ts`) chưa chạy trong lane.

## 2026-12-07 — V4: link trực tiếp của trận (04a), giờ dự kiến và buổi nhanh (04b), chấm điểm từng quả và màn hình trọng tài (04c-1, 04c-2)

Plan: `plans/261204-1108-vttf-boss-feedback-priorities/` (phase 04a, 04b, 04c-1, 04c-2). Nhánh tích hợp `v34/int` (HEAD `ce97d7e`, nằm trên `main` `f8b13d7`) gộp `v4/04a` (`db73348`), rồi `v4/04b`, `v4/04c-1`, `v4/04c-2` (`ce97d7e`). **Chưa gộp vào `main`. Cổng hồi quy V4 và browser spec chưa chạy.**

### Thêm
- **Link trực tiếp của trận** (04a): `PUT /admin/matches/:id/stream`, quyền `matches.amend` (trọng tài không có). YouTube và Facebook nhúng khi người xem bấm; TikTok mở tab mới. Không có link thì không hiện gì. Chi tiết: [match-results](./match-results.md#link-trực-tiếp-của-trận-v4-04a).
- **Buổi nhanh Sáng, Chiều, Tối** (04b): nút trong form buổi và "Tạo nhanh 3 buổi". Giờ điền sẵn 07:30, 13:30, 18:00 (`schedule.sessionPreset.*`).
- **Thời lượng riêng từng trận** (04b): `PUT /admin/matches/:id/duration`, 1 đến 600 phút, chỉ trận `SCHEDULED`. Giờ các trận sau trên bàn được tính lại.
- **Bàn trễ** (04b): `PUT /admin/events/:eventId/sessions/:sessionId/tables/:tableId/delay`, 0 đến 240 phút. Chỉ dùng cho dự kiến, không đổi giờ công bố.
- **Kết thúc trận** (04b): `POST` và `DELETE /admin/matches/:id/finish`. Giải phóng bàn trong dự kiến, không tăng `version`.
- **Giờ dự kiến** (04b): trường `forecast`, bật bằng `schedule.liveForecast` (tắt mặc định). Chỉ hiện khi lệch ít nhất 5 phút. `scheduledAt` không đổi.
- **Chấm điểm từng quả** (04c-1): `Event.liveScoringMode` (`GAME` mặc định, `POINT`), `POST /admin/matches/:id/points`, `GET /admin/matches/:id/live`, nhật ký `MatchPoint`, và `GET /public/events/:slug/matches/:matchNo/live`. Chi tiết: [match-results](./match-results.md#chấm-điểm-từng-quả-v4-04c-1-và-04c-2).
- **Màn hình trọng tài trên điện thoại** (04c-2): `/umpire/matches/:id` với hàng đợi offline, hoàn tác, sửa ván và đổi bên. BĐH thấy "Trọng tài đang bấm điểm" trong drawer. Trang trận công khai có khối tỷ số ván đang đấu, cập nhật mỗi 3 giây.
- **Nhãn audit mới:** `match.stream.set`, `match.finish`, `match.unfinish`, `match.duration.set`, `session.table.delay.set`. `match.point.set` (sửa tỷ số ván khi bấm điểm) có nhãn riêng.

### Sửa (vòng review)
- Đổi chế độ chấm điểm khi đang có trận LIVE làm lệch nhật ký và các ván đã lưu. Nay bị chặn (409 `LIVE_SCORING_MODE_LOCKED`).
- BĐH sửa ván trước đó làm mất điểm đang đấu trên điện thoại. Nay giữ điểm đang đấu trong nhật ký khi BĐH không sửa ván đó.
- Ván không thể đạt bằng từng điểm (ví dụ 11–11 khi cách biệt 1 điểm) không còn được ghi làm mốc. Bị chặn với 422 `SCORE_INVALID`.
- Deadlock khi đổi giải: đọc chế độ bằng `FOR SHARE` xung đột với PATCH giải. Đổi sang `FOR KEY SHARE` và đưa kiểm tra đổi chế độ xuống cuối PATCH.
- Sửa buổi (đổi tên, đổi bàn) làm mất bàn trễ của các bàn còn lại. Nay giữ bàn trễ, và khóa dòng buổi khi đặt bàn trễ.
- Dự kiến không còn đẩy trận về quá khứ. Buổi đã kết thúc giữ đúng giờ công bố.
- Link quá 2048 ký tự sau chuẩn hóa gây lỗi 500. Nay trả 422.
- Hoàn tác một điểm đã gửi nhưng chưa có phản hồi: gửi `UNDO` thay vì chỉ xóa trên máy.
- Điểm bấm trong lần gửi đầu sau khi tải lại trang bị mất. Nay xóa hàng đợi theo `clientKey` (`f819d63`).
- Giới hạn poll của route tỷ số trực tiếp đổi từ 1200 lên 6000 lượt mỗi phút mỗi IP. Lỗi 403 hoặc 404 dừng hàng đợi thay vì gửi tiếp.
- Hai tab cùng mở một trận: chỉ một tab nhận điểm.

### Migration
- `20261207130200_add_match_stream_link`, `20261207130300_add_live_point_scoring`, `20261207130400_add_schedule_forecast_columns`. Chỉ thêm, không đổi dữ liệu cũ. Rollback nằm trong comment cuối mỗi file. Tổng sau V4: 42. Hướng dẫn: [runbook V4](./deployment-migration-runbooks.md#migration-v4-2026-12-07).
- `docker-compose.yml` truyền `PLAYER_IDENTITY_ENC_KEYS` và `PLAYER_IDENTITY_HMAC_KEY` cho `api` và `worker` (`48365d9`). Biến để trống thì tính năng CCCD tắt. `VIDEO_EMBED_HOSTS` có trong compose của `api` và `client`.

### Ghi nhận, chưa làm
- Cổng hồi quy V4 chưa chạy trên `v34/int`. Browser spec của admin (`umpire-point-scoring`, bảng và lịch) và client (`match-live-point-score`) chưa chạy. Cần `ui-consistency:verifying` ở 360×640, 390×844 và 1440 px.
- Vòng review lại 04c-2 báo N1 (mức cao) trước khi có `f819d63`. Lỗi đã sửa và có test node, nhưng chưa có vòng review lại riêng.
- Còn mở, mức thấp: 04c-2 N3 (cắt hàng đợi theo SET đầu tiên của lô); 04a L2 (PUT thay thế, bỏ nhãn khi không gửi lại); 04c-2 N2 (heartbeat tab ở trình duyệt không có Web Locks, chấp nhận).
- Chưa có: dự kiến theo VĐV (một VĐV ở hai bàn), SMS hoặc Zalo "sắp tới lượt", tỷ số trực tiếp trên bảng TV, điểm trực tiếp cho trận đồng đội, link theo bàn, công cụ xoay khóa CCCD.
- Trần poll của route tỷ số trực tiếp nằm trong bộ nhớ từng instance. N replica thì trần thành N lần.
- Chưa có hướng dẫn tiếng Việt cho trọng tài và BTC về chấm điểm và lịch. Cần viết trước khi phát cho trọng tài.
- Chi tiết vòng review và quyết định: [journal V4](./journals/261207-1923-v4-live-scoring-forecast-and-stream-wave.md).

## 2026-12-07 — V3: CCCD mã hóa và import hồ sơ VĐV (03a), hội viên năm và QR phí (03b), điều kiện hội viên khi đăng ký (03c)

Plan: `plans/261204-1108-vttf-boss-feedback-priorities/` (phase 03a, 03b, 03c). Nhánh `v3/03c` (HEAD `83d1013`, đã gộp `v3/03a` `bb40795` và `v3/03b` `37e7c74`) được gộp vào nhánh tích hợp `v34/int` (`7c12fec`), nằm trên `main` `f8b13d7`. Có 40e (`w8/p40e` `4a903ba`) trên cùng nhánh. **Chưa gộp vào `main`. Cổng hồi quy trên `v34/int` chưa chạy.** Hai migration: 38 và 39.

### Thêm
- **CCCD mã hóa** (03a): bảng `PlayerIdentity`, AES-256-GCM với AAD là mã VĐV, HMAC để kiểm trùng. Trên màn hình chỉ hiện `••••••••1234`. Xem đầy đủ cần `players.viewIdentity`, step-up, và ghi audit không kèm số. Hai khóa `PLAYER_IDENTITY_ENC_KEYS`, `PLAYER_IDENTITY_HMAC_KEY`: tùy chọn, thiếu cả hai thì tính năng tắt. Chi tiết: [CCCD](./architecture-players-and-imports.md#cccd-của-vđv-v3-03a).
- **Import hồ sơ VĐV** (03a): lượt `kind = PLAYERS` không cần giải, mẫu `?kind=PLAYERS`. Khớp theo CCCD trước, rồi mã VĐV, rồi họ tên. Chi tiết: [import hồ sơ VĐV](./architecture-players-and-imports.md#nhập-hồ-sơ-vđv-kind-players-v3-03a).
- **Hội viên năm** (03b): bảng `Membership` theo (VĐV, năm), trang `/memberships` có lọc, tìm theo mã, hàng loạt tối đa 200 VĐV, hủy mã chưa nhận tiền, chọn ngày đóng. Chi tiết: [membership-fees](./membership-fees.md).
- **Mục "Hội viên" trong tài khoản** (03b): mã `{tiền tố}HV{6 ký tự}` và QR dựng trên máy chủ, chỉ cho VĐV đã liên kết.
- **Cài đặt mới:** `payment.memoPrefix` (mặc định `KMT`), `membership.feeVnd` (mặc định 0), `membership.requiredForEntry` (mặc định tắt).
- **Điều kiện hội viên khi đăng ký** (03c): mã `MEMBERSHIP_REQUIRED`, không ghi đè được. Áp cho nhập tay, đội (kể cả xác nhận lại đội đã rút), import, đăng ký trực tuyến và duyệt.
- **Gộp VĐV** chuyển CCCD và dòng hội viên. Xung đột trả 409 `MERGE_CONFLICT`, với `issues[0].code` là `IDENTITY_CONFLICT` hoặc `MEMBERSHIP_CONFLICT`.
- **Audit mới:** `player.identity.set`, `player.identity.reveal`, `membership.paid`, `membership.waive`, `membership.undo`, `membership.codeCancel`, `membership.code.create`.

### Sửa
- Dòng import PLAYERS không giữ số CCCD đầy đủ. `cccdHash` và `cccdLast4` bị xóa khi lượt xong hoặc hỏng, và khi file bị dọn.
- Gộp VĐV không còn bỏ im lặng dòng hội viên có mã chưa đóng. Gộp bị chặn và chỉ mở lại sau khi hủy mã.
- Đánh dấu "Đã nhận tiền" và "Miễn" không ghi đè dòng đã đóng. Hàng loạt báo `skipped`. Đổi trạng thái giữa đã đóng và miễn phải hoàn tác trước.
- Tìm mã chuyển khoản hội viên bỏ qua lọc năm, và trả về năm của dòng tìm được.

### Migration
- `20261207130000_add_player_identity_and_player_imports`: `ImportKind`, `ImportJob.kind`, `ImportJob.eventId` cho phép NULL, `PlayerIdentity`.
- `20261207130100_add_memberships`: `MembershipStatus`, `Membership`, 5 CHECK.
- Cả hai chỉ thêm. Rollback nằm trong comment cuối file, và đã tập dượt trên DB `_test`. Hướng dẫn: [runbook V3](./deployment-migration-runbooks.md#migration-v3-2026-12-07).

### Ghi nhận, chưa làm
- Cổng hồi quy, gồm API e2e và trình duyệt admin và client, chưa chạy trên `v34/int`. Cần chạy trước khi gộp vào `main`.
- `docker-compose.yml` và `.env.example` chưa có hai biến khóa CCCD. Phải thêm trước khi bật CCCD trên prod.
- Chưa có: công cụ xoay khóa, tìm hồ sơ theo CCCD, báo cáo "VĐV trong giải chưa có hội viên", xuất Excel hội viên, phí trẻ em, đối soát sao kê tự động.
- Lượt nhập bị dừng giữa chừng và nhập lại không làm mới cache công khai của các lô trước đó. Hồ sơ import không công khai, nên tác động thấp.
- Chi tiết vòng review và các quyết định của lead: [journal V3](./journals/261207-1841-v3-identity-membership-gate-and-40e-wave.md).

## 2026-12-07 — Phase 40e: chặn ký tự ẩn, phủ tải bảng và hồ sơ VĐV, khởi động standalone, rà tài liệu

Plan: `plans/261130-0948-match-day-hardening-and-feature-program/` (phase 40e). Nhánh `w8/p40e` từ `main` `f8b13d7` (HEAD `4a903ba`), đã gộp vào nhánh tích hợp `v34/int` cùng V3. Không có migration, không có env hay switch mới.

### Thêm
- **Chặn ký tự ẩn** (40e): `pnpm check:invisible` và bước CI sau `pnpm install`. Có test cho từng nhóm ký tự, allowlist, bỏ qua `plans/` và file nhị phân.
- **k6 phủ trang bảng và hồ sơ VĐV** (40e): seed ghi `playerSlugs` (dạng `p-<uuid>`) vào `world.json`; kịch bản có thêm `site_board` và `site_player_profile`, bật bằng `READER_PAGES=all`; mặc định giữ năm trang cũ. Trang tài khoản chưa phủ (không có đăng nhập công khai trong harness).

### Sửa
- Bộ ký tự của guard gồm cả U+2028/2029, U+061C, thẻ E0000–E007F và bộ chọn biến thể E0100–E01EF. Bỏ dấu BOM đầu `apps/admin/src/resources/content/content-labels.ts`; không đổi nội dung hiển thị.
- Tài liệu: bỏ số migration cố định ở mục triển khai staging, thay bằng trỏ tới danh sách; 5 link tới báo cáo C11 (chưa từng được commit) đã đổi thành chữ, trỏ tới nhật ký 261125; tên tab hub giải khớp `event-hub-page.tsx` ("Lịch thi đấu"); đánh dấu 40a, 40b, 40d đã merge; ghi nhận `suppressed` mang số đếm từ đợt trước, dòng log teardown bull-board, và chưa đo bundle từng trang.

### Ghi nhận, chưa làm
- Chưa chạy k6 (máy không có Docker và k6), nên chưa có số đo mới và chưa so với baseline p16. Chưa dựng image Docker của client; khởi động `server.js` standalone chỉ kiểm bằng tay.
- Tự làm mới của trang bảng và các trang tài khoản chưa nằm trong kịch bản tải (ranh giới đã ghi).
- `prismaListQuery` vẫn đọc trang và tổng ở READ COMMITTED; chuyển sang REPEATABLE READ cần sửa `apps/api/src`, ngoài phạm vi 40e.
- Đường báo lỗi trình duyệt chưa chạy với DSN thật; kiểm DB AppSetting cuối cổng (không có `psql`) chưa làm; ma trận riêng tư 40c chưa có ảnh L3 và HTTP cho claim/roster.

## 2026-12-06 — V2 nhóm C: ghim hạt giống, nút số hạt giống, tách đơn vị nhánh chính và chia đều BYE (02c)

Plan: `plans/261204-1108-vttf-boss-feedback-priorities/` (phase 02c). Nhánh `v2/02c` (worktree `F:/wtt-wt/v2-02c`), HEAD `97c48c8`, nằm trên `main` `3ea1134`. Trạng thái: **đã merge vào `main` `6c35f6b` ngày 2026-12-07** (test sau merge xanh, chỉ đỏ cặp login-limit đã biết). Đã code, đã review, đã kiểm UI. Kết quả cổng hồi quy 2026-12-07: **xanh**. Một migration, chỉ thêm; tổng 37 migration.

### Thêm
- **Ghim hạt giống** (02c): `pins` trong body xem trước và bốc thăm, đặt hạt giống vào ô (MAIN) hoặc bảng (GROUP, cách xếp `SNAKE`). Lưu `Draw.pins`. Lỗi `INVALID_PIN`, `PINS_NOT_SUPPORTED`, `PINS_REQUIRE_SNAKE`. Chi tiết: [draws-and-groups](./draws-and-groups.md#ghim-hạt-giống-và-tách-đơn-vị-nhánh-chính-v2-02c).
- **Nút số hạt giống 2/4/8/16** (02c, admin): lối tắt cho ô "Số hạt giống" của nhánh chính. Không có trường lưu mới.
- **Tách đơn vị cho nhánh chính** (02c): `Draw.separateByUnit` áp dụng cho MAIN. Hạt giống được xếp trước, VĐV còn lại tránh đặt cùng đơn vị ở vòng đầu khi có thể. Nhánh lấy từ bảng đổi chỗ hai suất cùng hạng, cùng nửa nhánh, khác bảng khi điền lần đầu (`unitExchanges` trong audit). Cảnh báo `UNIT_SEPARATION_FIRST_ROUND`.
- **Chia đều BYE theo nửa nhánh** (02c): `Draw.balanceByesByHalf` (mặc định tắt), chỉ MAIN không lấy từ bảng. Hai nửa nhánh chênh nhau tối đa 1 BYE.
- **Bỏ ghim không còn hợp lệ** (02c, admin): bỏ khi đổi thông số, khi xem trước bị từ chối, và khi mở lại từ bản nháp. Thông báo "Đã bỏ ghim của {tên} vì không còn hợp lệ với thông số mới.".

### Đổi
- **Cảnh báo bốc thăm** (02c): thêm `PIN_OFF_PATTERN` (MAIN), `PIN_OUTSIDE_TIER` (GROUP) và `UNIT_SEPARATION_FIRST_ROUND` (MAIN). GROUP giữ `UNIT_SEPARATION_RELAXED` và `UNIT_SEPARATION_INCOMPLETE`.
- **Audit `draw.generate`** (02c): ghi thêm `warnings` khi có (cả nhánh GROUP của 02b, bổ sung cho 02b), `unitCost` và `unitFirstRoundPairs` cho MAIN.
- **Thông báo BYE** (02c): khi bật chia đều BYE và có pin mà không đặt được BYE, API trả 422 `CANNOT_PLACE` với thông báo tiếng Việt.

### Breaking và lưu ý triển khai
- Migration 37 `20261206110000_add_draw_pins_and_bye_balance`: hai `ADD COLUMN` (`Draw.pins` JSONB NULL, `Draw.balanceByesByHalf` BOOLEAN NOT NULL DEFAULT false) và CHECK `Draw_pins_array_check`. Rollback ghi trong file migration. Chi tiết: [architecture-data-and-media](./architecture-data-and-media.md#migration-v2-nhóm-c-2026-12-06).
- Phản hồi và audit có thêm `pins` (`null` khi không ghim) và `balanceByesByHalf` (`false` khi tắt) trong `params`. Các khóa mới là bổ sung, không đổi khóa cũ.
- Với công tắc tắt và không có pin, bốc thăm cho cùng kết quả như trước (golden test).

### Giới hạn đã biết
- Pin chỉ nhận VĐV có hạt giống.
- QUALIFYING bỏ qua tách đơn vị và chia đều BYE (v1).
- Mở lại làm trống mọi ô `GROUP_PLACE` rồi điền lại sẽ chạy đổi chỗ đơn vị lần nữa (chấp nhận).

### Kiểm chứng
- Review code: 9/10 (bản review lại trên `6226bc4`); follow-up 8.5/10 (F-M1 thông báo không tự xóa, F-M2 lượt thử lại làm mất sửa đổi đang chờ). Vòng sửa 3 (`97c48c8`) sửa cả hai và thêm test ledger, review lại 9/10.
- Kiểm UI: 14 hạng mục khớp checklist sau hai lần kiểm lại. Trình duyệt không chạy lại trong phiên viết tài liệu.
- Số liệu của developer: engine 476 test, admin unit 294, browser `draw-pins-and-presets` 11/11, API e2e `draw-pins-and-knockout-units` 7 (chưa chạy lại trong phiên viết tài liệu).
- Cổng hồi quy (2026-12-07, `97c48c8`): **xanh**. Lint, typecheck, build xanh; engine 476 đạt; API 1622 đạt, 2 đỏ là cặp login-limit đã biết trên DB gate (14/14 trên DB sạch); admin browser 341/341; client Playwright 264/0/30 bỏ qua; migration 37 khớp.


Plan: `plans/261204-1108-vttf-boss-feedback-priorities/` (phase 02b, 02e); phase 40c thuộc `plans/261130-0948-match-day-hardening-and-feature-program/`. Nhánh tích hợp `v2/b-int` (worktree `F:/wtt-wt/v2-b-int`), nằm trên `main` `23d631c`. Trạng thái: đã merge vào `main` (`9be245e`). Hai migration, chỉ thêm; tổng 36 migration.

### Thêm
- **Tách đơn vị khi bốc thăm vòng bảng** (02b): `Draw.separateByUnit` (mặc định tắt). VĐV cùng đơn vị được rải qua các bảng; số va chạm tối thiểu là tổng `max(0, số VĐV của đơn vị − số bảng)`. Xem trước trả thêm `unitOutlook`. Chi tiết: [draws-and-groups](./draws-and-groups.md#tách-đơn-vị-và-hạt-giống-rắn-v2-02b).
- **Hạt giống rắn** (02b): `Draw.groupSeedingMode` = `SNAKE` (mặc định `POT_ORDER`). Hạt giống đi theo hàng rắn; mỗi bậc (1, 2, 3–4, 5–8…) bốc ngẫu nhiên trong các bảng của bậc đó, bậc bị cắt ở cuối hàng để mỗi bảng có một hạt giống mỗi hàng.
- **Cảnh báo sau khi bốc** (02b): `UNIT_SEPARATION_RELAXED` (va chạm không tránh được) và `UNIT_SEPARATION_INCOMPLETE` (còn tránh được, nhưng hạt giống hoặc vị trí cố định chặn). Audit bốc thăm ghi thêm `unitCollisions` và `unitCollisionFloor`.
- **Bên A-B-C bốc thăm** (02e): `SubEvent.teamSideByLot` (mặc định tắt). `PUT /admin/matches/:id/tie-sides` ghi bên đã bốc (`Match.teamAbcSide`), audit `match.tieSides.set`. Khóa khi đã có đội hình.
- **Sức chứa đội** (02e): `SubEvent.teamRosterMax`, để trống nghĩa là theo thể thức, nhập từ 2 đến 8. Đội không vượt được mức này.
- **Hồ sơ công khai dùng một predicate** (40c, nội bộ): `apps/api/src/modules/public-scope/public-player-privacy.ts`. Kết quả và thành tích tra `entryId` trước, rồi đếm và lấy trang trong một transaction REPEATABLE READ. Đầu ra không đổi.

### Đổi
- **Thẻ trùng trong bảng** (02b): "Trùng đơn vị" khi mọi VĐV trùng đều có đơn vị, "Trùng đơn vị / CLB" khi lẫn lộn, còn lại "Trùng CLB". Trùng được tính theo đơn vị khi có, không thì theo CLB.
- **Mở lại trận đồng đội** (02e): khi không còn đội hình nào của trận, bên A-B-C bị xóa và phải bốc lại.

### Breaking và lưu ý triển khai
- Migration, theo thứ tự: `20261206100000_add_draw_group_seeding`, rồi `20261206100100_add_team_side_lot_and_roster_max`. Chạy `migrate deploy` trước api và worker. Chi tiết: [architecture-data-and-media](./architecture-data-and-media.md#migration-v2-nhóm-b-2026-12-06).
- Bốn công tắc mới đều tắt mặc định. Khi tắt, bốc thăm cho cùng kết quả như trước, trận đồng đội chạy như trước.
- **Giới hạn đã biết** (02b): với `POT_ORDER` và tách đơn vị, pot 1 giữ cố định trên bảng A..G, nên có thể còn va chạm tránh được. Lúc đó cảnh báo là `UNIT_SEPARATION_INCOMPLETE`.
- **Giới hạn đã biết** (02e): trang công khai và phiếu in ghi chữ A-B-C theo thứ tự đăng ký cho đến khi có kết quả bốc thăm.

### Kiểm chứng
- Cổng hồi quy trên `v2/b-int` (`90aa025` cộng các sửa test): lint 9/9, typecheck 14/14, build 9/9; engine 428 đạt; migration 36 đã áp trên ba DB. Client Playwright production 264 đạt, 0 đỏ, 30 bỏ qua, cùng số với `main`.
- API: một test ngày theo giờ thật đã ghim đồng hồ; cặp test giới hạn đăng nhập đỏ trên DB cổng (xanh trên DB sạch). Browser admin `tie-side-lot` đỏ 4/5 do lỗi test, sau sửa xanh 5/5.
- Review 02b: hai mục High (cảnh báo chưa hiện; POT_ORDER với tách đơn vị bỏ sót kết quả đạt tối thiểu) và mục Medium về hai hạt giống cùng hàng đã sửa, có probe và test.
- Chạy lại đầy đủ browser admin sau khi sửa: 329/329. Chủ dự án quyết định giữ pot 1 cố định với `POT_ORDER` và tách đơn vị (2026-12-06). Còn mở: `UNIT_SEPARATION_INCOMPLETE` chưa có test e2e riêng.

## 2026-12-05 — Phase 40 (40a, 40b, 40d) hạ tầng API, danh sách đọc một snapshot, loader và sitemap phía client

Plan: `plans/261130-0948-match-day-hardening-and-feature-program/` (phase 40a, 40b, 40d). Nhánh tích hợp `w8/p40-int` (HEAD `0e39f45`, gồm `w8/p40a`, `w8/p40b`, `w8/p40d`). Trạng thái: **đã merge vào `main`** (`27edbef`). Không có migration, không đổi env, không có switch mới. Phase 40c và 40e không nằm trong mục này.

### Thêm
- **Bull-board trả 503 thay vì treo** (40a): khi Redis không sẵn sàng, request `/api/*` của bull-board chờ tối đa 2 giây rồi nhận `503 QUEUES_UNAVAILABLE`, kể cả khi Redis rớt sau khi khởi động. Người chưa đăng nhập vẫn nhận 401. Chi tiết: [auth-and-rbac](./auth-and-rbac.md#hàng-đợi-bull-board).
- **Trận đang và sắp diễn ra dùng chung một loader** (40d): trang chủ và trang giải gọi `loadNowAndNext` và cùng component `NowAndNextMatches`. HTML hiển thị không đổi (snapshot trước và sau khi tách).

### Đổi
- **Danh sách nội dung admin, nhật ký thao tác và danh sách tin/video công khai** (40b): trang và tổng đếm đọc trong một `$transaction` mức REPEATABLE READ, chuyển sang `content-query.service.ts`, `audit-log-query.service.ts`, `public-content.query.ts`. Controller chỉ gọi service. Chi tiết: [code-standards](./code-standards.md#danh-sách-một-đường-duy-nhất).
- **Báo lỗi hạ tầng của api** (40a): sáu mã (`QUEUES_UNAVAILABLE`, `QUEUE_UNAVAILABLE`, `DB_BUSY_RETRY`, `SERVICE_UNAVAILABLE`, `RECEIPT_UPLOAD_UNAVAILABLE`, `CLIENT_ABORTED`) tối đa một báo cáo mỗi phút cho mỗi mã và mỗi tiến trình. Log lỗi kết nối của producer queue tối đa một lần mỗi phút cho mỗi queue.
- **Sitemap dùng cache theo `matchday`** (40d): `getSitemap` dùng `policy: 'matchday'` và sáu tag. Chỉ số và mọi chunk dùng chung một bản cache trong một TTL (`MATCHDAY_REVALIDATE_SECONDS`, `.env.example` ghi 30 giây).
- **Nhãn vòng bảng xếp hạng** (40d): `rankingStageLabel` đọc mã qua `describeRoundCode`. Đầu ra không đổi.
- **Trang lỗi và 404 không tải dictionary** (40d): chữ lấy từ `i18n/boundary-copy.ts`; test so với `vi.json` và `en.json`.

### Sửa
- **Bull-board không lộ thông điệp của driver** (40a): trước đó lỗi trả 500 kèm nội dung thô. Nay 503 `QUEUES_UNAVAILABLE` khi Redis không sẵn sàng, còn lại 500 `INTERNAL_ERROR`. Lỗi 4xx của bull-board giữ nguyên.
- **Client ngắt upload giữa chừng** (40a): log `warn` `client aborted request`, giữ status đã trả, không ghi `error` và không báo từng lần.
- **Test ổn định hơn** (40a, 40d): hai spec W7 (`best-placed-qualifiers`, `admin-registrations-concurrency`) có timeout 15 giây cho các case nặng, assertion không đổi. Test 429 của bảng TV đợi đúng theo `Retry-After`, không còn chờ 100 giây cố định, không retry. Test server-hook error-tracking chạy khi không có DSN trình duyệt. Tie-spec ghi rõ giới hạn của fast-forward.
- **Full-flow bước 8 đọc ngày lúc chạy bước** (40d): dùng `todayInTimezone('Asia/Ho_Chi_Minh')` thay vì ngày của seed.

### Breaking và lưu ý triển khai
- Không migration, không đổi env. Mọi route giữ status, body và `Retry-After`.
- **Thứ tự khi bằng nhau** trong danh sách nội dung admin và nhật ký: các dòng cùng giá trị sắp xếp giờ theo `id` tăng dần, nên thứ tự có thể khác trước.
- **Danh sách chậm quá 5 giây** nay trả 503 `DB_BUSY_RETRY` (mặc định transaction của Prisma), không trả chậm như trước.
- **Sitemap có thể cũ tới một TTL matchday** sau khi trận chốt hoặc bị gỡ, nếu tag chưa kịp revalidate. Đổi về `policy: 'none'` là một dòng.
- **Bundle client** giảm khoảng 103 KB tổng các file `.js` trong `.next/static/chunks` (đo một lần, chưa gzip). Hai chunk vẫn chứa dictionary đầy đủ qua một module khác, chưa xác định. Con số 103 KB so với bản dựng phase 38, không phải baseline sạch trước phase 40, và chưa đo từng trang hay gzip; chưa nêu mức giảm theo trang cho tới khi đo lại (phase 40e ghi nhận, không đo).
- Nhãn QF-3 vẫn khác giữa bảng xếp hạng ("Lượt 3") và thẻ trận ("Lượt 1"). Đổi chữ là quyết định của chủ dự án.

### Kiểm chứng
- Cổng hồi quy trên `w8/p40-int`, HEAD `0e39f45`: lint và typecheck 18/18, build 9/9; unit client 426, worker 137, admin 276; API 1521 đạt, 2 lỗi thuộc cặp giới hạn đăng nhập trên DB cổng (đạt 14/14 trên DB sạch); Playwright client production 264 đạt, 0 lỗi, 30 bỏ qua; full-flow desktop và mobile 8/8 bước.
- Review trước sửa có mục High ở bull-board readiness (40a) và ở snapshot của danh sách (40b). Cả hai đã sửa và có test; 40d không có Critical hay High.
- Còn mở: dòng `AppSetting` rác chưa kiểm trên DB (chỉ đọc); log `Stream isn't writeable` khi đóng queue trong test bull-board (chỉ là log); nhánh báo lỗi trình duyệt với DSN chưa chạy trong cổng.

## 2026-12-05 — V2 nhóm A: đơn vị thi đấu (02a) và truất quyền, bốc thăm tự động (02d)

Plan: `plans/261204-1108-vttf-boss-feedback-priorities/` (phase 02a, 02d). Nhánh `v2/a-int` (worktree `F:/wtt-wt/v2-a-int`), HEAD `b96c378`, nằm trên `main` `b15f395`. Đã merge vào `main` (commit merge V2 nhóm A, sau `27edbef`). Hai migration, chỉ thêm.

### Thêm
- **Danh mục đơn vị** (02a): `Unit` với mã, tên tiếng Việt và tiếng Anh, loại `PROVINCE`, `SECTOR`, `CLUB`, bật/tắt. Admin: mục "Đơn vị (Đoàn/CLB)". Chi tiết: [đơn vị thi đấu](./architecture-players-and-imports.md#đơn-vị-thi-đấu-v2-nhóm-a-02a).
- **Lịch sử đơn vị của VĐV** (02a): chuyển đơn vị, sửa và xóa dòng trong hồ sơ admin. Không nhập ngày sau hôm nay; chuyển sang đơn vị đang thuộc bị từ chối. Gộp VĐV chuyển các dòng không chồng ngày.
- **Đơn vị của đăng ký** (02a): `Entry.unitId` và `Team.unitId` chốt lúc đăng ký, mặc định lấy từ hồ sơ. Cặp hai đơn vị khác nhau được cảnh báo `ENTRY_UNIT_AMBIGUOUS`. Nút "Điền đơn vị từ hồ sơ VĐV" theo nội dung, bỏ qua đăng ký đã rút.
- **Cột "Mã đơn vị" khi import và export** (02a): cột 16, tùy chọn.
- **Script backfill đơn vị từ `Player.club`** (02a): `scripts/backfill-units-from-club.mjs`. Mặc định chỉ chạy thử; `--apply` chỉ sau khi CSV được duyệt.
- **Luật vòng bảng: điểm khi truất quyền và tự bốc thăm** (02d): `pointsDisqualifiedLoss`, `autoDrawLots`. Khối hòa sau mọi tiêu chí của bảng đã đấu xong được bốc, đánh dấu `byLot`, ghi audit `group.autoLot`. Luật ITTF/VN được seed, luật có sẵn không đổi.
- **Nhãn "Bốc thăm" trên bảng công khai** (02d): trong ô hạng khi màn hình rộng hơn 640 px, dưới tên VĐV khi 640 px trở xuống. Bảng suất tốt nhất chỉ hiện khi đã chốt.
- **Hồ sơ công khai có đơn vị** (02a): dòng đơn vị thay CLB khi có; "Lịch sử đơn vị" hiện `MM/YYYY – MM/YYYY` hoặc `MM/YYYY – nay`.

### Đổi
- **Xếp tay trên thẻ bảng** (02d): khi hạng đang do bốc thăm, thẻ hiện thông báo và nút "Xếp tay". Hộp thoại giữ hạng tay của các khối không hiện, nên lưu một khối không làm mất khối khác.

### Breaking và lưu ý triển khai
- Migration, theo thứ tự: `20261205130000_add_units`, `20261205130100_add_group_rule_dq_points_and_lots`. Chạy trước api và worker. Chi tiết: [architecture-data-and-media](./architecture-data-and-media.md#migration-v2-nhóm-a-2026-12-05).
- Không có biến môi trường mới. Hai công tắc luật bốc thăm đều không đổi hành vi khi chưa bật.
- **BTC chọn luật ITTF/VN** cho nội dung trước khi bốc thăm. Luật bị khóa sau bốc thăm.
- **Hạng bốc thăm vào điểm xếp hạng** (`GROUP-n`), theo ITTF. Chờ chủ dự án xác nhận (câu hỏi M1, còn mở).
- Đổi đơn vị của VĐV không đổi đăng ký đã tạo: đăng ký giữ đơn vị lúc chốt.
- Import không hiện cảnh báo cặp khác đơn vị; đơn vị để trống, điền bằng nút theo nội dung.
- Backfill: chưa chạy `--apply` trên dữ liệu thật. Trước đó, CSV phải được BTC duyệt.

### Kiểm chứng
- Lớp 1 đến 3 trên `v2/a-int` (cổng trước khi sửa nhãn trên điện thoại): lint và typecheck xanh, build 9/9, shared 356, worker 142, competition 406, admin unit 279, API lớp đơn vị và bốc thăm đạt. Test backfill đạt, gồm `--apply` trên `_test`. Hai test đăng nhập giới hạn đỏ trên DB cổng, chạy trên DB sạch thì 14/14.
- Lớp 4 (client Playwright, production, CSP enforce): lần đầu 263 đạt, 1 đỏ `[mobile] knockout-formats.spec.ts:15` (cột hạng tràn ở 390 px vì nhãn bốc thăm). Đã sửa ở `c03c62d` (merge `b96c378`): trên điện thoại nhãn nằm dưới tên. Chạy lại: 264 đạt / 0 đỏ / 30 bỏ qua; client unit 411/411.
- Còn mở: câu hỏi M1 (điểm xếp hạng từ hạng bốc thăm); hai khối bốc thăm liền nhau cùng điểm hiện thành một khoảng hạng trong hộp "Xếp tay" (giới hạn đã biết, không sai kết quả); backfill chưa chạy trên dữ liệu thật.

## 2026-12-05 — Phase 38 đồng đội và trọng tài: đội hình, khóa đổi loại môn, hộp thành viên, phạm vi trọng tài, ba switch mới (38a–38d)

Plan: `plans/261130-0948-match-day-hardening-and-feature-program/` (phase 38a, 38b, 38c, 38d). Nhánh `w8/p38-int`, đã merge vào `main` (`ef9ff45`). Không có migration, không đổi env.

### Thêm
- **Switch `teams.accentInsensitiveNames`** (38d, mặc định tắt): bật thì tên đội công khai xếp và tìm không phân biệt dấu; trong admin gõ "ha noi" ra "Hà Nội". Chi tiết: [auth-and-rbac](./auth-and-rbac.md#cài-đặt-vận-hành-settings), [public-site](./public-site.md#đội-và-trận-đồng-đội-w7-p34b).
- **Switch `public.entries.showTeamRoster`** (38d, mặc định tắt): bật thì tab đăng ký công khai của nội dung đồng đội hiện dòng thành viên (tên công khai) dưới mỗi đội.
- **Switch `exports.umpireColumn`** (38c, mặc định tắt): bật thì file Excel lịch thi đấu và kết quả có thêm cột cuối "Trọng tài" (trọng tài hiệu lực của trận, xem [match-results](./match-results.md#trọng-tài-w6)).
- **Hộp thành viên đội trong admin** (38b): nút "Bỏ đội trưởng"; Esc khi đang đổi tên chỉ hủy đổi tên, Esc lần hai đóng hộp; focus chuyển sang nút đối ứng sau thao tác đội trưởng. Nhãn đếm "Số VĐV/cặp/đội" khi giải có nội dung đồng đội.
- **Thông báo đăng ký riêng** (38a): đăng ký trực tuyến vào nội dung đồng đội (422 `TEAM_REGISTRATION_UNSUPPORTED`) hiện thông báo riêng. Các mã 422 khác vẫn dùng thông báo chung.
- **Link đội trên lịch theo bàn** (38a): tên đội trong dòng lịch theo bàn mở trang đội.

### Đổi
- **Dashboard "trận chờ xử lý" của trọng tài** (38c): chỉ liệt kê trận trọng tài được phép nhập. Số đếm tổng hợp vẫn tính cả giải.

### Sửa
- **Đua giữa đổi loại môn và tạo nội dung** (38b): đổi `competitorKind` khóa dòng môn (`FOR UPDATE`), tạo nội dung khóa `FOR KEY SHARE` và kiểm lại luật đội cùng danh sách xếp hạng trong transaction. Trước đây hai thao tác chạy song song có thể cùng qua kiểm tra. Chi tiết: [code-standards](./code-standards.md) (khóa dòng).
- **Đội hình trận đồng đội công khai** (38a): API chỉ đọc đội hình khi trận đã bắt đầu, không đọc trước rồi mới lọc.

### Breaking và lưu ý triển khai
- **Trọng tài thấy ít trận hơn ở dashboard "trận chờ xử lý"** (38c, release note): danh sách chỉ còn trận trọng tài được nhập. Thẻ tổng hợp vẫn đếm cả giải.
- Ba switch mới đều tắt mặc định, nên giao diện công khai và file xuất giữ như cũ khi deploy. Hai thay đổi không có switch: link đội trên lịch theo bàn và thông báo 422 riêng khi đăng ký đồng đội.
- Không migration, không đổi env. Muốn tắt một switch: đặt lại mặc định trên `/settings`.

### Kiểm chứng
- Cổng hồi quy phase 38 trên `w8/p38-int` (HEAD `03b8c49`): lint, typecheck, build, unit và e2e xanh. Một test `public-player-names` dùng mock cũ đã sửa trong `03b8c49`.
- Test đua khóa đổi loại môn: cả hai thứ tự đều đỏ trên `main`, xanh khi có sửa.
- Review 38a–38d: không có lỗi Critical hay High; các mục Medium đã sửa.
- Còn mở khi ghi nhận: lỗi giới hạn đăng nhập trên DB cổng (chạy trên DB sạch thì qua); một lỗi socket của admin browser; full-flow mobile đỏ một lần rồi pass khi chạy lại; chưa kiểm dòng `AppSetting` rác trên DB (chỉ đọc).
- Test revalidate trận của `team-events.spec` đỏ khi chạy cục bộ trước đó (cả trên `main`), pass trong cổng này. Nguyên nhân gần nhất là môi trường; CI `client-e2e` chưa xác minh.

## 2026-12-04 — V1 yêu cầu phản hồi của chủ dự án: switch trang trận, thương hiệu VTTF, tắt tài khoản người xem, giới hạn bảng 20 (01a–01d)

Plan: `plans/261204-1108-vttf-boss-feedback-priorities/` (phase 01a, 01b, 01c, 01d). Nhánh `v1/integration`, HEAD `ed4b76a`, nằm trên V0 (`2646eaa`). Chưa merge vào `main`, chờ chủ dự án duyệt. Không có migration, không đổi schema.

### Thêm
- **Switch trang trận** (01a): `public.match.showSummary` (mặc định tắt, ẩn dòng "Tóm tắt") và `public.match.showPath` (mặc định bật). Chi tiết: [public-site](./public-site.md#thương-hiệu-vttf-v1-p01b).
- **Thương hiệu VTTF** (01b): `site.logoStyle` (`WORDMARK` mặc định, hoặc `TEXT`) và `site.logoMediaId` (ảnh logo, mục đích `site-logo`). `GET /site` trả `display.logo` và `display.logoStyle`. Icon và favicon sinh từ một nguồn (`packages/ui-tokens/src/brand-mark.ts`) bằng `scripts/generate-brand-icons.mjs`.
- **Công tắc tổng tài khoản người xem** (01c): `publicAccounts.enabled` (mặc định bật). Tắt thì API trả 403 `PUBLIC_ACCOUNTS_CLOSED` cho mọi route khách, trừ đăng xuất. Phiên đang có được giữ nguyên.

### Đổi
- **Giới hạn bảng** (01d): `draw.defaultGroupSize` tối đa 16 → 20. Engine, API và wizard từ chối bảng quá 20 VĐV (422 `GROUP_TOO_LARGE`, cả khi đặt `groupCount` tay). Chi tiết: [draws-and-groups](./draws-and-groups.md#vòng-bảng).
- Sider admin dùng biểu tượng SVG khi `logoStyle` là `WORDMARK`, tiêu đề tab admin khôi phục.

### Sửa
- Wizard bốc thăm, nút "Bốc lại": khi nháp có số bảng vượt trần 20 thì mở lại với cỡ bảng mặc định và có cảnh báo, không còn kẹt ở `GROUP_TOO_LARGE`. Lỗi bốc lại vẫn hiện sau khi sửa tham số.
- Trường upload ảnh trong `/settings` tự xóa giá trị khi người dùng xóa hết (và sau khi reset setting).
- Khách có cookie phiên công khai không còn gặp error boundary khi tài khoản đã đóng và `/site` còn cache cũ (trang đóng hiển thị thông báo, HTTP 200).

### Breaking và lưu ý triển khai
- **Hai mặc định có hiệu lực ngay sau deploy, không phải mặc định cũ:** trang trận ẩn dòng "Tóm tắt" (`showSummary` tắt), header hiện logo chữ VTTF (`logoStyle` = `WORDMARK`). Muốn giữ kiểu cũ: đặt `site.logoStyle` = `TEXT`, bật `public.match.showSummary` nếu cần.
- Đổi tên hiển thị thành VTTF là thao tác ở `/settings` (`site.name`), không cần deploy. Tên nội bộ `kamito` giữ nguyên.
- Bảng trên 20 VĐV bị từ chối (`GROUP_TOO_LARGE`).

Commit trên `v1/integration`: `0dec1e0`, `eb7848e` (01a); `42c8496`, `c40aa6e` (01c); `bab92be`, `2dc33c4`, `0c3f978` (01b); `ffb55d9`, `859defe`, `1887921`, `ed4b76a` (01d).

## 2026-12-03 — W7 nội dung đồng đội: đội, danh sách thành viên, trận con, BXH đồng đội, admin và site công khai (31a–34b, kể cả 33b)

Plan: `plans/261130-0948-match-day-hardening-and-feature-program/` (Session 6, lead chọn phương án A của Q1–Q8). Commit: `dfc7aa1` (31a), `56a1c1e` (31b), `54ba3d4` (32a), `a26b465` (34a), `de2fd32` (32b), `e144604` (33a), `14ca4e9` (34b), `b99dd4b` (33b). Cổng W7 chưa chạy.

### Thêm
- **Dữ liệu** (31a): giá trị `TEAM` cho môn và competitor; bảng `Team`, `TeamMember`, `TeamTieLineup`, `TeamRubber`; `SubEvent.teamFormat`; `GroupStanding.rubbersFor/rubbersAgainst`. Bốn thể thức: 5 đơn (A-X, B-Y, C-Z, A-Y, B-X), 4 đơn 1 đôi, đôi trước 4 đơn, đơn-đôi-đơn. Một trận đồng đội là một `Match`; trận con là dòng `TeamRubber`. Chi tiết: [Migration W7](./architecture-data-and-media.md#migration-w7-2026-12-03).
- **API đội** (31b): tạo đội, đổi tên (slug giữ nguyên), thêm và bỏ thành viên, đội trưởng. Số VĐV tối đa theo thể thức, kiểm giới tính và tuổi từng người (ADMIN ghi đè có lý do), một đội mỗi VĐV mỗi nội dung, không bỏ được người đã thi đấu. Nội dung đồng đội cần thể thức, không gắn bảng xếp hạng, không vòng loại, không suất tốt nhất. Chi tiết: [Nội dung đồng đội](./architecture-players-and-imports.md#nội-dung-đồng-đội-w7).
- **BXH bảng đồng đội** (32a): điểm trận đồng đội; giữa các đội bằng điểm thì điểm đối đầu, tỷ số trận con, ván, điểm (ITTF). Tiêu chí mới `RUBBER_RATIO`, `HEAD_TO_HEAD_RUBBER_RATIO`.
- **Nhập trận đồng đội** (32b): `PUT /admin/matches/:id/lineup` và `PUT /admin/matches/:id/rubbers/:number`. Trận con theo thứ tự, trận đồng đội tự chốt khi đủ đa số và đẩy người thắng; trận con còn lại "Không thi đấu". Thời lượng xếp lịch × số trận con, xung đột theo danh sách đội, phiếu trận có dòng trận con. Chi tiết: [match-results](./match-results.md#trận-đồng-đội-w7).
- **Admin** (33a): loại "Đồng đội" ở danh mục môn, ô "Thể thức đồng đội" ở nội dung, "Thêm đội", hộp "Thành viên" (thêm, bỏ, đội trưởng, "Đổi tên đội"), bản chỉ đọc cho người không có quyền sửa, nhãn audit.
- **Admin drawer trận đồng đội** (33b): `TieDrawerBody` trong màn nhập tỷ số gồm thứ tự thi đấu, bảng trận con, panel một trận con, "Cả đội không đấu đủ…" và "Mở lại". Cột "Trận con" ở BXH nhóm đồng đội; phiếu in có bảng trận con. Drawer chỉ đóng (`onConfirmed`) khi trận đồng đội đã `OFFICIAL`. Chi tiết: [match-results](./match-results.md#drawer-trận-đồng-đội-admin-p33b).
- **Site công khai** (34a, 34b): tên đội thay danh sách thành viên ở mọi nơi; trang trận đồng đội có bảng trận con và "Thứ tự thi đấu" (chỉ khi đã bắt đầu); trang đội `/events/:slug/teams/:teamSlug`; cột "Trận con" ở BXH bảng. Chi tiết: [public-site](./public-site.md#đội-và-trận-đồng-đội-w7-p34b).
- **Cache:** mutation `team.update` cho đổi tên đội. Chi tiết: [cache-revalidation](./cache-revalidation.md#mutation-và-tag).

### Đổi
- Khối chốt kết quả được tách thành `applyOfficialResult` (`match-official-apply.ts`), dùng chung cho chốt thường và trận con quyết định. Không đổi hành vi đơn, đôi.
- `start`, `un-start`, `save-progress`, `amend-scores` và chốt `NORMAL`/`RETIRED` trên trận đồng đội trả 409 `TIE_USE_RUBBERS`. Xử thắng cả đội chỉ trước khi có trận con bắt đầu, không kèm ván.
- Đổi loại đơn/đôi/đồng đội của môn đang được dùng bị từ chối (409 `DISCIPLINE_IN_USE`).
- Gộp VĐV chuyển thành viên và đội trưởng; từ chối khi hai hồ sơ cùng có trong đội hình một trận (`SAME_TIE_LINEUP`).
- Fingerprint xếp lịch tự động lên v4.

### Breaking và lưu ý
- Một migration: `20261203100000_add_team_events` (chỉ thêm). Chạy ngoài giờ thi đấu với `lock_timeout` (đổi CHECK trên `Competitor` quét bảng). Lùi code chỉ an toàn khi chưa có môn đồng đội; nếu có, chạy bước 0 của [rollback W7](./architecture-data-and-media.md#rollback-w7) trước.
- Production không có môn `MT`, `WT`, `XT` (seed chỉ cho dev). BTC tạo môn và luật bảng "Đồng đội (ITTF)" trong admin.
- Bản gợi ý xếp lịch tự động tạo trước deploy bị `AUTO_SCHEDULE_STALE` một lần.
- Thứ tự khóa W7: sub-event → entry → match. Ghi trận không lấy khóa sub-event hay entry khi đang giữ khóa trận.
- Giới hạn v1 (ứng viên W8): không hủy bắt đầu trận con; không sửa VĐV sai của trận con đã bắt đầu; sau mở lại, đóng trận bằng cách chốt lại một trận con; trận con `OFFICIAL` sau điểm quyết định mới vẫn được tính; trận vừa mở lại không hiện tỷ số tới lần chốt trận con kế tiếp; không có điểm xếp hạng, đăng ký trực tuyến, import Excel và trận con trên hồ sơ VĐV cho nội dung đồng đội.

### Kiểm chứng
- Review từng phase, mục "Lead follow-up" trong `plans/261130-0948-match-day-hardening-and-feature-program/reports/code-reviewer-261203-p{31a,31b,32a,32b,33a,34a,34b}-*.md`, và kiểm UI phần mới của 33a (`ui-verify-261203-p33a-roster-additions.md`).
- Kết quả sau vòng sửa, mỗi phase một DB `_test` riêng: 31a e2e 70/70, shared 318, worker 128, client 371; 32a engine 366; 31b API e2e 240/240; 34a 163/163; 32b hồi quy 302/302; 33a admin unit 233/233, browser 39/39; 34b client unit 380/380, print 9/9, team-events 14/14; 33b admin typecheck và lint đạt, admin unit 243/243, browser tie và hồi quy 71/71 không skip (route mock, không chạy DB; số liệu theo phase file 33b).
- Lần cập nhật tài liệu này đối chiếu với code trên `main` (`b99dd4b`), không chạy test, không chạy `validate-docs.cjs`.
- Chưa kiểm: cổng W7 (hồi quy toàn bộ, rehearsal rollback trên DB `_test`), spec làm mới trang trận và trang đội từ một lần chốt trận con thật (việc của cổng W7).

## 2026-12-02 — W6 officials: trọng tài, tổng trọng tài, phân trọng tài, sửa tỷ số, tổng trọng tài trên site (30a–30f); đủ sáu phase trên `main` (đã commit, cổng W6 đang chạy, chưa xanh)

Plan: `plans/261130-0948-match-day-hardening-and-feature-program/`. Commit: `296828f` và `8250d27` (30a), `9e64590` (30b), `be52076` và `bc4a679` (30c), `e96788c` (30d), `21814a5` (30e), `1fe17e9` (30f). **Cổng hồi quy W6 đang chạy, chưa có kết quả xanh.**

### Thêm
- Hai vai trò `UMPIRE` ("Trọng tài") và `CHIEF_REFEREE` ("Tổng trọng tài"), resource `officials` (30a). Lý do có vai trò riêng: [auth-and-rbac](./auth-and-rbac.md#trọng-tài-và-tổng-trọng-tài-w6).
- Phân trọng tài theo bàn trong buổi và theo trận, `GET /admin/officials` không trả e-mail (30b).
- Trọng tài chỉ ghi trận được phân. Chốt `NORMAL` hoặc `RETIRED` đóng băng trọng tài. Ghi `amendedAt` và `amendedById` khi sửa tỷ số. Tổng trọng tài được mở lại không cưỡng chế và phân trọng tài (30c).
- Admin: nhãn vai trò và trợ giúp ở `/users`; trường "Tổng trọng tài" của giải; nút "Phân trọng tài" trên thẻ Bàn; ô "Trọng tài" và dòng "Sửa lúc … bởi …" trong drawer; trọng tài nhập và chốt tỷ số; dòng "Trọng tài" trên phiếu in (30d, 30e). Chi tiết: [scheduling](./scheduling.md#tab-bàn-của-hub-giải), [match-results](./match-results.md#trọng-tài-w6).
- Site công khai: tổng trọng tài trong khối thông tin giải, chỉ có tên (30f). Chi tiết: [public-site](./public-site.md#tổng-trọng-tài-trong-thông-tin-giải-w6-p30f).

### Đổi
- Ghi chú trong `permissions.ts` về vai trò mới được sửa. Vai trò chỉ thêm khi quyền thật sự khác.
- Mở lại không còn là đặc quyền ADMIN: tổng trọng tài mở lại được khi không cưỡng chế. Cưỡng chế vẫn chỉ ADMIN.
- Mở lại xóa trọng tài đóng băng và dấu sửa đổi, nên trận theo lại bàn.

### Breaking và lưu ý
- Một migration: `20261203090000_add_match_officials` (chỉ thêm). Chạy ngoài giờ thi đấu, đặt `lock_timeout`, chạy trước api. Chi tiết: [architecture-data-and-media](./architecture-data-and-media.md#migration-w6-2026-12-02).
- Trước khi lùi code, chạy bước 0 của rollback: tài khoản có vai trò mới không đọc được bằng code cũ. Bước 0 trong comment migration rộng hơn mức cần thiết; bản thu hẹp trong tài liệu chưa chạy thử.
- Trọng tài chốt `WALKOVER` hoặc `DISQUALIFIED` bị từ chối. Trận đã chốt không đổi trọng tài riêng.

### Kiểm chứng
- Đối chiếu tài liệu với code trên `main`. Báo cáo review 30a–30e và kiểm UI 30d–30e nằm trong `plans/261130-0948-match-day-hardening-and-feature-program/reports/`.
- Review 30e yêu cầu sửa một mục Critical và hai Important (drawer cũ sau khi đổi trọng tài, trận RETIRED khi chưa đấu, nhãn). Các mục đó đã có trên `main` theo code.
- Chưa kiểm: cổng W6 (test và rehearsal), trình duyệt với API thật ở 1024 px.
- Giới hạn đã biết: [auth-and-rbac, Giới hạn đã biết](./auth-and-rbac.md#giới-hạn-đã-biết).

## 2026-12-02 — W5 thể thức nhóm T: bảng suất tốt nhất và trận 3P trên site (27e); đủ 10 phase W5 trên `main` (đã commit, cổng hồi quy đang chạy)

Plan: `plans/261130-0948-match-day-hardening-and-feature-program/`. Commit: `0289ca3` (27e), `7fb5a7c` (nhãn audit), kế hoạch `566d769`. Mười phase W5 đã có trên `main`: 27a `6b141bf`, 27b `1105e7d`, 28a `655f7e8` và `0c56896`, 29a `9d4e612`, 27c `64c106c`, 29c `d77c5ae`, 28b `c917632`, 29b `e604a0f`, 27d `6c76b62`, 27e `0289ca3`. **Cổng hồi quy W5 đang chạy, chưa có kết quả xanh.**

### Thêm
- **Bảng suất tốt nhất trên trang bảng đấu** (27e): thẻ “Nhì bảng tốt nhất” hoặc “Hạng {n} tốt nhất” ở cuối lưới bảng đấu. Dấu “Đi tiếp” và chú thích “Bằng chỉ số, xếp bằng bốc thăm.” chỉ hiện khi đã chốt; chú thích chưa chốt hiện trước thẻ. Cột “Bảng” ẩn trên điện thoại. Chi tiết: [public-site](./public-site.md#bảng-suất-tốt-nhất-và-trận-tranh-hạng-ba-w5-p27e).
- **Trận tranh hạng Ba trên nhánh** (27e): dưới chung kết trên màn hình rộng; chip riêng trên điện thoại, không có “n/total”; nằm trên tờ có chung kết khi in.
- **Đường đi của trận** (27e): nguồn `BEST_PLACED` hiện “Vòng bảng”; nguồn `LOSER_OF` hiện tên vòng của trận đã thua.

### Sửa
- `pnpm --filter @kamito/client test:print` chạy lại được (27e, `0289ca3`): bài kiểm in thiếu mock `next/navigation` và `vi.stubEnv`. Lỗi có từ W3 (`c6ca751` thêm tự làm mới trang dùng `useRouter`). Lệnh này không nằm trong CI, chưa được đưa vào CI.
- Nhãn audit `match.schedule.release` hiện “Gỡ lịch trận” (`7fb5a7c`, admin).

### Breaking và lưu ý
- Không có migration mới trong 27e. Thứ tự deploy và rollback như W5 chung: [architecture-data-and-media](./architecture-data-and-media.md#migration-w5-2026-12-02).
- Trang bảng đấu đọc `bestPlaced` và nhánh đọc `thirdPlace` bằng `?? null`, nên bản cache cũ vẫn hiển thị được.
- Giới hạn đã biết của giao diện (27e): trang trận 3P không có khối đường đi khi cả hai người thua đã vào; điện thoại không có `?round=` thì vòng mặc định bỏ qua trận 3P. Chi tiết: [public-site, mục W5](./public-site.md#bảng-suất-tốt-nhất-và-trận-tranh-hạng-ba-w5-p27e).

### Kiểm chứng
- Đối chiếu tài liệu với code trên `main` (HEAD `566d769`, code `0289ca3`): đọc các component, bản dịch vi/en, khóa điều kiện hiện và tên test. Lần cập nhật này không chạy test, không chạy repomix, không chạy `validate-docs.cjs`.
- Báo cáo review và kiểm UI trong `plans/261130-0948-match-day-hardening-and-feature-program/reports/`: `code-reviewer-261202-p27e-public-formats-ui.md` (merge sau khi sửa I1–I3; lead chọn phương án vị trí 3P dưới chung kết), `ui-consistency-verifying-261202-p27e-public-formats-ui.md` (lead quyết định các mục bắt buộc sửa).
- Chưa kiểm: nhánh 16 trận sau sửa vị trí 3P, nhánh nhiều phần có 3P, bàn phím, tương phản, giấy thật, nhánh điện thoại bằng tiếng Anh.

## 2026-12-02 — W5 thể thức nhóm S–T: suất tốt nhất vào nhánh, trận 3P khi thi đấu, admin (28b, 29b, 27d) (đã commit, cổng chưa chạy)

Plan: `plans/261130-0948-match-day-hardening-and-feature-program/`. Commit: `c917632` (28b), `e604a0f` (29b), `6c76b62` (27d). Không có migration mới trong ba commit này. Phase 27e (site công khai) đang làm, chưa có trên `main`. **Cổng W5 chưa chạy, chưa có kết quả xanh.**

### Thêm
- **Suất tốt nhất trong API** (28b): bảng xếp suất tốt nhất của nhánh bảng, trả cho admin và trang bảng công khai. Xếp người đi tiếp đặt suất tốt nhất vào ô `BEST_PLACED`. Mã mới: `BEST_PLACED_NOT_FINAL`, `BEST_PLACED_SHORT`, `AMEND_CHANGES_PLACED_RANKS`. Cảnh báo `FIRST_ROUND_REMATCH`. Audit `draw.placeGroupQualifiers` ghi thêm suất tốt nhất. Chi tiết: [draws-and-groups](./draws-and-groups.md#thể-thức-đi-tiếp-và-trận-tranh-hạng-ba-w5).
- **Người thua bán kết vào trận 3P** (29b): xác nhận và walkover đều đưa người thua vào 3P. Mở lại đưa người thua về `LOSER_OF`. Xem trước trả `via: 'LOSER'`.
- **Admin W5** (27d): ô thông số và công tắc 3P trong wizard, thẻ suất tốt nhất dưới các thẻ bảng, cột “Tranh hạng Ba”, nhãn cảnh báo `FIRST_ROUND_REMATCH`, chữ khi mở lại theo người thua bán kết, và dòng cuối trình chỉnh kết quả.

### Đổi
- Đóng băng khi đã xếp (28b): bảng đã vào nhánh chính không tính lại, không nhập hạng tay, không rút VĐV. Sửa tỷ số làm đổi thứ hạng bị từ chối (`AMEND_CHANGES_PLACED_RANKS`). Mở lại trận bảng gỡ cả suất tốt nhất đã vào.
- Bảng xếp suất tốt nhất chỉ hiện dòng khi mọi bảng đã có ứng viên. Nhãn “Bốc thăm” chỉ hiện khi đã chốt.
- Trận 3P khi cả hai người thua bán kết đã rút (29b): không ai nhận hạng 3, trận không chuyển `OFFICIAL`. Nếu trận có ô lịch thì ô được giải phóng và ghi audit `match.schedule.release`.
- Người rút ở bán kết không có điểm bán kết theo mặc định. Cài đặt `ranking.awardPointsOnWalkoverLoss` (mặc định tắt) quyết định có điểm hay không ([architecture-competition-and-public](./architecture-competition-and-public.md#trận-tranh-hạng-ba-và-giai-đoạn-đạt-được-w5)).

### Sửa
- Xếp lại suất tốt nhất (28b): các ô suất tốt nhất được đặt lại trước khi gán, không giữ VĐV của lần xếp trước.
- Suất trống thành BYE không bao giờ gặp BYE (28b). Trận vòng đầu thành BYE giải phóng ô lịch.
- VĐV đã giữ suất tốt nhất không bị thay bằng ứng viên kế tiếp khi rút khỏi nhánh chính (28b).
- Người đã rút đang ở trận 3P khi người thua mới vào: đánh dấu walkover cho cả hai phía (29b).
- Bốc lại nhánh bảng nháp (27d): wizard nhận số đi tiếp, suất tốt nhất và số bảng của nháp, không đặt về mặc định (`draw-panel.tsx`).

### Breaking và lưu ý
- Vẫn một migration W5 (`20261202150000_add_knockout_formats`). Thứ tự deploy và rollback không đổi: [architecture-data-and-media](./architecture-data-and-media.md#migration-w5-2026-12-02).
- Chưa có trên `main`: giao diện site cho 3P và suất tốt nhất (27e).
- Giới hạn đã biết, chuyển W8: [draws-and-groups, Giới hạn đã biết (W5)](./draws-and-groups.md#giới-hạn-đã-biết-w5).

### Kiểm chứng
- Đối chiếu tài liệu với code trên `main` (HEAD `d04e9f8`). Lần cập nhật này không chạy test, không chạy repomix, không chạy `validate-docs.cjs`.
- Báo cáo review trong `plans/261130-0948-match-day-hardening-and-feature-program/reports/`: `code-reviewer-261202-p28b-best-placed-api.md` (changes requested; các mục I1, I2, M2 đã thấy trong code trên `main`), `code-reviewer-261202-p29b-third-place-runtime-api.md` (approve with fixes; I1 đã thấy trong code), `code-reviewer-261202-p27d-admin-formats-ui.md` (approve after I1), `ui-consistency-verifying-261202-p27d-admin-formats-ui.md` (không có lỗi bắt buộc sửa).

## 2026-12-02 — W5 thể thức nhóm P–R: đi tiếp 1–4, suất tốt nhất, trận tranh hạng Ba (đã commit, cổng chưa chạy)

Plan: `plans/261130-0948-match-day-hardening-and-feature-program/`. Commit: `6b141bf` (27a), `1105e7d` (27b), `655f7e8` và `0c56896` (28a), `9d4e612` (29a), `64c106c` (27c), `d77c5ae` (29c). Nhóm S–T (28b, 29b, 27d, 27e) đang làm, chưa có trên `main`. **Cổng W5 chưa chạy, chưa có kết quả xanh.**

### Thêm
- **Migration `20261202150000_add_knockout_formats`** (27a): `Draw.bestPlacedCount`, `SubEvent.hasThirdPlaceMatch`, `Match.loserNextMatchId/Side`, enum `BEST_PLACED`, ba CHECK. Chỉ thêm. Chi tiết và rollback: [architecture-data-and-media](./architecture-data-and-media.md#migration-w5-2026-12-02).
- **Engine xếp bảng 1–4 vào nhánh chính** (27b): nhất và hạng 4 cùng nửa nhánh, nhì và hạng 3 nửa còn lại, tách quý khi được, không gặp nhau ở vòng đầu trong cùng bảng (trừ nhánh một bảng). Suất tốt nhất được đặt trước.
- **Engine xếp hạng và gán suất tốt nhất** (28a): so trên mỗi trận đã đấu, bốc thăm tự động từ seed nhánh (đánh dấu “bốc thăm” chỉ khi đã chốt), gán nghiệm chi phí nhỏ nhất, tối đa một lần đổi chỗ ghi audit. Chưa gọi từ API.
- **Trận tranh hạng Ba** (29a, 27c, 29c): vòng `3P` từ hai bán kết (`LOSER_OF`), công tắc `SubEvent.hasThirdPlaceMatch` qua `PATCH` nội dung, khóa khi đã có nhánh chính. Xếp trước chung kết trong xếp tự động; chung kết chờ trận 3P khi trận 3P đã xếp. Trận 3P không tính điểm xếp hạng.
- **API sinh nhánh** (27c): xem trước và sinh nhánh từ bảng 1–4 kèm `bestPlacedCount`. Mã lỗi mới: `ADVANCE_TOO_LARGE`, `BEST_PLACED_TOO_MANY`, `THIRD_PLACE_TOO_SMALL`, `CANNOT_PLACE_GROUPS` (422, tiếng Việt).
- **Site công khai** (27a, 29c): `sections[].thirdPlace` trên nhánh đấu; `bestPlaced` trên bảng đấu. Hai trường luôn có mặt, `null` khi không có dữ liệu. Trên `main` `bestPlaced` luôn `null`.

### Đổi
- `draw.defaultAdvancePerGroup`: khoảng 1–2 → 1–4 ([auth-and-rbac](./auth-and-rbac.md)). Giá trị mặc định khi không gửi `advancePerGroup` được kẹp theo bảng nhỏ nhất (tối thiểu 1).
- Fingerprint xếp tự động v2 → v3 (29c). Bản gợi ý tạo trước deploy nhận 409 `AUTO_SCHEDULE_STALE` một lần ([scheduling](./scheduling.md#xếp-tự-động-và-áp-dụng)).
- Xếp hạng giai đoạn: trận 3P không thay đổi giai đoạn; người thua bán kết giữ điểm bán kết (29a).
- Tài liệu: [draws-and-groups](./draws-and-groups.md#thể-thức-đi-tiếp-và-trận-tranh-hạng-ba-w5), [code-standards](./code-standards.md#database-và-migration), [public-site](./public-site.md), [architecture-competition-and-public](./architecture-competition-and-public.md#trận-tranh-hạng-ba-và-giai-đoạn-đạt-được-w5), [development-roadmap](./development-roadmap.md).

### Sửa
- Sinh nhánh từ 129 VĐV trở lên (27a): trước đây lỗi 500 vì các dòng trận ghi theo chunk từ đầu ra trong khi liên kết trận không hoãn được FK. Nay ghi các chunk từ sau ra trước.

### Breaking và lưu ý
- **Migration W5:** một migration, chỉ thêm, chạy ngoài giờ thi đấu. Kiểm trước `"advancePerGroup"` ngoài 1–4 phải bằng 0. Code cũ đọc `3P` như vòng cuối, nên chỉ rollback code khi chưa có nội dung nào bật công tắc 3P hoặc có ô suất tốt nhất.
- **Chưa có trên `main`:** nối suất tốt nhất vào API (P28b) nên ô `BEST_PLACED` còn trống; giao diện công tắc 3P và số suất tốt nhất (P27d); hiển thị 3P và suất tốt nhất trên admin và site (P27e); mở lại bán kết kéo theo 3P qua API (P29b).
- Cảnh báo cho hình suất tốt nhất không khắc phục được gặp lại vòng đầu (`FIRST_ROUND_REMATCH`) chưa có: engine chỉ đếm, API chưa báo.

### Kiểm chứng
- Đối chiếu tài liệu với code trên `main` (HEAD `d4eef56`). Lần cập nhật này không chạy test, không chạy repomix, không chạy `validate-docs.cjs`. Báo cáo review trong `plans/261130-0948-match-day-hardening-and-feature-program/reports/`: `code-reviewer-261202-p27a-knockout-format-schema.md`, `code-reviewer-261202-p27b-group-place-placement-engine.md`, `code-reviewer-261202-p28a-best-placed-engine.md`, `code-reviewer-261202-p29a-third-place-engine.md`, `code-reviewer-261202-p27c-format-draw-generation-api.md`, `code-reviewer-261202-p29c-third-place-schedule-and-bracket.md`.
- Các báo cáo đó ghi kiểm tra theo phase (typecheck, lint, unit, e2e trên DB test). Không có cổng W5 tổng hợp.

## 2026-12-02 — W4 nhóm N và O: giao diện đối tác đôi tự nhập (P25b) và giao diện câu hỏi đăng ký (P26b) (đã commit)

Plan: `plans/261130-0948-match-day-hardening-and-feature-program/`. Commit: `ca0ab15` (P25b), `6e328dc` (P26b), `a4a1077` và `90f657e` (chỉ sửa test), `912c96d` và `2bcfaf0` (plan). Mười phase W4 (P23a–P26b) đã có trên `main`. **Cổng hồi quy W4 đang chạy, chưa có kết quả xanh.** Chi tiết: [online-registration](./online-registration.md), [registration-payments](./registration-payments.md).

### Thêm
- **Đối tác đôi tự nhập trên giao diện** (`ca0ab15`, P25b): mục "Đồng đội chưa có hồ sơ? Gửi thông tin đồng đội" trên form đăng ký đôi, thẻ `/account` ghi "{tên} (chờ BTC tạo hồ sơ)". Admin: khối "Đồng đội đề xuất" trong modal duyệt, với nút "Liên kết hồ sơ này" hoặc "Tạo hồ sơ & duyệt" (cần `players.create`). Cột VĐV và cờ "Đồng đội chưa có hồ sơ" trong bảng đăng ký.
- **Câu hỏi đăng ký trên giao diện** (`6e328dc`, P26b): editor tối đa 10 câu hỏi trong form giải, chỉ hiện khi bật đăng ký trực tuyến. Form người đăng ký có các loại câu hỏi và lỗi theo ô. Khối "Câu trả lời" trong hộp quyết định (admin) và trên `/account` (người đăng ký). Nút "Xuất Excel" trên tab "Đăng ký trực tuyến". Nhật ký admin có nhãn "Xuất Excel đăng ký trực tuyến" cho `registration.export`.

### Đổi
- Schema dùng chung của câu hỏi (`6e328dc`): nhãn, `labelEn` và lựa chọn chuẩn hóa NFC trước khi cắt khoảng trắng. Lựa chọn gõ kiểu tổ hợp và lựa chọn trùng dạng chuẩn hóa được xử lý đúng.
- Editor câu hỏi: đổi nhãn tiếng Việt thì bỏ `labelEn` cũ. Danh sách chỉ gửi khi có thay đổi.
- [online-registration](./online-registration.md): mục giao diện P25b và P26b; known limit #1 và #12 cập nhật; thêm #13.
- [registration-payments](./registration-payments.md): giới hạn #1 và #13 (đôi có đối tác tự nhập có thể đóng tiền hai lần), nhãn nhật ký xuất Excel.
- [public-site](./public-site.md), [auth-and-rbac](./auth-and-rbac.md), [architecture-data-and-media](./architecture-data-and-media.md): giao diện, nhãn nhật ký, và mục schema câu hỏi.

### Sửa
- Vòng sửa sau review P25b (`ca0ab15`): nút "Duyệt với lý do ghi đè" gửi lại đúng quyết định vừa bị từ chối, không tạo hồ sơ thứ hai. Form giữ ô tick khi gửi thất bại. E2E đăng ký khôi phục bốc thăm mà nó công bố, nên không phụ thuộc thứ tự spec.
- Test (`90f657e`, `a4a1077`): không đổi hành vi. Chờ nút "Tạo hồ sơ & duyệt" ổn định sau khi lưu đối tác bị từ chối; escape ký tự điều khiển trong test contract của đối tác.

### Breaking và lưu ý
- Không có migration mới trong P25b và P26b. Ba migration W4 (P23a, P25a, P26a) vẫn deploy cùng nhau sau cổng W4, ngoài giờ thi đấu.
- Known limit mới #13 (`registration-payments`): đôi có đối tác tự nhập có thể đóng tiền hai lần nếu đối tác đăng ký lại cặp đó từ tài khoản riêng trên nội dung có phí. BTC thấy cả hai và hoàn một.
- Chưa kiểm trên ứng dụng ngân hàng thật và chưa kiểm trên staging. Các mục này vẫn là việc của chủ sở hữu (xem [registration-payments](./registration-payments.md#giới-hạn-đã-biết)).

### Kiểm chứng
- Đối chiếu tài liệu với code trên `main` (HEAD `2bcfaf0`). Lần cập nhật này không chạy test, không chạy repomix, không chạy `validate-docs.cjs`. Báo cáo review: `plans/261130-0948-match-day-hardening-and-feature-program/reports/code-reviewer-261201-p25b-partner-ui.md`, `code-reviewer-261202-p26b-registration-questions-ui.md`, `ui-consistency-verifying-261202-p26b-registration-questions-ui.md`.

## 2026-12-01 — W4 nhóm M và P26a: giao diện thanh toán, đối tác đôi tự nhập (API), câu hỏi đăng ký và xuất Excel (API) (đã commit)

Plan: `plans/261130-0948-match-day-hardening-and-feature-program/`. Commit: `ba55221` (P24a), `f4f9b9e` (P24b), `ac05528` (P25a), `61bae2c` (P26a). Nhóm K, L, M xong. Nhóm N còn P25b (giao diện đối tác); nhóm O (P26b, giao diện câu hỏi) chưa làm. Chi tiết: [registration-payments](./registration-payments.md), [online-registration](./online-registration.md).

### Thêm
- **Thẻ thanh toán trên `/account`** (`ba55221`, P24a): "Lệ phí", trạng thái, hạn, số tài khoản và nội dung chuyển khoản có nút sao chép, mã QR VietQR vẽ trên server (`lean-qr`), form ảnh biên lai (trình duyệt thu nhỏ, dưới 1 MiB), các trạng thái quá hạn, hoàn tiền và hết hạn. Dòng lệ phí trên form đăng ký.
- **Hộp thanh toán trong admin** (`f4f9b9e`, P24b): cột "Thanh toán", các nút "Đã nhận tiền", "Hủy xác nhận", "Đã hoàn tiền" (có xác nhận), bộ lọc thanh toán, ô tìm theo mã chuyển khoản trên toàn giải, xem trước biên lai, lệ phí trong form nội dung và hạn đóng tiền trong form giải, nhóm cài đặt "Thanh toán".
- **Đối tác đôi tự nhập** (`ac05528`, P25a, API): đăng ký đôi có đối tác chưa có hồ sơ (`partner`, kèm `consent`). Admin xem đề xuất và ứng viên trùng (`GET …/partner-review`), duyệt bằng `playerId` hoặc `create` (cần `players.create`). Migration `20261201130000_add_registration_proposed_partner`.
- **Câu hỏi đăng ký, đáp án và xuất Excel** (`61bae2c`, P26a, API): tối đa 10 câu hỏi mỗi giải; đáp án kiểm khi gửi; người đăng ký và BTC xem đáp án; `GET /admin/exports/registrations` xuất xlsx theo nội dung, ghi audit `registration.export`. Migration `20261201140000_add_registration_questions`.

### Đổi
- [registration-payments](./registration-payments.md): thêm giao diện người xem và admin, rollback của hai migration mới, ghi chú migration có khóa `ACCESS EXCLUSIVE`.
- [online-registration](./online-registration.md): mục đối tác tự nhập, câu hỏi và xuất Excel, ký tự an toàn; known limit #1 đã giải quyết ở API, thêm #11 và #12.
- [public-site](./public-site.md), [auth-and-rbac](./auth-and-rbac.md), [architecture-data-and-media](./architecture-data-and-media.md), [deployment-guide](./deployment-guide.md), [cache-revalidation](./cache-revalidation.md): route, quyền, audit, migration và tag cache mới.
- Mọi chuỗi an toàn (tên, CLB, đáp án, chủ tài khoản) dùng chung `isSafeText`, gồm cả ký tự surrogate đơn và U+FFFE/U+FFFF.

### Breaking và lưu ý
- Ba migration W4 có trên `main` và deploy cùng nhau sau cổng W4, ngoài giờ thi đấu. Migration `20261201140000` giữ khóa `ACCESS EXCLUSIVE` ngắn trên `Event` và `Registration` khi quét CHECK.
- **Trên `main`, admin duyệt đơn có đối tác tự nhập trả 409 `PARTNER_DECISION_REQUIRED`**, vì giao diện chưa gửi `partner`. Giao diện người gửi nhập đối tác (P25b) cũng chưa có.
- Câu hỏi đăng ký chưa có giao diện nhập (P26b). Xuất Excel chưa có nút trên admin, chỉ gọi được qua API. Nhật ký admin chưa có nhãn cho `registration.export`.
- Đôi có đối tác tự nhập: giới tính và ngày sinh của đối tác vẫn còn khi đơn không được quyết định (W8).

### Kiểm chứng
- Đối chiếu tài liệu với code trên `main` (HEAD `3672029`). Lần cập nhật này không chạy test, không chạy repomix, không chạy `validate-docs.cjs`. Kiểm liên kết và anchor bằng script tạm rồi xóa. Báo cáo: `plans/261130-0948-match-day-hardening-and-feature-program/reports/docs-manager-261201-w4-group-mn-docs.md`.

## 2026-12-01 — W4 đăng ký có lệ phí, nhóm K và L: schema thanh toán, API người xem và admin, quét hết hạn (đã commit)

Plan: `plans/261130-0948-match-day-hardening-and-feature-program/` (nhóm K: phase 23a; nhóm L: phase 23b, 23c, 23d). Commit: `f035df1` (23a), `252953d` (23b), `255acec` (23c), `268cd8e` (23d). Nhóm M đến O (24a–26b) chưa làm. Chi tiết: [registration-payments](./registration-payments.md).

### Thêm
- **Schema thanh toán** (`f035df1`, P23a): 11 cột trên `Registration`, `SubEvent.entryFeeVnd`, `Event.paymentDeadlineHours`, enum `RegistrationCancelReason`, 8 CHECK. Migration `20261201120000_add_registration_payments`. Nhóm cài đặt `payments` (tài khoản nhận). Payload VietQR dựng trong code.
- **Đăng ký có phí và biên lai** (`252953d`, P23b): chụp phí, mã `KMT` và hạn lúc gửi; cặp đôi đóng một lần; `PUT /public/account/registrations/:id/receipt` (JPEG, PNG, WebP, tối đa 1 MiB, kiểm magic bytes); người xem hủy dòng đã đóng thì thành cần hoàn tiền.
- **Xác nhận, hoàn tiền và cổng duyệt** (`255acec`, P23c): `POST …/payment/confirm|unconfirm|refunded` và `GET …/receipt` của admin (`tournaments.update`); duyệt cần đã nhận tiền (409 `PAYMENT_NOT_CONFIRMED`); bộ lọc `payment` và `code` trong hộp đến; sửa lệ phí và hạn đóng; chặn xóa nội dung đã có đăng ký đã đóng tiền.
- **Quét hết hạn, thư và lưu giữ biên lai** (`268cd8e`, P23d): job `registration-payment-expiry-5min` mỗi 5 phút hủy đăng ký chưa đóng và chưa có biên lai; thư hết hạn; dòng hoàn tiền trong thư từ chối; redrive nhặt dòng hết hạn; dọn biên lai 30 ngày sau ngày kết thúc giải.

### Đổi
- [online-registration](./online-registration.md): thanh toán không còn ngoài phạm vi. Quy tắc trùng cho nội dung có phí: cặp đóng một lần.
- [auth-and-rbac](./auth-and-rbac.md): thêm route biên lai (bucket `account-write`), 4 route admin thanh toán, 3 key cài đặt `payment.bank.*`.

### Breaking và lưu ý
- Migration `20261201120000_add_registration_payments` chỉ thêm cột và CHECK, không đổi dữ liệu cũ. Chạy ngoài giờ thi đấu. Ba migration W4 deploy cùng nhau sau cổng W4. Rollback: [vận hành thanh toán](./registration-payments.md#rollback).
- Trước sự kiện có phí đầu tiên: `S3_INCOMING_BUCKET` phải là bucket riêng tư khác `S3_BUCKET` cho cả api và worker; không có thì không nhận được biên lai. Đặt lệ phí > 0 cần tài khoản nhận đủ (422 `PAYMENT_ACCOUNT_MISSING`).
- Chưa có giao diện thanh toán (P24a, P24b): người đăng ký chưa thấy mã QR, BTC chưa có màn đối soát. Chưa kiểm mã QR trên ứng dụng ngân hàng thật.

### Kiểm chứng
- Đối chiếu tài liệu với code trên `main` (HEAD `682ba19`). Lần cập nhật docs này không chạy test. Báo cáo từng phase: `plans/261130-0948-match-day-hardening-and-feature-program/reports/fullstack-developer-261201-p23a-*.md` đến `p23d-*.md`.

## 2026-12-01 — Match-day W3: tải và cache, bàn HQ, tự làm mới và bảng TV, VĐV trong giải, nhập tỷ số trên điện thoại (đã commit)

Plan: `plans/261130-0948-match-day-hardening-and-feature-program/` (nhóm G: phase 16; nhóm H: phase 17, 18, 21; nhóm I: phase 22). Commit: `a9395a4` (phase 16), `2d93744` (phase 17), `c6ca751` (phase 18), `946941a` (phase 19), `85012dc` (phase 20), `4b062e5` (phase 21), `ac8c08c` (phase 22). Cả bảy phase P16–P22 đã có trong `main`; gate W3 xanh ngày 2026-12-01 sau bốn commit chỉ sửa test (`1bb37f4`, `c3fc659`, `32421d5`, `370bd38`): helper full-flow mở sheet "Bộ lọc" trên điện thoại, tìm hộp thoại theo chữ vì `NODE_ENV=test` làm trùng id antd, chờ bản nháp tỷ số được lưu, chờ job revalidate hoàn tất trong seed xếp hạng.

### Thêm
- **Tag cache, gộp lượt đọc, tải matchday** (`a9395a4`, P16): vòng đời trận (`match.start`, `match.unStart`, `match.saveProgress`) gửi `results-strip` và tag VĐV hai phía, không gửi `event-*`. Tag `players-list` mới cho danh sách VĐV (`player.create` và import). Client gộp các lượt đọc API cùng key khi đang bay; micro-cache 2 giây khi Redis lỗi. Kịch bản `pnpm test:load:matchday`.
- **Cảnh báo bận khi bắt đầu trận** (`2d93744`, P17): `PLAYER_BUSY` và `TABLE_BUSY`, không chặn, trong cùng giải. API danh sách trận trả `startedAt`.
- **Tab Bàn trong hub giải** (`2d93744`, P17): mỗi bàn một thẻ gồm trận đang đấu, trận kế tiếp, nhãn VĐV đang bận ở bàn khác và "Chậm ~N phút". Là tab mặc định khi giải đang diễn ra.
- **Tự làm mới và bảng TV** (`c6ca751`, P18): `AutoRefresh` trên trang giải và trang trận của giải đang diễn ra. Bảng TV `/events/:slug/board?session=` (kiosk, `noindex`). Proxy trả `Refresh` khi GET bị 429.
- **VĐV trong giải và điểm danh** (`4b062e5`, P21): drawer "VĐV trong giải" trong hub; `GET` và `POST /admin/events/:eventId/players...`; bảng `EventCheckIn`; audit `event.checkIn`. QR trên phiếu trận mở đúng trận trong màn nhập tỷ số.
- **Nhập tỷ số trên điện thoại** (`ac8c08c`, P22): một dòng mỗi ván, công tắc nhập nhanh, dán "11-5", panel xung đột 409 (giữ bản đã lưu hoặc sửa theo bản của mình), "Chốt lúc … bởi …", hộp xác nhận khi thoát lúc đang nhập dở, bộ lọc dạng bottom sheet.
- **Trận kế tiếp và theo dõi VĐV** (`946941a`, P19): `GET /public/players/:slug/upcoming` (tối đa 3 trận, LIVE trước; `null` khi VĐV không có hồ sơ công khai). Mục "Trận kế tiếp" trên hồ sơ với tự làm mới theo ngày thi đấu. Nút "Theo dõi" lưu trong trình duyệt (`localStorage`, không đăng nhập, tối đa 20 VĐV), chip "VĐV đang theo dõi" trên `/players`.
- **Lịch thi đấu của tôi và báo đổi lịch** (`85012dc`, P20): `GET /public/account/matches` (session, `no-store`) gồm trận LIVE/SCHEDULED và kết quả 7 ngày gần nhất của VĐV đã liên kết. Mục "Lịch thi đấu của tôi" trên `/account`. Ghi chú "Đổi giờ" / "Đổi bàn" theo từng trình duyệt (`kamito.seenSchedule`, tối đa 200 trận), không có email. Liên kết hồ sơ trong danh sách claim dùng `profileSlug` (`p-<UUID>`).

### Đổi
- `formatMatchTime` tiếng Việt in `dd/MM HH:mm` (trước: `HH:mm dd-MM`). Tiếng Anh giữ nguyên. Ảnh hưởng thẻ trận, bảng trận, sidebar, ô nhánh, lịch session và bảng TV. Chỉ là định dạng hiển thị, không đổi dữ liệu API.
- `API_DB_STATEMENT_TIMEOUT_MS` mặc định 15 000 ms cho API (`0` tắt). Worker vẫn 0.
- `57014` (quá `statement_timeout`) từ 409 `CONCURRENT_UPDATE_RETRY` thành 503 `DB_BUSY_RETRY` kèm `Retry-After: 2`.
- Dải kết quả làm mới khi bắt đầu, hủy bắt đầu và lưu tạm; trước đây chờ TTL.

### Breaking và lưu ý
- Migration `20261201100000_add_event_check_ins` tạo bảng mới. Chạy ngoài giờ thi đấu. Rollback: `DROP TABLE "EventCheckIn"`.
- Deploy client cùng lúc hoặc trước API, vì API mới gửi tag `players-list`.
- Trước ngày thi đấu, nâng `public.rateLimit.maxRequests` và làm preflight theo [vận hành ngày thi đấu](./matchday-runbook.md).
- Cảnh báo bận là gợi ý: hai lần bắt đầu gần như đồng thời có thể cùng không thấy cảnh báo.
- P19 và P20 không có migration. Dữ liệu theo dõi và ghi chú đổi lịch chỉ nằm trong trình duyệt; xóa dữ liệu trình duyệt thì mất, và không đồng bộ giữa các máy.
- Số đo tải chạy trên máy phát triển, chỉ tham khảo. Traefik và staging chưa kiểm.

> Các mục từ 2026-11-27 đến 2026-11-30 (match-day hardening nhóm A–E, liên kết VĐV, tài khoản người xem, trả nợ 2026-11-27) nằm ở [lưu trữ 2026-11](./project-changelog-archive-2026-11.md).

## 2026-11-26 — Admin-full-flow sau redesign; dọn dòng nợ cũ

Chưa commit. Đổi helper test, tài liệu và một chỗ trong API (E1 bên dưới).

- Admin-full-flow tám bước trên `localhost:5433/kamito_tt_phase12_test`, bản dựng production, cổng 3371–3373: desktop đạt 8/8 một lượt (60 lần làm mới trang công khai, chậm nhất 1380 ms), mobile đạt 8/8 hai lượt (chậm nhất 796 ms). Đóng backlog L4 và ô E2E của A8, A9, A10, C11. [Báo cáo](../plans/reports/tester-261126-1620-admin-full-flow-after-redesign.md).
- Sửa helper `apps/client/tests/admin-full-flow` (mức thấp, chỉ ảnh hưởng test): `pickOption` chờ option tải xong rồi mới dò bằng bàn phím, và chờ dropdown trượt xong rồi mới bấm; `amendResult` chờ ô điểm đầu được focus rồi mới gõ; `fillWin` giới hạn thời gian mỗi lần gõ. Bốn lượt ngày 2026-11-25 rớt vì các lỗi đua thời điểm này.
- Sáu lượt rớt còn lại không do redesign: worker Vitest thoát `0xC0000409` (T2), server mất kết nối hai lần (chưa rõ nguyên nhân), và API trạng thái tác vụ xếp hạng trả `completed` kèm `result: null` (E1).
- Sửa E1 (mức trung bình): `GET /admin/ranking/jobs/:id` đọc job trước, trạng thái sau bằng hai lệnh Redis; tác vụ xong giữa hai lần đọc thì admin báo dựng xong nhưng không mở được bản nháp vừa tạo. Nay đọc trạng thái trước (`ranking-enqueue.service.ts:73-74`); trường hợp xấu nhất còn lại là "chưa xong nhưng đã có kết quả", admin tự hỏi lại. Test hồi quy `ranking-enqueue.service.test.ts` rớt trước khi sửa, đạt sau khi sửa; API typecheck, lint, build exit 0.
- Chạy lại trên bản có sửa E1 và helper cuối: desktop 8/8 (chậm nhất 851 ms), mobile 8/8 (chậm nhất 913 ms). Đóng E1 và E3. Ghi nợ mới E4: admin coi 404 từ API trạng thái tác vụ là xong mà không có `snapshotId` (`snapshot-jobs-tracker.tsx:50-59`), có sẵn từ trước.
- Ghi nợ mới E2: dropdown chọn VĐV ở bước xem trước nhập Excel rộng 667 px trên màn 390 px.
- Roadmap và `scheduling.md`: gạch các dòng nợ đã xong từ trước (phase 09/10 đã commit `723c30b`, `a5d0128`, `92fe3c9`; năm mục UI phase 07 đã sửa, có dẫn file và dòng).

## 2026-11-25 — C11: kiểm lại production và dọn chuỗi dịch còn sót

- Form liên hệ lấy thông báo validation/429 từ dictionary vi/en, tái dùng success/error hiện có. Nhãn trang tin, trang video và ảnh thay thế thẻ tin dùng khóa dictionary. Không đổi locale coercion, giới hạn đầu vào, honeypot hoặc xử lý API.
- Hai màu hex cũ ở form liên hệ/nút phát video được thay bằng token có sẵn; giữ ngưỡng kiểm chất lượng C11.
- Root `pnpm build` đạt 9/9 task (8 cache; client build mới). Lượt production API dist 3421 / Next start 3422, CSP enforce, DB test riêng: 119 đạt/15 bỏ qua theo điều kiện môi trường/viewport/0 lỗi/0 flaky trong 134 ca liệt kê; 229,031 giây. Sáu ca CSP enforce đã chạy, không cộng số này vào lượt Next dev 113/21 bên dưới.
- Axe production 72 lượt không có violation mọi mức; target-size được kiểm cả 72 lượt. Kiểm tiếp sau sửa: client unit 188/188, kiểm in 9/9, root typecheck 14/14 và lint 9/9 task đạt; mọi exit 0.
- Lighthouse r01: bốn route bắt buộc đạt (home/BXH Performance 98, giải/nhánh 100; Accessibility/SEO 100). Danh sách giải tham khảo 99/100/100; trang trận 100/100/92 thiếu `meta-description`, runner sáu route chưa đạt. Giữ nguyên ngưỡng và bằng chứng lỗi.
- Đã bổ sung description/OG/Twitter trang trận từ dictionary vi/en và dữ liệu công khai, TBD khi chưa biết người đấu; regression trước sửa 3 lỗi/12 đạt, sau sửa + parity 16/16 đạt. Client typecheck/lint/build exit 0. Focused hai spec trên build cuối 56/12 đạt, 0 lỗi/flaky; full 119/15 và unit 188 là trước sửa metadata.
- Lighthouse cuối bốn route bắt buộc đều 100/100/100; danh sách giải và trang trận tham khảo 99/100/100, cả sáu `runtimeError=null`. Log focused vẫn có assertion native Windows `UV_HANDLE_CLOSING` dù Playwright exit 0; giữ T2 mở, không gọi log sạch.
- A8 L1/L2 đạt trên Chromium/Firefox/WebKit và sáu bàn thật ở 1280 px; các lượt harness thất bại được giữ trong [báo cáo](../plans/reports/tester-261125-a8-browser-gates.md). Đã lưu 28 ảnh client; mới đối chiếu 7 ảnh chính với 10 frame Figma. Chưa chạy admin-full-flow sau redesign, chưa mở đủ ảnh/PDF. Báo cáo C11 (báo cáo chưa từng được commit; số liệu ở [nhật ký 261125](./journals/261125-client-final-gates.md)); [nhật ký](./journals/261125-client-final-gates.md).

## 2026-11-25 — Redesign theo Figma, đợt 2: admin A2, A7–A9, bảng nháp đổi chỗ; site công khai C6–C10; C11 rà mobile và cổng kiểm

Plan: [261125-0951-figma-ui-redesign-admin-client](../plans/261125-0951-figma-ui-redesign-admin-client/plan.md). Commit: `4a23d31` (API và shared), `66cc931` (admin), `1ca5582` (client), `136b10b` (báo cáo, review, tài liệu). Báo cáo từng phase và hai vòng review (3 và 4) ở `plans/reports/*-261125-*`.

- **Admin**
  - A2 Tổng quan: số giải đang diễn ra, trận chờ hôm nay và quá giờ, VĐV đang hoạt động, bảng trận chờ có phân trang server, hoạt động gần đây (`GET /admin/dashboard/summary`, `GET /admin/dashboard/pending-matches`). Trang `/settings` có thêm trình sửa cho setting hai ngôn ngữ, menu và mạng xã hội.
  - A7 Bốc thăm: "Đổi chỗ" hai VĐV trong bảng nháp (`POST /admin/draws/:id/swap-group-members`, audit `draw.swapGroupMembers`, hoán cả trận vòng bảng đã sinh); cảnh báo cùng CLB gợi ý dùng nút này.
  - A8 Lịch thi đấu và A9 Nhập kết quả theo Figma; tên bàn dùng `displayName`, chỉ khi rỗng mới ghi "Bàn {mã}".
- **Site công khai**
  - C6 Trang giải: hero đầy đủ ở Tổng quan, hero gọn ở các tab còn lại; thẻ trận, nội dung thi đấu, lịch theo ngày.
  - C7 Nhánh đấu: ô trận có CLB, điểm từng ván, bàn · giờ, trạng thái, link "Chi tiết", dòng "Thắng → …"; tiêu đề vòng kèm ngày; cột "Vô địch"; chú thích; trên điện thoại chỉ hiện một vòng theo `?round=N` (nhiều nhánh con dùng `round<nhánh>`), kèm thẻ "Vòng sau". Bảng đấu dạng thẻ mỗi bảng.
  - C8 Trang trận: bảng điểm hai bên, thông tin bàn/ca/giờ, tóm tắt, "Đường đến trận này", cột bên (trận tiếp theo, trận cùng vòng/bảng); tab Trận dạng bảng từ 1024 px.
  - C9 Hồ sơ VĐV: hero tối, thắng–thua, bảng kết quả (từ 768 px), giải đã tham dự. Không hiện năm sinh (luật riêng tư).
  - C10 Bảng xếp hạng: mỗi dòng là một `<details>` có chi tiết điểm theo giải, nhãn "Sắp hết hạn", chọn bảng theo tab.
- **Setting mới** (sửa trên `/settings`, có mặc định, có audit): `dashboard.liveEventLimit` (5), `dashboard.recentActivityLimit` (6; 0 ẩn khối), `public.matchRelatedLimit` (4, 1–12), `ranking.pointsGuidePageSlug` (rỗng thì ẩn link "Cách tính điểm"). `event.defaultTimezone` được dùng thêm làm múi giờ "hôm nay" của site công khai. Cache tag: không thêm tag mới ở đợt này; `round`, `ranking` không vào khóa cache và không vào canonical.
- **C11 (client)**
  - Thẻ "Vòng sau: Bán kết · 15/03" cuối nhánh trên điện thoại (dữ liệu thật: tên vòng kế và ngày sớm nhất của vòng đó; ẩn ở vòng cuối).
  - Hero gọn không còn đặt huy hiệu hạng giải trong `<h1>` (tên truy cập của `<h1>` bị dính "Hệ thống giải KamitoTên giải").
  - Điểm trong dòng xếp hạng bọc `<strong>` lại (test seed API đọc `<strong>137</strong>`).
  - Test e2e: axe quét 18 route × vi/en × hai viewport; kiểm 390 px không tràn ngang cho 10 route; canonical bỏ `round`, `ranking`; ca nhánh chạy theo viewport (điện thoại mở `?round=3`).
- **Kiểm chứng** (DB test `kamito_tt_phase12_test`, Next dev + API chạy từ mã nguồn, cổng 3413/3414, workers 1, retries 0)
  - Playwright toàn bộ: **113 đạt, 21 bỏ qua theo viewport (desktop 54 đạt/13 bỏ qua; mobile 59 đạt/8 bỏ qua), 0 lỗi, 0 flaky**.
  - Axe: 72 lượt quét (18 route × vi/en × desktop/mobile), 0 vi phạm ở mọi mức.
  - Client: typecheck, lint sạch; unit 188/188; `test:print` 9/9. Root `pnpm typecheck` 14/14, `pnpm lint` 9/9.
  - Chưa chạy: build production, Lighthouse, `admin-full-flow` (cần bản dựng và cổng riêng 3371–3373).

## 2026-11-25 — Redesign theo Figma, đợt 1: admin A1–A6, A10–A11; site công khai C1–C5

Plan: [261125-0951-figma-ui-redesign-admin-client](../plans/261125-0951-figma-ui-redesign-admin-client/plan.md). Báo cáo từng phase và hai lượt review ở `plans/reports/*-261125-*`.

- **Admin**
  - Shell mới: sider tối có icon, header trắng với breadcrumb và thông tin người dùng. Tên trên sider đọc từ setting `site.name`.
  - Danh sách giải có tab vòng đời kèm số đếm từ server (`GET /admin/events/lifecycle-counts`), chip lọc đang áp dụng và cột số lượt đăng ký.
  - Trang giải có header với các thao tác, thanh "Tiến độ chuẩn bị" 5 bước (`GET /admin/events/:id/progress`), tab đổi tên và pill nội dung.
  - Tab Nội dung thi đấu theo dạng bảng có số đăng ký và số hạt giống.
  - Tab Danh sách đăng ký: nhập Excel 3 bước ngay trong tab, `?import=` giữ lượt nhập khi tải lại trang, gợi ý cách sửa cho từng dòng lỗi. Tìm kiếm thêm theo mã VĐV và CLB.
  - Quy tắc điểm: báo lỗi ngay tại ô, mỗi ô đã sửa hiện "trước: n", thanh thay đổi chưa lưu dính đáy, card thời hạn theo từng BXH.
  - Bảng xếp hạng mới ở `/rankings`: KPI, so sánh với kỳ trước (`GET /admin/ranking-snapshots/:id/summary`), lọc "có thay đổi", chốt kỳ có xác nhận và step-up.
  - "Kỳ trước" thống nhất là bản đã chốt mới nhất khác bản đang xem. Với bản đã chốt, chỉ tính các bản chốt trước nó. Một BXH được chốt nhiều kỳ trong cùng một ngày.
- **Site công khai**
  - Token màu mới và primitive dùng chung (StatusPill, SectionHeading, InitialsAvatar, PillNav dạng tab).
  - Header có menu lấy từ setting `site.nav.items` và nút đăng ký (ẩn khi chưa có URL). Wordmark header và footer hiển thị tên site từ setting.
  - Ticker kết quả dạng thẻ, không tự chạy; footer có giới thiệu ngắn và mạng xã hội (ẩn khi trống).
  - Trang chủ mới: hero, trận đang và sắp diễn ra, giải sắp tới, tin tức, top VĐV. Số mục mỗi khối lấy từ setting.
  - Danh sách giải nhóm theo tháng, lọc trạng thái bằng pill, lịch tháng. Nút "Xem lịch & kết quả" chỉ hiện khi giải đã có trận công khai (`hasPublicMatches`).
- **API công khai và setting**
  - Khối `display` trong `/public/site`.
  - Setting mới, sửa được trên `/settings`: `site.nav.items`, `site.socialLinks`, `site.tagline`, `site.registrationUrl`; `site.name` giờ cũng sửa được ở đây.
  - Khối `display` thêm `rankingPointsGuideSlug` (`ranking.pointsGuidePageSlug`), `matchRelatedLimit` (`public.matchRelatedLimit`) và `timezone` (dùng lại `event.defaultTimezone`).
  - Cache tag bổ sung:
    - Đổi tên hoặc mã buổi thi đấu thì làm mới mọi trang trận trong buổi.
    - Sửa bàn thì làm mới trang VĐV của hai bên (chỉ trận thuộc giải đã công bố).
    - Publish và unpublish bốc thăm thì làm mới danh sách giải.
  - Chi tiết ở [cache-revalidation.md](./cache-revalidation.md) và [public-site.md](./public-site.md).
- **Kiểm chứng**
  - typecheck 14/14, lint 9/9.
  - Unit test: ui-tokens 8, shared 116, admin 71, client 135.
  - API unit và e2e chạy trên DB test `kamito_tt_phase12_test`.
  - Kiểm trên trình duyệt ở 1440 và 390: không tràn ngang, axe 0 lỗi.
- **Còn mở**
  - A2, A7–A9 và C6–C11.
  - Playwright e2e và Lighthouse chưa chạy lại.
  - Q5: worker chưa trả mã lỗi import, gợi ý cách sửa đang dựa trên câu chữ của thông báo.

## 2026-11-25 — Trả nợ admin UI, kiểm trang chưa audit, T1 (chưa commit)

- Focus admin đổi sang xanh navy `#0F285D` thay cho đỏ thương hiệu (ô nhập, Select, DatePicker, nút; viền 2 px) để không lẫn với trạng thái lỗi (`packages/ui-tokens/src/antd-theme.ts`).
- Lịch thi đấu kéo thả được bằng bàn phím: Space nhấc trận, phím mũi tên chuyển sang ô gần nhất theo hướng, Space/Enter thả, Esc hủy. Enter vẫn giữ cách chọn trận rồi chọn ô (`schedule-keyboard-drag.ts`).
- Trang Cài đặt: tab có thay đổi chưa lưu hiện chấm cam, cạnh nút Lưu ghi "Có thay đổi chưa lưu"; rời trang thì hỏi "Ở lại / Bỏ thay đổi", đổi tab thì không hỏi. `useUnsavedGuard` thêm tùy chọn `allowSamePath`.
- Trang tạo/sửa: thay nút mũi tên (quay lại lịch sử trình duyệt) bằng link "← <tên danh sách>" về đúng danh sách (`components/crud-page.tsx`, `back-link.tsx`). Nút tạo thống nhất icon + và chữ "Thêm …" ("Tạo giải" → "Thêm giải", "Viết bài" → "Thêm bài viết").
- Drawer menu mobile tự đóng khi màn hình rộng qua breakpoint lg, có `aria-label`.
- Hết 4 loại cảnh báo console: `ColorPicker disabledAlpha`; Refine `useForm` edit thiếu `id`; antd "useForm not connected" (search form của `useTable` và form trang sửa lúc đang tải — gắn qua `FormInstanceHost`); "There may be circular references" khi mở modal thêm buổi (`setFieldValue` → `setFieldsValue`). Kiểm 17 route: 0 cảnh báo theo dõi.
- Hộp thư liên hệ: bảng dùng `useTableScroll`, cột tin nhắn có độ rộng cố định.
- `turbo.json`: task `test` khai `passThroughEnv`, gọi `turbo run test` trực tiếp không còn bị lọc `DATABASE_URL`/`REDIS_URL`/`S3_*`.
- Test admin-full-flow: selector drawer `.ant-drawer:visible` → `.ant-drawer-open`.
- Kiểm trên trình duyệt với `localhost:5433/kamito_tt_phase12_test` (dữ liệu thử gắn tag, đã dọn): kéo nhà tài trợ bằng chuột + bàn phím; trang sửa bài viết/video/trang tĩnh/nhà tài trợ và drawer liên hệ ở 1440/390; toàn bộ admin dưới `RESULTS_OPERATOR`; bull-board (ADMIN 200, ẩn danh 401, operator 403); không còn nhảy layout khi mở modal.
- Sau code review: Cài đặt so giá trị không phụ thuộc thứ tự key và lấy lại giá trị API đã lưu (trim) nên dấu "chưa lưu" không kẹt sau khi lưu (kiểm trên trình duyệt); kéo lịch bằng bàn phím chỉ thả vào ô đang đè lên, Tab là hủy (test 8/8); `ColorHexField` cắt alpha về `#RRGGBB`; trang sửa bỏ nút "Danh sách" trùng với link quay lại; `turbo.json` thêm 7 biến env còn thiếu (`APP_ENV`/`NODE_ENV` đã có trong `globalEnv`, dry-run xác nhận). Còn lại cho đợt làm lại giao diện theo Figma: focus sáng trên sider tối, kiểm kéo lịch bằng bàn phím trên trình duyệt.
- Kiểm: admin typecheck/lint/build, test 37/37; ui-tokens test 4/4; toàn repo typecheck 14/14, lint 9/9.

Bằng chứng: [nợ còn mở](../plans/261111-1512-kamito-table-tennis-tournament-platform/open-debts-backlog.md), [code review](../plans/reports/code-reviewer-261125-open-debts-admin.md).

## 2026-11-24 — CI, audit admin 1440/390, nợ phase 07

- GitHub Actions đạt lần đầu cả 3 job: run `45337885843` (commit `0f9bba3`). Lượt trước đó lộ thêm 3 lỗi chỉ có trên Linux, đã sửa: guard zip bomb đẩy khối 64 KiB nên fflate nở 64 MiB một lần (giảm còn 256 byte; đo trong container node:24 alpine, RSS tăng 128 MiB → 7 MiB); fixture tên công khai phụ thuộc collation DB; smoke admin thiếu `UPLOAD_MAX_IMAGE_BYTES`/`IMPORT_MAX_FILE_BYTES`.

- CI: test chạy `turbo --env-mode=loose` (strict mode lọc mất `DATABASE_URL`/`REDIS_URL`); DB CI đổi thành `kamito_tt_ci_test` + `MIGRATE_CONFIRM_TARGET` để qua chốt an toàn e2e; thêm bước build `@kamito/db` + `seed:config` sau `migrate deploy` (seed import `dist/`, không commit).
- CI: `next build` của client dùng `tsconfig.build.json` (loại `tests/`), image client không còn type-check fixture import `packages/db/dist`. `pnpm typecheck` vẫn kiểm cả test.
- Test: `public-rate-limit.test.ts` cố định đường in-memory khi có `REDIS_URL`; `imports-commit-guards` khớp log đã ẩn message lỗi (`safeErrorSummary`, phase 12).
- Admin 390: menu thành Drawer có nút "Mở menu" trên header, tự đóng khi chọn; desktop menu sticky. Trang nhập tỷ số gom một cột tóm tắt dưới `sm`. Bảng dùng `useTableScroll` (`max-content` dưới md) cho 28 bảng. Menu nội dung xếp chồng giới hạn 40vh, hiện mã nội dung. Cài đặt chia tab theo nhóm (`?group=`). Bộ lọc list lấp hàng trên điện thoại. Trận chưa xếp lịch ghi "Chưa xếp lịch". Nội dung cùng `order` sắp theo mã có số tự nhiên (MS-2 trước MS-10).
- Đổi chữ "session" thành "buổi thi đấu"/"buổi" theo trang công khai: nhãn admin, thông báo lỗi API (sessions, scheduling), cột Excel xuất lịch, nhãn setting; kéo nhà tài trợ giữ trục dọc, không bị khung cuộn che; `InputNumber addonAfter` → `suffix`.
- Test mới: `match-reopen-group-winner-through-bye.e2e-spec.ts` — nhất bảng qua BYE vào R2, mở lại trận bảng gỡ cả BYE lẫn R2 rồi xếp lại. Đường Q → BYE không xảy ra được vì engine cấm suất vòng loại cạnh BYE (`knockout-generator.ts:66`, `derive-matches.ts:133`).
- Kiểm (DB CI tạm `localhost:55432/kamito_tt_ci_test`, không `.env`): API 113 file / 678 test đạt (chia 4 shard; shard 3–4 lần đầu dính crash native Windows `0xC0000409`, chạy lại đạt); client 100, worker 44, shared 104, engine 230; lint 9/9, typecheck 14/14; build image client Docker đạt. Audit trình duyệt kiểm lại 64 route × 1440/390: tràn trang 0, gãy chữ 0, request lỗi 0.
- DB dev local: áp 2 migration CMS (`20261119090000_add_content_cms`, `20261119151407_add_content_english_fields`) sau khi được xác nhận.

Bằng chứng: [audit UI](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/ui-audit-261124-admin-1440-390.md), [checklist hạ tầng](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/infra-preflight-checklist-261124.md), [code review](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/code-reviewer-261124-ci-and-admin-mobile.md).

## 2026-11-24 — Phase 12: E2E tám bước đạt, sửa admin mobile (commit 53828a7, 2d810a7)

- Fix: tab Danh sách hiện nhiều ô "Thêm VĐV" sau re-render do `AddEntryForm` và `EntryTable` trùng React key (`entries-tab.tsx`).
- Fix: admin tràn ngang ở 390 px — thêm `scroll={{ x: true }}` cho 29 file bảng antd còn thiếu.
- Fix: tab Danh sách/Bốc thăm/Lịch xếp side panel lên trên nội dung dưới breakpoint md (`side-menu-layout.tsx`); desktop giữ hai cột, panel lịch vẫn sticky.
- Kiểm: admin typecheck/lint/build, test 29/29; Playwright luồng tám bước trên dịch vụ local thật đạt desktop + mobile cùng build cuối, cleanup về 0.

Bằng chứng: [full UI flow](../plans/261111-1512-kamito-table-tennis-tournament-platform/reports/tester-261120-full-ui-flow.md).

## Lưu trữ

- [project-changelog-archive-2026-11-12-to-2026-11-20.md](./project-changelog-archive-2026-11-12-to-2026-11-20.md): các mục phase 01–12 từ 2026-11-12 đến 2026-11-20. File đã đóng, không thêm mục mới.
- [project-changelog-archive-2026-11.md](./project-changelog-archive-2026-11.md): các mục từ 2026-11-27 đến 2026-11-30 (match-day hardening, liên kết VĐV, tài khoản người xem). File đã đóng, không thêm mục mới.
