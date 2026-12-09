# Review phát hành wave 9 — 2026-12-09

**Kế hoạch thực hiện: APPROVED.** **Code wave 9: READY, 9.5/10.** Không phát hiện Critical, High hoặc Medium mới chặn merge trong phạm vi review tĩnh. Việc merge vẫn cần kết quả xác minh của tester; báo cáo này không xác nhận browser suite mới đã đạt.

## Phạm vi

- Base `1fb0edeaf45b050c32d15e4415be5456ecaa0e4c`; candidate `e8a2b435f13f2541dc0c500d0c64647d48012d48` (`v9/int`). 158 file, +3.908/−406 dòng; không đổi dependency/lockfile.
- Đọc kế hoạch thực hiện `cook-261209-priority-execution.md`, phase 09a/09b/09c, review từng lane và gate ngày 09/12. Kiểm trực tiếp đường dữ liệu có rủi ro: locale/auth/settings, ELO engine/loader/transaction, snapshot/public/cache và sport dictionary.
- Review đối kháng: thử các giả định sai quanh payload cache cũ, cờ tắt, đổi phương pháp, kỳ đã công bố, kết quả không hợp lệ, thứ tự số thực, cấu hình đồng thời, tham số snapshot thiếu và migration rollback.

## Kết quả xác minh

| Mục | Bằng chứng trực tiếp trên candidate |
|---|---|
| H1 admin i18n đã sửa | `defineCopy` lấy kiểu từ `vi`, `en: NoInfer<T>`; runtime test còn kiểm key của map lồng nhau |
| M1/M2/M3 admin đã sửa | Card dùng một text node trong `Space`; vế vi dùng các hằng hiện có; lưu/reset `admin.englishEnabled` gọi `loadCurrentUser(true)` và invalidate identity |
| Cờ tắt và API cũ | `loadCurrentUser` chỉ bật khi field bằng `true`; false/missing xóa lựa chọn lưu và trả locale về vi. Mục đổi ngôn ngữ chỉ hiện khi cờ bật |
| H1/H2 ELO đã sửa | Board và preview truyền `snapshot.method`; summary/rows chọn kỳ trước cùng phương pháp; publish giữ mặc định any-method để diff revalidation đúng |
| M1/M3 và N1–N4 ELO đã sửa | Worker chọn kỳ PLACEMENT/ELO riêng; previous unit ranks lọc PLACEMENT; chọn Đôi loại ELO; nhãn inline/EN record/test đã sửa trong `81bfee9a` |
| ELO đúng phạm vi | Chỉ OFFICIAL đơn của giải không hủy và kết thúc trước asOf; engine bỏ WALKOVER/DISQUALIFIED/BYE/voided/thiếu bên/cùng VĐV, RETIRED cần ít nhất một ván |
| ELO tính và ghi ổn định | Điểm trước giải dùng cho mọi trận trong giải; thứ tự ID dùng so sánh code-unit; làm tròn khi xuất; DRAFT được thay trong transaction có advisory lock |
| Không đổi kỳ đã công bố | Worker ghi phương pháp/tham số lên snapshot; public ranking, home, player profile đọc từ snapshot; các phép sửa list không ghi lại kỳ |
| Payload cũ | Sport thiếu/lạ về TABLE_TENNIS; client thiếu `method` về nhãn PLACEMENT; `matches/wins` là tùy chọn và qua whitelist serializer |
| Migration | Hai migration chỉ thêm, default bằng hành vi cũ; có SQL rollback; schema/type shared khớp. Không tự chạy rollback trong review này |

## Kiểm mới đã chạy

- `git diff --check 1fb0edea...e8a2b435`: exit 0.
- `git diff --name-only ... -- '**/package.json' pnpm-lock.yaml`: không có dependency/lockfile thay đổi.
- Node probe đọc dictionary của base bằng `git show`, nạp **hàm sport filler thật** từ candidate và so toàn bộ key cũ: **vi 728/728 và en 728/728 chuỗi giữ nguyên**, mỗi locale thêm 10 key ELO; **0 token sport chưa thay**. Probe không ghi file.
- Candidate worktree không có thay đổi chưa commit tại lúc kiểm.
- Không chạy lại build, API e2e hay browser trong vai reviewer. Gate đã lưu được dùng làm bằng chứng lịch sử; tester của lượt phát hành chịu trách nhiệm xác minh mới, đặc biệt ELO Playwright 10 case.

