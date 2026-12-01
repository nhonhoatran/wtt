# UI verify — P25b doubles partner without a profile (checklist W4 §D)

**Who checked and what:**
- Checker: a separate agent, not the author.
- Code: the uncommitted worktree `F:/wtt-wt/p25b` (branch w4/p25b, base 3672029). 12 files are modified and 6 are untracked: 4 source files and 2 tests.

**Bounds and themes** (as the checklist header):
- Client: `apps/client` and its libraries. Theme: `tokens.css` + `global.css`.
- Admin: `apps/admin` + `@kamito/ui-tokens` / `@kamito/shared`. Theme: `buildAntdTheme()`. It overrides no spacing token, so antd's defaults apply.
- There is no `DESIGN.md` and no dark mode.
- Nothing was rendered. No server and no DB were used. I only read code.

**Compared against:**
- the named references at HEAD:
  - `new-profile-request-form.tsx` for the client disclosure (§D:69);
  - `new-profile-review-modal.tsx` for the admin block (§D:73);
- `sign-up-form.tsx:30-31` for the consent tick;
- `my-players-section.tsx:60` for the auto-open;
- the decision modal and the account card at HEAD, as the holders;
- the admin's other modals and the vi/en dictionaries, for counts.

**Implementer report:** its final message, which has its own list of checklist deviations, was not available to me. The report file has 3 concerns. I judged those, and every deliberate choice I could see in the code.

**Not of the kind:** `registration-form-state.ts`, `account-form-fields.ts`, `account-action-types.ts`, the unit test, `registration-proposed-partner.spec.ts` and `registration-partner-review.browser.mjs`. I read them for behaviour only and did not measure them as pages.

## Met: §D lines 70–73, copy row D, Q1 (nothing to report)
- **§D:70, the disclosure:**
  - It is `<details className={styles.disclosure}>` with `<summary className={styles.summary}>`.
  - It sits inside the registration `<form>`, only for doubles, after the partner search and the "chosen" line (registration-form.tsx:91-105).
  - It opens by itself when the search finds nobody (:96, as my-players-section.tsx:60, plus a `!partner` guard).
  - A picked partner closes it, and opening it clears the pick (:67-70, :98).
- **§D:71, the fields:**
  - The four fields come from `new-profile-fields.tsx` (Q1), with prefixed names.
  - They use the shared `AuthField` and the reference's fieldset and radio classes.
  - The reference form renders exactly as before: same names, hints, `autoComplete` and `required`.
  - The gate is `isNewProfileValid` plus the consent tick (registration-form-state.ts:35-48).
  - The consent tick is written as in sign-up-form.tsx:30-31: `styles.consent` + `styles.checkbox`, label around the input, `required`.
- **§D:72, the card line:** "{name} (chờ BTC tạo hồ sơ)" is on the players line, as a `p.meta` (my-registrations-section.tsx:54), through `format` and the `partnerPending` key.
- **§D:73, the admin block:**
  - `Row gutter={[token.margin, token.margin]}`, with `Col xs=24 md=10` and `md=14`.
  - `NewProfileCandidates` is imported unchanged, with its "Liên kết hồ sơ này" `ConfirmActionButton`.
  - The create fields are imported from `new-profile-form-fields.tsx` (2 users).
  - "Đã kiểm tra trùng?" is asked before a create when candidates exist. It is the same prompt object as the claim modal's (online-registration-approve-modal.tsx:71-72).
  - The width is 900 only in partner mode and 640 otherwise (§B:55).
  - Loading shows `Skeleton rows 4` and a failure shows an error `Alert`, as in the reference.
- **Copy row D:** the 4 vi strings are exact. The en keys were added in parity (3 of 3).
- **Q1:** all four extracted files exist, and each shared piece has exactly 2 users.
- **Flag colour:** the flag is orange, as §B:43 says; 7 of the 8 flags are orange now.
- **Values:**
  - Client: no new class, value or literal. Every class the new markup uses has a rule in `account.module.css` or in the stylesheets it composes (auth-form, contact-form).
  - Admin: only `token.margin` and `token.marginXS`. The 900 width is a named constant, as in the reference.
