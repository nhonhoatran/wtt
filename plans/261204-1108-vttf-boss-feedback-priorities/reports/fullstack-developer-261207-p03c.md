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
