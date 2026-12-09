# Phase 05b — review trước tích hợp

**2026-12-09 22:02 +07 — Static READY 9,5/10, không có Critical/High mới. Gate phát hành vẫn mở vì Lighthouse/CLS và nghiệm thu runtime chưa hoàn tất.** Không dùng điểm review tĩnh để đóng phase hoặc bỏ qua kiểm thử.

## Phạm vi và phương pháp

- Worktree `F:/wtt-wt/v5-p05b`, base `9193c5aa`; đã đọc toàn bộ source diff, file mới và plan/decisions, đối chiếu review M1 trước đó.
- Đọc `apps/client/AGENTS.md` và tài liệu Next cài kèm về `next/font`, viewport, layout và cache. Không đổi source, không mở service hay chạy lại bộ test/build của tester.
- Đối chiếu thêm hai commit `main` `1788dc64` (Sentry) và `c51dc608` (fixture đăng nhập). Source không giao nhau với theme. `pnpm-lock.yaml`/`pnpm-workspace.yaml` của worktree hiện khớp `eb40207f`, không phải dependency drift mới.
- Kiểm mới: `git diff --check` exit 0; đọc CSS build thật, bảng Lighthouse đã lưu và renderer print. Adversarial validation được trao đổi với agent `release_debugger`; chưa có finding source có bằng chứng ngoài các gate bên dưới.

## Kết quả review

| Phạm vi | Kết luận |
|---|---|
| Setting/API | Chỉ enum `CLASSIC`/`NATIONAL`; mặc định CLASSIC; dùng registry/quyền ADMIN/audit hiện có. Giá trị CSS tùy ý bị schema từ chối; `/site` chỉ thêm trường allowlist. |
| Payload/cache cũ | `display.theme` optional; thiếu/lạ/API tạm lỗi dùng CLASSIC. Tag `settings` tiếp tục được invalidation khi sửa setting. |
| CLASSIC/admin | Mọi giá trị token cũ giữ nguyên, chỉ thêm `shadow.card=none`; CSS NATIONAL có selector riêng. CLASSIC không gắn thuộc tính/class font NATIONAL. `antd-theme.ts` và admin không đổi. |
| M1 TierBadge | Đã đóng. CLASSIC giữ nguyên shape/style inline; màu chữ NATIONAL tính từ đúng palette. Năm caller đều là Server Component; request cache của `getSiteConfig` tránh gọi mạng theo từng thẻ. |
| Font | CSS build tự host; `preload:false`; variable font NATIONAL chỉ gắn khi được chọn. Built variable bao gồm fallback metric do Next tạo. Kiểm runtime CLASSIC không tải file NATIONAL vẫn là gate của tester. |
| Viewport/PWA | Viewport, manifest, offline HTML dùng palette hiện tại. Nội dung offline tham gia hash worker nên đổi theme tạo cache version mới; policy không cache trang/API/tài khoản được giữ nguyên. |
| Async print harness | `renderToReadableStream` + `allReady` giải quyết async Server Component hợp lệ; không thay component bằng mock markup. Vẫn kiểm đủ số trận, overflow, chiều cao sheet và số trang PDF; spy bảo đảm không có network fetch. |
| Supply chain | Không có thư viện/font CDN runtime mới. Dependency override chỉ là bản vá unzipper đã được review trên main. |

## Gate phải đóng trước merge

1. **Lighthouse/CLS — chưa đạt.** Bảng raw `test-results/p05b-national-261209/run06-core/theme-browser/site-theme-NATIONAL-mobile-Lighthouse-release-audit-desktop/lighthouse/summary.json` có home 98/100/100, event **83**/100/100, draws 88/100/100, ranking 96/100/100. Event thấp hơn ngưỡng performance 85. Tester/debugger đang tách nguyên nhân font fallback và việc stream hero. Không tăng ngưỡng hoặc gọi lượt này xanh.
2. **Worker lifecycle.** Chẩn đoán có NATIONAL cache đúng nội dung nhưng worker mới chờ navigation HTML đang stream của worker cũ kết thúc. Test đóng/mở lại controlled page trong **cùng browser context/storage**, rồi kiểm controller/cache/offline/recovery thật là hợp lệ. Không xóa cache/context, không vô hiệu stream ở sản phẩm để qua test. Docs cần nói rõ cập nhật worker có thể chờ vòng đời document, không hứa đổi ngay mọi tab đang mở.
3. **Print NATIONAL.** Lượt print 9/9 hiện là kiểm parity CLASSIC, vì harness cố ý dùng CLASSIC + Archivo. Cần kiểm thêm bản in một route NATIONAL thật trước khi khẳng định font/theme mới không gây tràn hoặc chia giấy sai; không cần chạy lại CLASSIC đã đạt.
4. Tester hoàn tất report runtime, xem screenshots vi/en 390/1440 và giữ các số pass/fail/skip theo từng lượt. Source mới do sửa CLS cần review diff bổ sung trước tích hợp.

