# P24a review: account payment card, VietQR, receipt upload

Worktree `F:\wtt-wt\p24a` (branch w4/p24a, base 682ba19, uncommitted). Focus: correctness and security; UI consistency is out of scope.

## Summary
I found nothing Critical and no Important issue in the production code. The payment card follows the P23a/P23b contract. lean-qr is server-only: I checked this in the build output. The upload path meets P23b M2: one buffered body, Content-Length set, at most 1 MiB, and the server re-checks it. The one Important finding is in the e2e test setup: a killed run can leave the shared global bank setting changed. A DB probe proved it, and the fix is one condition. The Minor items are robustness, test gaps and copy questions.

## What I ran (and results)
- `pnpm --filter @kamito/client typecheck`: exit 0. `lint` (`eslint src`): exit 0.
- eslint on the 4 new test files: 1 error, `_gone` unused (registration-payment-world.ts:47). CI lint covers `src` only, and older test files also have lint errors.
- Client unit suite with the p24a test.env (DB `localhost:5433/kamito_tt_w1p24a_test`, printed first; Redis db 13): 60 files, 349 tests passed.
- The new e2e spec, run once: `--workers=1`, `next start` (the build is newer than every src file), API and worker from src, ports 3140/3141/3149, `STORAGE_DRIVER=local` into a scratch directory.
  - Result: **16/16 passed** (1.0 min).
  - Afterwards there are no `payment.bank*` or `e2e.p24a*` rows.
  - The stored receipts are JPEG (`ff d8 ff e0`, 761 B, no EXIF APP1 segment).
- npm registry: `lean-qr` latest is 2.7.4 (2026-09-07). Integrity `sha512-tlMPFfqh…BnQ==` matches the lockfile. MIT, no dependencies. The lockfile diff adds only the importer entry, the package entry (`hasBin`) and an empty snapshot.
- Build grep: the string `lean-qr error` appears only in `.next/server/chunks/ssr/*` and never in `.next/static`, so lean-qr is not shipped to browsers.
- lean-qr probe, using `buildVietQrPayload` with 121 and 129 character payloads:
  - Version 5 (37×37 modules), SVG path about 4.9 KB.
  - The matrix rebuilt from the path matches `get()` and the `toString()` rows (0 differences), so orientation is correct.
  - An 8000-character input throws, and the component returns null.
- Chromium 156 probe (no servers):
  - `createImageBitmap(blob)` applies EXIF orientation 6 by default.
  - Re-encoding through the canvas drops EXIF.
  - A 4000×3000 noise PNG (41 MB) comes out at 1.03 MB on step 1 (over the target) and 509 KB on step 2 (accepted). A text-like 4.9 MB PNG comes out at 321 KB on step 1.
  - In an insecure context `navigator.clipboard` is undefined and the copy fails silently.
- DB probe of the holder logic (verbatim copy, p24a `_test` DB, cleaned up afterwards): see I1.

## What I only read
- The full diff and all new files.
- Client: `auth-action-runner.ts`, `account-action-transport.ts`, `proxy.ts`.
- API: receipt controller and service, `registration-payment-view.ts`, `public-registration-view.ts`.
- Shared: `registration-payment.ts`, `vietqr-payload.ts`, `payment-settings.ts`.
- Next 16.4.5:
  - action-handler: body cap of 1024*1024 over the whole multipart body; CSRF check `isCsrfOriginAllowed`.
  - `proxyClientMaxBodySize` docs: the proxy buffers up to 10 MB.
- React Flight: dedupes repeated objects by reference, so the dictionaries passed to the islands are serialized once.
- The implementer's logs:
  - The red run had 7/7 failures, all for the right reasons.
  - The CSP enforce run's only failures were the copy-button selector.

Not rerun: `next build`, and the regression specs (online-registration, account-my-matches, public-account, CSP). The implementer's log shows 30 passed and 6 skipped.

## Critical
None.

## Important
**I1. A killed e2e run can leave the global bank setting changed.**
Location: `apps/client/tests/e2e/support/registration-payment-world.ts:30-43, 45-57`.

What happens:
- `acquireBank` re-snapshots `payment.bank.*` whenever no holder is "live". A holder counts as live for 30 min, with no heartbeat.
- If a run is killed with `timeout` or Ctrl-C (this happened in this phase), no release runs. The snapshot row stays, and the fake bank stays configured.

