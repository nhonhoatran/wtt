# UI verify — P24a account payment card, receipt upload, moved cancel form, form fee line (checklist W4 §A)

Checker: separate agent (not the author). Code: uncommitted worktree `F:/wtt-wt/p24a` (branch w4/p24a, base 682ba19). Bound: `apps/client` + its libraries (checklist header). Nothing rendered (no server/browser by instruction): read code, CSS modules, global/token CSS and both dictionaries.
Compared against: reference `my-registrations-section.tsx` at HEAD, the other account card `claim-list-item.tsx`, the account/auth forms (`registration-form`, `new-profile-request-form`, `my-players-section` claim form, `player-lookup-form`, auth forms), `StatusPill`, the client's 6 other `<dl>` files.

## Checklist §A (lines 15–27): met, no report
Split (section is a server component with `useId`; cancel form moved, only `paid` added as line 23 asks) · card order head → facts → payment block → cancel last · `paymentStatusTone()` beside `accountStatusTone`, tones AWAITING/REFUND_NEEDED `pending`, PAID `official`, REFUNDED `scheduled`, UNPAID none · block `<div>` grid gap 8, no divider, first line `p.meta` "Lệ phí" + pill, due line via `formatMatchTime(…, ACCOUNT_TIME_ZONE)` · details only while `transfer`, `<dl>` (P7) on `.values` (2px gap reused, not rewritten) · QR server `<svg role="img" aria-label>`, `--qr-size: 240px` (4-base, ≤ 316, ≥ 200), under the details < 768, beside from 768, details first · receipt island: `AuthField type="file"` + `accept`, label/hint as the table, `btn-outline` + `styles.button`, `authCopy.common.sending`, `AuthFormMessages`, `router.refresh()`, "Đã gửi ảnh lúc" line · state lines one `p.meta` each · paid-cancel second confirm text · `pay` flash wins over `review`, same `p[role=status].success` · form fee line after the sub-event select, `p[role=status].meta`, none at fee 0 · every amount through shared `formatVnd` · Q3 defaults (no save-QR button + phone hint; re-upload allowed; no copy on the amount) · vi/en key parity clean · new spacing 8/12/24/32/240 all on the 4 base (24 is new to account.module.css, used 22× elsewhere in the client) · every colour pair is one the family already uses (muted/surface, pill tones, btn-outline, ink/surface) · all new files < 200 lines.

## Differences

```
apps/client/src/components/common/copy-button.tsx:33   "copied" confirmation
  <span role="status" className="visually-hidden"> -> "Đã sao chép" is heard, never seen; the button text stays
  "Sao chép", so a sighted visitor gets no sign the copy worked (then switches to the bank app).
  Q1 describes "Sao chép", then role=status "Đã sao chép"; the copy row's nearest existing (admin copyable,
  temp-password-modal.tsx:35, amend-scores-modal.tsx:77, 2 of 2) shows it visibly; the 7 other role=status
  elements in the client (6 files) + the new fee line are all visible text.
  registration-payment.spec.ts:43 asserts toBeVisible() on it — Playwright passes a 1x1 clipped box, so the
  test cannot see this.
  Fix: render the status visibly (e.g. a .meta-styled span after the button, class passed in), keep the button
  label constant. Severity: medium.

apps/client/src/components/account/account.module.css:68 (+ registration-payment-panel.tsx:24)   copy button size
  btn-outline resized by hand: min-height 32px, padding 0 12px, font-size 13px. The other 17 btn-primary /
  btn-outline uses in the client (15 files; 6 are btn-outline) keep the global 44px / 0 24px / 14px
  (global.css:67-81); none overrides them. Likely on purpose (inline in a 13px value list; 32px still ≥ 24px).
  Fix: lead decides — record the compact inline variant as agreed, or use `btn-outline ${styles.button}` (44px).
  Severity: low.

apps/client/src/components/account/receipt-upload-form.tsx:34,52   after a successful upload
  Manual formAction (onSubmit + startTransition) is not auto-reset: the picked file stays and "Gửi ảnh" stays
  enabled under "Đã gửi ảnh chuyển khoản." + the new "Đã gửi ảnh lúc …" line, inviting a duplicate send.
  Family after success: clears its fields (new-profile-request-form.tsx:36-43) or disables the button
  (my-players-section.tsx:37); the cancel form unmounts.
  Fix: in the success effect reset the form (ref) and setPicked(false). Severity: low.

apps/client/src/components/account/registration-payment-panel.tsx:39-42 (payment-qr.tsx:27-32)   QR failure
  PaymentQr returns null when the payload cannot be encoded, but the phone hint "Chụp màn hình mã QR …" still
  renders under a QR that is not there (< 768px).
  Fix: render the hint only with the QR (move it into PaymentQr, or return the box from it). Severity: low.

apps/client/src/components/common/copy-button.tsx:24-26   copy refused by the browser
  Silent: nothing shown or announced. Family failures are a visible role=alert (auth-form-messages.tsx:9,
  player-lookup-form.tsx:65). The value stays selectable, so the visitor is not stuck.
  Fix: optional short error in the same status slot, or accept silence. Severity: low.

apps/client/src/i18n/en.json:725,732,735 vs 733,734,736,773,774,777   one thing, two names (en only)
  "Transfer receipt (optional)", "Receipt sent.", "Receipt sent at {time}" vs "this image", "Send image",
  "This image could not be sent…", "The image is too large…", "Images cannot be sent…". vi uses one noun
  ("ảnh chuyển khoản" / "ảnh") throughout; the lead's en hint says "image".
  Fix: one en noun — "image" matches vi and the lead's hint ("Transfer image (optional)", "Image sent.",
  "Image sent at {time}"), or "receipt" everywhere. Severity: low.

apps/client/src/i18n/{vi,en}.json:736 vs :774   same string under two keys
  account.registrations.receipt.invalid == account.errors.RECEIPT_INVALID (vi and en identical).
  Fix: island uses copy.errors.RECEIPT_INVALID (copy is already passed in); drop receipt.invalid. Severity: very low.

apps/client/src/components/account/claim-list-item.tsx:31-36   whole set: label/value pairs on /account
  The registration card now writes them as <dl><div><dt><dd> (P7); the claim card on the same page still writes
  <ul className={styles.values}><li>Label: value. P7 (accepted) "covers the transfer details, the answers and
  the claim card's submitted values"; P24a's file list does not name claim-list-item.tsx, and a grep of the
  other W4 phase files found no phase that does (P26b covers answers only).
  Fix: lead assigns it (P24a owns the client in M and has account.module.css open; ~6 lines; the club row
  needs a label — clubLabel carries "(không bắt buộc)"). Severity: low-medium.
```

