---
date: 2026-11-28
status: merged-with-open-items
plan: plans/261128-1036-public-account-mvp/plan.md
---

# Tài khoản khách công khai MVP: đăng ký, xác minh email và lỗi build bị test che

## Bối cảnh

Triển khai đăng ký, đăng nhập và trang tài khoản cho khách trên site công khai (`apps/client`). Đã đẩy lên `main` thành 7 commit conventional (016b4ac..c89f3f3). Kế hoạch và báo cáo review/tester/debugger nằm trong `plans/261128-1036-public-account-mvp/`. Làm theo ba đợt song song, mỗi file chỉ một owner, trên cùng một working tree. Bỏ worktree vì `pnpm install` lặp lại trên Windows quá tốn; ownership tách bạch đủ an toàn.

## Sự cố và kết quả

Môi trường: Windows không có Docker. Stack thật chạy trong WSL2 Docker (còn từ 2026-11-27), thêm Mailpit. Tái dùng `test-results/261128-public-account/test.env` của phiên trước; phải sửa quoting shell và đặt `QUEUE_PREFIX=kamito-tt:test` vì một spec publishing có guard prefix.

Review chấm 7/10. Lỗi nghiêm trọng nhất (C1): ba server action không `async`, làm `next build` gãy. Typecheck và unit test không thấy; lỗi chỉ lộ khi page import chúng. Các lỗi khác:

- I1: lỗi tra session bị trả 401, khiến người dùng tưởng là đã đăng xuất. Đổi thành 503.
- I2: rate limit theo IPv6 /64 bị bypass. Chuyển sang subpath `rateLimitKey` dùng chung.
- I3: tên hiển thị được đưa vào email, cho phép chèn nội dung. Đã bỏ.
- I4: không có job dọn session hết hạn. Thêm job hằng giờ và index `expiresAt` (migration thứ hai).
- I5: lỗi SMTP lộ địa chỉ email lên bull-board. Đã làm sạch thông báo lỗi.
- N2 (redirect bị nuốt trong try/catch, cần `unstable_rethrow`), N6 (ép HttpOnly cho cookie relay), một gợi ý a11y nằm ngoài label.

Xung đột test: API e2e và worker Playwright dùng chung `QUEUE_PREFIX`, nên worker lấy mất outbox row mà spec API đang poll. Đã chuyển sang chạy tuần tự.

Playwright ở chế độ dev: 5 lỗi desktop ở spec cũ. Chạy A/B trong worktree HEAD cho 11/11 ở cả hai, nên đây là flakiness có sẵn của `next dev`. Release gate giữ `E2E_NEXT_MODE=start`.

Docs agent xóa đoạn văn duy nhất trong `system-architecture.md` để kịp trần 800 dòng. Đã khôi phục và chuyển sơ đồ mới sang `auth-and-rbac.md`.

Bằng chứng cuối: typecheck 18/18, lint, API 800/800, unit 429 (shared 134, worker 68, client 227), build client, Playwright start-mode 130 pass / 22 skip / 0 fail, CSP enforce 6/6, cả hai compose file hợp lệ.

## Quyết định và đánh đổi

- Better Auth 1.7.21 instance thứ hai: `PUBLIC_AUTH_SECRET`, cookie `__Secure-kamito-public.session_token`, bảng `Public*`. Không tái dùng auth admin; git diff của phần admin rỗng đã được kiểm.
- Outbox `PublicAuthMail`: job BullMQ chỉ mang `{mailId}`. Token không đi qua Redis, bull-board hay log; nằm trong URL fragment.
- Server action same-origin gọi internal API, vì API không có domain công khai.
- Bắt buộc xác minh email, session 30 ngày tuyệt đối, checkbox đồng ý quyền riêng tư (Nghị định 13/2023) được ghi ở server.
- Phản hồi 202 không lộ email có tồn tại hay không. Rate limit Redis fail-closed cho đăng ký, gửi lại và quên mật khẩu.

## Nguyên nhân gốc

Lỗi C1 không phải lỗi logic mà là lỗi ngữ nghĩa của Next.js: server action phải `async`. Typecheck và unit test không chạm đến đường build của page, nên không có tầng nào bắt được. Chỉ `next build` thật mới bắt. Vấn đề nằm ở chỗ chúng tôi coi "typecheck xanh + unit xanh" là đủ cho code có server action.

Xung đột test là hệ quả của việc hai bộ test dùng chung tài nguyên hạ tầng mà không có namespace riêng.

## Bài học

- Với mọi server action, build production là gate bắt buộc, không chỉ typecheck.
- Mỗi suite e2e cần `QUEUE_PREFIX` riêng; không để hai suite cùng consume một queue.
- Không đạt trần dòng tài liệu bằng cách xóa sự thật. Nếu vượt trần, tách file hoặc nâng trần có lý do, rồi ghi rõ trong PR.
- Trước khi kết luận flaky, chạy A/B trên baseline. Nếu không, ta sẽ sửa test vô tội.

## Tiếp theo

- Chưa có: SMTP production, SPF/DKIM/DMARC. Cần chốt provider và owner trước deploy.
- BTC phải publish trang slug `chinh-sach-bao-mat`, nếu không link chính sách sẽ 404.
- Liệt kê và cấu hình biến môi trường mới trước deploy.
- Quyết định retention cho `PublicUser` chưa xác minh.
- Thêm CI job cho e2e public-account.
- Known limits N1, N3, N5, N14 vẫn mở.
- Chưa click tab `/settings` của admin trên browser thật. Phải làm trước khi nghiệm thu.
- Chưa commit thêm gì sau 7 commit đã đẩy; mọi thay đổi tiếp theo đi qua review riêng.

Tham chiếu: [báo cáo review](../../plans/261128-1036-public-account-mvp/reports/), [kế hoạch](../../plans/261128-1036-public-account-mvp/plan.md).
