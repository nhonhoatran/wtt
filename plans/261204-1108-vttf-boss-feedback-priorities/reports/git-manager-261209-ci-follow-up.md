# Git/CI follow-up — 2026-12-09

Ba commit sửa phát hành đã được normal-push từ `main` lên `origin/main`. Remote đã xác nhận HEAD `eb40207feb48b45737ae360d03e9bea56213ca30`. CI trên HEAD này kết thúc **failure**; desktop đã xanh, nhưng hai lỗi API/client mới cần follow-up ở dưới. Không có kết luận toàn bộ CI xanh.

## Phạm vi và commit

Base: `9193c5aa81908d95b9b31c80f00c645bdaf0fea8` (wave 9 đã merge). Chỉ stage đúng sáu file source/config đã được reviewer chấp nhận **READY 9.5/10** trong `code-reviewer-261209-priority-release.md`; các thay đổi README, docs, plans và report khác giữ nguyên ngoài index.

| Commit | Nội dung | File |
|---|---|---|
| `3be6444e8232afbb980de139ba6c5b47b2165a5e` | `fix(deps): override vulnerable ExcelJS unzipper` | `pnpm-workspace.yaml`, `pnpm-lock.yaml` |
| `abaec8acbc3752b514cc9d7371bad6c93e6940b2` | `fix(ci): make shell failure checks explicit` | `.github/workflows/ci.yml` |
| `eb40207feb48b45737ae360d03e9bea56213ca30` | `fix(admin): preserve compact umpire actions across fonts` | CSS trọng tài, regression phone fit và selector câu hỏi đăng ký |

Mỗi nhóm đã kiểm tên file staged, `git diff --cached --check` và scan secret trên dòng thêm trước commit. Không phát hiện secret thật; workflow chỉ chứa lại fixture `u:p@db.invalid` đã có ở base để kiểm migrate từ chối target sai. Không force-push, reset, stash hoặc thay đổi worktree khác. Index trống sau ba commit. GitHub issue search cho unzipper/actionlint/umpire trong repo trả 0 issue liên quan.

## Bằng chứng kiểm tra

- Kiểm mới full actionlint **1.7.7, có ShellCheck mặc định**: exit 0, ngày 09/12 lúc 16:11:23 +07. Raw artifact: `test-results/priority-ci-desktop-261209/actionlint-final.log`.
- Reviewer đã kiểm audit 0 high/critical và thay đổi lock đúng cây unzipper; không hạ ngưỡng audit. Vẫn còn 4 moderate/1 low, không gọi là hết vulnerability.
- Bằng chứng tester được đọc lại trước commit: `fixed-focused-regression.log` **10/10**, không skip, exit 0; dependency compatibility worker **35/35** và API import/export **70/70**, typecheck/build API + worker đạt. Không chạy lặp lại các suite đã đạt chỉ để tạo thêm log.
- `git push origin main` thành công; `git ls-remote origin refs/heads/main` khớp SHA cuối.

## CI remote

- Run: [48268422878](https://github.com/nhonhoatran/wtt/actions/runs/48268422878), trigger `push`, created `2026-12-09T09:12:52Z`.
- HEAD: `eb40207feb48b45737ae360d03e9bea56213ca30`.
- Trạng thái cuối: **completed / failure**, job cuối xong `2026-12-09T09:46:57Z` (16:46:57 +07), tổng từ trigger 34 phút 05 giây. Run trước trên wave 9 vẫn là failure; không dùng focused pass để đổi lịch sử đó.
- Workflow có `concurrency.cancel-in-progress: true`; push HEAD tiếp theo có thể hủy run này. Nếu vậy phải theo run của HEAD mới trước khi kết luận phát hành.

Theme A đang QA ở worktree riêng, chưa nằm trong ba commit trên. Staging/production và nghiệm thu thiết bị thật thuộc các gate riêng.

## Follow-up sau kết quả test remote

CI `eb40207f` qua audit, lint và typecheck nhưng phát hiện hai lỗi mới: API collector nhận thêm session khi SDK tự nhận `GITHUB_SHA` làm release; client fixture dùng chung IP làm ba ca mobile nhận 429. Root điều phối chẩn đoán/test/review riêng, rồi yêu cầu tạo hai commit sau **chưa push** để chờ tích hợp theme/docs:

| Commit | Nội dung | Phạm vi |
|---|---|---|
| `1788dc64ce7b673ed47abcedc0f5cba5c6e14f37` | `fix(observability): disable Node release-health sessions` | Shared Node wrapper + unit + API collector spec |
| `c51dc60897abd784cad52ee80063d0fd195f83da` | `test(client): isolate temporary admin login limits` | Playwright config + content-admin helper + isolation spec |

Root review tĩnh từng nhóm **READY 9.5/10**. Shared **440/440**, API collector **4/4**, typecheck/build shared/API/worker/client, kiểm HTTP session thật có negative control đạt cho nhóm Sentry. Root xác nhận nhóm client **26/26** và bằng chứng trước/sau. Mỗi nhóm chỉ stage đúng ba file, kiểm secret + whitespace trước commit; chỉ các fixture mật khẩu ngẫu nhiên và tên biến `password` hợp lệ bị pattern rộng bắt, không có secret thật. Index đã trống lại; docs/plans/reports giữ unstaged. Kết quả CI của `eb40207f` không được áp sang hai commit chưa push này.

## Kết quả cuối từng job trên `eb40207f`

| Job | Kết luận | Thời gian | Bước lỗi nếu có |
|---|---|---|---|
| secret-scan | SUCCESS | 14 giây | — |
| docker-images | SUCCESS | 3 phút 16 giây | — |
| admin-full-flow (mobile) | SUCCESS | 7 phút 42 giây | — |
| admin-full-flow (desktop) | SUCCESS | 34 phút 03 giây | — |
| build-test | FAILURE | 12 phút 59 giây | `pnpm test`: Sentry collector, 1 API test fail; audit/lint/typecheck đã qua |
| client-e2e | FAILURE | 10 phút 54 giây | 3 mobile setup sign-in nhận 429; 291 test đạt, 36 skip, 2 không chạy |

Snapshot API cuối: `test-results/priority-ci-desktop-261209/ci-48268422878-final.json`. Raw hai job lỗi: `remote-build-test-eb40207f.log`, `remote-client-e2e-eb40207f.log`. Khi anonymous API hết quota theo IP, monitor chuyển sang request có auth bằng credential helper trong memory; không ghi hoặc in credential. Desktop SUCCESS là xác minh remote cho fixes selector + compact font layout đã push. Hai nhóm follow-up cần full CI mới sau push final HEAD.
