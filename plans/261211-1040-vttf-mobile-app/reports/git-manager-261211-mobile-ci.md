---
date: 2026-12-11
role: git-manager
branch: feat/mobile-dev-continuation
source_commit: 63291803c7decaa895984081c95667afd3eb5a9e
pull_request: 1
ci_run: 48808890114
status: source-pushed-draft-pr-open-ci-running
---

# Mobile M1/M2 — Git và CI

Đã commit và push source CI sau review độc lập **APPROVED 9,5/10**, không còn Critical/Important. [Draft PR #1](https://github.com/nhonhoatran/wtt/pull/1) mở vào `main`; [CI 48808890114](https://github.com/nhonhoatran/wtt/actions/runs/48808890114) đang chạy trên đúng SHA `63291803c7decaa895984081c95667afd3eb5a9e`. Chưa có kết luận CI. Báo cáo này ghi lượt khởi đầu; lượt sau khi cập nhật tài liệu cần đối chiếu HEAD riêng.

## Đóng gói

| Commit | Phạm vi |
|---|---|
| `06f19e19` | Source M1/M2 app, API/gateway, cấu hình và test từ phiên dev |
| `4bb4d939` | Tài liệu, kế hoạch và bằng chứng dev |
| `63291803` — `ci(mobile): validate exports and real scoring flow` | Sáu file CI/runner/checker, +250 dòng |

Đã fetch `origin/main`; nền vẫn `aef8bb69`, là ancestor của nhánh app. Merge nền vào feature trả `Already up to date`. So sánh remote `origin/main...origin/feat/mobile-dev-continuation` có 146 file, +13.313/-159 dòng, gồm các commit app hiện có. Tìm issue liên quan mobile không có kết quả; không gắn issue không liên quan vào PR.

Chỉ stage sáu file source CI được giao: `.github/workflows/ci.yml`, `package.json` và bốn script mới. Giữ report/plan/docs chưa stage để đóng gói riêng sau khi đồng bộ. Không đưa `.env`, credentials, generated bundle, `node_modules`, test receipt, log hay screenshot vào commit. Checkout chính và các worktree khác không bị stage hoặc sửa bởi nhiệm vụ Git này.

## Kiểm tra trước push

- Quét pattern theo phạm vi 146 file thay đổi/source hiện hành: 145 file text, **0 high-confidence credential hit**, **0 đường dẫn env/key riêng tư**. Từ khóa password/token/secret nằm trong runtime plumbing, test và cấu hình CI giả lập. Không xuất giá trị nhạy cảm trong log quét.
- `gitleaks` không có trên PATH; đây là kiểm tra nội dung theo phạm vi, không phải chứng nhận quét toàn lịch sử. Job secret-scan remote vẫn là cổng riêng.
- Sáu file trong index dùng LF, hash index bằng working tree tại thời điểm commit. `git diff --cached --check` và `pnpm check:invisible` đạt sau khi stage toàn bộ file mới.
- GitHub credentials chỉ được dùng trong bộ nhớ tiến trình để gọi API; không ghi vào file hay in ra. PR body đọc từ file ignored để giữ đúng xuống dòng; trước create có kiểm PR cùng head để tránh tạo trùng.

Kiểm thử được giao cho tester/reviewer riêng, không chạy lại bởi git-manager: root script 74 pass/0 fail/1 skip có chủ đích trên Windows; runner backend thật 1/1; export Web/iOS/Android và kiểm origin/secret đạt; target sai/cổng bận bị từ chối trước tạo resource. Chi tiết: [tester](tester-261211-mobile-ci.md), [review cuối](code-reviewer-261211-mobile-ci.md), [review kế hoạch](code-reviewer-261211-ci-plan.md).

## Còn mở

1. Đóng gói tài liệu/plan/report sau đồng bộ và push sớm để CI chạy trên HEAD cuối.
2. Lấy kết luận CI Linux/Node 24 cho đúng HEAD; không dùng CI nền web thay CI source app.
3. Nghiệm thu Android/iPhone/iPad thật, HTTPS staging, SecureStore/lifecycle/accessibility, bản cài ký và store. M3/M4 vẫn mở.

Không merge `main`, deploy, migration DB hay ký/phát hành app trong nhiệm vụ Git này.