## Ghi chú nhỏ

- `manifest.webmanifest` giữ `max-age=300`: browser có thể giữ màu manifest cũ đến 5 phút; đây là cửa sổ cache đã chấp nhận, không phải lỗi invalidation tag.
- `layout-shift-diagnostic.spec.ts` chỉ ghi chẩn đoán/đợi thời gian, chưa có assertion hồi quy CLS. Giữ nó trong artifact không commit, hoặc thay bằng test hồi quy có ý nghĩa sau khi xác định nguyên nhân; tránh chạy diagnostic thừa trong mỗi lượt CI.
- Chưa có lý do thay `display:swap`, bật preload NATIONAL vô điều kiện hoặc hạ scope axe/Lighthouse. Bất kỳ sửa font nào phải giữ bằng chứng CLASSIC không tải NATIONAL.

## Dấu vết snapshot source

SHA-256 lúc review: layout `C1ACAF4FA1EF5D0F60073C62453851904089D597A0FA03B561A904C1AA2ED462`; TierBadge `5B075839F561A5A7622AA8B9C4554FA701491C13B6A635944E10EDC971803CCE`; site-themes `9D37EF8E2C7B8E0EB757B5C362C74B829E391C8283AC26457784051CCF771094`.

Không có finding Critical/High/Medium source mới được xác nhận. Kết luận merge cuối cần report QA và review hẹp của mọi sửa source tiếp theo; staging và thiết bị thật là các cổng riêng của chương trình.

## Bổ sung sau cold-layout diagnosis — M2 đang mở

Tester đã có bằng chứng so trên cùng build với latency 150 ms, 200 KB/s, CPU 4×: CLASSIC CLS 0; NATIONAL khoảng **0,2672**. Status pill lúc dùng fallback nằm ở hàng hai (`x16,y162`), font thật lên cùng hàng (`x296,y131`); hero đẩy container từ `y372` lên `y341`. Arial có trên máy; hero đã tồn tại trước swap. Hai giả thuyết thiếu Arial và async hero stream không phải nguyên nhân ở lượt này.

**M2 — blocker nghiệm thu performance, mức Medium:** generated fallback của Be Vietnam Pro phóng Arial lên `size-adjust:110.36%`, khiến hàng badge đổi số hàng trước/sau font swap. File cấu hình: `apps/client/src/app/[locale]/layout.tsx:30`. Cần sửa và đo lại; snapshot static READY ở trên không phải chấp thuận merge qua M2.

Review kế hoạch sửa tối thiểu: Next Google API chỉ hỗ trợ `adjustFontFallback` boolean; `declarations` custom metric chỉ thuộc `next/font/local`. Candidate được chấp nhận để **đo thử trước sửa**: thêm `adjustFontFallback:false, fallback:['Arial']` riêng Be Vietnam Pro, giữ `display:'swap'`, `preload:false`, class biến có điều kiện và Archivo hiện tại. Tester so chiều rộng/chiều cao plain Arial 100% với font thật ở 390/412, vi/en; chỉ chọn candidate nếu không đổi hàng/khối và lượt cold CLS/Lighthouse chứng minh đạt. Không chỉnh CSS output sinh ra, không đoán metric hoặc giữ chiều cao bằng số pixel tùy ý. Nếu candidate không đạt thì đánh giá fallback đã preload (Archivo) hoặc bố cục badge có quy tắc, theo bằng chứng tiếp.

### Kế hoạch sửa được duyệt sau đo 16 tổ hợp

Plain Arial không đủ: compact hero vi/412 có 380 px khả dụng, trước swap tier 173,4 + gap 12 + tên giải 206 = 391,4 px nên xuống hàng; font thật 175,4 + 12 + 192,4 = 379,8 px lại vừa hàng, tạo chuyển động 27,8 px. Không thay font options dựa trên candidate này.

**Duyệt kế hoạch source trước triển khai:** chỉ NATIONAL ở `@media screen and (max-width:767px)` có grouping rõ: overview `.badges` là grid hai cột, status pill chiếm hàng riêng và `justify-self:start`; compact `.compactTitle` thành cột với `align-items:flex-start`, gap 8 px. Giữ font fallback do Next sinh, preload, CLASSIC, desktop và print hiện tại. Giới hạn grid/item để nhãn dài không đẩy viewport. Đây là sửa quy tắc bố cục gây đổi số hàng theo độ rộng font, không đặt chiều cao dự trữ bằng số pixel đoán.

