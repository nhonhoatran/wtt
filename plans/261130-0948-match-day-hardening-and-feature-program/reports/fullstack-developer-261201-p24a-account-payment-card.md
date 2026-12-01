# P24a report: account payment card, VietQR, receipt upload (worktree F:\wtt-wt\p24a, branch w4/p24a, uncommitted)

Status: DONE (see deviations/notes). Not committed.

## Changed files
- Modified: apps/client/package.json (+`lean-qr` 2.7.4 exact), pnpm-lock.yaml, `app/[locale]/account/page.tsx`, `components/account/{account-status-tone.ts, account.module.css, my-registrations-section.tsx (now server), registration-form.tsx}`, `i18n/{vi,en}.json`, `lib/public-account/{account-action-types.ts, registration-actions.ts}`, `lib/public-auth/public-auth-api.ts`
- New: `components/account/{cancel-registration-form, payment-qr, receipt-upload-form, registration-payment-panel}.tsx`, `components/common/copy-button.tsx`, `lib/public-account/{receipt-actions, receipt-downscale}.ts`
- Tests: `tests/unit/{payment-status-tone, receipt-downscale}.test.ts`, `tests/e2e/registration-payment.spec.ts`, `tests/e2e/support/registration-payment-world.ts`
- All files < 200 lines.

## F tests
- Unit red on HEAD: payment-status-tone 5/5 failed (`paymentStatusTone is not a function`); receipt-downscale file failed to load (module missing). Green after: 2 files, 10 tests.
- E2E red on HEAD (desktop): 7/7 failed for the right reasons (no `pay=1`, no fee line, no payment card text, no refund confirm text). Output: test-results/261130-w1-p24a/red-run.txt. A first red attempt was invalid (my helper navigated before sign-in finished) and was redone.
- E2E green: 8 tests x 2 projects = 16/16 (desktop 1440 + mobile 390), incl. axe wcag2a/aa/21aa/22aa clean on the card, no horizontal scroll at 390, QR role img, copy buttons write clipboard, upload sets DB `receiptUploadedAt`, confirm / expiry / past-due / paid-cancel confirm text.

## Checks (DB localhost:5433/kamito_tt_w1p24a_test, Redis db 13, STORAGE_DRIVER=local, UPLOAD_LOCAL_DIR=F:/wtt/test-results/261130-w1-p24a/receipts-tmp; printed before each run)
- typecheck clean; lint clean
- client unit suite (with test.env REDIS_URL): 60 files / 349 tests passed. Without REDIS_URL 3 redis-integration files fail by design (pre-existing).
- `next build` OK (lean-qr works in the RSC build; no fallback needed).
- Regression specs (online-registration, account-my-matches, public-account, content-security-policy): 30 passed, 6 skipped (CSP spec skips unless CSP_MODE=enforce).
- Extra: CSP_MODE=enforce + `next start` run of registration-payment + content-security-policy specs: all passed except my copy-button test that day (selector, fixed; rerun green in dev mode 16/16). So the QR/inline SVG and islands work under the enforced CSP.
- Playwright API server inherited STORAGE_DRIVER/UPLOAD_LOCAL_DIR via `serverEnv` (spread of process.env): receipts accepted (canUploadReceipt true, PUT 200).

## Decisions / deviations
- No departure from checklist section (A). P7 `<dl>` used (approved). Form fee line is the single sentence of checklist line 25 ("Lệ phí: {amount} / VĐV|cặp · chuyển khoản trong {hours} giờ"), not the separate third string in the copy table.
- Hint "Chụp màn hình mã QR..." hidden from 768px via CSS (`display:none`); present in DOM for desktop.
- Receipt action reuses `runAuthAction` with a custom `send` (raw PUT). 503 from the API maps to the shared `auth.common.unavailable` copy (runner handles 503 before `errorCopy`), so `RECEIPT_UPLOAD_UNAVAILABLE` copy exists in the dictionaries but is only reachable via the generic message. Not changed (runner not owned).
- `PUT` sends `Buffer.from(bytes)` with Content-Length set by fetch; receipt is validated again server side (type, size, UUID).
- Overdue is decided on the server render clock (`Date.parse(dueAt) <= Date.now()`) because the API sends no flag; bank-not-configured shows only the deadline line.
- e2e bank-setting handling: the bank account is a global app_setting and both Playwright workers need it, so the world uses a holder list under a Postgres advisory lock (first in saves previous rows, last out restores). After the runs no `payment.bank*`/`e2e.p24a*` rows remain.
- Own world per worker for this spec (separate event; MS fee 150 000, MD free) so other specs sharing a worker never see a fee.

## Notes for lead
- My first (invalid) red run was killed by `timeout` and left one orphan event world with an MS fee in the p24a `_test` DB (script check: 1 sub-event with fee > 0). Harmless in this throwaway DB; not deleted.
- Receipt files from the e2e runs are in F:/wtt/test-results/261130-w1-p24a/receipts-tmp (temp dir, outside the repo).
- Deployment note still open (P23b M2): front-proxy body limit must allow 1 MiB; the Next server action cap is 1 MB, the browser downscales to <= 900 000 bytes.
- Docs impact: minor (`docs/public-site.md` account payment card); docs not touched per ownership.

## Suggested commit
feat(client): payment card with VietQR, receipt upload and fee line on the registration form

Unresolved: none.

## Review fixes (second pass, after code review + UI check)