## Giới hạn đã chấp nhận, không chặn merge

1. **Low — snapshot thiếu tham số ELO do ghi ngoài worker.** Migration không có CHECK ràng buộc method với hai cột tham số; serializer có thể lấy fallback từ list nếu snapshot ELO bị null. Worker hiện luôn ghi đủ, trigger kỳ đã công bố giữ bất biến. Đây là L1 đã ghi nhận ở review 09b, không phải đường lỗi mới của candidate.
2. **Low — PATCH cấu hình đồng thời.** Hai PATCH tách biệt có thể cùng kiểm against `existing` cũ, để lại ELO + unitTableEnabled=true. Worker vẫn bỏ bảng đơn vị cho ELO nên không sai điểm; public có thể hiện switch tới bảng đơn vị rỗng. L2 đã được chấp nhận trong review 09b; cần khóa dòng hoặc CHECK nếu yêu cầu bảo đảm tuyệt đối các tổ hợp cấu hình.
3. **Info — tài liệu trạng thái chưa đồng bộ.** Header phase 09 còn ghi gate chờ, review/developer report ban đầu còn lỗi đã sửa; Git và candidate mới hơn. Cần PM/docs sync trong lượt này, không dùng các dòng cũ làm trạng thái phát hành.

## Kết luận vận hành

Đủ cơ sở review code để gộp wave 9 sau khi tester xác minh các kiểm cần thiết. Chưa coi đây là nghiệm thu staging/production hoặc cho phép bật ELO trên dữ liệu thật. Theme 05b vẫn phụ thuộc lựa chọn của user; admin EN là MVP, sport hiện chỉ có bóng bàn.

## Review bản sửa phát hành sau merge wave 9

**READY, 9.5/10.** Phạm vi diff làm việc trên `main` `9193c5aa`: dependency override/lock, workflow và ba file desktop. Không có finding mới chặn commit. Theme A chỉ được review kế hoạch riêng, chưa nằm trong kết luận code này.

- Dependency: override `exceljs>unzipper` lên 0.12.4; API/worker vẫn ExcelJS 4.4.0. Đối chiếu trực tiếp GitHub advisory GHSA-2756-j7rr-9464 và npm: phạm vi ảnh hưởng ≤0.12.3, bản vá đầu tiên 0.12.4. `pnpm why unzipper --recursive` chỉ có một bản 0.12.4 cho cả hai app.
- Lockfile probe: importer không đổi; snapshot giữ lại duy nhất đổi là ExcelJS (đổi con unzipper). 85 package bị bỏ đều thuộc cây unzipper cũ; sáu package thêm là bản vá và các dependency của nó. Không có refresh package không liên quan.
- Kiểm mới reviewer: `pnpm audit --audit-level high --json` exit 0, 0 high/critical (4 moderate, 1 low còn lại); full actionlint 1.7.7 **có ShellCheck** exit 0; `git diff --check` exit 0. Không hạ ngưỡng audit hoặc tắt kiểm shell.
- Workflow: đổi cả phủ định `! curl ... | grep ...` và `! docker run ...` thành điều kiện `if ...; then exit 1; fi`, giữ ý nghĩa phát hiện secret trong config và migration phải từ chối target sai. Biến vòng lặp không dùng đổi `_`; giữ 30 lần thử.
- Test câu hỏi đăng ký: helper lấy `aria-controls` từ đúng combobox rồi scope tới popup chứa listbox đó, click option hiển thị theo title. Không dùng `first()`/`nth()`, không nới strict matching hoặc bỏ assertion.
- CSS trọng tài: chỉ áp hàng nút trong `.heldAlert` khi chiều cao ≤700px. `nowrap`, hai nút co đều, nhãn cho xuống dòng bên trong và `min-width:48px`; quy tắc `min-height:48px` cũ giữ nguyên. Không đổi action hoặc luồng giữ điểm.
- Hồi quy mới ép phông `DejaVu Sans, monospace` và giữ nguyên toàn bộ assertion hình học/scroll/target cũ; thêm kiểm không tràn ngang, không cắt chữ. Đọc raw `fixed-focused-regression.log`: **10/10 đạt, 0 skip, exit 0**. Đọc proof trước/sau: cột 250 → 213,71875px với CSS cũ; CSS cuối giữ cột 250px, hàng giữ điểm 144px, nút cao 52,28125px. Syntax của hai browser spec và diff check đều đạt.
- Tương thích dependency do tester xác nhận riêng: worker import 35/35 (5 file), API import/export 70/70 (8 file), typecheck/build API+worker đạt trên DB test riêng; không thay cho toàn bộ CI remote.

