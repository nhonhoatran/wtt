# Code review: P25a doubles partner without a profile (backend)

Worktree `F:\wtt-wt\p25a` (branch w4/p25a, base 682ba19), uncommitted diff: 18 modified files and 6 new ones, about 210 changed LOC plus 182 lines of e2e. No source edited.
DB target for every run: `localhost:5433/kamito_tt_w1p25a_test`, Redis db 15 (P24a uses 13, P24b uses 14, so the runs are isolated).

## Verdict
**approve-with-fixes.** No critical issues. The migration, the erase on all four exits, the lock order and the races are correct (proven by probe). I1 is a spec gap that needs a lead or owner decision but does not block this merge. I2 needs a decision before P25b starts. The Minor items are cheap.

## What I ran vs read
Ran:
- `prisma migrate diff --from-config-datasource --to-schema prisma/schema --script` printed "This is an empty migration."
- `_prisma_migrations.checksum` equals sha256(migration.sql) (6bd24868…).
- `pg_get_constraintdef` of `Registration_partner_shape_check` matches the spec.
- 7 partial indexes are present and the migration has no `DROP INDEX`.
- `git diff -w` on the schema: only 4 columns and 2 comment lines.
- Shared tests (partner + account contract): 21/21.
- New API e2e: 10/10.
- Regression (9 files from the phase Checks: registrations, payments, claims ×2, cross-flow, merge, cache-tags, permission): 66/66.
- Worker expiry and receipt-retention tests: 11/11.
- Typecheck api, worker and shared: clean. eslint on the touched API dirs and the new e2e: clean.
- A scratch e2e probe against the real Nest app (`scratchpad/p25a/p25a-race.probe-spec.ts`), results below.
- Node one-liners on the zod bodies.

Read only: client/admin typecheck (the implementer reports it clean), full shared and worker suites, PII paths in the mail worker, error tracking and logs.

Probe results (each one passed):
- **A. Two admins decide at once (link and create):** link 200, create 409 `REGISTRATION_NOT_PENDING`. No orphan Player, one entry, gender cleared.
- **B. Create when the entry is ineligible (FEMALE partner in MD):** 422 `ENTRY_INELIGIBLE [GENDER]`. The new Player is rolled back and the row stays PENDING with gender and birth date intact.
- **C. Approve(create) against visitor cancel, Registration row lock held from outside, both FIFO orders:** the winner commits and the loser gets 409 `REGISTRATION_NOT_PENDING`. With cancel first, no Player is created.
- **E/F. Link refusals:** link to an inactive player gives 409 `PLAYER_UNAVAILABLE`. Link to the registrant's own player gives 422 `ENTRY_INELIGIBLE [SAME_PLAYER]`. An upper-case UUID gives 409 `PLAYER_UNAVAILABLE` (fails closed).
- **I. Approve on a REJECTED proposal (deviation 4):** 409 `REGISTRATION_NOT_PENDING` with and without `partner`.
- **G. Duplicate submit:** a second typed submit to the same sub-event gives 409 `REGISTRATION_EXISTS`.
- **H. Partner review access:** RESULTS_OPERATOR gets 403. A malformed id gets 400 `BAD_REQUEST`.

## Critical
None.

## Important
**I1. Rows that never leave PENDING keep the partner's gender and full birth date for ever (spec gap).**
- Where: `registration-payment-expiry.ts:32-39` (the only automatic exit) and the CHECK in `migration.sql:9-16`.
- Scenario: a free sub-event, or a fee row that has a receipt, or a fee event that already ended. BTC approves some requests and ignores the rest. Nothing ever closes those rows, so a possible minor's date of birth stays in PENDING rows indefinitely. The CHECK forbids clearing it while PENDING.
- Fix: decide a closure rule. Example: a worker job that, N days after `event.endDate`, moves PENDING rows to an exit and clears `partnerGender`/`partnerBirthDate` in the same UPDATE. The exit could be REJECTED by SYSTEM, or CANCELLED with a new `cancelReason`, which needs an enum migration. Otherwise record it as an accepted known limit. This is not a P25a code defect and can go to W8.

**I2. `proposedPartner` stays non-null on REJECTED and CANCELLED rows, but the contract and P25b assume "awaiting".**
- Where: `public-registration-view.ts:75`, `admin-registration-view.ts:58`, and the contract doc at `online-registration-admin-contract.ts:169-170` ("awaiting a profile … Null otherwise").
- Scenario: probe I showed a REJECTED row returning `{name, club}` to the visitor and `{fullName, club, birthYear: null}` to the admin. P25b prints "(chờ BTC tạo hồ sơ)" for any non-null `proposedPartner`, so a rejected or cancelled card would claim BTC is still creating the profile. The admin contract also contradicts its own doc comment.
- Fix (recommended): add `row.status === 'PENDING' &&` to both mappers. The name stays in the DB as history, the CHECK is unchanged, P25b copy stays correct, and less third-party data is shown.
- Alternative: keep the current output, rewrite both doc comments, and add a status check to the P25b spec.