Rebased on main (P25a ac05528): stash/rebase/pop clean; `pnpm install --frozen-lockfile` ok; packages rebuilt; `prisma migrate deploy` applied `20261201130000_add_registration_proposed_partner` on `localhost:5433/kamito_tt_w1p24a_test` (target printed, ends `_test`); no type gaps from `proposedPartner`.

### Done
- Lead decisions 1-7: visible "Đã sao chép" status (`.meta` style, button label fixed, e2e checks not `visually-hidden` and a real box > 40 px); copy button is standard `btn-outline` (custom size CSS removed; no overflow at 390 still passes); overdue wording "hết hạn"; receipt-sent overdue line; claim card `<dl>` (new key `newProfile.clubValueLabel`); en noun "receipt"; no-bank line; cancel confirm with receipt.
- I1: bank snapshot only when no snapshot row exists. Probe (scratchpad `probe-bank.ts`, imports the real world functions, real account rows set first): killed holder, next run, next run 31 min later -> original rows restored, no marker rows left (PASS). Limit kept: within 30 min a dead holder still counts as live, so the restore waits for the next run more than 30 min later.
- M1 clipboard fallback (`execCommand('copy')`, then visible `role="alert"`); M2 transfer block and receipt form only when not overdue; M3 `<img>` + `decode()`; M4 catch + `small.type`; M5 large noise photo (4000x3000 via DataTransfer; posted file < 1 MiB and > 50 kB, asserted from the posted FormData), vacuous assertion replaced by exact pill, sweep race removed (receipt variant; the no-receipt variant skips if the sweep took the row), REFUND_NEEDED + REFUNDED, upload-after-confirm (PAYMENT_NOT_AWAITING copy); M6 `server-only`; M7 mount read of `input.files`; UI 3 reset after success; UI 4 hint rendered inside `PaymentQr`; UI 7 duplicate key and dead `RECEIPT_UPLOAD_UNAVAILABLE` removed; nits: `_gone`, behavioural `RECEIPT_STEPS` test, route built once, UUID check reused from `cancelRegistrationSchema`.
- Extra file edited (lead-approved): `components/account/claim-list-item.tsx`. `account.module.css` also got `.copyStatus`, `.copyError`.

### Checks
- typecheck clean; `eslint src` clean; eslint on the 4 new test files clean.
- Unit (with test.env): 60 files / 349 tests passed.
- `next build` OK.
- New spec `registration-payment.spec.ts`: 26 passed (13 tests x desktop + mobile), incl. axe clean and no overflow at 390.
- Regression (online-registration, account-my-matches, public-account incl. claim card `<dl>`, content-security-policy): 30 passed, 6 skipped (enforced-CSP tests, only run with CSP_MODE=enforce).
- After the runs: no `payment.bank*`/`e2e.p24a*` rows. Spec 199 lines, world 194.

### Final new or changed strings
vi (account.registrations unless noted):
- payment.overdue: "Đã hết hạn chuyển khoản." (was "Đã quá hạn chuyển khoản.")
- payment.receiptSentOverdue: "Đã gửi ảnh lúc {time}. BTC sẽ đối chiếu và xác nhận."
- payment.noTransfer: "Chưa có thông tin chuyển khoản. Hãy liên hệ ban tổ chức."
- payment.copyFailed: "Không sao chép được. Hãy sao chép thủ công."
- cancelConfirmReceipt: "Bạn đã gửi ảnh chuyển khoản. Nếu hủy, hãy liên hệ ban tổ chức để được hoàn tiền. Bạn chắc chắn muốn hủy?"
- account.newProfile.clubValueLabel: "Câu lạc bộ"
- removed: receipt.invalid (use errors.RECEIPT_INVALID), errors.RECEIPT_UPLOAD_UNAVAILABLE
- unchanged from the first pass: fee, state labels, dueBy, bank/accountNumber/accountName/code, qrLabel, qrHint, copy/copied, receiptSentAt, paidAt, refundNeeded, refunded, expired, receipt.label/hint/submit/sent, flashPay, cancelConfirmPaid, register.feeSingles/feeDoubles, errors RECEIPT_TOO_LARGE/RECEIPT_INVALID/PAYMENT_NOT_AWAITING/PAYMENT_UNAVAILABLE.

en:
- payment.overdue: "The transfer deadline has expired."
- payment.receiptSentOverdue: "Receipt sent at {time}. The organizers will check it and confirm."
- payment.noTransfer: "Transfer details are not available yet. Please contact the organizers."
- payment.copyFailed: "Could not copy. Please copy it manually."
- cancelConfirmReceipt: "You have sent a payment receipt. If you cancel, please contact the organizers to get a refund. Are you sure you want to cancel?"
- receipt.label: "Payment receipt (optional)"; receipt.hint: "Only the organizers see this receipt. Send it before the deadline to keep your registration while they check."; receipt.submit: "Send receipt"; receipt.sent: "Receipt sent."; payment.receiptSentAt: "Receipt sent at {time}"
- errors.RECEIPT_TOO_LARGE: "The receipt is too large. Please choose a smaller image."; errors.RECEIPT_INVALID: "This receipt could not be sent. Please choose another image."
- account.newProfile.clubValueLabel: "Club"

### Notes
- The checklist copy table row "A form" should carry the single fee sentence (line 25).
- The orphan fee sub-event from the first killed run is still in the p24a DB (1 sub-event with a fee).
- Not changed: the shared auth runner still maps 503 to the generic unavailable copy.

**Status:** DONE
**Commit:** feat(client): payment card with VietQR, receipt upload and fee line on the registration form