GitHub CI trên commit sửa cuối vẫn cần kết quả riêng. Không gọi lượt CI trước đó xanh chỉ vì các focused test mới đã đạt.

## Review cô lập đăng nhập public fixture sau CI `eb40207f`

**READY 9,5/10**, lead review diff ba file fixture/config/regression; không blocker. `TRUST_PROXY_HOPS=1` chỉ nằm trong môi trường server do Playwright khởi động. Mỗi lần helper tạo admin gửi một RFC1918 IP riêng, theo cùng cách AuthTestKit; giữ endpoint đăng nhập thật, assertion 200, cookie và cleanup. Không sửa limiter hoặc giá trị mặc định sản phẩm, không xóa counter của fixture khác.

Regression xác nhận sáu session có sáu IP đã lưu khác nhau và từng user được dọn; cùng một IP vẫn trả 401 ở năm attempt đầu rồi 429 có Retry-After dương. Repro trước sửa là năm HTTP 200 rồi 429; sau sửa sáu HTTP 200. Tester chạy production affected Playwright **26/26**, không skip/retry, cùng typecheck/lint/diff exit 0. Xem [báo cáo](debugger-261209-ci-client-login-isolation.md). Rủi ro còn lại: test proxy là mô hình local; không thay nghiệm thu forwarded headers trên staging. CI toàn bộ trên HEAD cuối cần kết quả riêng.

## Review sửa Node release-health sessions

**Root static review: READY 9.5/10; kiểm local đã đạt.** Phạm vi ba file: `packages/shared/src/error-tracking.ts`, unit tương ứng và `apps/api/test/error-tracking.e2e-spec.ts`. Lỗi lộ ra khi CI có `GITHUB_SHA`: SDK 11.13.0 tự nhận release và gửi process session, trong khi local không có release nên session bị SDK bỏ.

- Callback integrations giữ default error handlers, bỏ `ProcessSession`, thay `Http` bằng public API `httpIntegration({ sessions: false })`, thay strict `OnUnhandledRejection`. Kiểu options đối chiếu trực tiếp bản SDK đang cài; không loại bỏ toàn bộ defaults hoặc hạ SDK.
- API collector tự đặt release cố định và restore env. Giữ các kiểm error-only/sentinel; thêm kiểm không cài `ProcessSession` và không có session aggregate sau HTTP + flush. Trước product fix regression **2 fail/2 pass**, sau **4/4**.
- Fresh results: shared **440/440** (60 file), API collector **4/4**, ba env repro sau sửa đều exit 0. Build shared/API/worker/client và typecheck API/worker/client đạt; lint spec, whitespace và invisible guard exit 0.
- Negative control SDK thật: bật lại HTTP sessions trên cấu hình đã bỏ process sessions phát hai envelope `sessions`; cấu hình cuối không phát envelope cho request không lỗi. Không dùng mock để thay bằng chứng hành vi này.
- Raw và chi tiết: `debugger-261209-sentry-release.md`, artifacts `test-results/priority-ci-desktop-261209/sentry-*`. Kết quả review chỉ áp dụng diff Sentry này. CI remote trên final commit vẫn cần lượt mới; CI `eb40207f` còn lỗi API/client đã được ghi nhận.