## Minor
**M1. Error mapping now relabels every P2002 in every approval.**
- Where: `registration-approval.service.ts:100`, `mapSeedConflict(mapPlayerSlugConflict(error), null)`.
- Scenario: `mapPlayerSlugConflict` turns any P2002 into `PLAYER_CONFLICT` ("Hồ sơ vừa được tạo bởi người khác"). That includes approvals without a partner and the Pair/Competitor upsert race between two sub-events, and it hides the `ENTRY_INDEX` → `ALREADY_ENTERED` mapping. All are rare, but the message is wrong.
- Fix: `const mapped = mapSeedConflict(error, null); throw plan?.kind === 'CREATE' ? mapPlayerSlugConflict(mapped) : mapped;`

**M2. The route cache-tag map was not updated.**
- Where: `route-tag-coverage.ts:117` still says `tags('entry.create')`, but approve with `partner.create` also enqueues `player.create` (`registration-approval.service.ts:95`). The coverage spec does not compare exact sets, so it stays green.
- Fix: `tags('entry.create', 'player.create')` with a comment. The `cache-revalidation.md` table goes in the docs pass.

**M3. Creating a player through approve skips the `players.create` permission.**
- Where: `registration-approval.service.ts:37` and `registration-partner-decision.ts:29-33`.
- Today only ADMIN has `tournaments.update`, so nothing is escalated. But NEW_PROFILE `create-player` requires `players.create`, `permission-coverage` asserts that, and W6 adds roles.
- Fix: in the CREATE branch, `if (!can(admin.role, 'players', 'create')) throw new ForbiddenException({ code: 'FORBIDDEN', … })`, plus one permission-coverage line.

**M4. A decision body with both `playerId` and `create` silently links.**
- Where: `online-registration-admin-contract.ts:70`.
- Scenario: verified with node: `{ playerId, create }` parses as `{ playerId }`, because the union members are non-strict and the first match strips `create`. A P25b bug that sends both would link without error. The test titled "…not both" (`registration-partner-contract.test.ts:41`) never asserts this.
- Fix: use `z.strictObject` for both union members and add the "both → invalid" assertion.

**M5. Test gaps.** Probes A–I proved these paths, but CI does not cover them:
- GENDER and AGE flags coming from the typed partner.
- Second typed submit → `REGISTRATION_EXISTS`.
- Link to an inactive player or to the registrant's own player.
- Create rolled back when the entry is ineligible.
- RESULTS_OPERATOR 403 on `partner-review`.
- Partner review excludes the registrant's own player and players of the other gender.

Fix: add 3–4 of these in a second spec file, because the current one is 182 lines.

**M6. Control characters are accepted in `partner.fullName` and `partner.club`.**
- Where: `public-account-contract.ts:104-108`.
- Scenario: `'A\u0000B'` passes zod. Postgres TEXT rejects NUL, so the submit returns a 500. The same gap already exists in `newProfileClaimBody`; this phase adds it to one more public input.
- Fix: a shared refine that rejects control characters (fits the W8 name-helper item).

**M7. Nits.**
- The "Fail closed" comment now sits above the partner check, not the fee check (`registration-submit.service.ts:50-51`).
- The worker test title says the name stays "for the notice", but the notice never reads it (`registration-payment-expiry.test.ts:101`).
- `RegistrationState` sits between the `hour` and `day` constants (`…expiry.fixtures.ts:27`).
- The visitor field message is the English 'Invalid'.

