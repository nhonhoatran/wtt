# Phase 03c report: membership entry-eligibility gate

Branch `v3/03c` (from v3/03b d016bf2). No schema migration. Switch `membership.requiredForEntry` (default false = no query, no changed answer).

## What was built
- **Shared:** issue code `MEMBERSHIP_REQUIRED`; pure `membershipIssues(players, validIds, year)` (`membership-eligibility.ts`, + test); setting `membership.requiredForEntry` in group `membership` (boolean editor).
- **API:** `EntryEligibilityService.membershipIssues(tx, subEvent, players, skipIds)` (switch read once per call, one `Membership` query for PAID/WAIVED of the year); `assess(..., opts.membershipSkipIds)` merges it before the non-overridable throw, so manual add, online approve, bulk and re-confirm are covered through `assess`. Visitor submit passes the typed partner id as skip (gate bites at approve, when the profile exists). Team roster `addMember`: 422 `TEAM_MEMBER_NOT_ELIGIBLE` before the override handling, issues carry `overridable:false` (the roster route normally strips that flag, and the admin modal offers override unless a flag says false). Import row decision (`import-row-revalidation.ts`, flag passed by `import-rows.service.ts`).
- **Worker:** `membership-lookup.ts`; `validation-context.ts` reads the switch once per job, loads valid ids for indexed players; `RowEvaluator.checkEntry` adds messages (new-player slots are never valid); `commit-row.ts` re-queries inside the batch tx (preview = commit); `CommitSettings.membership {required, year}` from `import-commit-processor.ts`.
- **Client:** `failureState` maps 422 `ENTRY_INELIGIBLE` with a `MEMBERSHIP_REQUIRED` issue to own copy `account.errors.MEMBERSHIP_REQUIRED` (vi/en, text from spec; no link, plain sentence). Visitor body keeps issue codes only.

## Options picked
- Year = `membershipYearOf(event.startDate)` (DATE column, calendar year of the start date in event local time, as spec). Not "today".
- Override = WAIVED only (lead decision, Q1); existing entries not re-checked when the switch turns on (Q2).
- Admin UI needed no change: add-entry feedback, import cells and roster modal read `overridable`/messages already (checklist `ui-consistency-checklist-p03c.md`, by hand).
- No new route, so no route-tag-coverage; `issues` is already an allowed error-body key (no DETAIL_KEYS change).
- Existing code kept; only additions (one existing worker test fixture gained the new `membership` field).

## Tests
- shared `membership-eligibility.test.ts` (4); client `auth-action-failure-state` + `account-error-copy` extended.
- API e2e (real Postgres, worker processors for import): `membership-entry-gate` (off unchanged; on: 422 even with ADMIN override; PAID/WAIVED ok; PENDING and other year refused; event on 2027-01-01 uses 2027; doubles names only the missing partner; re-confirm checked), `-team`, `-online` (submit codes only no names, typed partner skipped, approve with created partner refused, membership lost between submit and approve), `-import` (off unchanged, validate ERROR for existing and new players, PAID validates and commits, switch turned on after preview refuses at commit, decision route re-check).
- Gate: `pnpm turbo run lint typecheck --filter '...[main]'` green (17/17). `turbo run test --filter '...[main]' --continue --concurrency=1` green 12/12 (shared 52, engines, client 76, API 280 files + 1 skipped, worker 24). Known red (session-lifecycle) did not fail in this serial run.

## Browser specs affected (not run; lead runs)
- Admin: settings page specs (membership group gets a boolean field, e.g. `registration-payment-settings.browser.mjs` if it lists groups), add-entry / team roster / import preview specs only if run with the switch on (none set it).
- Client: `public-account.spec.ts`, `registration-payment.spec.ts` (register form error path unchanged when off).

## Docs note for docs-manager
- `architecture-players-and-imports.md` eligibility table: new row `MEMBERSHIP_REQUIRED` (not overridable; message "{name} chưa có hội viên năm {year} (chưa đóng phí hoặc chưa được miễn)"); roster: 422 `TEAM_MEMBER_NOT_ELIGIBLE` even with `overrideReason`; import: new players fail while on, preview and commit both check.
- `online-registration.md`: visitor 422 `ENTRY_INELIGIBLE` `issues:[{code:'MEMBERSHIP_REQUIRED'}]`, typed partner checked at approve.
- Settings doc: `membership.requiredForEntry` (default off); runbook: turn on before registrations open, use `/memberships` bulk waive/paid for exceptions; existing entries not re-checked.
- Changelog: feature entry.

