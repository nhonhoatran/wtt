---
date: 2026-11-30
status: w1-w2-done-on-main-not-pushed
plan: plans/261130-0948-match-day-hardening-and-feature-program/plan.md
---

# Match-day hardening W1–W2: 14 commit, 4 bug bắt được trước merge, và một test "flaky" thật ra là bug

## Bối cảnh

Audit backend và trải nghiệm match-day (B-F1..F14, F01..F20) được chốt ngày 2026-11-30 ("chốt làm hết"). Kế hoạch 8 wave, W1–W2 gồm 15 phase: P01 tách docs, P02–P03 khóa luật và DB pool, P04–P06 nền admin và queue, P07–P09 write runner và live totals, P10–P12 kết quả và observability, P13–P14 backup và CI Playwright, P15 gate. Đã commit thẳng lên `main` local, một commit mỗi phase, không push. Mỗi phase chạy trong git worktree riêng (`F:\wtt-wt\pNN`), có DB test riêng (`kamito_tt_wNpNN_test`) và Redis db index riêng. Tối đa 3 implementer song song vì máy 12 GB RAM.

## Sự cố và kết quả

Commit P01–P14 nằm trong `206ec6b..fa92311`: `1f69de4`, `fce65bb`, `d53e579`, `47f8aa9`, `25aac7f`, `f306186`, `1c2ee2d`, `239bfa7`, `1e49206`, `7691364`, `1a538fb`, `6e8eb5c`, `66bd539`, `405bb52`. Mỗi phase có reviewer `code-reviewer`, ui-verify riêng cho phase UI, rồi cherry-pick về `main`. Gate theo nhóm A/B/C và gate tổng W1–W2 đều xanh sau khi sửa.

Reviewer không đánh giá "đã xong" mà phải chạy probe. Các lỗi sau bị bắt trước khi merge:

- **P08 double-booking**: SERIALIZABLE chụp snapshot trước khi lock. Probe `moves target-session match` cho `200, duplicate slot T2#1`. Sửa: READ COMMITTED, lock trước (SubEvent rồi Session), kiểm fingerprint sau. Re-review 9/10, spec mới `auto-schedule-apply-race.e2e-spec.ts`.
- **P11 self-conflict và lost update**: Enter submit khi auto-save đang bay gây self 409 "Trận vừa được cập nhật bởi người khác". Mất response của save thì lần sau cũng báo sai. Sửa: chụp `expectedVersion` lúc bấm, chặn prompt khi đang busy, resend một lần trên version mới. Re-review xác nhận cả hai.
- **P07 delete vs child insert**: delete catalog phải `FOR UPDATE`, nếu không insert sub-event con lọt qua.
- **P04 sign-out reason mất**: `cancel` gọi `settle(false); logout()` trước khi xóa cache identity, nên trang login không hiện lý do "Tài khoản đã bị khóa". Test browser bị bỏ assertion đó vì "flaky (~2/5 runs)". Đó là bug sản phẩm thật, đã được khôi phục khi sửa qua `signingOut` ref.
- **P12 Sentry 11 defaults**: `tracesSampleRate: 0` vẫn bật 59 tracing integration; trace header đi ra mọi request; `BrowserSession` gửi IP và user agent của khách ở mỗi lần chuyển trang; unhandled rejection chuyển sang `warn` thay vì crash. Sửa trong `405bb52`: bỏ `tracesSampleRate`, `tracePropagationTargets: []`, filter `BrowserSession`, `mode: 'strict'`.
- **P02 lỗi hướng dẫn sai**: message `SUB_EVENT_HAS_DRAFT_DRAW` bảo "Xóa nhánh nháp ở tab Bốc thăm", nhưng UI không có nút đó. Đã thêm action xóa nháp trong `draw-action-bar.tsx`.
- **Group B gate đỏ**: `ranking-recompute-race` "burst drain" timeout 5 s, và 60 s vẫn không xong. Debugger kết luận: shared test queue luôn giữ repeatable dirty-sweep job ở trạng thái delayed, nên check "toàn queue về 0" không bao giờ đạt. Đây là lỗi test, không phải sản phẩm. Sửa `4d876a6`: chỉ chờ job của burst này.

