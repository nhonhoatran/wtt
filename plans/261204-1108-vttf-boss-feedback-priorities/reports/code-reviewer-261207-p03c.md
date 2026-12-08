# Code review: phase 03c membership entry-eligibility gate

Branch `v3/03c`, range d016bf2..47728f2 (4387b91 feature, 4193275 + 47728f2 docs). Reviewed 2026-12-07. Findings only, no code changes.

## Score: 7.5/10

The core is solid. The pure shared rule throws as non-overridable before the capacity and duplicate checks. The worker re-checks the gate inside the batch transaction. The admin override UI already keys on `overridable`, so no override is offered for this issue. The visitor body carries issue codes only. The year rule is correct. One re-confirm path skips the gate (confirmed with a probe). Two visitor-facing problems remain: a doubles partner's membership can be probed, and the copy can send a visitor to pay for the wrong year.

## Scope
- 31 files, +584/-30. Source: shared `membership-eligibility.ts`, `membership-settings.ts`, `entry-eligibility.ts`; API `entry-eligibility.service.ts`, `team-roster.service.ts`, `registration-submit.service.ts`, `import-row-revalidation.ts`, `import-rows.service.ts`; worker `membership-lookup.ts`, `validation-context.ts`, `row-evaluator.ts`, `commit-row.ts`, `commit-types.ts`, `import-commit-processor.ts`; client `auth-action-runner.ts`, `account-error-copy.ts`, vi/en.
- Rules: every changed file is under 200 lines and kebab-case. Nothing was deleted (assess body rewritten equivalently; the `own` line in `failureState` was extended).

## High

### H1 Re-confirming a withdrawn TEAM entry skips the membership gate (verified)
- `apps/api/src/modules/entries/entries.service.ts:84-85`: for `competitorKind === 'TEAM'`, re-confirm calls `teamReconfirmIssues` (`apps/api/src/modules/teams/team-entry.service.ts:22-33`). That function checks only "member taken" and capacity. It never calls `eligibility.membershipIssues`.
- Scenario (scratch probe, real Postgres): with the switch off, create a team entry, add member M (no membership), and withdraw it. Turn the switch on, then `PATCH /admin/entries/:id {status:'CONFIRMED'}` → **200, entry CONFIRMED**. In the same state, adding a new member returns 422 `TEAM_MEMBER_NOT_ELIGIBLE`. D3 says "toàn bộ roster đồng đội" and the lead decision says "re-confirm paths check as usual". Singles and doubles re-confirm are checked; teams are not.
- Fix: in `teamReconfirmIssues`, after the taken check, load the members' names and call `eligibility.membershipIssues(tx, subEvent, members)`. If any issue comes back, `throw ineligible(issues)`, so it is non-overridable like `assess`. Add an e2e case to `membership-entry-gate-team.e2e-spec.ts`.

## Medium

### M1 Doubles submit tells the visitor whether a stranger holds a membership (verified)
- `registration-submit.service.ts:62-70`: the partner can be any lookup-visible player (`assertPlayersUsable` → `lookupVisiblePlayerWhere`), not only one the visitor owns. `assess` gates that player too, and the visitor receives `ENTRY_INELIGIBLE {issues:[{code:'MEMBERSHIP_REQUIRED'}]}`.
- Probe: visitor owns A (PAID) and submits MD [A, public stranger B]. B without a membership gives **422 MEMBERSHIP_REQUIRED**; B PAID gives **201**. Whether a person paid the annual fee is now a yes/no oracle for any signed-in visitor (bounded by the open window and the pending cap; a cancel lets them retry). The existing non-overridable codes leak only near-public facts (gender); membership and payment status is new.
- The client copy (`vi.json:851`, `en.json:851`) then tells the visitor to pay in their own account. They cannot pay for a player they don't own.
- Fix options: (a) skip non-owned players at submit (`membershipSkipIds = ids not in owned`) and let approve bite, as for the typed partner; or (b) gate them but answer a neutral code such as `PARTNER_NOT_ELIGIBLE` with no reason. (a) matches the existing typed-partner design. Decide with the lead (a fee could be paid before approve refuses).

