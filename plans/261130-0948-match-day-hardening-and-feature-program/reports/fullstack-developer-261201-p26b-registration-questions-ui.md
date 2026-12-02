# P26b registration questions UI: report

Worktree F:\wtt-wt\p26b (branch w4/p26b, from 912c96d). Nothing committed.

Status: DONE_WITH_CONCERNS (one admin browser spec fails identically on HEAD, see Checks).

## Changed files
Admin: resources/events/{event-form-sections.tsx,event-form-values.ts,event-labels.ts}, new resources/events/registration-questions-field.tsx, pages/event-hub/{online-registration-approve-modal.tsx,online-registration-table.tsx}, resources/audit-logs/audit-log-labels.ts (registration.export), test/browser/{online-registrations.browser.mjs,registration-payment-inbox-support.mjs} (answers: []), new test/browser/registration-questions.browser.mjs.
Client: components/account/{registration-form.tsx,registration-form-state.ts,my-registrations-section.tsx}, new registration-question-fields.tsx, lib/public-account/{account-form-fields.ts,registration-actions.ts*}, lib/public-auth/auth-action-state.ts*, i18n/{vi,en}.json, tests/unit/registration-form-state.test.ts, new tests/e2e/registration-questions.spec.ts.
(* approved by the lead as additive.)

## F tests, red then green
- Admin browser registration-questions.browser.mjs: 3 tests; 2 observed red on HEAD (modal answers, Excel link), the editor test fails on HEAD because the editor is absent (not observed separately); 3/3 green.
- Client unit registration-form-state.test.ts: 4 new gate/raw tests red on HEAD (plus the 422 tests, same import); 366/366 green over the client suite.
- Client e2e registration-questions.spec.ts: 10 tests (5 x desktop/mobile); 6 of 6 executed red on HEAD (run cut at the time limit); 10/10 green.

## Checks
- admin and client typecheck + lint: clean. Admin unit 206/206. Client unit 60 files 366 tests. `next build`: OK.
- Client Playwright --workers=1 (questions, online-registration, proposed-partner, payment, public-account): 70/70.
- Admin browser, full NODE_ENV=test: 191/192. The 1 failure, registration-partner-review.browser.mjs "with no candidates create goes straight..." (waits for the "Tạo hồ sơ & duyệt" button), fails the same on HEAD admin src. Not caused by P26b.

## Design notes
- Server action cannot see the context, so the form posts `answerIds` and `answerYesNo` (hidden); `registrationRaw` builds `answers` only for those ids (regex-checked, max 10). The API drops unknown ids and validates against its own questions.
- 422 `answers.<id>` -> `state.answerErrors` (codes only). Hook `useAnswers` shows them under the field, clears on edit, and calls `router.refresh()` once per action result when an id is not shown. Covered by e2e (changed option, added required question).
- Client validation mirrors the API (answerError); an empty required answer only disables submit, a typed wrong answer shows the message.
- Editor keeps ids and labelEn through a save; new rows are sent without an id; CHOICE options split on lines. Server field errors for `registrationQuestions.N.*` have no slot in the form; the editor checks the same rules locally.

## Deviations / new copy not in the checklist
- Field error copy (new): vi "Hãy trả lời câu hỏi này." / "Câu trả lời quá dài." / "Câu trả lời chưa hợp lệ." / "Nhập số điện thoại hợp lệ, ví dụ 0912345678."; en "Please answer this question." / "This answer is too long." / "This answer is not valid." / "Enter a valid phone number, for example 0912345678.". Unsafe characters reuse newProfile.fields.unsafe.
- Card lead: vi "Câu trả lời" (en "Answers"); yes/no "Có"/"Không" (en "Yes"/"No"). Optional marker "(không bắt buộc)" / "(optional)".
- Admin editor extra copy: aria-labels "Câu hỏi n", "Loại câu hỏi n", "Bắt buộc: câu hỏi n", "Lựa chọn của câu hỏi n", "Xóa câu hỏi n"; placeholder "Mỗi dòng một lựa chọn"; local validation messages "Nhập nội dung câu hỏi", "Câu hỏi chọn một cần từ 2 đến 20 lựa chọn", etc.
- The editor has no English-label input (labelEn only carried through).
- Card answers use `<dl>` (P7) under a `meta` line. Textarea reuses contact-form.module.css `.textarea` via import (no CSS file edited).

## Suggested commit
feat(client,admin): registration questions editor, form fields, answers and Excel export link
