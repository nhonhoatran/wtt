---
title: VTTF — app iOS và Android, người xem và trọng tài trên dev
status: in-progress
progress: "M1 7/10; M2 implementation 7/7, verification 6/7, external 0/2 (13/16); CI correction 7/8, exact full root exit 0 and source review approved 9.5/10; final docs/journal/Git complete, five commits pushed at 08:27:11 UTC through 198df2ef with remote matching; same-source docs receipt follow-up and new-SHA CI pending; M3a design approved 1/13 with implementation pending; M4 pending"
priority: P1
effort: large
tags: [mobile, expo, umpire, offline]
created: 2026-12-11
branch: feat/mobile-dev-continuation
base: main aef8bb69
blockedBy: []
blocks: []
---

# App VTTF

Người dùng yêu cầu tiếp tục các yêu cầu đầu tiên của app theo `sep-thuan.txt` sau phần web. File chốt làm app riêng tên VTTF, Việt/Anh, ưu tiên giải Quốc gia, xem công khai không bắt đăng nhập, phát triển cuốn chiếu để demo. M1 người xem đã có code/local; ngày 11/12 người dùng đồng ý tiếp tục M2 trọng tài trên dev theo [kế hoạch chi tiết](phase-m2-dev-umpire.md). Code hiện tại ở `F:/wtt/.worktrees/mobile-dev`, kế thừa M1 từ worktree gốc `C:/Users/Midomax/.codex/worktrees/94ad/wtt`; giữ [báo cáo M1 gốc](reports/implementation-and-validation.md) làm bằng chứng lịch sử.