### M2 Visitor copy points to an account section that shows only the current year
- Gate year = `membershipYearOf(event.startDate)`. The account Membership section is built with `currentMembershipYear(new Date(), zone)` (`apps/api/src/modules/public-account/memberships/account-memberships.service.ts:29`).
- Scenario: in December 2026 a visitor registers for an event starting 2027-01-10. The gate wants 2027. The copy "Đóng phí hội viên ở mục Hội viên trong tài khoản" sends them to a card titled "Hội viên năm 2026". They pay 2026, which is real money for the wrong year, and the next submit still fails. The copy names no year.
- Fix: add `year` to the visitor issue (the event start year is public, so it is not sensitive). Put it in the copy, e.g. "chưa có hội viên năm {year}". Either make the account section also list the year of the visitor's open or pending registrations, or say "liên hệ BTC" when the year differs. At minimum add the year to the copy.

### M3 Two paths that can never succeed return a "pay or get waived" message
- Online approve with partner decision CREATE (`registration-partner-decision.ts:56-58` → `EntryCreationService.createInTx` → `assess`). The profile is created inside the approve transaction, so it never has a membership. While the switch is on this returns 422 every time and the profile rolls back. BTC cannot waive a player that does not exist yet.
- Import rows with new players (`row-evaluator.ts:111`, `commit-row.ts:13-15`). These are ERROR by design (spec Key Insights).
- The message `"{name} chưa có hội viên năm {year} (chưa đóng phí hoặc chưa được miễn)"` suggests waiving or paying, which is impossible here. The way out is "create the profile (Players or player import), record the membership on /memberships, then link it (approve) or re-import". It is not stated in the message, the modal, or the setting description.
- Fix: in shared `membershipIssues`, use a distinct message for ids starting `new:`, e.g. "VĐV mới {name} chưa có hồ sơ nên chưa có hội viên năm {year}: tạo hồ sơ và ghi hội viên trước". For the approve path, either the approve modal disables CREATE while the switch is on with a hint to create the profile first and use LINK, or the 422 message says so. Add one sentence to the setting description.

## Low

### L1 Switch off is not "no query"
- Every call now does one more uncached `AppSetting` read (`settings.get` reads the DB on every call): `entry-eligibility.service.ts:96` (each assess: manual add, approve, re-confirm, visitor submit), the team roster add (`team-roster.service.ts:65` → :96), `import-rows.service.ts:66` (every decision PATCH, including player-only rows and rows not yet fully decided), and one per validate and commit job in the worker. Behaviour is byte-identical, but the spec's Switch table promises "off: no query".
- The read goes through `this.prisma` while the caller holds a transaction connection, so a second pool connection is borrowed under the sub-event lock. The pattern is not new (ageCalculation already does it), but this doubles it.
- Fix: in `assess`, `const [method, required] = await this.settings.getMany([playerSettings.ageCalculation, membershipSettings.membershipRequiredForEntry])` and pass `required` into `membershipIssues` (optional param, read only when not given). That is one query, the same as before. In `import-rows.service.ts`, fold both reads into one `getMany`.

### L2 Import gates update-only rows of already-confirmed entries
- `commit-row.ts:101-104` and `row-evaluator.ts:111` gate every resolved row, including `UPDATE_ENTRY` of a CONFIRMED entry (for example, re-importing the entry list to set seeds after the switch was turned on). An API `PATCH` of seed or notes on the same entry is not gated, and the plan says existing entries are not re-checked.
- Import already re-runs the rule checks on update rows, so this may be intended. If not, gate only when `entry?.status !== 'CONFIRMED'` (commit) or `!existing` (preview).

### L3 Test gaps
- Spec criterion "commit after the membership is marked PAID in between succeeds on re-validate" is not covered as written. Only "switch turned on after preview" is tested. No test covers a membership revoked between preview and commit (same code path as the switch case).
- The worker has no unit test of the gate in `row-evaluator` or `commit-row`; coverage comes through the API e2e calling the processors. Acceptable.

### L4 Copy nits
- `en.json:851` says "organisers"; the file has 20 "organizers" and 5 "organisers". Pick the majority form.