## Quyết định và đánh đổi

- Commit thẳng `main`, không nhánh con, không push. Lý do: user chọn; CI chưa chạy nên bằng chứng CI-equivalent chạy local.
- Không chạy red-team cho plan theo yêu cầu user (đã ghi vào memory).
- P08 giữ SERIALIZABLE bị bác. Lý do: NOWAIT vẫn còn cửa sổ vài microsecond, READ COMMITTED + lock-first là cách duy nhất chặn được cả hai đường.
- P12 chấp nhận lệch khỏi spec "tracesSampleRate: 0": bỏ hẳn giá trị này.
- P07 pin `pg` dưới 9 (M7) vì Prisma 7.10 gửi nested include song song trong transaction, pg 8.23 cảnh báo.
- Cherry-pick từ worktree để giữ lịch sử `main` tuyến tính.

## Nguyên nhân gốc

Lỗi nặng nhất không nằm ở code mà ở quy trình test: một assertion bị xóa vì "flaky" đã che một bug sản phẩm thật (P04). Lỗi thứ hai là tin vào default của thư viện mà không đọc source (Sentry 11). Lỗi thứ ba là test drain-check giả định queue rỗng khi queue luôn có repeatable job (4d876a6).

## Bài học

- Trước khi xóa assertion vì flaky, chạy nó 5 lần và đọc đúng state được assert. Nếu nó chỉ fail khi có race, đó là bug.
- Với lock/race, viết probe chạy DB thật và giữ writer ở trạng thái đã lock để kiểm tra. Test đơn luồng không bắt được double-booking.
- Đừng tin default của SDK. Chạy probe và xem integration nào thực sự được bật.
- `QUEUE_PREFIX` phải là `kamito-tt:<APP_ENV>`, nếu không test đọc nhầm queue của môi trường khác.
- `validate-docs.cjs` không bao giờ kết thúc trên máy này. Đã kill. Đừng chờ nó.
- Docker trong WSL đã restart giữa phiên, các container không có restart policy bị dừng. Kiểm tra `docker ps` trước mỗi gate.
- Docs agent không được sửa file env. Subagent không có tool Skill, nên ui-verify phải chạy riêng.

## Bằng chứng cuối

- P15 gate (`1a538fb`): lint/typecheck 18/18, build 9/9, unit 8 lệnh pass, API 1015/1015, admin browser 111/111, client Playwright prod 154 pass / 22 skip / 0 fail / 0 flaky, Lighthouse match 97/100/100 và event 99/100/100. Root `pnpm test` 13/13. Report: `tester-261130-w1-w2-regression-gate.md`.
- Group gates: `tester-261130-group-a-gate.md` (xanh), `tester-261130-group-b-gate.md` (đỏ rồi sửa `4d876a6`), `tester-261130-group-c-gate.md` (xanh, API 995/995).
- Chưa chạy: GitHub CI, staging, base-checkout proof rằng spec mới fail trên `206ec6b`, test error-tracking phía server hook.

## Tiếp theo

Owner actions (theo plan):
1. Push `main`, theo dõi CI đầu tiên kèm job `client-e2e` (cap ~40 phút). Owner: người phụ trách CI.
2. Chạy actionlint trên `.github/workflows/ci.yml` (lệnh docker của agent bị từ chối).
3. Chọn DSN provider (sentry.io hoặc GlitchTip), kiểm lại I1–I4 của P12 trước khi set DSN.
4. Backup off-site, mã hóa, lịch và RPO (P13).
5. Pooler Postgres production, `max_connections`, số replica; chỉnh `API_DB_POOL_MAX`.

Việc kỹ thuật: W3 match-day visibility (16–22) cần planner chi tiết hóa trước khi bắt đầu, kèm k6 cho P16. Các mục W8 đã ghi trong plan (P08 re-review, P12 concern error-tracking.spec.ts).

Tham chiếu: [kế hoạch](../../plans/261130-0948-match-day-hardening-and-feature-program/plan.md).
