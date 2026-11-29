# Code review: player claim + online registration backend (uncommitted)

Date: 2026-11-29 · Reviewer: code-reviewer · Mode: adversarial, security + concurrency first · Read-only

## Scope
- DB: `online-registration.prisma`, schema deltas (audit/players/event/public-auth), migrations `20261129110000_*`, `20261129110100_*`, `domain/account-link-locks.ts`
- Shared: public-account / admin contracts, registration-window, account-notice-job, settings
- API: `public-account/**`, `online-registration-admin/**`, `account-notices/**`, entry-creation extraction, player-creation extraction, merge account links, event window, public event detail, audit actor, rate limiter, route-tag coverage
- Worker: account-notice processor/templates + job routing
- Client lib: `lib/public-account/**`, public-auth runner/actions/api, `proxy.ts` (components + admin excluded)
- Verification: `tsc -p apps/api` clean; 9 e2e specs (registrations, concurrency, merge links, claims, new-profile, constraints, window) = **69/69 pass**

## Overall: 8/10
Solid. Authz is narrow: ownership comes only from APPROVED claims, list/cancel are scoped to "registrant or owner", unknown ids get 404. Errors shown to visitors are whitelisted codes. Lock order has no cycles. One real correctness bug (entryId unique on re-registration). The other findings are a privacy side channel and gaps in mail delivery.

## Critical
None.

## Important

**I1. Approving a re-registration whose withdrawn Entry came from an earlier approved Registration fails with a 500, and it can never be approved.**
`registration-approval.service.ts:41-50` + `entry-creation.service.ts:50-64` + `online-registration.prisma` (`entryId String? @unique`).
Scenario: R1 approved → Entry E. BTC withdraws E. R1 keeps `entryId=E`. Visitor submits R2: `assess` only counts CONFIRMED, so R2 is accepted. On approve, `createInTx` finds the existing WITHDRAWN E and re-confirms it, returning E.id. Then `registration.update(R2, entryId=E)` violates `Registration_entryId_key` (P2002). `mapSeedConflict` does not recognise that index, so the error escapes as a 500 and the tx rolls back. The approval fails the same way on every retry. The e2e at `admin-registrations.e2e-spec.ts:171-178` covers reuse only when there was no prior registration link.
Fix (pick one):
- (a) Drop `@unique` on `entryId` (Entry gets `registrations Registration[]`, keep an index). History stays intact. Preferred.
- (b) Before the update, run `tx.registration.updateMany({ where: { entryId: E, id: { not: id } }, data: { entryId: null } })`. Then the old R1 view loses `entryWithdrawn`.
Add an e2e for approve → withdraw → re-register → approve.

**I2. Side channel on a partner's eligibility (age band / gender / missing birth year) through `needsReview`.**
`registration-submit.service.ts:38-39` stores every overridable issue as a flag, including flags carrying the partner's `playerId`. `public-registration-view.ts:46` returns `needsReview = flags.length > 0` to the registrant, both in the submit response and in the list.
Every age/gender issue is overridable (`entry-eligibility.ts` in shared), so nothing is thrown. Scenario: a visitor whose own player is clearly eligible names any lookup-visible player as partner in U13 / U15 / U18 sub-events, then cancels. The `needsReview` bit reveals the partner's age band even when the partner's profile is private and age is hidden publicly. Cost is about 2 writes per probe (20-per-window bucket).
Fix: `needsReview = flags.some(f => !f.playerId || ownedIds.has(f.playerId))` (CAPACITY has no playerId). Keep the full flags for admin. Optionally hide `needsReview` until a decision when the only flags are about the partner.

**I3. Decision mails have no re-drive, although the code describes the row as the outbox.**
`account-notice-enqueue.service.ts:33-41`, `account-notice-job.ts:139-145`, `account-notice-processor.ts`. A Redis outage at decision time leaves only the `ACCOUNT_NOTICE_DELAYED` warning. After 5 failed sends the job is kept for 7 days under the fixed jobId `pnotice-*`, so a later `add` is silently deduped. Nothing scans for decided rows with `notifiedAt IS NULL`. The visitor is never mailed, with no admin action to recover.
Fix: add to the existing worker sweep. Select APPROVED/REJECTED rows with `notifiedAt IS NULL AND reviewedAt < now()-10min AND reviewedAt > now()-7d`, `remove()` any failed job with that id, and re-add. Or document this as accepted in plan.md "Unresolved".

## Medium / nit

