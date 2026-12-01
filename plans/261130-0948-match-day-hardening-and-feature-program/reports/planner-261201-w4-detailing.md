# Planner report — W4 detailing (2026-12-01, HEAD 9fd09d4)

Phase files 23a–26b written; `plan.md` has a W4 table (Later-waves row now points to it, owner action 7 added, W3 result block merged into fewer lines without loss; 129 lines). `file-ownership-matrix.md` has a W4 section. UI rules: `ui-consistency-checklist-w4.md` (finding-patterns pass, 128 lines) folded into 24a/24b/25b/26b. Validation Session 3 not written (lead).

## Groups
| Group | Phases | Why |
|---|---|---|
| K | 23a alone | schema + shared contracts + compile-through; every later phase compiles against it |
| L | 23b ‖ 23c ‖ 23d | file-disjoint: visitor API / organizer API + DTOs / worker |
| M | 24a ‖ 24b ‖ 25a | client UI / admin UI / partner backend (API + worker + schema) |
| N | 25b ‖ 26a | partner UI (client + admin) / questions backend |
| O | 26b alone | questions UI (same form, card, modal as 25b) |

Estimates: 23a 2 d, 23b 1.5, 23c 2, 23d 1.5, 24a 2, 24b 2, 25a 2, 25b 1.5, 26a 1.5, 26b 1.5 → ~17.5 d agent work, ~10 d critical path. Split vs outline: the registration code is one hot spot (submit, views, approve, form, card, modal, dictionaries), so phases split by owner, not by feature; numbering kept (W5 starts at 27).

## Phases (one line each)
- **23a** schema (13 Registration payment columns, `SubEvent.entryFeeVnd`, `Event.paymentDeadlineHours` default 48, enum `RegistrationCancelReason`, CHECKs), shared payment state/code/`formatVnd`, VietQR builder, bank settings group "Thanh toán", private `private/` storage prefix, view/error contracts, test fixtures.
- **23b** submit snapshots fee + `KMT`+6 code + due time; payment block with QR payload in every visitor view; `PUT registrations/:id/receipt` (private, sniffed, ≤ 1 MiB, replaceable).
- **23c** "Đã nhận tiền" / undo / "Đã hoàn tiền" (idempotent, row-locked, audited), approve needs payment, reject flags refund, `payment` filter + event-wide code search, admin receipt stream, fee + deadline in admin DTOs with a bank-account guard.
- **23d** 5-min sweep cancels unpaid overdue rows (CAS, SYSTEM audit, existing mail path), expiry copy + refund line, redrive, receipt retention (event end + 30 d).
- **24a** account card: payment pill, amount, deadline, bank details, server-rendered SVG QR (`lean-qr`), receipt upload with in-browser downscale; form fee line; `pay` flash.
- **24b** inbox "Thanh toán" column, actions, approve gate, filter, code search, decision-modal summary + receipt preview; fee field (modal, list, bulk); deadline field; audit labels.
- **25a/25b** (Q4 A) doubles partner without a profile: typed partner + consent → BTC links or creates at approval; personal data erased at every exit (SQL CHECK).
- **26a/26b** (Q5 A, Q6 A) up to 10 questions per event (5 types), validated answers with label snapshot, admin review + "Xuất Excel" per sub-event, registrant sees own answers.

## Findings from the code (drive the design)
- No payment code exists anywhere (checklist U1/U2: 0 hits for money, VND, receipt words).
- `incoming/` is the only private prefix; whole-bucket public-read is allowed by docs (`deployment-guide.md:290-297`) → receipts need the private bucket; fail closed (`hasPrivateStorage`).
- Server actions cap at 1 MB (Next 16 default, global) → in-browser downscale instead of raising the global limit.
- The visitor API is only reachable via the client's server (SSR secret); receipts travel browser → Next action → API `PUT` raw bytes; `receiveUpload` (media) is reused.
- Admin is same-origin with the API (nginx `/api/`), so `<img src=apiUrl(...)>` authenticates by cookie; no blob plumbing.
- `events.service.ts` is at 200 lines; `toEventFields` spreads the body, so `paymentDeadlineHours` needs no service edit. `sub-events.service.ts` lists create fields explicitly (188 lines) → guard in a new file.
- The generic settings page makes a `choice` required (`settings-field.tsx:91`) → "Chưa chọn" = `NONE`.
- `apps/client/tests/unit/registration-form-state.test.ts:5` builds a `PublicRegistrationSubEvent` → a required `feeVnd` breaks client typecheck unless K fixes it (assigned to 23a).
- `online-registration-world.ts` (client e2e) is already 217 lines → new worlds go to new support files.
- The test env has `STORAGE_DRIVER=s3` and no `S3_*` names; API e2e switch to `local` via `useTempUploadDir()`; the client receipt e2e exports `STORAGE_DRIVER=local` + temp dir for the API web server.
- Existing Excel exports (3 of 3) → P26 export is xlsx, not CSV (checklist Q3).