- **Contrast:** no new colour pair. The client pairs are the reference's, and the orange Tag is already used by 6 flags.
- **Files and scope:** every file is under 200 lines. Only `apps/client` and `apps/admin` were touched.

## Differences
Each item gives its severity, the file:line, what it differs against, and a fix.

**D1 · medium · the admin shows the typed partner only inside the approve block**
- **Where:**
  - The players cell lists `row.players` only (`apps/admin/src/pages/event-hub/online-registration-columns.tsx:57-68`, unchanged).
  - The names line joins `registration.players` only (`online-registration-approve-modal.tsx:56,97`).
  - `row.proposedPartner` (`fullName`, `club`, `birthYear`) is read only as a boolean (`:60`).
- **Effect:**
  - A doubles request with a typed partner shows one person in the inbox row, and one person in both decision modals.
  - The flag says that a partner exists, not who.
  - A BTC member who rejects such a request never sees the partner's name.
- **Against:** the checklist does not cover this region, so I worked it out from the code.
  - The client card prints the pair (§D:72).
  - The cell writes each person of a pair as the name plus a secondary "code · birthYear" line (`:60-66`).
  - The row already carries those values for the typed partner.
- **Fix:**
  - After the linked players, render the typed partner as `Typography.Text`, with no link (there is no profile yet). Add a secondary line `[club, birthYear].filter(Boolean).join(' · ')`.
  - Add the name to the modal's names line, e.g. "A / B (đề xuất)".
  - The columns file is outside P25b's file list, so the lead picks the owner: P25b or P26b.

**D2 · medium · the flag "Đồng đội chưa có hồ sơ" stays on decided rows**
- **Where:**
  - The label is at `online-registration-labels.ts:33,44`, as planned.
  - The flags cell renders every stored flag (`online-registration-columns.tsx:84-93`).
  - Flags are written at submit (`apps/api/src/modules/public-account/registrations/registration-submit.service.ts:69`), and nothing ever clears them:
    - the admin view maps them for every status (`…/online-registration-admin/registrations/admin-registration-view.ts:49`);
    - the approval update does not touch them (`registration-approval.service.ts:68-78`).
- **Effect:**
  - After "Liên kết hồ sơ này" or "Tạo hồ sơ mới", the APPROVED row lists both players with profiles.
  - It still shows the orange "Đồng đội chưa có hồ sơ".
  - On the same screen, the same partner is also called "Đồng đội đề xuất" (the block title, labels `:54`).
- **Against:** the label is as planned (phase spec, Requirements), so this is a cost of the plan, not a deviation. `DUPLICATE_PENDING` also outlives its moment, so the project has no rule here.
- **Fix (UI only; the lead decides). Either:**
  - show `PROPOSED_PARTNER` only while `row.proposedPartner` is set (the view nulls it once the row is decided), through a small helper in `online-registration-labels.ts` that the flags cell uses; or
  - relabel the flag "Đồng đội đề xuất", so one name covers both places.

**D3 · low-medium · the en birth-date hint addresses the visitor inside the partner fields**
- **Where:**
  - `apps/client/src/components/account/new-profile-fields.tsx:48` keeps `t.birthDateHint` in partner mode.
  - The en text is "A full date of birth is needed to place **you** in an age group" (`en.json:664`).
- **Against:** the same component's own rule one line down.
  - In partner mode it drops the club hint, because that hint speaks to the visitor (`:49`; `en.json:666` "…you play for").
  - `vi.json:664` is neutral, so only en is wrong.
- **Fix:** make the en `account.newProfile.birthDateHint` neutral about the person, e.g. "A full date of birth is needed to place the player in an age group". It stays correct for the reference form, and no code changes.