- **M1 Pending-registration squatting.** `registration-submit.service.ts:89-93`: the clash check blocks any PENDING row that names the player. A visitor with one approved player can name a different public player as partner in each sub-event (20 pending max) and block that player's real registration until BTC rejects. The partner's owner can cancel, but an unclaimed player has nobody to do it. Options: let BTC see clashes and decide (allow parallel PENDING, approval already enforces one entry), or limit pending rows that name a non-owned player.
- **M2 Approval reads ownership without a lock.** `registration-approval.service.ts:37` reads `ownedPlayerIds` with a plain read, so a concurrent `revoke` can commit in between and the entry is created for a registrant who was just revoked. Lock the registrant's APPROVED claim rows `FOR SHARE` after the Player share lock (same order as merge: Player → PlayerClaim).
- **M3 `lockPublicUserForUpdate` uses `FOR UPDATE`.** `account-link-locks.ts:23`. This conflicts with the FK `FOR KEY SHARE` that `PublicSession` / `PublicAuthMail` inserts take, so the same user signing in elsewhere waits on the request tx. `FOR NO KEY UPDATE` serialises the per-user caps just as well.
- **M4 Unchecked lock result.** `registration-submit.service.ts:28` ignores a null from `lockPublicUserForUpdate`; the claims services check it. If the user is deleted mid-session the request ends in an FK 500 instead of 401. Use `if (!(await ...)) throw visitorError('UNAUTHORIZED')`.
- **M5 Partner lookup reads any sub-event.** `player-lookup.service.ts:28-33` (`partnerGender`) does not check the parent event. 404 vs results reveals whether an unpublished sub-event exists. Scope it with `subEvent: { event: publicScope.events }`. The gender filter is effectively a gender oracle; acceptable because gender is implied by public MS/WS entries.
- **M6 Lookup cost.** `contains` on `normalizedPublicName` is `LIKE '%x%'`, which the btree cannot use, plus 3 EXISTS sub-queries per row. Fine at current size; plan pg_trgm if Player grows past ~50k.
- **N1 Proposed DOB reaches the audit log.** `new-profile-decision.service.ts:54` → `PlayerCreationService.createInTx` records `player.create` with `auditFields` (birthDate, gender). Same as an admin create and now a real Player, but it contradicts the "proposed DOB never in audit" note. Document it as intended or mask it.
- **N2 Merge leaves decided registrations on the source.** It re-points PENDING only. APPROVED/REJECTED rows stay on the retired source, so the target owner's history (`registration-query.service.ts:15`) loses them. Informational.
- **N3 Lookup action trusts its input shape.** `player-lookup-action.ts:13` reads `input.locale` on an untyped server-action argument; a `null` call is a TypeError/500. Guard with `typeof input === 'object' && input`.
- **N4 Admin decision routes skip UUID validation.** They have no `ParseUUIDPipe` (`admin-registrations.controller.ts:38,46`, `admin-player-claims.controller.ts`). Harmless (TEXT ids, 404), but the visitor cancel route does validate.

## Checked and OK
- **Authz:**
  - `PublicAccountRoute` requires the SSR secret and a verified-email public session; the admin session never authenticates there.
  - Every admin route needs `players.update/create` or `tournaments.update`. RESULTS_OPERATOR is read-only for both, so it is excluded.
  - Cancel and list are scoped to `registrantId = me OR player owned by me`; foreign ids → 404.
  - Pending NEW_PROFILE rows grant no ownership.
- **PII:**
  - Lookup returns `{id, name: alias ?? fullName, club}` and matches `normalizedPublicName` only, so no alias-to-legal-name link. Candidates are active, unmerged, and public or in a confirmed public entry.
  - Visitor errors go through a fixed code table, and `rethrowEligibilityForVisitor` strips names and ages.
  - Audit stores ids and codes only. Mail jobs carry ids only, and the worker uses explicit selects with HTML-escaped notes.
  - The pino serializers never log the URL, so the lookup `q` stays out of logs.
- **Consent:** CLAIM_EXISTING approve and `link` never write the Player. `create-player` builds the body with `isPublicProfile:false, noindex:true` and admin-edited fields only. Gender and DOB are erased at every decision, and the DB CHECK enforces it.
- **Lock order:** checked every path:
  - submit: PublicUser → SubEvent → Player share
  - approve: SubEvent → Player share → Registration
  - merge: SubEvents → Player update → claims → registrations
  - claim approve / link: Player share → claims
  - create-player: claim → new Player row
  - cancel / reject: row only

  No cycles. Draw publish takes the SubEvent lock (`loadDrawLocked`), so the published-draw gate in approve and submit is race-free.
- **Idempotency:** row lock plus status check (approve/reject) or CAS `updateMany` (cancel), so a second decision gets 409. Partial uniques back the claim invariants, and P2002 is mapped. `notifiedAt` is set with a conditional update.
- **Window:** two-pass zoned conversion, order re-checked after DST, wall clock kept on a timezone change, DB CHECK `opens < closes`. Public payload has instants only, and state is evaluated per request.
- **Client:**
  - `safeRegisterNext` is a strict same-locale register path.
  - `redirect()` is called outside the runner try/catch.
  - Loaders use React `cache` only (no shared cache) with no-store fetch.
  - Form builders allow-list their fields.
- **Migrations:** additive. Nullable columns, new tables, enum `ADD VALUE` (not used in the same tx), and CHECKs that existing rows (both null) satisfy.
- **File size:** all new source files are under 200 lines. `events.service.ts` sits at exactly 200.