API web nền đã trên `main`; [CI nền `aef8bb69`](https://github.com/nhonhoatran/wtt/actions/runs/48509719239) đạt **6/6**. Snapshot remote do lead đọc lúc **06:29 UTC ngày 12/12**: nhánh app đã push tại `3bfffdf1`, [PR #1](https://github.com/nhonhoatran/wtt/pull/1) còn draft/chưa merge, [CI `48922324643`](https://github.com/nhonhoatran/wtt/actions/runs/48922324643) đạt **6/7**, chỉ `build-test` lỗi placement. [Cổng sửa CI](phase-m2-ci-placement-stability.md) nay có exact `pnpm test` **exit 0**, **06:41:53–07:07:56 UTC** trên source cuối, DB `_test`/Redis riêng: engine **632**, shared **483**, client **629**, mobile **86**, ranking **89**, ui-tokens **40**, worker **165**, admin **379** đều đạt; API **1880 đạt/2 opt-in skip**, Node scripts **74 đạt/1 Windows skip**. Bảy source hash và env không đổi; các lượt lỗi trước giữ làm lịch sử. Quality/review/finalize/Git và CI SHA sửa mới được chốt riêng; staging/production và thiết bị thật còn mở. [Đồng bộ hiện hành](reports/project-manager-261212-1540-cook-auto.md).

## Các đợt

| Đợt | Phạm vi | Trạng thái |
|---|---|---|
| M1 | Nền Expo, cổng API chỉ đọc, Việt/Anh, giải/lịch/trận/live/nhánh/bảng/BXH/VĐV | Code/local 7/7; nghiệm thu 7/10, còn native/accessibility/staging. Nhánh đã push, chưa merge |
| M2 | [Trọng tài trên dev](phase-m2-dev-umpire.md): tài khoản được cấp, trận được phân, GAME/POINT, finish/confirm, xung đột và offline queue | **13/16** nghiệm thu dev; sửa CI **7/8**: root/quality/review/docs/journal/Git hoàn tất, năm commit đã push tới `198df2ef`; CI SHA mới chờ kết quả. `3bfffdf1` 6/7 là lịch sử; native/staging còn mở |
| M3 | [M3a tài khoản public đã xác minh, claim và QR hội viên](phase-m3-athlete-account-and-membership.md); enrollment/thông báo/deep link là phần sau | **1/13** là duyệt thiết kế **9,5/10**, implementation chưa bắt đầu; **9** mục dev và **3** cổng ngoài local còn mở. Không tính duyệt kế hoạch là tính năng đã có |
| M4 | Cài trên Android/iPhone/iPad, cấu hình danh tính app, package ký, TestFlight/internal track, phát hành | Chưa triển khai; cần môi trường HTTPS và tài khoản/chứng chỉ của chủ app |

## CI follow-up — 2026-12-12

- CI ban đầu `48808890114` trên `63291803` có 5/7 job đạt; `mobile-browser` lỗi vì job thiếu ba biến timeout/cache bắt buộc, còn `build-test` lỗi do audit quyền nhận nhầm route đăng nhập mobile là public ngoài danh sách cho phép. Các sửa lỗi đó đã được đẩy lên `aefe9523` trong PR nháp #1.
- Runner mặc định ba biến timeout/cache và audit allowlist đúng route sign-in đã push trong `aefe9523`. Kiểm local lịch sử của phần này: contract **2/2**, permission/auth/umpire API **30/30**, browser/backend thật **1/1 với 16 bước**, review độc lập duyệt.
- [CI `48919519835`](https://github.com/nhonhoatran/wtt/actions/runs/48919519835) trên `aefe9523` bị hủy sau push kế tiếp. Trước khi hủy, `build-test` lỗi high audit `GHSA-2756-j7rr-9464` qua `unzipper` ≤0.12.4; các job browser/Docker/secret/client/admin mobile đã đạt. Không còn trạng thái desktop đang chạy ở lượt hiện hành.
- Commit **`3bfffdf1` đã push** scoped override `exceljs>unzipper` và lockfile lên **0.12.5**. Audit high và bốn test ExcelJS reader đã đạt local trong lượt dependency; không dùng kết quả lịch sử đó thay kiểm chứng lần sửa scheduling.
- Lượt lịch sử trước bản sửa [CI `48922324643`](https://github.com/nhonhoatran/wtt/actions/runs/48922324643) trên `3bfffdf1` đã kết thúc: **6/7 job đạt**, chỉ `build-test → pnpm test` lỗi. Ca 26 bảng × 3 suất + 25 suất tốt nhất mất 1159,5 ms, vượt 1000 ms; sweep BYE 143 hình dạng × 40 seed hết timeout 5000 ms.
- [Kế hoạch sửa placement CI](phase-m2-ci-placement-stability.md) chạy engine riêng trước các package khác, tuần tự file engine và chia sweep thành 143 ca. Giữ đủ **5720 draw**, forced sets, ngân sách **200/1000 ms** và timeout mặc định. Review độc lập **9,5/10**, không Critical/Important; entrypoint engine mới đạt **632/632, 49 file**, không skip/retry. [Review tiếp tục](reports/code-reviewer-261212-cook-resume.md) xác nhận source không đổi và đủ suite đúng một lần.
- Root lịch sử đầu **exit 1**, API **1877 đạt / 3 lỗi / 2 skip**, do fixture S3 thiếu bucket; [sửa fixture](reports/debugger-261212-job-health-readiness.md) khôi phục health/job-health **9/9**. Root resume tiếp **exit 1**, API **1874 đạt / 1 lỗi / 7 skip**: heuristic nhận đuôi số của UUID và publishing guard từ chối namespace test sai. Không sửa guard hoặc E2E assertion; sửa namespace/bucket của runner và [heuristic CCCD](reports/code-reviewer-261212-final-source.md), regression đỏ **32/43**, xanh **43/43**.
- Root isolated **06:32:46–06:33:59 UTC**, **exit 1**: engine **632/632**, worker **164/164 test body** nhưng một file lỗi teardown `PlayerClaim_playerId_fkey`. [Chẩn đoán ownership](reports/debugger-261212-worker-fixture-ownership.md) và [review thiết kế](reports/code-reviewer-261212-worker-fixture-plan.md) chốt scope `CLAIM_EXISTING` theo registration owned; regression baseline **4 đạt/1 lỗi**, bản sửa focused hai file **12/12** (06:41:23–06:41:26 UTC), không mock/skip/retry hoặc xóa claim của suite khác.
- [Tester](reports/tester-261212-ci-final-validation.md) hoàn tất exact `pnpm test` trên source cuối ở `placement-ci-261212-final-verified`, **06:41:53–07:07:56 UTC**, **exit 0**; target `kamito_tt_mobile_ci_final_verified_test`, Redis DB4 **ban đầu** 0 key, literal `kamito-tt:test`, bucket/readiness đạt và **7 source hash/env không đổi**. Node script tail đạt **74/75**, một Windows skip có sẵn; API **1880/1882**, hai timing opt-in skip có sẵn. Tất cả test thực thi đạt, đủ suite đúng một lần và **5720 draw**. After-state vẫn còn fixture/audit rows và Redis keys trong target riêng; không tuyên bố cleanup sạch. Các lượt lỗi/gián đoạn giữ nguyên như lịch sử.
- Final quality có full typecheck **15/15**, build **10/10**, audit high exit 0, **0 high/critical**; targeted lint đủ năm file có đúng một nợ baseline không đổi, không lỗi mới. [Review source cuối](reports/code-reviewer-261212-ci-local-complete.md) **9,5/10**, **0 Critical/Important**. Checklist M1+M2 giữ **20/26**; workflow sửa CI **7/8** và M3a **1/13** (chỉ thiết kế) theo dõi riêng. [Git receipt](reports/git-manager-261212-ci-local-complete.md): năm commit push **08:27:11 UTC** tới `198df2ef6b49873abf53c4e15032f8ef3e5997db`, remote khớp, tree/index sạch tại receipt, Gitleaks **0 finding** cả năm nhóm; sáu source hash giữ nguyên. Docs/journal/finalize hoàn tất; bản docs follow-up ghi receipt này giữ cùng source. CI **7/7 đúng SHA mới** vẫn chờ, không gọi CI cũ 6/7 là kết quả candidate hiện hành. Native/staging/bản cài ký và M4 tiếp tục mở.

Chi tiết hiện hành: [PM toàn kế hoạch](reports/project-manager-261212-1540-cook-auto.md), [tester](reports/tester-261212-ci-final-validation.md), [review source placement/CCCD](reports/code-reviewer-261212-final-source.md), [preflight](reports/debugger-261212-final-runner-preflight.md). [PM snapshot trước](reports/project-manager-261212-1342-cook-auto.md), [PM tiếp tục trước](reports/project-manager-261212-cook-resume.md), các báo cáo placement/readiness và CI trước giữ làm lịch sử; những mô tả root cũ đang chạy không phải trạng thái hiện hành. Dependency `unzipper` 0.12.5 đã push trong `3bfffdf1`.

## M1 — tiêu chí

- [x] Workspace `apps/mobile`, package ghim phiên bản, Metro hỗ trợ pnpm, Expo Doctor 20/20.
- [x] Tên/icon VTTF, Việt/Anh lưu trên thiết bị; không bắt đăng nhập.
- [x] Giải/tìm kiếm/phân trang; tổng quan, phiên/bàn, trận và chi tiết.
- [x] Nhánh chính/vòng loại/hạng ba, bảng/suất tốt nhất, BXH và hồ sơ/lịch sử VĐV.
- [x] Tỷ số live, retry/backoff, hủy poll khi blur/background; thông báo khi không cập nhật được.
- [x] API mobile công khai chỉ đọc allowlist trên Next.js; không lộ khóa SSR/route ghi; test route, rate limit, null/503 và hồ sơ gộp. M2 dùng prefix staff xác thực riêng.
- [x] Kiểm preview Chromium: 12 bước tại điện thoại/tablet; dữ liệu thật local và live POINT giả lập riêng.
- [ ] Chạy thử native Android/iPhone/iPad và xác nhận deep link bằng app đã cài.
- [ ] Kiểm screen reader/phông lớn và bàn phím native.
- [ ] Đưa cổng mobile lên dev/staging, nghiệm thu kết nối từ điện thoại trong mạng thực tế.

## Giới hạn và quyết định

Dùng backend/schema hiện có, thêm adapter xác thực và API trọng tài mobile; không migration mới. M2 dùng lại `competition-engine`, quyền/luật/phiên và write service hiện có; không đưa secret vào biến `EXPO_PUBLIC_*` hoặc Redis/S3/Node runtime vào bundle. Không sao chép màn web bằng WebView. Bài CMS đầy đủ và livestream mở trình duyệt hệ thống trong đợt đầu.

M1 chỉ giữ dữ liệu đọc trong bộ nhớ và báo chưa cập nhật khi mạng lỗi; không hứa xem offline sau khi đóng app. M2 giữ POINT queue bền vững theo origin/tài khoản/trận, lưu trước khi gửi, giữ xung đột/đổi phân công để đối soát; GAME giữ bản đang sửa khi server đổi và không tự retry thao tác có kết quả chưa rõ. Token native dùng SecureStore; preview web giữ token trong bộ nhớ, đăng nhập lại sau reload. Poll public theo contract hiện tại (3 giây), không mở WebSocket mới. Chưa đóng cổng staging hay tạo tài khoản store.

## Kiểm chứng M2 local — 11/12/2026

Mobile **86/86 test**, client **629/629 (91 file)**; **130/130 gateway** là tập con của client, không cộng lần hai. API/auth/scoring/privacy **98/98 (16 file)** và browser backend thật **1/1 (16 bước UI)** được báo riêng. Browser mô phỏng **16/16**, 83 request/14 thao tác ghi giả lập, 0 page/fixture error. Browser backend thật dùng PostgreSQL/Redis test riêng, kiểm cả DB sau GAME/POINT và dọn fixture; public hồi quy mới chỉ giải/chi tiết/lịch, không phải chạy lại toàn bộ M1.

API/client/mobile lint/typecheck/build đạt; export Web/iOS/Android và kiểm dependency Expo đạt. `pnpm audit` không có high/critical, còn 4 moderate/1 low; kiểm ký tự ẩn đạt. Các kết quả này là local, không phải APK/IPA ký, nghiệm thu máy thật hoặc remote CI. [API/browser thật](reports/tester-api-m2-dev.md), [queue/gateway/browser mô phỏng](reports/tester-debugger-m2-dev.md), [review độc lập](reports/code-reviewer-m2-dev.md).

Hướng dẫn: [mobile-app.md](../../docs/mobile-app.md). Đồng bộ tiến độ: [PM M2](reports/project-manager-m2-dev.md). Kế hoạch toàn app giữ `in-progress`: M3 hội viên/QR/thông báo và M4 phát hành chưa triển khai.