**D4 · low-medium · the partner disclosure does not say who sees the data**
- **Where:** `new-partner-fields.tsx:27-35` holds the fields and the consent tick, with no note.
- **Against:**
  - §D:69 names the whole new-profile form at level 3. That form ends its fields with `t.privacyNote` (`new-profile-request-form.tsx:47`; HEAD `:67`).
  - §D:71 imports only the four fields (`:53-66`), so the note fell between the two lines.
  - The 2 account forms that take private data both say who sees it: the new-profile note, and the receipt hint "Chỉ BTC xem ảnh này…" (`vi.json:738`).
  - This disclosure is the third such form, and it posts another person's birth date.
- **Fix:**
  - Add `<p className={styles.meta}>{copy.newProfile.privacyNote}</p>` after the consent tick.
  - `vi.json:669` is already neutral. In `en.json:669`, change "…to create your profile…" to "…to create the profile…".
  - No new key is needed.

**D5 · low · nothing but the summary says the four fields belong to the partner**
- **Where:** `new-partner-fields.tsx:30-34`.
  - The labels "Họ và tên" / "Giới tính" / "Ngày sinh" / "Câu lạc bộ (không bắt buộc)" come unchanged from `newProfile`.
  - They sit in a form whose other fields are about the registrant (e.g. "VĐV").
  - Someone moving from field to field hears "Họ và tên" with no owner.
  - The tie between each label and its field is fine: it goes through the shared `AuthField`.
- **Against:** the named reference puts a heading before the same fields (`<h3>` `t.title`, HEAD `:50`). There, the person is the visitor.
- **Fix (decide). Either:**
  - wrap the four fields and the consent in `<fieldset className={styles.fieldset}><legend>{copy.register.partnerLabel}</legend>`. This is the client's only fieldset pattern (`new-profile-fields.tsx:36-37`), and `register.partnerLabel` ("Đồng đội" / "Partner") is in both dictionaries but used nowhere; or
  - accept the summary as the context.

**D6 · low · en wording of two new strings**
- `en.json:757` says "Partner without a profile? **Send** your partner's details".
  - The project's en for "Gửi thông tin" is "Submit … details" in 3 of 3 strings (`en.json:656`, `:667`, `:671`; used in 2 components).
  - Fix: "…? Submit your partner's details".
- `en.json:691` says "{name} (**waiting for** the organizers to create a profile)".
  - The project's en for "Chờ …" is "Pending", "Awaiting …" or "… pending" in 4 of 4 strings (`:648`, `:702`, `:712`, `:714`).
  - Fix: "{name} (awaiting a profile from the organizers)".

**D7 · low · submit stays disabled, with no reason given, when a refused character is present**
- **Where:** `registration-form-state.ts:36` adds `isSafeText(fullName)` and `isSafeText(club)` to the gate. If a pasted name carries a bidi mark or a control character, "Gửi đăng ký" stays disabled and nothing says why.
- **Against:**
  - The reference gates on `isNewProfileValid` only (`new-profile-request-form.tsx:30`), and lets the server action name the failing field (`claim-actions.ts:26`, `newProfileInvalidMessage`).
  - §D:71 names `isNewProfileValid` only.
- **Fix:** nothing now; this input is rare (see concern 1). When `registration-actions.ts` is next opened, map the `partner` key to a partner message in `onInvalid`, and drop `isSafeText` from the gate.

**D8 · low · the admin block is a named region landmark**
- **Where:** `registration-partner-review.tsx:44-45` wraps the block in `<section aria-label="Đồng đội đề xuất">`, around a visible strong title with the same text. That makes a region landmark inside the dialog, and a screen reader announces the name twice.
- **Against:**
  - The admin's other titled blocks inside modals are plain holders with a strong-text title, in 3 of 3 modals (`auto-schedule-modal.tsx:56`, `bulk-sub-event-modal.tsx:119,133`, `match-abandon-modal.tsx:57`).
  - `<section>` appears only once elsewhere in admin, on the print page.
  - Where a title names a control, admin uses `aria-labelledby` (`bulk-sub-event-modal.tsx:125,135`).