Two failure cases, both proven on the p24a DB:
- **(A) Next run more than 30 min later.** It overwrites `e2e.p24a.bank-previous` with the leftover e2e values, then "restores" them. Final state: the fake bank stays configured for good, and no marker row is left.
- **(B) Next run within 30 min.** Its release sees the dead holder as live and restores nothing. Bank and marker rows stay.

A two-worker run whose holders are more than 30 min apart loses the original values the same way.

Impact is limited to local `*_test` DBs (`confirmedTestDatabaseUrl`). A leftover bank account silently changes later behaviour there, for example PAYMENT_UNAVAILABLE stops appearing.

Fix:
- Snapshot only when no snapshot row exists: `if (no live holders && !(await tx.appSetting.findUnique({ where: { key: PREVIOUS_KEY } })))`. Probe (C) with this change restored the original state.
- Optional simplification: take and release the bank in the spec's `test.beforeAll`/`afterAll`, so it is held per file per worker instead of until the worker exits. Or set and restore it once in `globalSetup`/`globalTeardown`.
- Consider the refuse-to-overwrite rule of `withAppSetting` (content-settings.ts) for values changed by someone else.

## Minor
**M1. Copy button: no fallback and no failure feedback.** `components/common/copy-button.tsx:19-27`.
- When `navigator.clipboard` is missing or rejects (insecure context, some in-app WebViews), the click does nothing and nothing is announced.
- Failure scenario: a visitor pastes whatever was on the clipboard before (an older code or account number) into the bank app, and the transfer content no longer matches.
- Fix: on failure, try `document.execCommand('copy')` on a temporary textarea. If that also fails, show a visible status such as "Không sao chép được, hãy giữ để chọn và sao chép" (new vi and en keys).
- The status region itself is correct: rendered empty first, then filled.

**M2. Overdue line and transfer details are gated by different clocks.** `components/account/registration-payment-panel.tsx:16, 71-74`.
- The overdue line uses the Next clock. The QR, bank details and receipt form use the API's `transfer`/`canUploadReceipt`.
- If Next's clock runs ahead of the API's by Δ, then for Δ before `dueAt` the card shows "Đã quá hạn chuyển khoản." together with the QR and the upload form. If it runs behind, it shows "Chuyển khoản trước {a past time}".
- Fix: `const overdue = awaiting && isPast(payment.dueAt)`, and render the transfer block and the receipt form only when `!overdue`. The server clock is kept, so there is no hydration risk.

**M3. EXIF orientation on Safari.** `lib/public-account/receipt-downscale.ts:26`.
- Chromium applies EXIF orientation (verified). WebKit bug 237895 ("createImageBitmap() from Blob loses exif orientation") is still NEW.
- Failure scenario: a portrait photo picked in iOS Safari reaches BTC rotated, because the re-encode then removes the orientation tag.
- Fix: decode through `const img = new Image(); img.src = URL.createObjectURL(file); await img.decode()` and `drawImage(img, …)` (this honours `image-orientation: from-image` in every engine), then revoke the URL. Alternatively, accept the risk if the P24b viewer can rotate.

**M4. Upload submit has no catch.** `components/account/receipt-upload-form.tsx:41-56`.
- The handler is `try/finally` with no `catch`, called as `void onSubmit(...)`. An unexpected throw (canvas or toBlob failure, out-of-memory on a very large photo) becomes an unhandled rejection, and the visitor sees no message.
- Fix: add `catch { setLocalError(t.invalid); }`.
- Same lines: `new File([small], 'receipt.jpg', { type: 'image/jpeg' })` at :50 should use `small.type`.

**M5. e2e gaps and flake.** `tests/e2e/registration-payment.spec.ts`.
- **(a) :67-75 uploads only a 1×1 PNG.** The success criterion "phone photo > 1 MB" and the second downscale step are not covered. Fix: draw a 4000×3000 noise canvas in the page, then set it on the input through a `DataTransfer`. It is deterministic: 1.03 MB on step 1, 509 KB on step 2.
- **(b) :83** `toContainText('Đã thanh toán')` is vacuous after :82 ("Đã thanh toán lúc"). Assert the pill exactly.
- **(c) :97-106 can race the expiry sweep.** The worker that Playwright starts runs the sweep every 300 s (`public-mail-worker.ts:19`, `paymentDueAt < now`). Setting `receiptUploadedAt` too makes the sweep skip the row. If you do, the card also shows "Đã gửi ảnh lúc", which the assertions allow.
- **(d) Missing cases (nice to have).** REFUND_NEEDED and REFUNDED rendering. An upload after a DB confirm, to check the PAYMENT_NOT_AWAITING copy end to end.