## VietQR research (researcher, 2026-12-01; CRC re-verified here with an independent script)
- Decision: build the EMVCo payload in code; reject img.vietqr.io (sends account, amount, code and visitor IP to a third party; runtime dependency).
- Layout: `00`=01 · `01`=12 (dynamic; sources disagree, one constant) · `38` = `00` GUID `A000000727` + `01`(`00` BIN 6 digits, `01` account ≤ 19) + `02` `QRIBFTTA` · `53`=704 · `54` integer VND · `58`=VN · `62`/`08` content, ASCII A–Z0–9, ≤ 25 · `63` CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF) over everything incl. `6304`.
- Golden vector: `00020101021238570010A00000072701270006970436011300110012345670208QRIBFTTA530370454061500005802VN62130809KMT7F3K9Q6304C68F` (BIN 970436, account 0011001234567, 150 000, KMT7F3K9Q); `crc16('123456789') = 29B1`.
- Not verified: official NAPAS spec PDF, amount lock in bank apps, whether banks alter the content (match by substring), bank behaviour for `11` vs `12` → owner scan test (plan owner action 7).
- BINs (SBV list 2023-12-31): Vietcombank 970436, VietinBank 970415, BIDV 970418, Agribank 970405, Techcombank 970407, MB 970422, ACB 970416, VPBank 970432, TPBank 970423, Sacombank 970403, VIB 970441, HDBank 970437.
- QR library: `lean-qr` 2.7.4 (MIT, 0 deps, ESM, active); fallback `qrcode-generator` (0 deps). `qrcode` has 3 runtime deps; `qrcode-svg` stale.
- Sources: github.com/thanhtinhpas1/vietqr-parser, github.com/subiz/vietqr, github.com/ducnpdev/vietqr, dev.to "Reading VietQR on the phone", sbv.gov.vn BIN list (sbv622219), npm registry.

## Migrations (all additive; deploy together after the W4 gate, outside match hours)
- 23a `<ts>_add_registration_payments`: 13 Registration columns + enum + unique/plain index + 8 CHECKs; `SubEvent.entryFeeVnd`, `Event.paymentDeadlineHours`.
- 25a `<ts>_add_registration_proposed_partner`: 4 nullable columns + CHECK.
- 26a `<ts>_add_registration_questions`: `Event.registrationQuestions` JSONB default `[]`, `Registration.answers` JSONB.
- Each: strip `DROP INDEX` of the partial indexes from `migrate diff`; rollback = drop the added columns/type.

## Validation questions for the user (recommendation first)
1. **Receipt and the auto-cancel (P23d/P23b).** A) A receipt sent before the deadline stops the auto-cancel; BTC then confirms or rejects. Reason: BTC's bank check can lag the payment, and a pending registration holds no slot, so a waiting row costs only a manual reject. B) No change: cancel at the deadline unless BTC confirmed (your current default). C) The first receipt extends the deadline once by 24 h.
2. **Money arriving after the auto-cancel (P23c).** A) No reopen: the late payer registers again while open, or BTC adds the entry by hand (simplest). B) "Đã nhận tiền" reopens a registration the system cancelled, if no draw is published and no newer active registration names the same players.
3. **Visitor cancels after paying (P23b/P24a).** A) Allowed; the row becomes "Cần hoàn tiền" and BTC refunds by hand, then marks "Đã hoàn tiền". B) Blocked once paid; the visitor contacts BTC.
4. **"Doubles pairing for new players" (P25).** A) The registrant types the partner's name, gender, birth date, club and ticks the partner's consent; BTC links an existing profile or creates a private one while approving. B) The partner confirms from their own account (invite/accept; both need approved profiles). C) A "looking for a partner" list per doubles event; BTC pairs solo registrations (fee per person then needs a rule). D) Keep as today (BTC adds such pairs by hand).
5. **Question types (P26).** A) Short text, paragraph, one choice from a list, yes/no tick, phone; each can be required; ≤ 10 per event. B) A + multiple choice, number, date. C) Short text and paragraph only.
6. **Question scope and where answers show (P26).** A) One set per event (all its sub-events); answers to BTC in the review and in an Excel download per sub-event, and to the registrant on their account; never public or in e-mails. B) A separate set per sub-event. C) Review only (no download, not on the account page).
7. **New UI pieces (checklist Q1, one answer).** A) Yes: shared `formatVnd`; client payment panel, server QR (new dependency `lean-qr`), receipt form, copy button; field extractions for the partner form; admin payment files, `SearchInput` export, questions editor. B) No: written inside the existing pages (several then pass 200 lines).
8. **UI defaults (checklist Q2/Q3, P7/P8, one answer).** A) Accept all: code search above the sub-event pills; no "save QR" button (screenshot hint on phones); digit grouping in the fee input; Excel export; re-upload replaces the receipt; choice options one per line; no copy on the amount; `<dl>` for label/value lists; `fontSize: 12` → token. B) List the changes.

## Lead decisions taken as defaults (technical; record in Session 3)
- 23→23a–d, 24→24a/b, 25→25a/b, 26→26a/b; groups K–O as above.
- Code `KMT` + 6 from `23456789ABCDEFGHJKMNPQRSTVWXYZ`, unique index; confirm allowed while PENDING until the sweep runs; undo while PENDING; refund derived, "Đã hoàn tiền" recorded.
- Sweep every 5 min, batch 100; receipts ≤ 1 MiB, JPEG/PNG/WebP, magic-byte check, kept until event end + 30 d; receipts refused without private storage.
- Fee shown in the registration form only (public event pages unchanged; organizers keep writing fees in the info text).
- No mail on payment confirm (the approval mail follows); dashboard refund counter left out (no cross-event list exists, limit #7).

## Risks worth the lead's eye
1. Organizer confirmation lag vs a strict deadline (Q1) — the one product risk with real money.
2. Unverified bank-app behaviour of the QR (owner scan test before the first paid event).
3. Shared `_test` DB serialisation in L and M (two API suites + worker DB tests + Playwright, three migrations across the wave).

## Unresolved questions
- The 8 validation questions above.
- Production: is `S3_INCOMING_BUCKET` set and private? Without it, receipts stay off (fail closed) — owner action 7.
- Answers retention (P26) has no purge yet; follow-up candidate for W8.