- **Fix:** use `<Flex vertical gap="small">`, as the modal's own block does (`online-registration-approve-modal.tsx:96`). That also replaces the Row's `marginTop` (`registration-partner-review.tsx:46`).

**D9 · low · the gap doubles where the block ends**
- **Where:**
  - The extracted fields keep antd's Form.Item bottom margin, `marginLG` = 24 (`new-profile-form-fields.tsx:21-32`).
  - The decision modal lets its holder own every gap with `Flex gap="middle"` = 16, and zeroes its own items' margins (`online-registration-approve-modal.tsx:114,118`).
- **Effect, by the written values:**
  - From "Câu lạc bộ" to the note's label is 24 + 16 = 40 when the field column is the taller one.
  - Every other block edge in this modal is 16.
  - In the reference, the note follows the club field at 24.
- **Fix:** accept it, or let the block drop the last item's margin. Every value is on the token scale. The rendered result is unevaluated.

**D10 · low · the two ways to approve are gated differently**
- **Where:**
  - The OK button waits for a ready override reason (`online-registration-approve-modal.tsx:87`).
  - The candidates' "Liên kết hồ sơ này" button only waits while a save runs (`saving`; `:113` → `registration-partner-review.tsx:51`).
- **Effect:** after a refusal that an override can lift, linking sends an empty or short reason and is refused again.
- **Fix:** pass `disabled={saving || (asking && !overrideReasonReady(reason))}`.

**D11 · low · the create fields stay editable while a write runs**
- **Where:**
  - The reference's Form has `disabled={busy}` (`new-profile-review-modal.tsx:74`; HEAD `:76`).
  - The decision modal's Form does not (`online-registration-approve-modal.tsx:94`).
- **Against:** the named block's behaviour (§D:73, level 3). Across admin there is no convention: 1 of the 17 other modal forms does this, and it is the reference.
- **Fix (decide):** add `disabled={saving}` to the decision modal's Form (the note field goes with it), or leave it.

**D12 · low · API field errors on the create fields come back as one banner**
- **Where:**
  - A refusal goes into `feedback` as a single message (`use-online-registrations.ts:52-60`), shown at the top of the modal.
  - The reference puts `failure.errors` on the create fields themselves (`new-profile-review-modal.tsx:44-46`).
- **Fix:** low priority, because the fields' own rules already cover what the API checks. If wanted, the hook would map `partner.create.*` errors onto the fields. That hook is outside P25b's file list (see concern 2).

**D13 · low · without the create permission, OK is disabled instead of hidden**
- **Where:** `online-registration-approve-modal.tsx:87` disables "Tạo hồ sơ mới" and gives no reason.
- **Against:**
  - The reference renders its create button only when `canCreate` is true (`new-profile-review-modal.tsx:89`).
  - The admin's rule is to hide what the API would refuse (`providers/access-control-provider.ts:16,25`).
- **In practice:**
  - In the current permission matrix, only ADMIN can approve (`tournaments.update`, `admin-registrations.controller.ts:45`), and ADMIN can create.
  - So the disabled state shows only while `useCan` loads.
- **Verdict:** accept. Noted.

**D14 · low · dialog text lives in a component file**
- **Where:** `DUPLICATE_CHECK_PROMPT` is in `new-profile-form-fields.tsx:8-12`.
- **Against:** the folder keeps its dialog texts in `player-claim-labels.ts`: `DECISION_TEXT` `:66-70`, `CLAIM_ACTION_LABELS` `:48-51`, `NEW_PROFILE_BANNER` `:39-40`.
- **Fix:** move it there. Nothing the user sees changes.

