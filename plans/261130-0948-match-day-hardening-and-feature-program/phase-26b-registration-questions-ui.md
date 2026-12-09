# Phase 26b — Registration questions: admin editor, form fields, answers, Excel button (Group O)

<!-- Updated: Validation Session 3 (2026-12-01) - user: Q5/Q6 A; Q7 A (editor and client fields in their own files) and Q8 A (Excel export, options one per line, P7 <dl>) - conditional steps below are required -->

**Status: completed** (6e328dc) · **Schema migration: no** (columns from P26a)

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-26b-registration-questions-ui.md`
Blocked by: P26a (N), P25b (N; same UI files). Runs alone in O. Sole owner of the client app, the client dictionaries and `apps/admin/**` in O.

## Related Code Files
- **Create:** admin `apps/admin/src/resources/events/registration-questions-field.tsx`, `apps/admin/test/browser/registration-questions.browser.mjs`; client `apps/client/src/components/account/registration-question-fields.tsx`, `apps/client/tests/e2e/registration-questions.spec.ts`
- **Modify:**
  - admin: `resources/events/{event-form-sections.tsx (129 → ~132), event-form-values.ts, event-labels.ts}`, `pages/event-hub/{online-registration-approve-modal.tsx (answers), online-registration-table.tsx (Xuất Excel)}`;
  - client: `components/account/{registration-form.tsx, registration-form-state.ts, my-registrations-section.tsx (answers)}`, `lib/public-account/account-form-fields.ts (answers)`, `i18n/{vi,en}.json`, `tests/unit/registration-form-state.test.ts`.
- **Delete:** none
- **Must not touch:** `apps/api/**`, `packages/**`, `docs/**`.

## Context Links
- UI checklist W4 §(E) lines 77–82, §(B):54 (export button), its Q1/Q3 (user Q7/Q8), copy rows E and "B, E".
- Patterns: controlled list editors (3 of 3; 0 `Form.List`): `components/sortable-list-field.tsx:44-51`, `pages/settings-editors/{nav-items,social-links}-setting-editor.tsx`; export link `pages/event-hub/entries-toolbar.tsx:23-25` (`DownloadOutlined`, `apiUrl('/admin/exports/…')`); client fields `AuthField`, `AccountSelectField`, consent tick, textarea classes `contact-form.module.css:3-7`, phone `contact-form.tsx:23`; optional marker vi.json:665 / en.json:539-540.
- Contract from P26a (copied):
```ts
REGISTRATION_QUESTION_TYPES = ['TEXT','PARAGRAPH','CHOICE','YES_NO','PHONE']; REGISTRATION_QUESTIONS_MAX = 10
RegistrationQuestion { id; label; labelEn?; type; required; options? }   // options iff CHOICE, 2..20
RegistrationAnswer { questionId; label; type; value: string | boolean }
PATCH /admin/events/:id body += registrationQuestions (ids assigned by the API)
PublicRegistrationContext += questions · createRegistrationBody += answers: Record<id, string | boolean>
PublicRegistrationView += answers (registrant only) · AdminRegistrationRow += answers
GET /admin/exports/registrations?eventId&subEventId → xlsx (ADMIN) · 422 fields['answers.<id>']
```

## Overview
Priority P2. Effort M (~1.5 d). Admin: a "Câu hỏi đăng ký" list editor in the event form's "Đăng ký trực tuyến" card; answers in the decision modal; "Xuất Excel" in the inbox. Client: the questions appear in the registration form after the player/partner fields, and the registrant sees their answers on the card.

## Key Insights
- The editor is a controlled `value/onChange` field like the three existing list editors (§E:77), placed in a `Form.Item` after `RegistrationWindowField`; ids from the API are kept so answers stay mapped.
- Client fields live in `registration-question-fields.tsx` (§E:81) because `registration-form.tsx` already carries P24a and P25b additions.
- Field names `answer.<id>`; `registrationRaw` builds `answers` only from the questions in the context (allow-list), never from arbitrary posted keys.

## Requirements
- Editor (§E:78-80): rows in a bordered `Flex` (`token.paddingXS`, `colorBorderSecondary`, `token.borderRadius`); type `Select` (width a named constant) with labels "Trả lời ngắn" / "Đoạn văn" / "Chọn một" / "Có / Không" / "Số điện thoại"; label `Input`; "Bắt buộc" `Switch`; CHOICE options in `Input.TextArea` "Mỗi dòng một lựa chọn" (Q8 default); ↑/↓ `Button type="text" size="small"` "Đưa lên: …"/"Đưa xuống: …"; remove `type="text" danger icon={<CloseOutlined/>}`; `Button icon={<PlusOutlined/>}` "Thêm câu hỏi", disabled at 10 with "Đã đủ 10 câu hỏi."; card label "Câu hỏi đăng ký".
- Modal answers (§E:82): `Descriptions size="small" bordered column={1}` titled "Câu trả lời" (YES_NO "Có"/"Không"; empty "—").
- Export (§B:54): at the right end of the inbox filter row, `Button icon={<DownloadOutlined/>} href={apiUrl('/admin/exports/registrations?eventId=…&subEventId=…')}` "Xuất Excel". **If Q8 picks CSV**, P26a changes the route's format; the button stays.
- Client fields (§E:81): TEXT/PHONE `AuthField` (phone `type="tel" autoComplete="tel"`), PARAGRAPH `<textarea>` with `.control` + `.textarea`, CHOICE `AccountSelectField`, YES_NO consent tick; optional ones show "(không bắt buộc)" / "(optional)"; required ones join the submit gate; 422 `answers.<id>` maps to the field.
- Card (§E:82): registrant's answers as `ul.values` under a `meta` "Câu trả lời" line (P7 `<dl>` if approved).
Non-functional: files < 200; theme tokens; no new dependency.

## Implementation Steps
1. Admin editor + form wiring + types; modal answers; export button.
2. Client fields file + form + gate + raw allow-list; card answers; dictionaries; unit test.
3. Admin browser (routes mocked) + client e2e (real API); ui-consistency verifying at 390 / 1440.

## Tests (F = must fail on HEAD)
- Admin browser: **F** add/reorder/remove questions, limit at 10, PATCH body carries the list; **F** modal shows answers; **F** "Xuất Excel" href has eventId + subEventId.
- Client unit: **F** gate blocks a missing required answer; raw builds `answers` only for known ids.
- Client e2e: **F** form shows the event's questions in order; **F** submit stores answers and the card lists them; **F** invalid phone shows the field error; a partner-owner account does not see the answers.
- Regression: `online-registration.spec.ts`, `registration-payment.spec.ts`, `registration-proposed-partner.spec.ts`, admin unit + event-form browser specs.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm db:print-target
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/admin typecheck && pnpm --filter @kamito/admin lint && pnpm --filter @kamito/admin test
node --test --test-concurrency=1 apps/admin/test/browser/registration-questions.browser.mjs
pnpm --filter @kamito/client typecheck && pnpm --filter @kamito/client lint && pnpm --filter @kamito/client test
pnpm --filter @kamito/client exec playwright test tests/e2e/registration-questions.spec.ts tests/e2e/online-registration.spec.ts tests/e2e/registration-payment.spec.ts tests/e2e/registration-proposed-partner.spec.ts
```

## Todo List
- [x] F tests red on HEAD · [x] admin editor · [x] modal answers + export button · [x] client fields + gate · [x] card answers + copy · [ ] browser + e2e + ui verifying (browser/e2e gate passed; full checklist scope not closed)

## Success Criteria
- An organizer adds a required "Size áo" choice and sees every registrant's answer in the review and in Excel; registrants cannot submit without it.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Event form passes 200 lines | M×L | Editor in its own file (Q7) |
| Organizer edits a question mid-registration | M×L | Ids stable; answers keep their label snapshot |

## Security Considerations
- Answers render as text (React escaping); export link is ADMIN-only on the API; no answers in client logs.

## Next Steps
- W4 regression gate after O (lead): API + worker + client Playwright + admin browser/full-flow + docs pass.

## Review notes from N (lead, 2026-12-01)
- The editor sends question ids back unchanged; new questions are sent without an id. The API keeps only ids it issued for the event (P26a review M3).
- `toQuestions` and `toAnswers` and the answer error codes (`required`, `too_long`, `invalid`) come from `@kamito/shared` (P26a review M4/M5). Field messages under `answers.<id>` are always one of those codes. Map them to dictionary copy.
- A 422 can name a question the open form does not show, because the organizer added a required question meanwhile. The form then refetches the registration context and shows the new question.
- Answer snapshots carry `label` (vi) and `labelEn` when set. The account card shows the label for the current locale, falling back to vi (P26a review M8).
- Admin audit label for the new action `registration.export`: "Xuất danh sách đăng ký".
- Admin browser mocks (`online-registrations.fixture.tsx`, the P24b inbox support) must add `answers: []` to rows (P26a review note).
- Safe text: the API rejects control, bidi, lone-surrogate and U+FFFE/U+FFFF characters in labels, options and answers. The editor can reuse `isSafeText` for client-side hints.

## Unresolved questions
- None for the user. Validation Session 3: Q5 A, Q6 A, Q7 A, Q8 A.

## PM sync — 2026-12-09

PM backfill: implementation is on main; mapped to completed phase commit in plan.md and W4: `reports/tester-261202-w4-regression-gate.md`. Only checklist items with code/gate evidence are checked. Historical F-red claims without explicit retained proof, full UI-checklist sign-off and coverage-specific requirements remain open. Tests in these historical gates are not represented as a new run on today's changes.
