# Phase 26a — Registration questions: model, answers, Excel export (Group N)

<!-- Updated: Validation Session 3 (2026-12-01) - user: Q5 A (short text, paragraph, single choice, yes/no, phone; required flag; max 10) and Q6 A (one set per event; answers to BTC review, Excel export per sub-event and the registrant; never public, never in mail). The "If Q5/Q6 = B/C" branches are not built -->

**Status: completed (61bae2c)** · **Schema migration: YES** (additive: `Event.registrationQuestions` JSONB default `[]`, `Registration.answers` JSONB NULL)

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-26a-registration-questions-backend.md`
Blocked by: P25a (M; same API/shared/schema files). Parallel with: P25b (UI only). Sole owner of `packages/db/**`, `packages/shared/**` and the API in N.

## Related Code Files
- **Create:** migration `packages/db/prisma/migrations/<ts>_add_registration_questions/migration.sql`; `packages/shared/src/registration-questions.ts` (+ `.test.ts`); `apps/api/src/modules/public-account/registrations/registration-answers.ts` (+ `.test.ts`); `apps/api/src/modules/exports/registrations-export.service.ts`; `apps/api/test/registration-questions.e2e-spec.ts`
- **Modify:**
  - DB: `packages/db/prisma/schema/{tournament-event.prisma, online-registration.prisma}`;
  - shared: `public-account-contract.ts` (`createRegistrationBody.answers`), `public-account-views.ts`, `online-registration-admin-contract.ts`, `index.ts`;
  - API: `events/{event-dtos.ts, event-write-data.ts (JSON-aware diff)}`, `public-account/registrations/{registration-context.service.ts, registration-submit.service.ts, public-registration-view.ts}`, `online-registration-admin/registrations/admin-registration-view.ts`, `exports/{admin-exports.controller.ts, exports.module.ts}`.
- **Delete:** none
- **Must not touch:** client/admin apps (P25b in N, P26b in O), worker, `docs/**`.

## Context Links
- UI checklist W4 blocking 4 (no contract for questions/answers/export) and §(E), §(B):54 (export = "Xuất Excel" through `/admin/exports/…`; 3 of 3 exports are xlsx, `exports/xlsx-stream.ts`, `admin-exports.controller.ts:13-38`).
- Event writes spread the body (`event-write-data.ts:16-31`); the audit diff compares with `===` (`:36-48`), which would mark a JSON array changed on every save → compare JSON by value.
- Submit/context/view files as left by P23b/P25a; PII masking in audit covers `phone` keys (`common/audit/mask-pii.ts:4-18`).

## Overview
Priority P2. Effort M (~1.5 d). Organizers add up to 10 questions per event (short text, paragraph, single choice, yes/no tick, phone; required or not). Registrants answer at submit; answers are validated against the event's current questions and stored with a label snapshot. BTC reads them in the review and downloads an Excel sheet per sub-event; the registrant sees their own answers.

## Key Insights
- JSON on `Event` (questions) and `Registration` (answers): no new tables, no joins, ≤ 10 items; zod schemas in shared are the single source.
- Stable question ids (8 lowercase alnum) assigned by the API to new questions; label edits keep the id, so old answers still map. Answers keep `{ questionId, label, type, value }` (label at the time of answering).
- Validation at submit only (the form is not re-validated on approval). Unknown ids are dropped; required YES_NO means "must be ticked".
- Answers can hold personal data (phone): ADMIN (inbox + export) and the registrant only; never public, in mail, logs or audit values (`registration.create` audit gets `answerCount`).
- Export streams like the other exports; permission `tournaments.update` (it carries e-mails and answers), not `tournaments.list`.

## Requirements
Contract (`registration-questions.ts`, exact):
```ts
export const REGISTRATION_QUESTION_TYPES = ['TEXT', 'PARAGRAPH', 'CHOICE', 'YES_NO', 'PHONE'] as const;
export const REGISTRATION_QUESTIONS_MAX = 10;
export const registrationQuestionSchema = z.object({ id: z.string().regex(/^[a-z0-9]{8}$/).optional(),
  label: z.string().trim().min(1).max(200), labelEn: z.string().trim().max(200).nullable().optional(),
  type: z.enum(REGISTRATION_QUESTION_TYPES), required: z.boolean(),
  options: z.array(z.string().trim().min(1).max(100)).min(2).max(20).optional() }) // options iff CHOICE (refine)
export const registrationQuestionsSchema = z.array(registrationQuestionSchema).max(REGISTRATION_QUESTIONS_MAX); // unique ids
export type RegistrationQuestion = z.infer<typeof registrationQuestionSchema> & { id: string };
export interface RegistrationAnswer { questionId: string; label: string; type: (typeof REGISTRATION_QUESTION_TYPES)[number]; value: string | boolean }
export const answerLimits = { TEXT: 200, PARAGRAPH: 1000, PHONE: 15 } as const;
export const VN_PHONE = /^(0|\+84)\d{9,10}$/; // after removing spaces and dots
// createRegistrationBody += answers: z.record(z.string(), z.union([z.string().max(1000), z.boolean()])).optional()
// PublicRegistrationContext += questions: RegistrationQuestion[]
// PublicRegistrationView += answers: RegistrationAnswer[]   (registrant only, [] for others)
// AdminRegistrationRow += answers: RegistrationAnswer[]
```
- `PATCH /admin/events/:id` accepts `registrationQuestions` (schema above; ids assigned server-side); detail returns them.
- Submit: required missing / too long / bad option / bad phone → 422 `VALIDATION_FAILED` with `fields['answers.<id>']`.
- `GET /admin/exports/registrations?eventId&subEventId?` (`tournaments.update`): one sheet per sub-event; columns Mã chuyển khoản · Trạng thái · Thanh toán · VĐV · Người đăng ký · Email · Ngày gửi · one column per current question (answers by id; YES_NO "Có"/"Không").
- **If Q5 = B**: add `MULTI_CHOICE` (string[]), `NUMBER`, `DATE` to the enum and validator. **If Q6 = B** (per sub-event): move the column to `SubEvent.registrationQuestions` and read it per sub-event in context/submit; export unchanged. **If Q6 = C**: drop the export route and the registrant view field.
Non-functional: files < 200; no new dependency; additive migration.

## Implementation Steps
1. Schema + migration (strip partial-index drops); `_test` apply after the target check; db build.
2. Shared schemas + tests; shared build.
3. Event DTO + JSON-aware diff; context questions; `registration-answers.ts` validator + unit test; submit stores the snapshot; views.
4. Export service + route + module; route needs no tag entry (GET).
5. E2E; checks.

## Tests (F = must fail on HEAD)
- Shared/API unit: **F** schema refuses 11 questions, CHOICE without options, duplicate ids; **F** validator: required text missing, 201-char text, option not in list, phone "12345", YES_NO required false → errors; valid set → snapshot with labels.
- API e2e: **F** PATCH event questions → ids assigned, audit diff only on real change (saving the same list twice writes one diff); **F** context lists questions; **F** submit with answers → stored snapshot; **F** invalid answer → 422 `answers.<id>`; **F** registrant view shows answers, the partner-owner view shows `[]`; **F** admin row has answers; **F** export → xlsx with the question columns; RESULTS_OPERATOR → 403; free and paid flows unchanged.
- Regression: `events`, `event-registration-window`, registration suites, `admin-registration-payments`, `registration-proposed-partner`, exports suites (`entries`/`scheduling-outputs` if they cover exports), `permission-coverage`, `audit-service`.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm db:print-target
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/db exec prisma migrate deploy && pnpm --filter @kamito/db build && pnpm --filter @kamito/shared build
pnpm --filter @kamito/shared test && pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run src/modules/public-account/registrations/registration-answers.test.ts
pnpm --filter @kamito/api exec vitest run test/registration-questions.e2e-spec.ts test/events.e2e-spec.ts test/event-registration-window.e2e-spec.ts test/public-account-registrations.e2e-spec.ts test/admin-registrations.e2e-spec.ts test/admin-registration-payments.e2e-spec.ts test/registration-proposed-partner.e2e-spec.ts test/permission-coverage.e2e-spec.ts test/audit-service.e2e-spec.ts
pnpm --filter @kamito/client typecheck && pnpm --filter @kamito/admin typecheck
```
Not while P25b runs its Playwright suite (shared `_test` DB).

## Todo List
- [x] F tests red on HEAD · [x] migration + schemas · [x] event write + diff · [x] context/submit/views · [x] export · [x] e2e green

## Success Criteria
- An organizer can ask "Size áo" / "Số điện thoại" per event, require it, and download the answers per sub-event; nobody but BTC and the registrant sees them.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Question edits orphan answers | M×L | Stable ids + label snapshot; export uses current order, falls back to the snapshot label |
| Phone numbers leak | L×H | Admin/registrant only; no mail/log/audit values; export ADMIN-only |
| Large answer payloads in the list | L×L | ≤ 10 × ≤ 1000 chars; page size limits unchanged |

## Security Considerations
- Server-side validation is authoritative; client checks are convenience. Export streams with `Content-Disposition: attachment` and no caching.
- Retention of answers follows the registration row (no purge yet; follow-up noted).

## Next Steps
- P26b (O): editor, fields, answers display, "Xuất Excel". Docs after N/O: `online-registration.md` (questions, export), `auth-and-rbac.md` (export permission).
- Follow-up (not W4): purge answers N days after the event, like receipts.

## Unresolved questions
- None for the user. Validation Session 3: Q5 A, Q6 A.