## Done as planned: the cost of each choice (no change proposed)
- **The OK text "Tạo hồ sơ mới"** (`online-registration-labels.ts:55`, `online-registration-approve-modal.tsx:82`; phase spec, Requirements).
  - The reference names the same create-and-decide act "Tạo hồ sơ & duyệt" (`player-claim-labels.ts:49`).
  - After a create or a link, the toast stays "Đã duyệt đăng ký" (`use-online-registrations.ts:35`). The reference says "Đã tạo hồ sơ và duyệt yêu cầu" or "Đã liên kết với hồ sơ có sẵn" (`new-profile-review-modal.tsx:53,63`).
  - With an override, the OK text "Duyệt với lý do ghi đè" also creates the partner, without saying so.
- **Gender preset and locked for MEN/WOMEN sub-events** (`new-profile-fields.tsx:41,46`; phase spec). The radios are disabled, and no line says why. No other client field is locked, so there is nothing to compare with.
- **The flag label:** see D2.

## Settled by a checklist line, or not this task's
- **The reference's warning banner is not carried** (`new-profile-review-modal.tsx:70`, `NEW_PROFILE_BANNER`). §D:73 names only "the review modal's two columns". The banner's sentence "Hồ sơ mới tạo ở chế độ riêng tư…" also applies to the partner, if a person wants it shown.
- **The disclosure has no title or intro;** the reference has an `h3` and an intro. Copy row D gives no strings for them, and the summary acts as the title. The structure side of this is D5.
- **Decisions are written through the existing hand-written `submit`** (`use-online-registrations.ts:43-64`). It is the same endpoint, not a new write. code-standards line 552 moves it in W8, and §B:55 already lists it as not to be copied.
- **Once a registration is decided, the visitor's card drops the typed name entirely.** The view sends `proposedPartner` only while the registration is PENDING and was made by this visitor (`byMe`; `public-registration-view.ts:76`). So a rejected or cancelled doubles card lists one player. That is API behaviour (P25a).

## Checklist corrections
- **Line 16 (§A):** it orders "partner and answers (D, E)" after the payment block. Line 72 (§D) puts the partner on the players line instead, and the code follows line 72. Line 16 should read "answers (E)".
- **Old line numbers:** line 72's `my-registrations-section.tsx:66` and line 71's `registration-form.tsx:…86` date from before P24a. At base 3672029 they are `:54` (the players line) and `:91` (the submit button). The gate is still at `:56`.

## The implementer's concerns and choices, judged
1. **Concern 1: accept.** The concern: a 422 or a zod failure keyed `partner` becomes the generic message, and the gate refuses what the API would refuse.
   - The registration action has no `onInvalid` for any of its fields today.
   - zod's first path segment is `partner`, so the message cannot name a field without changing the action runner.
   - The gate covers every rule of `proposedPartnerBody` (`public-account-contract.ts:71-85,97,108-114`):
     - the trimmed name is 2–120 characters, with no refused characters;
     - the gender is set;
     - the birth date is a real date and not in the future;
     - the club is within its length, with no refused characters;
     - the consent tick is set.
   - The cost of this choice is D7.
2. **Concern 2: accept for now.** The concern: `withPartner` is used instead of widening `RegistrationDecisionBody`. Nothing the user sees changes. When `use-online-registrations.ts` is next open, widen the type with one line, and drop `ApproveBody`, `withPartner` and their comment (`online-registration-approve-modal.tsx:21-25`).
3. **Concern 3: not judged.** The concern is about the Playwright flake and the receipt test environment. This is test infrastructure, and I ran nothing. "The page kept reloading" cannot be read from the code.
4. **Choices visible in the code:**
   - **Accepted:**
     - In partner mode, the club hint is dropped and `autoComplete="off"` is set (`new-profile-fields.tsx:49`). This is on purpose, but see D3.
     - The fields are mounted only while the disclosure is open, with a hidden `partnerMode` input (`new-partner-fields.tsx:27-29`). Nothing is posted while it is closed, and nothing visible changes.
     - The duplicate prompt is shared, not copied. Its placement is D14.
     - `PARTNER_MODAL_WIDTH = 900`, as §D:73 says.
     - OK is disabled until the review loads, because a create needs the loaded fields.
     - The load error "Không tải được thông tin đồng đội" (`registration-partner-review.tsx:42`) is worded like the reference's "Không tải được thông tin xem xét".
   - **To change:** the `<section>` wrapper (D8).