## Recommended actions (priority)
1. Fix I1 (schema: non-unique `entryId`, or clear the old link) and add an e2e.
2. Fix I2 (`needsReview` built from own-player and CAPACITY flags only).
3. Decide I3: add a sweep re-drive, or document the gap.
4. M2 / M3 / M4 are small lock hygiene changes; M1 needs a product decision.

## Unresolved questions
- Can BTC withdraw then re-confirm entries through the admin UI today? If so, I1 is reachable without the visitor flow too, via any later registration.
- Is the partner-consent model ("anyone visible can be named; the owner may cancel") accepted product-wise, given M1?

**Status:** DONE_WITH_CONCERNS
**Summary:** 8/10. 0 critical, 3 important, 6 medium, 4 nit. Top: the entryId unique 500 on re-registration, the `needsReview` side channel on partner age, decision mails with no re-drive.
**Concerns/Blockers:** I1 is a correctness bug a visitor can trigger; fix before landing.

## Fixes applied (2026-11-29)

| Finding | Outcome | Where |
|---|---|---|
| I1 | Fixed. `Registration.entryId` is non-unique with an index; `Entry.registrations Registration[]`. New additive migration `20261129120000_registration_entry_non_unique` (drop `Registration_entryId_key`, create `Registration_entryId_idx`); applied, `migrate diff` shows no drift. e2e: approve, BTC withdraws the entry, visitor re-registers, approve returns 200, entry is CONFIRMED again, both rows reference it. | `packages/db/prisma/schema/online-registration.prisma:68,81`, `players-and-entries.prisma:141`, migration dir, `apps/api/test/admin-registrations.e2e-spec.ts` |
| I2 | Fixed. Visitor `needsReview` counts only flags without `playerId` or with an owned `playerId`; `DUPLICATE_PENDING` never counts. Admin keeps all flags. e2e: partner-age-only gives `false` (submit and list) and the admin list shows `AGE_ABOVE` with the partner id. The old assertion that a partner-only GENDER flag gives `needsReview: true` encoded the leak and now expects `false`. | `public-account/registrations/public-registration-view.ts:32-45`, `public-account-registrations.e2e-spec.ts` |
| I3 | Fixed. A 15 min repeatable job `account-notice-redrive` on the public-mail queue picks APPROVED/REJECTED claims and registrations with `notifiedAt IS NULL` and `reviewedAt` between 7 days and 10 min ago (100 per run, oldest first). It removes a failed job with the fixed id, then re-adds it (ids only). Rows whose recipient is unverified are skipped by the processor and re-checked each run until 7 days pass. Test uses real Postgres and Redis. | `apps/worker/src/public-mail/account-notice-redrive.ts`, `.test.ts`, `public-mail-worker.ts`, `packages/shared/src/account-notice-job.ts` |
| M1 | Fixed (lead decision). Only the SAME registrant's pending duplicate returns 409 `REGISTRATION_EXISTS`. Another registrant's pending request naming the player is accepted and stored with flag `{code:'DUPLICATE_PENDING'}` (constant `REGISTRATION_FLAG_DUPLICATE_PENDING` in shared). It is hidden from the visitor and approval of one makes the rest fail with `ALREADY_ENTERED`. e2e added. Admin label is not mapped: the table falls back to the raw code on an orange tag (`online-registration-labels.ts` `REGISTRATION_FLAG_LABELS`, not edited). | `registration-submit.service.ts` (`assertRoom`), `packages/shared/src/online-registration-admin-contract.ts` |
| M2 | Fixed. Approval takes the registrant's APPROVED claims `FOR SHARE` after the Player share lock and before the Registration lock, then reads ownership. Concurrency e2e holds a claim `FOR UPDATE` (stand-in for an uncommitted revoke), asserts approve waits, then gets 409 `REGISTRANT_NOT_OWNER` with no entry. | `packages/db/src/domain/account-link-locks.ts` (`lockApprovedClaimsForShare`), `registration-approval.service.ts:32-33`, `admin-registrations-concurrency.e2e-spec.ts` |
| M3 | Fixed: `FOR NO KEY UPDATE`. | `account-link-locks.ts:22` |
| M4 | Fixed: null lock result throws `UNAUTHORIZED` (401). No e2e: the row can only vanish mid-request, deleting the session just hits the guard. | `registration-submit.service.ts:28` |
| M5 | Fixed: partner lookup uses `findFirst` with `event: publicScope.events`; an unpublished or cancelled event answers 404 `SUB_EVENT_NOT_FOUND` like an unknown id. e2e added. | `player-lookup.service.ts:30`, `public-account-claims.e2e-spec.ts` |
| N3 | Fixed: non-object input is treated as empty, so the action returns the search hint. Unit test added. | `apps/client/src/lib/public-account/player-lookup-action.ts:12-14`, `tests/unit/player-lookup-action-input.test.ts` |
| M6, N1, N2, N4 | Left as agreed (accepted, to be documented). | n/a |