On purpose, no report: `.values dt::after { content: ': ' }` is the client's first generated colon (the 6 other `<dl>` files style `dt` instead), but it keeps the `.values` "Label: value" look line 27 asks to reuse.

## Against something asked (not a deviation of the page)
- `vi.json:716` "Đã quá hạn chuyển khoản." is the lead's text (phase spec, review note P23b M1). It goes against checklist line 22 ("hết hạn" is the project's word). Recount: at HEAD admin 14 hits in 9 files and client 6, against 0 for "quá hạn", which is now 1. The same card's `vi.json:729` also says "hết hạn chuyển khoản". So the card uses two words for one deadline. If the lead agrees: "Đã hết hạn chuyển khoản." (en `en.json:716` is already consistent).

## Corrections of the checklist
- Copy table row "A form" gives three strings ("Lệ phí: {amount} / VĐV" · "… / cặp" · "Chuyển khoản trong {hours} giờ sau khi gửi."). Line 25 and phase spec Requirements give one sentence, "Lệ phí: {amount} / VĐV|cặp · chuyển khoản trong {hours} giờ". The table should carry the single sentence. Whether to keep "sau khi gửi" is a wording question for a person.
- The new-copy table lacks the strings below. Nobody has read them yet.

## New copy outside the checklist's table (for a person to read)
- vi `payment.overdue` "Đã quá hạn chuyển khoản." (see above)
- vi `errors.RECEIPT_TOO_LARGE` "Ảnh quá lớn. Hãy chọn ảnh nhỏ hơn."
- vi `errors.PAYMENT_NOT_AWAITING` "Đăng ký này không còn chờ chuyển khoản."
- vi `errors.PAYMENT_UNAVAILABLE` "Chưa thể nhận lệ phí cho nội dung này lúc này. Vui lòng thử lại sau."
- vi `errors.RECEIPT_UPLOAD_UNAVAILABLE` "Chưa thể gửi ảnh lúc này. Vui lòng thử lại sau." This one is unreachable (see deviation 3).
- en for all the A rows (en.json:705-736, 755-756, 773-777).

## True, but not this task's (settled by a line)
- PAID shows the pill "Đã thanh toán" and the line "Đã thanh toán lúc {time}". REFUNDED shows the pill "Đã hoàn tiền" and the line "BTC đã hoàn tiền.". Lines 17 and 22 settle both. A person may want only one.
- An AWAITING, cancellable card carries up to 4 red outline buttons: 2 × "Sao chép", "Gửi ảnh" and "Hủy đăng ký". The family card has at most 1. Each one is settled (Q1, line 21, existing).
- Phones in landscape wider than 768 CSS px get the desktop layout: QR beside the details, no hint. That follows line 20's breakpoint (level 5).