## Unresolved questions
- None blocking. Follow-up (plan): admin report "VĐV trong giải chưa có hội viên" for a late switch-on.

## Fix round 1 (review 7.5/10)
Step 0: merged `v3/03b` (37e7c74) into v3/03c with no conflicts; no new migration (`migrate deploy`: none pending).
- **H1** `teamReconfirmIssues` loads the team members and runs the gate; 422 `ENTRY_INELIGIBLE` `MEMBERSHIP_REQUIRED`, not overridable (e2e: one member missing, ADMIN reason still 422, then WAIVED -> 200).
- **M1** visitor submit skips players the visitor does not own (and the typed partner); owned partners are still checked. e2e: stranger without and with a membership both give 201, approve names the stranger and refuses; owned partner without membership refused at submit.
- **M2** issue carries `year` (shared `EligibilityIssue.year`); the visitor body keeps `{code, year}` for this code only; client copy has `{year}` twice (runner substitutes). Account section: `GET memberships` lists the current year plus start years of published, non-cancelled events with registration open now (sorted, deduped), one card per player and year; the code request takes optional `{year}` (shared `membershipCodeRequestBody`), only listed years accepted (else 422 `VALIDATION_FAILED`). Hidden `year` field in the form. e2e `membership-account-years`.
- **M3** shared `membershipIssues` has a separate message for `new:` ids and for profiles created inside an approval ("chưa có hồ sơ VĐV nên chưa có hội viên năm {year} — tạo hồ sơ, ghi nhận hội viên rồi đăng ký lại"); `createInTx(..., {newPlayerIds})` passes the created partner. `GET registrations/:id/partner-review` returns `membershipRequired`; approve modal disables "Tạo hồ sơ & duyệt" while on (link buttons keep working) and shows an info alert; setting description extended.
- **L1** `assess` and roster add read age method + switch with one `getMany` (`assessTeamMemberWithGate`); decision route and worker use one query (`readSettings` helper in worker) so switch-off adds no query versus main. The membership lookup itself is only run when the switch is on. `assessTeamMember` is kept (unused now).
- **L2** import update rows of already CONFIRMED entries are not gated (preview `!existing`, commit `entry.status !== 'CONFIRMED'`); new entries, withdrawn re-adds and new members still are. e2e + unit.
- **L3** e2e: switch off at validate, PAID before commit -> row COMMITTED; worker unit `membership-gate.test.ts` (row evaluator: off, missing, new player, update row; commit-row: off = no query, missing refused even with override reason, confirmed update skipped, withdrawn gated).
- **L4** "organizers" in the new en copy.
- Gate: lint + typecheck 17/17 green; `turbo test --filter '...[main]' --concurrency=1` 12/12 green (shared 52 files, client 76, API 281 files + 1 skipped, worker 25).
- Browser specs possibly affected (lead runs): admin online-registration approve modal with typed partner (switch off: unchanged), client `public-account.spec.ts` (membership cards now one per year when an event with open registration starts next year).
- Docs note: account Membership section years rule; visitor issue `year`; partner-review `membershipRequired`; code request body `{year?}`.

## Fix round 2 (re-review 8.5/10, Lows)
- **N1** account `list()` shows the current year, the open-window years and every existing row of years >= current (an issued code/QR or a paid card never disappears). Years outside the open window show only existing rows with `canRequestCode:false`; only open-window years accept new code requests. Test `membership-account-years` updated (code stays visible after the event is cancelled, no new request, an unrelated far year not listed).
- **N2** team re-confirm reuses the members of the existing team query (no extra members query); the one switch read remains inside `membershipIssues` (a membership query only when on).
- **N3** approve modal `createBlocked = partnerMode && membershipRequired && !resendsLink`.
- **N4** import decision revalidation runs the gate after the existing-entry lookup and only when there is no entry or it is not CONFIRMED (matches preview/commit); e2e added.
- **Nits** open-window close bound is exclusive (`gt`, as `registrationWindowState`); client drops the `{year}` phrase gracefully when the issue has no year (unit test).
- Checks: targeted API e2e (28 files, 202 tests: membership*, public-account-memberships, team*, imports*, admin-registration*, entries) green; client unit 433 green; lint + typecheck 17/17 green. Admin has no unit runner.
