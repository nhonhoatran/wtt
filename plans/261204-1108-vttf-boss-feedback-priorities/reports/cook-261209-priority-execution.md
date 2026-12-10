# Cook ưu tiên — wave 9, theme 05b và nghiệm thu phát hành

Ngày 2026-12-09. User đã yêu cầu “ok cook các việc ưu tiên” sau báo cáo tiến độ; phạm vi gồm gộp/push wave 9, theme 05b và các bước nghiệm thu chạy được trên hạ tầng hiện có.

## Kế hoạch thực hiện

- [x] Review lại trạng thái wave 9 `e8a2b435`, diff và bằng chứng gate; kiểm thay đổi mới/rủi ro còn mở trước merge (9,5/10, không blocker).
- [x] Tester xác minh gate gần nhất; bổ sung lượt ELO production 10/10, 0 retry, exit 0 trên candidate chính xác.
- [x] Gộp wave 9 vào main, push không force, xác nhận remote (`9193c5aa`); GitHub CI đã khởi động.
- [x] Theme 05b: A “Quốc gia” đã QA/review local, commit `6a14e852` và gộp/push `main` `ed743f1f`; CI follow-up vẫn mở.
- [x] Kiểm cấu hình hiện có và rehearsal local: 47 migration, drift hai nhóm có dữ liệu, backup/restore đạt trên DB test riêng; staging chưa có target để nghiệm thu.
- [x] Project-manager sync tất cả phase có bằng chứng; docs/journal và plan đã commit `366c88c2`, `b5176df0`, gộp/push cùng theme.

## Ranh giới vận hành

- Không sửa dữ liệu production hoặc tự tạo thông tin môi trường chưa có. Staging cần target và credential thật nếu cấu hình hiện có chưa chỉ ra.
- Bí mật chỉ nạp trong process khi cần; không in credential, không commit file env/artifact test.
- Theme mới giữ CLASSIC mặc định; ELO và admin EN giữ giá trị mặc định theo phase 09.
- Báo cáo tiến độ trước đó `plans/reports/pm-261209-1356-project-progress.md` là đầu ra của phiên trước, giữ lại và đưa vào commit tài liệu phù hợp.

## Bằng chứng đầu vào

- `v9/int` `e8a2b435`, clean; `main` `1fb0edea`, remote `main` `b9aecec5`.
- Gate `tester-261209-v9-integration-gate.md`: xanh sau sửa spec và focused rerun; không có lượt full-suite mới sau các sửa spec.
- Đầu phiên kế hoạch 05b có ba phương án; user đã chọn A “Quốc gia” trong phiên này.

## Tiến độ và kết quả

Wave 9 đã gộp/push `9193c5aa`, tree khớp candidate đã kiểm. Báo cáo: [review](code-reviewer-261209-priority-release.md), [tester](tester-261209-priority-release.md), [Git](git-manager-261209-priority-release.md).

## Mở rộng có căn cứ: hai lỗi chặn CI hiện tại

GitHub run `48205819398` (main trước wave 9) có hai job đỏ: `build-test` tại `pnpm audit --audit-level high` và desktop `admin-full-flow` tại `pnpm test:admin-browser`. Docker, public Playwright, mobile full-flow và secret scan đã đạt. Đây là việc kiểm tra phát hành trong phạm vi ưu tiên đã duyệt, không triển khai thêm tính năng.

### Dependency audit: chẩn đoán và kế hoạch

Scout: API và worker cùng dùng ExcelJS 4.4.0; ExcelJS kéo `unzipper ^0.10.11`, lock hiện 0.10.14. `pnpm audit --audit-level high --json` tái hiện exit 1: GHSA-2756-j7rr-9464, high, ảnh hưởng unzipper ≤0.12.3. Metadata GitHub advisory và npm xác nhận bản vá 0.12.4. App đọc workbook bằng stream ExcelJS, không trực tiếp giải nén đường dẫn, nhưng dependency vẫn không qua cổng phát hành.

- [x] Review kế hoạch sửa dependency.
- [x] Thêm override có phạm vi `exceljs>unzipper: 0.12.4` vào `pnpm-workspace.yaml`, cài/cập nhật lock bằng pnpm; không nới ngưỡng audit hay bỏ qua advisory.
- [x] Xác nhận chỉ dependency liên quan thay đổi; audit đạt, 0 high/critical (4 moderate, 1 low còn lại).
- [x] Tester: worker import 35/35, API import/export 70/70, typecheck/build API+worker đạt trên DB test riêng.
- [x] Review 9,5/10, commit/push `3be6444e`.

