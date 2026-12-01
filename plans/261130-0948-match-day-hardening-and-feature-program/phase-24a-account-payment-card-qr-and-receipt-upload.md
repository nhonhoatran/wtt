# Phase 24a — Account payment card, VietQR and receipt upload (Group M)

<!-- Updated: Validation Session 3 (2026-12-01) - user: Q7 A (new pieces incl. copy button, shared formatVnd, lean-qr) and Q8 A (no save-QR button, phone hint; re-upload replaces; P7 <dl>) - conditional steps below are required. Q3 A - cancel after paying allowed. Q1 A - the receipt hint tells the visitor a receipt keeps the registration -->

**Status: completed (ba55221)** · **Schema migration: no**

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-24a-account-payment-card-qr-and-receipt-upload.md`
Blocked by: P23a (K), P23b (L: visitor API). Parallel with: P24b, P25a. Sole owner of the client app, `apps/client/src/i18n/{vi,en}.json`, `apps/client/package.json` and `pnpm-lock.yaml` in M.

## Related Code Files
- **Create:** `apps/client/src/components/account/{cancel-registration-form.tsx, registration-payment-panel.tsx, payment-qr.tsx, receipt-upload-form.tsx}`, `apps/client/src/lib/public-account/{receipt-actions.ts, receipt-downscale.ts}`, conditional (Q7) `apps/client/src/components/common/copy-button.tsx`, tests `apps/client/tests/unit/{payment-status-tone,receipt-downscale}.test.ts`, `apps/client/tests/e2e/registration-payment.spec.ts`, `apps/client/tests/e2e/support/registration-payment-world.ts`
- **Modify:**
  - `components/account/my-registrations-section.tsx` (80 lines → server component; block, cancel-reason line, `pay` flash);
  - `components/account/{account-status-tone.ts (+ paymentStatusTone), registration-form.tsx (fee line), account.module.css}`;
  - `app/[locale]/account/page.tsx` (flash value, receipt action prop);
  - `lib/public-account/{registration-actions.ts (pay=1 redirect), account-action-types.ts (ReceiptUploadAction)}`, `lib/public-auth/public-auth-api.ts` (PUT + raw body);
  - `i18n/{vi,en}.json`, `apps/client/package.json` + `pnpm-lock.yaml` (`lean-qr`, exact version).
- **Delete:** none
- **Must not touch:** `apps/api/**`, `apps/admin/**`, `packages/**`, `tests/e2e/support/online-registration-world.ts` (217 lines; compose it from the new support file), `docs/**`.

## Context Links
- UI checklist W4 §(A) lines 15–27, its Q1–Q3 (asked as user Q7/Q8), P7, copy rows "A form/flash/card/copy". Decisions there are binding for this phase.
- Today: card `my-registrations-section.tsx:58-75`, cancel form `:29-45` (`window.confirm` `:37`), flash `:53`; form fee position after the sub-event select (`registration-form.tsx:64-67`, partner line `:83`); loaders per request, never cached (`account-loaders.ts:13-27`); transport JSON-only (`public-auth-api.ts:27-42`); server actions cap bodies at 1 MB (Next 16 `serverActions.bodySizeLimit` default; global, not raised).
- Contract from P23a/P23b (copied):
```ts
PublicRegistrationView += { payment: null | { feeVnd: number; code: string; dueAt: string; state: 'AWAITING'|'PAID'|'REFUND_NEEDED'|'REFUNDED'|'UNPAID';
  paidAt: string|null; receiptUploadedAt: string|null; canUploadReceipt: boolean;
  transfer: null | { bankName: string; bin: string; accountNumber: string; accountName: string; qrPayload: string } };
  cancelReason: 'REGISTRANT'|'PAYMENT_EXPIRED'|null }
PublicRegistrationSubEvent += { feeVnd: number }   PublicRegistrationContext.event += { paymentDeadlineHours: number }
formatVnd(amount, locale) // '150.000 đ' | '150,000 VND'
PUBLIC_ACCOUNT_ROUTES.receipt(id); PUT raw image (image/jpeg|png|webp) ≤ 1 048 576 bytes → 200 { data: view }
errors: RECEIPT_TOO_LARGE 413 · RECEIPT_INVALID 415 · PAYMENT_NOT_AWAITING 409 · REGISTRATION_NOT_FOUND 404 · RECEIPT_UPLOAD_UNAVAILABLE 503 · PAYMENT_UNAVAILABLE 409 (submit)
```

## Overview
Priority P1. Effort M (~2 d). The registrant sees, on each paid registration card: what to pay, by when, to which account, with which transfer content, and a QR to scan; can send an optional receipt photo; later sees "paid", "refund pending/done" or "cancelled because the deadline passed". The registration form shows the fee before submitting. Free registrations render exactly as today.

## Key Insights
- **Server-rendered QR, no third party:** `payment-qr.tsx` turns `transfer.qrPayload` into `<svg role="img" aria-label="Mã QR chuyển khoản">` with one `<path>` of dark modules (lean-qr `generate(payload, { minCorrectionLevel: correction.M })`, quiet zone 4). No client JS, no image service, nothing cached (account pages are per-request). Smoke-test the import in the RSC build (`next build`); fallback `qrcode-generator` (zero deps) if lean-qr misbehaves.
- **Section becomes a server component** (as `my-matches-section.tsx` already is, with `useId`); only the cancel form and the receipt form are islands. The QR therefore never ships to the browser bundle.
- **1 MB action cap:** the island downscales in the browser (`createImageBitmap` → canvas, longest side 1600 px, JPEG q 0.82, then 0.7 / 1280 px until ≤ 900 000 bytes). Re-encoding also drops EXIF (location) from photos. The server action re-checks type and size and forwards raw bytes with `PUT` (no JSON).
- Copy is the checklist's (A) rows; money always through `formatVnd`; times through `formatMatchTime(…, ACCOUNT_TIME_ZONE)` (the card's zone; the view has no event timezone).
- Account pages stay without `AutoRefresh` (W3 decision); the visitor reloads to see "paid".

## Requirements
- Card order (§A:16): head (name + registration pill) → fact lines → **payment block** → cancel form last. Payment pill `StatusPill` via `paymentStatusTone()` (§A:17): AWAITING `pending` "Chờ chuyển khoản", PAID `official` "Đã thanh toán", REFUND_NEEDED `pending` "Chờ hoàn tiền", REFUNDED `scheduled` "Đã hoàn tiền"; UNPAID no pill.
- Block (§A:18–22): `<div>` in the card grid (gap 8): `meta` "Lệ phí: {amount}" + pill; "Chuyển khoản trước {time}"; while `transfer`: `ul.values` "Ngân hàng / Số tài khoản / Chủ tài khoản / Nội dung chuyển khoản: value" (P7: `<dl>` if approved), QR under the details < 768 px, beside from 768 px, size a named custom property ≤ 316 px (4-base). Receipt island when `canUploadReceipt`. Other states one `meta` line each: "Đã thanh toán lúc {time}", "BTC sẽ hoàn lại {amount}.", "BTC đã hoàn tiền.", and for `cancelReason === 'PAYMENT_EXPIRED'` "Đã hủy vì hết hạn chuyển khoản.".
- Receipt island (§A:21): `AuthField type="file" accept="image/jpeg,image/png,image/webp"` label "Ảnh chuyển khoản (không bắt buộc)", hint "Chỉ BTC xem ảnh này. Gửi ảnh trước hạn để giữ đăng ký trong lúc BTC đối chiếu." (Q1 A), `btn-outline` "Gửi ảnh" (sending copy while busy), `AuthFormMessages`, success → `router.refresh()`; then "Đã gửi ảnh lúc {time}". Re-upload replaces (Q8 default).
- Cancel of a PAID row: the same `window.confirm` with "Đăng ký này đã thanh toán; nếu hủy, BTC sẽ hoàn tiền sau. Bạn chắc chắn muốn hủy?" (§A:23).
- Flash `pay` (§A:24): set by the submit redirect when the response's `payment.state === 'AWAITING'`; wins over `review`; text "Đã gửi đăng ký. Hãy chuyển khoản lệ phí theo hướng dẫn trong thẻ đăng ký bên dưới.".
- Form fee line (§A:25): after the sub-event select, `<p role="status" className={styles.meta}>` "Lệ phí: {amount} / VĐV|cặp · chuyển khoản trong {hours} giờ"; fee 0 → no line.
- Q7 conditional: copy buttons ("Sao chép" → `role="status"` "Đã sao chép") on account number and code via `components/common/copy-button.tsx`; **if declined**, both stay selectable text. Q8 default: no "save QR" button; phones get the hint "Chụp màn hình mã QR rồi mở trong ứng dụng ngân hàng." under the QR (< 768 px only).
- Errors → `account.errors.{RECEIPT_TOO_LARGE, RECEIPT_INVALID, PAYMENT_NOT_AWAITING, PAYMENT_UNAVAILABLE, RECEIPT_UPLOAD_UNAVAILABLE}` (vi + en).
Non-functional: files < 200; one new dependency (`lean-qr`, zero runtime deps, MIT); no `localStorage`; no third-party request.

## Implementation Steps
1. `public-auth-api.ts`: `method` adds `'PUT'`; optional `raw: { bytes: Uint8Array; contentType: string }` sent as the body with its content type.
2. `receipt-actions.ts` (`'use server'`): UUID check, `File` type/size check, `callPublicAccount(PUBLIC_ACCOUNT_ROUTES.receipt(id), { method: 'PUT', raw, sessionCookie })`, status → copy mapping like `failureState`.
3. `receipt-downscale.ts` (pure size math exported for the unit test) + `receipt-upload-form.tsx`.
4. `payment-qr.tsx`, `registration-payment-panel.tsx`, `paymentStatusTone`; CSS classes in `account.module.css`.
5. Move `CancelRegistrationForm` (+ `paid` prop) to its file; section to a server component; flash `pay`; page wiring; submit redirect.
6. Form fee line; dictionaries (vi + en, same keys).
7. Unit + e2e; ui-consistency verifying at 390 / 1440.

## Tests (F = must fail on HEAD)
- Unit: **F** `paymentStatusTone` table; **F** downscale size math (4000×3000 → 1600×1200; small images untouched).
- E2E `registration-payment.spec.ts` (real API + DB; Chromium 390 + 1440; world: paid sub-event 150 000 đ, bank account settings, restore after):
  - **F** register → `pay` flash; card shows "Chờ chuyển khoản", "150.000 đ", "Chuyển khoản trước", bank, account, holder, code; QR `getByRole('img', { name: 'Mã QR chuyển khoản' })`; no horizontal scroll at 390; axe clean;
  - **F** form shows "Lệ phí: 150.000 đ / VĐV" for the paid sub-event, nothing for a free one;
  - **F** upload a PNG (setInputFiles) → "Đã gửi ảnh lúc"; DB `receiptUploadedAt` set;
  - **F** after a DB confirm → "Đã thanh toán lúc", no QR; **F** after a DB expiry → "Đã hủy vì hết hạn chuyển khoản.";
  - **F** cancelling a paid row shows the refund confirm text.
- Regression: `online-registration.spec.ts`, `account-my-matches.spec.ts`, `public-account.spec.ts`, client unit suite, `content-security-policy.spec.ts`.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm db:print-target
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
export STORAGE_DRIVER=local UPLOAD_LOCAL_DIR="$(mktemp -d)"; echo "receipts: $STORAGE_DRIVER $UPLOAD_LOCAL_DIR"
pnpm --filter @kamito/client add -E lean-qr@2.7.4   # once; check the version is still current, exact pin like the other deps
pnpm --filter @kamito/client typecheck && pnpm --filter @kamito/client lint && pnpm --filter @kamito/client test
pnpm --filter @kamito/client build
pnpm --filter @kamito/client exec playwright test tests/e2e/registration-payment.spec.ts tests/e2e/online-registration.spec.ts tests/e2e/account-my-matches.spec.ts tests/e2e/public-account.spec.ts
```
The Playwright API web server inherits the exported storage variables (`playwright.config.ts` `serverEnv`). Not at the same time as another DB-backed suite.

## Todo List
- [x] F tests red on HEAD · [x] transport + action + downscale · [x] QR + panel + tones · [x] section split + flash · [x] form fee line · [x] dictionaries · [x] e2e + ui verifying

## Success Criteria
- A registrant can pay from the card alone (scan or copy), send a receipt from a phone photo > 1 MB, and see the state change after the organizer acts.
- No request leaves for a third party; free registrations look unchanged (existing specs green).

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| lean-qr incompatible with the RSC build | L×M | `next build` in checks; fallback library named above |
| Browser cannot decode HEIC photos | M×L | `accept` limits the picker to JPEG/PNG/WebP; error copy asks for another image |
| QR unreadable (contrast/size) | L×H | Black-on-white tokens, quiet zone, ≥ 200 px; owner scan test with 3 bank apps |
| Section split regresses cancel | L×M | Existing online-registration spec covers cancel |

## Security Considerations
- QR rendered on our server from our own payload; no external image or script; CSP unchanged.
- Receipt bytes go browser → our Next server → API only; the receipt is never shown back to visitors.
- Server action re-validates type, size and the registration id; the API re-checks ownership.

## Next Steps
- P25b and P26b edit the same card/form next (N, O). Docs after M: `public-site.md` (account payment card).

## Review notes from L (lead, 2026-12-01)
- P23b M1: once `dueAt` has passed the API sends `transfer: null` and `canUploadReceipt: false` while the state is still AWAITING (until the sweep). The card then shows one meta line "Đã quá hạn chuyển khoản." instead of "Chuyển khoản trước {time}" and no QR or receipt form.
- P23b M2: the receipt form sends one buffered body of at most 1 MiB with `Content-Length` (downscale first); a larger file is refused in the browser. Check the front proxy body limit in the deployment notes.
- P23c S2: a REFUND_NEEDED row can return to UNPAID (BTC undid a mistaken confirm); the card shows nothing extra for UNPAID unless `cancelReason === PAYMENT_EXPIRED`.

## Unresolved questions
- None for the user. Validation Session 3: Q7 A, Q8 A (P7 `<dl>` approved), Q3 A.
- Q1 A copy (lead): the receipt hint reads "Chỉ BTC xem ảnh này. Gửi ảnh trước hạn để giữ đăng ký trong lúc BTC đối chiếu." / en "Only the organisers see this image. Send it before the deadline to keep your registration while they check."