Trước đóng M2: tester inject CSS trước paint để kiểm vi/en 390/412 overview/draws với font giữ rồi thả; kiểm overflow/nhãn dài và breakpoint 768/desktop, sau đó build thật và chạy cold CLS + Lighthouse đúng ngưỡng. Screenshot 390/1440 xác nhận thay đổi mobile vẫn theo thiết kế A. Chỉ kết luận ổn định trong phạm vi đã đo; không hứa zero CLS cho mọi chuỗi tùy ý.

### Phạm vi residual font swap

Simulation sau sửa grouping có 8/8 tổ hợp fixture thật 390/412 vi/en overview/draws ổn định, 16/16 ca tên ngắn/dài không tràn. Một tiêu đề dài thực tế ở vi/390 vẫn từ 4 dòng fallback (132 px) thành 3 dòng font thật (99 px): `Giải vô địch bóng bàn Quốc gia năm 2027 tranh Cúp VTTF`. Đây là font-swap line-wrap còn lại, khác lỗi nhóm badge đổi hàng đã chẩn đoán.

Không yêu cầu mọi chuỗi tùy ý giữ cùng số dòng khi plan yêu cầu `display:swap`/không preload. Tuy nhiên tên giải dài này sát phạm vi sử dụng thực tế nên phải có **một lượt cold production đo CLS/Lighthouse thật** sau build sửa. Số 33 px là hình học, chưa tự xác định giá trị CLS. Chấp nhận residual có ghi rõ phạm vi nếu CLS ≤ 0,1, Lighthouse vẫn ≥ 85/90/95 và không clipping; nếu vượt thì M2 tiếp tục mở, chưa duyệt merge. Không đánh dấu vô điều kiện câu “CLS không tăng” từ test chỉ kiểm tên fixture ngắn.

### Review visual track sizing trước source

Đã xem ảnh `run15-structural-boundary/.../390-vi-overview-long.png`: track tier `max-content` chiếm gần hết chiều rộng, event type bị xếp một ký tự mỗi dòng. Không chấp nhận kết luận “không overflow” là đạt visual.

Kế hoạch được điều chỉnh trước sửa: track tier `minmax(0,1fr)`, track type dùng intrinsic width có trần (candidate `fit-content(40%)`), item `justify-self:start`, `min-width:0`, `max-width:100%`, `overflow-wrap:anywhere`. Nhãn type ngắn giữ chiều rộng tự nhiên; nhãn dài không chiếm cả viewport. Tester phải mô phỏng lại 8 tổ hợp fixture và cả tên tier/type dài để kiểm semantics track. Nếu bố cục hai cột không ổn định hoặc chữ bị cắt thì chuyển grouping một cột ba hàng trên mobile là lựa chọn đơn giản, được phép trong theme A; không áp trần độ dài schema mới chỉ để qua layout.

## Scoped re-review source cuối trước runtime

Đã xem `run18-fit-content/.../390-vi-overview-long.png`: tier hai dòng đọc được, type đủ một dòng, status ở hàng riêng; không còn cột một ký tự. Simulation báo 8 tổ hợp short ổn định và 16 short/long không tràn. Đây là bằng chứng prototype; kết quả build thật vẫn do tester xác minh tiếp.

Source `.event-hero.module.css` thêm đúng 24 dòng, file 195 dòng: NATIONAL `@media screen` ≤767, grid `minmax(0,1fr) fit-content(40%)`, status chiếm hàng riêng, compact title thành cột; không fixed height, không đổi font options. Selector không áp CLASSIC/desktop/print. **Scoped source READY 9,5/10.**

Đã đọc toàn bộ các test bổ sung: frozen-font kiểm trạng thái chưa tải → tải thật và content delta ≤0,5 px; tên cố định giữ trường hợp compact near-wrap tái hiện được; tên dài kiểm riêng readability. NATIONAL print dùng route/browser/font thật trên A4/A3. Worker test đóng document nhưng giữ nguyên context/cache/registration và vẫn kiểm offline + online recovery. Lighthouse release test giữ ngưỡng 85/90/95, thêm CLS ≤0,1 (gồm tiêu đề dài) và normal-theme delta ≤0,01. Không phát hiện assertion bị nới để che lỗi.

Kiểm mới: `git diff --check` exit 0; bốn file CSS/font-stability/Lighthouse/runtime không có ký tự Unicode Format, variation selector hoặc surrogate. M2 chưa đóng cho tới raw runtime mới chứng minh đạt; mọi code thay sau snapshot này cần re-review hẹp.