**M6. No `server-only` guard.** `components/account/payment-qr.tsx:1`.
- The import graph is server-only today. A future import from a client file would silently ship lean-qr to browsers.
- Fix: `import 'server-only';`. Next aliases it, so no dependency is needed.

**M7. A file picked before hydration leaves the button disabled.** `components/account/receipt-upload-form.tsx:31, 64`.
- `picked` starts false. A file chosen before hydration fires no `onChange`, so the button stays disabled until the visitor picks again.
- Fix: read `inputRef.current.files?.length` in a mount effect.

**M8. Accepted deviation: the 503 copy.** `receipt-actions.ts` / `auth-action-runner.ts:47`.
- A 503 maps to `auth.common.unavailable`, so `RECEIPT_UPLOAD_UNAVAILABLE` is never reached.
- This is harmless: the form only renders when receipts are enabled. Keep the key, or add a per-spec hook for 503 later.

Nits:
- `_gone` lint error (world:47).
- The `RECEIPT_STEPS` equality unit test only detects changes.
- The receipt route is built twice (receipt-actions.ts:31, :39), and the file has its own UUID regex.
- The client type pre-check at :45 could accept any decodable `image/*`, since the output is always JPEG (HEIC on Safari 17+). The spec chose to restrict, so this is optional.

## Notes (not P24a defects)
- **CSP reports.** In production mode the run logged 30 `script-src eval` reports (report-only); the implementer's enforce run logged 38.
  - Source: zod v4's JIT probe `Function("")`, which is caught and falls back. It sits in client chunk `3hq9_re73y2no.js`, which is loaded by sign-in, sign-up, account, register and the other auth pages. It was there before P24a.
  - P24a adds no eval and no inline script. Possible W8 item: `z.config({ jitless: true })` on the client, or keep zod out of client bundles.
- **Timeout.** A receipt upload does a storage write, a full read-back for the magic-byte sniff, and a DB transaction, all inside `API_FETCH_TIMEOUT_MS=5000`. On slow S3 the visitor can see "unavailable" although the upload landed; a reload shows "Đã gửi ảnh lúc".
- **Deployment note (P23b M2) still open.** The front-proxy body limit must allow 1 MiB. Next's own proxy buffers up to 10 MB, and the action cap is 1,048,576 bytes; 900,000 leaves about 148 KB of headroom.

## Checked and fine
- **Payment states.** PAID, REFUND_NEEDED, REFUNDED, UNPAID and PAYMENT_EXPIRED each show exactly what the spec says.
- **Transfer and receipt gating.** When `transfer` is null there are no bank details and no QR. The receipt form appears only when `canUploadReceipt` is true. Amounts go through `formatVnd`.
- **Free registrations.** They render as before (the panel returns null).
- **Section as server component.**
  - No hydration risk; the cancel form behaves the same apart from the `paid` text.
  - The RSC payload no longer carries the full registrations array.
  - The account page is still dynamic and uncached (`private, no-store`).
- **Security.**
  - CSRF origin check is the same as for the other account actions.
  - The server re-checks UUID, type and size, and forwards a Buffer, so Content-Length is set.
  - The API sniffs magic bytes and rate-limits per user. The proxy applies the 30/min auth POST limit to `/account`.
  - No receipt key, third-party request, client-side storage or PII log.
- **SVG.** The path contains numbers only and the label is escaped by React.
- **Dictionaries.** vi and en have the same keys and placeholders.
- **File sizes.** All files are under 200 lines.
- **F tests.** They are meaningful, and the red-run evidence is valid.

## Unresolved questions (lead)
1. An overdue AWAITING row whose receipt was sent before the deadline shows the "Chờ chuyển khoản" pill and "Đã quá hạn chuyển khoản.". Under Q1 A the receipt keeps the registration. Should the line read differently when `receiptUploadedAt` is set?
2. Cancelling an AWAITING row that has a receipt uses the plain confirm and ends as UNPAID with no refund flag, although money was probably sent. Should it use the paid confirm text, or does P23b need a rule?
3. Should the zod eval CSP noise go on the W8 list?

**Status:** DONE. **Verdict:** approve-with-fixes. Fix I1 before commit; M1–M5 are recommended; the rest are optional.