## Focus answers
1. **Switch off**: answers are byte-identical on every call site (manual add, approve, re-confirm, visitor submit, roster add, worker validate and commit, decision route). Each still makes one extra setting read (L1); there is no membership query.
2. **Coverage**: entry PATCH cannot change players, bulk has no restore, there are no draw substitution paths, team entry creation adds no members, the typed partner is checked at approve through LINK or CREATE, and player merge is excluded by spec. **Gap: team re-confirm (H1).**
3. **Year**: `Event.startDate` is a non-null `@db.Date`, so `getUTCFullYear()` gives the local calendar year. An event starting 1 Jan in Vietnam time uses the new year (tested with 2027-01-01). A multi-year event uses its start year (D3). No null case. The visitor-side mismatch is M2.
4. **Commit = preview**: the gate is re-queried inside the batch transaction. The switch is read once per job at commit, so toggling it between validate and commit refuses at commit (tested). A membership gained after the preview needs a new validation, since ERROR rows are not committed. New-player rows always fail, as the spec intends; the message is the problem (M3).
5. **Override**: the issue is `overridable:false` and throws before `resolveOverride`. An ADMIN `overrideReason` gets 422 (tested). The roster returns 422 with `overridable:false` set explicitly, which `use-team-roster.ts:14` honours. The add-entry and approve modals compute `every(overridable)`, so no override is offered. Import preview and revalidation keep `overridable` false whenever a gate message exists (`messages.length === issues.length`).
6. **Privacy**: the visitor body has codes only and no names (tested). The partner oracle is M1.
7. **Performance**: one membership query per assess and per roster add; one per validate job, bounded by the indexed players; one per row at commit, using the `(playerId, year)` unique index and consistent with the other per-row checks. No N+1 on bulk paths (bulk has no confirm action).
8. **Rules**: OK.
9. **UI (by hand)**: `account.errors.MEMBERSHIP_REQUIRED` is in vi and en at the same position. The visitor maps only when `ENTRY_INELIGIBLE` carries that issue code. The admin settings tab `membership` renders the boolean with the same `defineAppSetting` shape as the other boolean settings (`officials-settings.ts`), and the groups come from the API.

## Tests run
- `pnpm turbo run lint typecheck test --filter '...[main]' --continue --concurrency=1` with the p36c test env (`kamito_tt_w1p36c_test`, `_test` guard): **24/24 tasks green**. Shared 403, competition-engine 476, ranking 43, client 434, API 280 files / 1677 tests (+1 file / 2 tests skipped), worker 152. This includes all four `membership-entry-gate*` specs plus entries, team, imports, registration and worker import specs. The known session-lifecycle red did not fire.
- Scratch probes (scratchpad, no tree edits; the DB was left clean, with no setting row, Membership rows or probe players): team re-confirm → 200 CONFIRMED (H1); doubles stranger oracle → 422 / 201 (M1).

## Positive
- The pure rule lives in shared and the DB lookup in the caller, so worker and API produce the same message.
- The non-overridable throw comes before duplicates and capacity, so one rule gives one audit trail through `/memberships`.
- The worker re-checks the gate inside the batch transaction, and `new:` ids never hit the DB.
- The roster refusal sets `overridable:false` explicitly instead of relying on the admin default.
- E2E runs against real Postgres and the real worker processors, and tests the visitor body for names.

## Unresolved questions
1. M1: skip non-owned partners at submit and gate at approve, or gate with a neutral code? Either way the visitor may pay a fee before refusal.
2. M2: should the account Membership section offer next year once a published event in that year opens registration, or is a year in the copy plus "liên hệ BTC" enough?
3. L2: should import update rows of already-confirmed entries be gated?
4. M3: should the approve modal hide or disable "tạo hồ sơ mới" while the switch is on?

## Re-review (fix round 1)

Range `bc5e857..d07eb9b` (fixes in `a6b49f0`), checked against the merged 03b membership code. **Score: 8.5/10.** No High left. Each earlier finding is fixed; three small gaps came in with the fixes or were left behind.

