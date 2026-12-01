# P26a implementer report: registration questions backend

The implementer cannot write report files, so the lead saved this from their hand-back. Worktree: F:\wtt-wt\p26a (branch w4/p26a, base 97a4502). Nothing is committed.

## Status
DONE_WITH_CONCERNS (concerns at the end).

## Changes
- **DB:**
  - `Event.registrationQuestions Json @default("[]")`
  - `Registration.answers Json?`
  - Migration `20261201140000_add_registration_questions`: 2 ADD COLUMN, plus 2 array-shape CHECKs (≤ 10 items). The CHECKs go beyond the spec but are additive. The diff after apply is empty.
- **Shared:**
  - New `registration-questions.ts` (+ test).
  - `public-account-contract.ts`: `createRegistrationBody.answers` is added as an object field before the `.refine`, with no `.omit`/`.pick`.
  - `public-account-views.ts`: context `questions` and view `answers`.
  - `online-registration-admin-contract.ts`: row `answers`.
  - `index.ts`.
  - `registrationAnswersBody` caps keys at 32 chars and values at 10, a small addition to the spec.
- **API:**
  - New `public-account/registrations/registration-answers.ts` (+ test), including `assignQuestionIds` and `toQuestions`.
  - New `exports/registrations-export.service.ts`.
  - `events/event-dtos.ts` and `event-write-data.ts`.
  - `registration-context.service.ts`, `registration-submit.service.ts`, `public-registration-view.ts`.
  - `admin-registration-view.ts`, which imports `toAnswers` from public-account.
  - `exports/admin-exports.controller.ts` and `exports.module.ts`.
  - New `test/registration-questions.e2e-spec.ts` (199 lines).

## Behaviour
- **Question ids:** 8-char ids, assigned server-side. Saved questions are normalized so `labelEn` is always present; a re-save of the same list gives no audit diff.
- **Event audit:** event JSON columns compare by value with sorted keys.
- **Safe text:** labels and options go through `isSafeText`, so control and bidi characters give 422.
- **Answers:**
  - PARAGRAPH keeps `\n` and `\t`; TEXT has no line breaks.
  - Phone is stored normalized.
  - An unticked optional YES_NO is stored as `false`.
  - Unknown ids are dropped.
  - Errors are 422 `VALIDATION_FAILED` with `fields['answers.<id>']` set to `required`, `too_long` or `invalid`. The value is never echoed back.
- **Visibility:**
  - The registrant view includes answers only when `byMe`; the partner-owner view gets `[]`.
  - The admin row always includes answers.
  - The `registration.create` audit records only `answerCount`. The e2e checks that no phone number appears in audit rows.
- **Export:** `GET /admin/exports/registrations?eventId&subEventId?` (`tournaments.update`, `no-store`, `attachment`). There is no audit, as the spec asks.
  - One sheet per sub-event.
  - Columns: Mã chuyển khoản, Trạng thái, Thanh toán, VĐV, Người đăng ký, Email, Ngày gửi, then the current questions (YES_NO shows "Có"/"Không").
  - Questions that were removed get extra columns: "<snapshot label> (đã xóa)".
- Payment snapshot, the "a pair pays once" rule and the typed partner are untouched.

## Tests
- **Shared:** `registration-questions.test.ts` was red (module missing) and is now green with 8 tests. The shared suite is 250/250.
- **API unit:** `registration-answers.test.ts` was red (module missing) and is now green with 8 tests.
- **API e2e:** `registration-questions.e2e-spec.ts` is green with 8 tests. No separate red run on HEAD was recorded; the route and column do not exist there. Its cases:
  - PATCH ids and audit
  - 422 and 403
  - context
  - per-field 422
  - snapshot and views
  - audit values
  - paid submit with answers
  - xlsx from the real stream
  - removed or renamed question columns
- **Checks:**
  - Builds of db and shared pass.
  - Typecheck is clean for db, shared, api, client and admin. API lint is clean.
  - API unit tests in public-account and events: 39 pass.
  - E2E, 14 files, 110/110: registration-questions, events, event-registration-window, public-account-registrations, admin-registrations, admin-registrations-concurrency, admin-registration-payments, registration-proposed-partner, registration-proposed-partner-flags, permission-coverage, audit-service, imports, scheduling-outputs, public-events.

## Deviations and concerns
1. `assignQuestionIds` and `toQuestions` live in `registration-answers.ts`.
2. The admin view imports a public-account helper.
3. The extra caps on the shared body.
4. A malformed stored `registrationQuestions` value gives an empty list, not a 500.
5. The P26b editor must send question ids back unchanged.
6. Removing a question orphans its answers on purpose; they still export.
7. The CHECKs go beyond the spec.

## Rollback SQL
```sql
ALTER TABLE "Registration" DROP CONSTRAINT "Registration_answers_array_check";
ALTER TABLE "Event" DROP CONSTRAINT "Event_registrationQuestions_array_check";
ALTER TABLE "Registration" DROP COLUMN "answers";
ALTER TABLE "Event" DROP COLUMN "registrationQuestions";
DELETE FROM "_prisma_migrations" WHERE migration_name = '20261201140000_add_registration_questions';
```