### Desktop CI

- [x] Debugger lấy raw CI log: popup đăng ký không scope đúng combobox; phông Linux làm hàng nút held xuống dòng và thu hẹp cột điểm. Kế hoạch sửa đã review.
- [x] Sửa nguyên nhân, giữ assertion cũ và thêm hồi quy phông rộng: 10/10 focused browser, exit 0; review 9,5/10. Commit/push `eb40207f`.
- [ ] Theo dõi GitHub CI trên commit sửa cuối.

Workflow đã sửa kiểm lỗi shell trong `abaec8ac`; full actionlint 1.7.7 có ShellCheck exit 0. Ba commit đã push bình thường lên `origin/main` `eb40207f`. [CI lịch sử](https://github.com/nhonhoatran/wtt/actions/runs/48268422878) đã kết thúc failure; focused tests không đổi kết luận đó. Kết quả sau tích hợp theme nằm ở phần cập nhật cuối.

### CI sau `eb40207f`: chẩn đoán và kế hoạch bổ sung đã review

Audit, image và mobile full-flow đạt. Log thật chỉ ra thêm hai nguyên nhân độc lập:

1. API collector giữ yêu cầu chỉ gửi lỗi; SDK tự thêm ProcessSession/HTTP session khi `GITHUB_SHA` cung cấp release. Repro 4/4 khi không release, 3/4 khi có release. Sửa shared Node options để bỏ ProcessSession và tắt HTTP session, giữ các default error integrations và OnUnhandledRejection strict. Bổ sung regression ép release, giữ assertion không có envelope session/transaction.
2. Public fixture đăng nhập ADMIN thật nhiều lần qua cùng loopback IP, vượt đúng giới hạn 5/60 giây. API không tin X-Forwarded-For với cấu hình test cũ. Cô lập IP cho mỗi fixture và đặt một proxy hop trong Playwright local server config, theo mẫu AuthTestKit; không sửa giới hạn sản phẩm. Chứng minh sáu fixture độc lập đăng nhập đạt và IP giống nhau vẫn bị 429 ở lần thứ sáu.

- [x] Scout và chẩn đoán bằng raw log; lead review hai kế hoạch trên trước triển khai.
- [x] Sentry: repro theo release, shared 440/440, API collector 4/4; shared build, ba app typecheck và API/worker build đạt; negative control HTTP session chứng minh cấu hình tắt có hiệu lực.
- [x] Public fixture: repro trước/sau, giữ login/cookie assertion và giới hạn thật; production affected Playwright 26/26, 0 retry/skip; typecheck/lint/diff đạt.
- [ ] Review hai diff, commit/push và xác minh CI trên HEAD cuối gồm theme.

Hai diff đã review READY 9,5/10 và commit `1788dc64` (Sentry), `c51dc608` (fixture); đã vào `main` và push cùng theme `ed743f1f` ngày 10/12. CI mới còn lỗi forecast/font độc lập, được theo ở mục dưới.

### Theme A

Theme đã hoàn tất QA/review production-local `run20-final` và gộp/push `ed743f1f`. Các lượt runner lỗi ban đầu vẫn giữ như bằng chứng lịch sử, không cộng với lượt đạt.

### Follow-up CI 10/12

[Run 48362898708](https://github.com/nhonhoatran/wtt/actions/runs/48362898708) kết thúc failure: `build-test` tại forecast fixture phụ thuộc thời gian qua nửa đêm TP.HCM, `client-e2e` tại font-stability vi/390 trên Linux. Bốn job image/secret/admin desktop/admin mobile đạt. Bản sửa fixture `6384f46a` và CSS `a92000d9` đã qua QA production-local và review 9,5/10 trên source cuối: API 17/17, unit 40/40, build 8/8, browser 37 đạt + 1 skip có chủ ý, font delta 0, diagnostic 8/8, axe 72 audit không vi phạm, print 9/9 và 9 Lighthouse report đạt. `run04` dừng ở config diagnostic phụ trợ; `run05-tail` hoàn tất phần còn lại trên cùng hash source, không đổi sản phẩm. Còn CI tích hợp trên HEAD phát hành; chưa có CI mới xanh. [Tester cuối](tester-261210-ci-fixes.md), [cook hiện tại](cook-261209-theme-and-ci-continuation.md), [PM](pm-261210-ci-follow-up.md).