## Implementer's deviations — judgement
1. Form fee line uses line 25's single sentence, not the copy table's third string. **Accept.** The binding section line and the phase spec agree. The table is what needs correcting (above).
2. QR hint hidden from 768 px with CSS `display:none`. **Accept.** This matches "< 768 px only", and `display:none` also keeps desktop screen readers from hearing a phone-only instruction. Tested at 390 (visible) and 1440 (hidden).
3. A 503 shows the shared `auth.common.unavailable`, so `RECEIPT_UPLOAD_UNAVAILABLE` is unreachable. **Accept for the UI.** The visitor gets the same 503 message as every account and auth form (`auth-action-runner.ts:47` runs before `errorCopy`). The key is dead copy. Drop it or keep it consciously. The shared runner stays out of scope.
4. Raw `PUT` with `Buffer`, server re-validation. **Not judged.** Transport, no UI.
5. Overdue is decided on the server render clock, and bank-not-configured shows only the deadline line. **Accept, with one small fix.** `isPast` (panel:71) and the gates on `transfer` / `canUploadReceipt` (:72, :74) are independent. Clock skew between Next and the API can therefore show "Đã quá hạn" together with the QR, details and form, while the lead's note says "instead of". Fix: gate both on `!overdue`. Bank-not-configured gives the visitor a deadline with no account and no copy saying why. Line 19 allows it, and the API refuses new paid registrations without bank settings, so this happens only if the settings are cleared later. This is a question for the lead.
6–7. The e2e world (advisory lock on the bank settings, its own world per worker). **Not judged.** Test set-up, no UI.
- Claim "No departure from checklist section (A)": this holds line by line. It does not cover the visible copied feedback or P7's claim-card part (Differences).
- Unlisted choice: the en hint says "organizers" where the lead wrote "organisers". **Correct.** en.json uses "organizers" 15× and "organisers" 0×.

## Checked by reading
All 12 modified and 7 new client source files in the diff. The HEAD reference section. Every class the new code uses, traced to its rule: account.module.css → auth-form.module.css → contact-form.module.css, status-pill.module.css, empty-state.module.css, global.css (`btn-*`, `visually-hidden`), tokens.css (`--color-ink`, `--color-surface` exist). The vi/en diffs plus a key-parity script. `formatVnd` (shared; NBSP before the unit) and `formatMatchTime`. The runner and transport error mapping. The e2e assertions relevant to the UI.

## Not evaluated
- Anything only rendering shows:
  - real row heights in `.values`: two rows carry a 32 px button and two do not, on a 2 px gap;
  - whether "Nội dung chuyển khoản: CODE [Sao chép]" wraps at 390 (about 316 px of content);
  - how far right the QR sits on a wide desktop card;
  - wrapping of the fee line with its pill;
  - the 32 px button's final width.
- The native file input's inner button. Its look and label language come from the browser's UA stylesheet: no `::file-selector-button` rule, and it is the client's first file input. Its colours are unevaluated.
- Screen-reader output: announcement of the inserted `role=status` lines, and whether the generated ": " is read. Clipboard behaviour per browser (iOS Safari permissions). HEIC and large-photo downscaling on real devices.
- No accessibility standard is named in the checklist or docs/code-standards.md. Contrast and target size were therefore compared with the family only (the implementer reports axe wcag2a/aa/21aa/22aa clean).

Cost (estimate): 1 page (/account registration card) + the register form + 5 new components compared. About 58 project files opened (most partially; 4 of them plan or report files). About 30 searches. 1 skill file read. No subagents.

## Unresolved questions
1. Should the copied confirmation be visible? Recommended: yes.
2. Copy button: keep the 32 px inline variant (record it as agreed) or use the 44 px `btn-outline`?
3. Overdue wording: "quá hạn" (the lead's text) or "hết hạn" (the project's word, as on the same card)?
4. P7's claim-card `<dl>`: P24a now, or P26b?
5. en noun for the receipt: "image" or "receipt"?
6. Bank-not-configured AWAITING card: is the deadline line with no account acceptable?

**Status:** DONE_WITH_CONCERNS
**Summary:** Every item of §A (lines 15–27) is met, and the P7 `<dl>`, Q1 pieces and Q2/Q3 defaults are as answered. The concerns are beyond the items. The copy button's "Đã sao chép" is screen-reader-only, and the e2e cannot catch it (medium). The copy button is a hand-resized `btn-outline` (32 px against the family's 44). The receipt form keeps the file and an enabled button after success. The phone hint survives a failed QR. en calls the receipt two names, and one string sits under two keys. P7's claim-card part is unassigned. The lead's "quá hạn" goes against the project's "hết hạn", also used on the same card. Nothing was rendered.