## Deviations
The report has 4 numbered deviations. Item 5 is judged as described in the brief. There is no 6th in the report; I1/I2/M1/M2 are the undocumented ones.
1. **Accepted.** The bodies sit next to the schemas they extend, so there is no runtime cycle. Everything is re-exported through `index.ts`, and P25b has all it needs: `proposedPartnerBody`, `ProposedPartnerBody`, `partnerDecisionBody`, `PartnerDecisionBody`, `AdminPartnerReview`, the flag, both view fields and both error codes. Note: `createRegistrationBody` is now refined, and zod 4.6.7 `.omit()` and `.pick()` throw on it, so P25b and P26a must not derive form schemas that way.
2. **Accepted.** The spec makes the flag admin-only. Eligibility flags of the typed partner (stored without `playerId`) still raise `needsReview`, as the spec allows. `online-registration.md:178` needs a docs update.
3. **Accepted.** Whitespace only (`git diff -w`), and the migrate diff is empty.
4. **Accepted.** Probe I returns the right code. Side effect: a non-PENDING row in a draw-locked sub-event now gets `REGISTRATION_NOT_PENDING` instead of `SUB_EVENT_DRAW_LOCKED`, which is better.
5. **Within spec.** The CHECK only requires gender and birth date to be NULL after PENDING. It also follows the docs precedent: NEW_PROFILE keeps `proposedFullName` and `proposedClub` (known limit #2, no cleanup job yet). This is third-party data, so add it to known limit #2 and to the I1 or a future cleanup job. See I2 for how it shows in the views.

## Focus checklist
- **Migration:** additive (4 nullable columns and the CHECK). The CHECK matches the spec exactly. Existing rows pass by construction (all NULL), and the validated `ADD CONSTRAINT` succeeded. Schema equals the DB. Partial indexes are intact.
- **PII on exits:**
  - approve `:68-79`, reject `:26`, cancel `:34` and sweep `:54` clear the fields in the same UPDATE.
  - Merge (`player-merge-account-links.ts:91-95`) only re-points PENDING rows and keeps `playerBId` NULL, so the CHECK still holds.
  - Deleting a sub-event, event or PublicUser cascades and deletes the row.
  - Admin withdraw writes only the Entry.
  - A grep of every `registration.update*` call and every raw `UPDATE "Registration"` found no other status writer.
  - The CHECK fails any missed path (e2e k1).
- **Leaks:** none found.
  - Audit values: `{proposedPartner: true}` on create and `{partner, partnerPlayerId}` on approve.
  - Logs carry `safeErrorSummary` only, and error tracking scrubs.
  - The notice select has no partner columns.
  - The visitor view whitelists the partner fields for the registrant only.
  - The admin list `include` loads every column, but the mapper whitelists the output.
  - The `player.create` audit on the create path is the documented exception (known limit #4).
- **Submit:** partner only for DOUBLES (422 with field `partner`). The single named player must be owned (403). Consent is required. Flags come from the typed partner under a throwaway id with no `playerId`. A typed pair pays once (probe G and the e2e paid case). The duplicate checks are unchanged. A typed partner who later files from their own account can still pay twice; this is inherent and BTC sees `DUPLICATE_PENDING`.
- **Approve:**
  - Both link and create use `PlayerCreationService.createInTx`, with audit `player.create` and cache tag `player.create`.
  - Lock order is SubEvent → Player share (including the link target) → claims → Registration, then create after the row lock, the same as NEW_PROFILE. This matches `online-registration.md:263-269`.
  - The payment gate still applies (e2e).
  - Ids are sorted for `Registration_pair_order_check`. The DB collation is en_US.utf8, which orders lowercase hex UUIDs the same way as JS sort.
- **Candidates refactor:** `findCandidates` gives the same where/order/take as before, and both claim suites are green.
- **Worker:** the predicate and the single re-checking UPDATE are unchanged. No other job reads the cleared columns as a guard.
- **Standards:** every file is under 200 lines. Error codes are in `OnlineRegistrationAdminErrorCode`. `docs/**`, the client and the admin are untouched.

## Docs follow-ups (docs pass, not P25a)
- `online-registration.md`:
  - limit #1 resolved;
  - new submit/approve body, `partner-review` route and error codes;
  - `needsReview` ignores `PROPOSED_PARTNER`;
  - flag list adds `PROPOSED_PARTNER`, and typed-partner issues have no `playerId`;
  - limit #2 extended to the partner name and club;
  - limit #9: `partner-review` answers 400 on a malformed id.
- `cache-revalidation.md`: approve adds `player.create` when a profile is created.

## Merge note
P24a/P24b tests that build `PublicRegistrationView` or `AdminRegistrationRow` objects will need the new required `proposedPartner` field. Re-run the client and admin typecheck after merging P25a.

## Unresolved questions
1. I1: should PENDING rows be closed after the event ends (and with which exit), or is this an accepted known limit?
2. I2: gate `proposedPartner` on PENDING in the API (recommended), or add a status check to P25b?

**Status:** DONE_WITH_CONCERNS
**Summary:** P25a is correct on migration, PII erase, locks and races (probe-verified, 97 tests green). Approve with fixes M1–M4. I1 (retention when a row is never decided) and I2 (view contract for decided rows) need lead decisions.
