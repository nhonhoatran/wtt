# P26b code review: registration questions UI

Saved by the lead from the reviewer's hand-back; the reviewer's harness forbids report files.

**Verdict: approve-with-fixes.**
- Nothing critical, and no privacy issue: answers go only to the registrant (`byMe`) and BTC, and the 422 carries codes only.
- The API stays the authority on answers. Tampered hidden `answerIds` get a 422 `required` and nothing is stored.

## Important
- **I1: a refused YES_NO answer shows no message.**
  - Where: registration-question-fields.tsx:96-102 never renders the error, and registration-form.tsx:85 hides the top message.
  - Probe: a question flipped to required → submit → nothing on screen, nothing stored.
  - Fix:
    - render the error with `aria-*`;
    - hide the top message only when every refused id has a slot;
    - refresh on any API answer refusal.
- **I2: CRLF in the server action.**
  - A 995-char paragraph with 9 breaks arrives as 1004 characters. It fails the action's local `max(1000)` with the generic error, while the client gate normalised it and let it through.
  - Fix: normalise `\r\n?` to `\n` in `answersRaw`.
- **I3: an option stored as NFD can never be picked.**
  - The client and the API compare an NFC answer with the raw option.
  - Fix:
    - NFC in the admin editor before the duplicate check;
    - NFC in the shared schema (`z.string().normalize('NFC')`; lead approved the shared change in P26b).
- **I4: literal U+202E** in registration-form-state.test.ts:144.

## Minor
- **M1:** when a picked option is removed, the select displays the first option while the state keeps the old one.
- **M2:** the card drops a paragraph's line breaks (also UI nit 11).
- **M3:** the e2e kept-answer assertion uses "S", the reset default. Use "L".
- **M4:** API errors keyed `registrationQuestions.N.*` fail silently in the admin form.
- **M5:** the editor validates on change. Not changed: same as social-links.
- **M6:** new editor rows are keyed by index.
- **M7:** every event save overwrites the question list (lost update, plus a scan on each save). Send it only when changed.
- **M8:**
  - `QUESTION_ID` duplicates the shared regex;
  - the report should state that `answerIds` is visitor-editable and the API is the authority.

## Checks
- **Typecheck and lint:** admin and client clean.
- **Unit tests:** admin 206/206; client 366/366.
- **Admin browser:**
  - `registration-questions`: 3/3.
  - Regression set: 29/30. The one failure is fixed on main by 90f657e.
- **Client e2e** (DB `kamito_tt_w1p26b_test`, 1 worker):
  - `registration-questions`: 10/10.
  - 20 extra probes, kept in the scratchpad.

## Questions and the lead's answers
1. **Stale `labelEn` after the vi label changes?** Clear `labelEn` when the vi label changes from the loaded text.
2. **NFC: only the editor, or also the shared schema?** Both, in P26b: `z.string().normalize('NFC')`.
3. **Should the export follow the inbox filters?** No. The spec says all rows of the sub-event.

## Re-check after the fix round: approve
- **Fixes confirmed by re-running the probes on the real API and DB:**
  - I1: the error now shows under the tick.
  - I2: the 1004-character CRLF paragraph is stored.
  - I3: an NFD option is now offered and stored as NFC.
  - M1: a removed option now shows a blank select.
  - Refused submit: answers are kept and exactly one refresh runs.
  - Tampering: still refused.
- **M7 probe:** switching off and on keeps the list, a save without edits sends nothing, and an edit sends the ids and keeps `labelEn`.
- **Shared NFC:** its only consumer is `event-dtos`, through `.partial()`/`.refine()` on the outer object. No `.omit` or `.pick` is affected.
- **Checks:**
  - Typecheck: shared, API, admin and client clean.
  - Unit tests: shared 21, API 45, admin 212, client 366.
  - API e2e: 22/22.
  - Admin browser: 33/34. The one failure is fixed on main by 90f657e.
  - Worktree client e2e: 12/12.
- **Leftovers:**
  - NFD fixtures are literal combining characters. Build them with `.normalize('NFD')`; queued for the last round.
  - `QUESTION_ERROR_KEY` has no end anchor; there are stray blank lines. Both queued.
  - M5 (error on a blank row): not changed, since social-links behaves the same.
  - The editor is hidden while the window is off: a lead decision.