### Earlier findings
| ID | Result | Notes |
|---|---|---|
| H1 | Fixed | `teamReconfirmIssues` reads the roster at re-confirm time under the sub-event lock and throws `ineligible` before capacity, so members added while the team was withdrawn are covered. An override still gets 422 (tested). |
| M1 | Fixed, no bypass found | `membershipSkipIds` skips only ids not in `ownedPlayerIds` (approved claims), plus the typed partner. Submit still needs at least one owned player, and that player is gated. A partner owned through a pending claim counts as not owned, so it is skipped and checked at approve. If the visitor owns both players, both are gated (tested). Approve runs `createInTx` → `assess` with no skip, so every path still ends at the gate. As expected, the visitor can pay the entry fee and then be refused at approve. |
| M2 | Fixed, see N1 | The issue carries `year` (public start year). The section lists the current year plus the start years of published, non-cancelled events whose window is open. `{year}` is checked against that list (422 otherwise), so a visitor cannot mint codes for draft, cancelled or closed-window years. One row per (player, year) still holds (`@@unique([playerId, year])`, unique-violation retry unchanged). `amountVnd` is the fee when the code is issued, `paymentCode` is unique across years, and the limiter and ownership check run in the same order as before. The admin list has years −2..+2 and code search ignores the year. "Hủy mã" keys on `{playerId, year}`, so it works for future rows, and the visitor can request a new code while that year is listed. |
| M3 | Fixed, see N3 | `newPlayerIds` only for a partner CREATED by approval; `new:` ids and that partner get the "chưa có hồ sơ VĐV" message; the review carries `membershipRequired`. |
| L1 | Mostly fixed, see N2 | `assess`, the roster add, the import decision and the worker validate/commit each make one settings query again. The partner-review GET adds one read for the new field. |
| L2 | Partly fixed, see N4 | Worker preview (`!existing`, CONFIRMED-only map) and commit (`entry?.status === 'CONFIRMED'`) skip the gate. The API decision path does not. |
| L3 | Fixed | The new e2e covers team re-confirm, online owned/unowned/created partners, account years and import update rows. A worker unit test covers the gate in `row-evaluator`. |
| L4 | Fixed | "organizers". |

### New findings (all Low)
**N1 A future-year row disappears from the account section once no open event points to that year.** `yearsOf` only counts open windows, and `list()` shows only those years. A visitor who got a `NEXT`-year code in December loses the QR and code from view when the window closes or the event is cancelled. A visitor who already paid sees no PAID card until 1 January. The test (`membership-account-years` "drops the year once the event is cancelled") locks this in even with a PENDING coded row. No money is lost: the admin can find the row by code. Fix: in `list()`, also show the owned players' existing rows for years ≥ current (`memberships: { where: { year: { gte: current } } }`), and keep the open-window years only for offering a new code.

**N2 Team re-confirm with the switch off still costs 2 queries more than main.** `team-entry.service.ts:31-33` runs `teamMember.findMany` before `membershipIssues`, which then calls `settings.get`. On main this path read no setting. Fix: read the switch first and return early, or reuse the members already loaded at :23 by adding the player fields to that select.

**N3 The "Duyệt với lý do ghi đè" button is disabled after a link that needs an override.** In `online-registration-approve-modal.tsx`, `createBlocked` disables OK for the whole partner mode. That includes the `resendsLink` case, where OK resends the linked candidate with the reason. The admin can still click the candidate's link button again (it sends `overrideReason` while `asking`), so nothing is blocked, but the main button the prompt points to stays grey. Fix: `createBlocked = partnerMode && membershipRequired && !resendsLink`. The server is authoritative either way.

**N4 The import decision route still gates update rows of CONFIRMED entries.** `import-row-revalidation.ts:87-92` adds the membership messages before it computes `existing` (:105). A row with a pending choice that resolves to an already-CONFIRMED pair becomes ERROR at decide, while preview and commit would accept it. Fix: move the gate below the `existing` lookup and apply it only when `!existing || existing.status !== 'CONFIRMED'`. Found by reading the code; no probe was run.

Nits: `yearsOf` uses `registrationClosesAt: { gte: now }`, while `registrationWindowState` treats `closesAt` as exclusive (a 1 ms difference). If an issue has no year, the client replaces `{year}` with an empty string, but the API always sets it.

### Focus answers
- payment-code `{year}`: the year must be in the server-computed list, so draft, cancelled and closed-window events are excluded, and the list uses only public event fields. The limiter runs first. One row per player and year, with a new code only when the PENDING row has none. When the event is cancelled after a code was issued, the row stays PENDING with its code: no cleanup, hidden from the visitor (N1), and the admin can still mark it paid or cancel the code.
- M1 bypass: none found (above).
- H1 members added while withdrawn: covered, because the gate reads the roster at re-confirm.
- L1: zero extra queries on every call site except team re-confirm (N2) and the partner-review GET (new field, accepted).

### Tests run (fix round 1)
- Worker `src/import` 5 files / 35, shared `membership*` 2 / 29, client unit 75 / 433 (with test.env), admin node unit 296 / 296: green.
- `turbo typecheck lint` for api, worker, client, admin, shared: 14/14 green.
- API e2e (p36c test env, `_test` guard) `test/membership* public-account-memberships* registration* team* imports* entries*`: 30 files / 229 tests, 228 passed. The one failure was a 5 s timeout in `team-tie-side-lot-and-roster-max` ("reopening a feeder tie"), not related to the gate; that file passed 9/9 when run alone.