## What I checked, and what I could not
**Read:**
- the full diff and the 4 new source files;
- the HEAD versions of both references and of the decision modal;
- the account stylesheet chain (`account.module.css` → `auth-form.module.css` → `contact-form.module.css`). Every class the new markup uses has a rule there;
- both dictionaries;
- the shared contract, the permission matrix and the API views, for behaviour only;
- the files behind the admin-modal and dictionary counts above. Each search first found the reference's own use, or the page's.

**Not evaluated, because it needs rendering:**
- the modal at 390 px and at 1440 px (stacked columns, the table's scroll);
- the real size of the D9 gap;
- the disclosure opening and closing;
- the focus order, and where focus sits after the disclosure opens by itself;
- text wrapping in vi and en;
- the browser's default style for the disabled gender radios. That pair is unevaluated; WCAG exempts disabled controls anyway.

**Not run:**
- axe. The project's own rule is axe with the `wcag2a/2aa/21aa/22aa` tags in the client e2e tests: 7 spec files, including the new one at `:60` and `:97`.
- the Playwright flake.

No accessibility standard was measured beyond noting that rule.

## The whole set
Not compared. P26b edits the same form, card and decision modal next (phase spec, Next Steps). The P24b checker also left the §B comparison across all pages of the kind until after P25b and P26b (`ui-verify-261201-p24b.md:219`).

## Cost (all figures are estimates)
- **Pages compared:** 2 of this kind:
  - the client registration form together with the account card;
  - the admin decision modal, together with the part extracted from the claim modal.
- **Files opened:**
  - about 56 project files, most of them only in part;
  - 18 more modal files scanned by one count loop;
  - 5 plan and report files;
  - 6 skill files: verifying, conventions, decisions, values, accessibility, contrast.
- **Searches:** about 45 searches (grep and git) and about 20 file reads.
- **Subagents:** none.

## Unresolved questions
1. D1: should the typed partner show in the inbox row and on the names line? If so, in P25b or in P26b?
2. D2: should the flag hide once the row is decided, or be relabelled "Đồng đội đề xuất"?
3. D4 and D5: should the partner disclosure get the privacy note and a legend?
4. Keep "Tạo hồ sơ mới", or use the reference's "Tạo hồ sơ & duyệt"?

**Status:** DONE_WITH_CONCERNS

**Summary:** P25b meets every line of §D (70–73), copy row D and the Q1 extractions.
- The client disclosure, fields, consent tick, auto-open and mutual exclusion match the named new-profile form and the sign-up tick.
- The card line is exact.
- The admin block takes the review modal's columns, candidates, create fields, duplicate prompt and 900 width, using theme tokens only.

The differences sit at the edges:
- the admin shows the typed partner only inside the approve block, so the inbox row and the reject modal list one player (D1);
- the planned flag "Đồng đội chưa có hồ sơ" stays on approved rows, because flags are never cleared (D2);
- the en birth-date hint says "you" for the partner, and two en strings drift from the project's wording (D3, D6);
- the partner disclosure lacks the reference's privacy note, and nothing names the partner for its fields (D4, D5);
- several low admin and client items: the landmark, the doubled gap, the link gate, field locking, field errors shown as a banner, the permission display, the prompt's file, and the silent gate (D7–D14).

Concerns 1 and 2 are accepted; concern 3 was not judged. Nothing was rendered: layout, focus and axe are unevaluated. The comparison across all pages of the kind waits for P26b.
