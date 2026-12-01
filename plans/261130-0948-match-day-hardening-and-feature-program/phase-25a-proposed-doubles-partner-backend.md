# Phase 25a — Doubles partner without a profile: model and API (Group M)

<!-- Updated: Validation Session 3 (2026-12-01) - user: Q4 A - the registrant types the partner (name, gender, birth date, club) and ticks consent; BTC links or creates the profile at approval -->

**Status: completed (ac05528)** · **Schema migration: YES** (additive: 4 nullable partner columns on `Registration` + CHECK)

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-25a-proposed-doubles-partner-backend.md`
Blocked by: P23b, P23c, P23d (L; same API/worker files). Parallel with: P24a, P24b (UI only). Sole owner of `packages/db/**`, `packages/shared/**`, the registration API and the expiry sweep in M.

## Related Code Files
- **Create:** `packages/db/prisma/migrations/<ts>_add_registration_proposed_partner/migration.sql`; `packages/shared/src/registration-partner-contract.ts` (+ `.test.ts`); `apps/api/src/modules/online-registration-admin/registrations/{registration-partner-review.service.ts, registration-partner-decision.ts}`; `apps/api/test/registration-proposed-partner.e2e-spec.ts`
- **Modify:**
  - DB: `packages/db/prisma/schema/online-registration.prisma`;
  - shared: `public-account-contract.ts` (`createRegistrationBody.partner`), `public-account-views.ts`, `online-registration-admin-contract.ts`, `index.ts`;
  - API visitor: `public-account/registrations/{registration-submit.service.ts, public-registration-view.ts, registration-cancel.service.ts}`;
  - API admin: `online-registration-admin/registrations/{registration-approval.service.ts, registration-rejection.service.ts, admin-registration-view.ts, admin-registrations.controller.ts, admin-registrations.module.ts}`, `online-registration-admin/claims/{player-claim-candidates.ts (+ toCandidate), player-claims-query.service.ts (use it)}`;
  - worker: `apps/worker/src/public-mail/registration-payment-expiry.ts` (+ its test: clear partner data on expiry).
- **Delete:** none
- **Must not touch:** client/admin apps (P24a/P24b in M, P25b in N), `docs/**`.

## Context Links
- Known limit #1 (`docs/online-registration.md:284`): two unrelated new players cannot pair online; the partner must be publicly visible or owned (`registration-submit.service.ts:80-84`, `player-lookup-visibility.ts:14-23`).
- NEW_PROFILE pattern to mirror: proposed fields + erase gender/birth at decision (`online-registration.prisma:32-36`, `new-profile-decision.service.ts:15-17`); candidates `player-claim-candidates.ts:16-30`; private player creation `PlayerCreationService.createInTx` (`players/player-creation.service.ts:41`) as in `new-profile-decision.service.ts` (create-player).
- Eligibility works on plain objects (`entry-eligibility.service.ts:19-25,64-80`, shared `checkEntryEligibility`), so a typed partner can be assessed without a `Player` row.
- Approve lock order (`registration-approval.service.ts:20-37`): SubEvent → Player share → claims share → Registration.
- Payment (P23): one fee per registration = per entry; unchanged.

## Overview
Priority P2. Effort M (~2 d). For doubles, a registrant whose partner has no findable profile types the partner's full name, gender, full birth date and optional club, and ticks that the partner agreed. BTC sees the proposal with possible duplicates and, while approving, links it to an existing profile or creates a private one; then the pair's entry is created as today. Partner gender and birth date are erased at every exit from PENDING.

## Key Insights
- No `Player` until approval (same rule as NEW_PROFILE: pending requests create no competition data).
- Shape: `playerAId` = the registrant's own player, `playerBId` NULL while a proposal is pending; at approval the two ids are sorted (pair CHECK `playerAId < playerBId`).
- Flags at submit come from `checkEntryEligibility([own, typedPartner])`; the typed partner carries no id, so its issues are stored without `playerId`, plus flag `PROPOSED_PARTNER` (admin only). `needsReview` may be true (the registrant typed that data; no leak).
- Exits from PENDING (approve, reject, visitor cancel, expiry sweep) must null `partnerGender`/`partnerBirthDate`; the CHECK enforces it, so a missed path fails loudly in tests.
- Approve with a proposal requires a decision in the body; create uses the single admin create path (audit `player.create`, cache tag `player.create`, as NEW_PROFILE).

## Requirements
```prisma
// Registration (P25a)
  partnerFullName  String?
  partnerGender    Gender?
  partnerBirthDate DateTime? @db.Date
  partnerClub      String?
```
CHECK `Registration_partner_shape_check`: all four NULL, or `partnerFullName` set and (PENDING ⇒ `playerBId IS NULL` and gender + birth set; not PENDING ⇒ gender and birth NULL).
Contract (`registration-partner-contract.ts`, exact):
```ts
export const proposedPartnerBody = z.object({ fullName: z.string().trim().min(2).max(120), gender: z.enum(['MALE','FEMALE']),
  birthDate: personBirthDateSchema, club: optionalClub, consent: z.literal(true) });
// createRegistrationBody += partner: proposedPartnerBody.optional()  (refine: partner ⇒ playerIds.length === 1)
export const REGISTRATION_FLAG_PROPOSED_PARTNER = 'PROPOSED_PARTNER';
export const partnerDecisionBody = z.union([z.object({ playerId: z.uuid() }),
  z.object({ create: newProfileCreatePlayerBody.omit({ note: true }) })]);
// registrationApproveBody += partner: partnerDecisionBody.optional()
// PublicRegistrationView += proposedPartner: { name: string; club: string | null } | null   (registrant only)
// AdminRegistrationRow += proposedPartner: { fullName: string; club: string | null; birthYear: number | null } | null
export interface AdminPartnerReview { registrationId: string;
  proposed: { fullName: string; gender: 'MALE'|'FEMALE'; birthDate: string; club: string | null }; candidates: AdminPlayerCandidate[] }
// admin codes += PARTNER_DECISION_REQUIRED (409) | PARTNER_NOT_PROPOSED (422)
```
- Submit: `partner` only for DOUBLES sub-events (else 422 `VALIDATION_FAILED` field `partner`); the one named player must be owned; audit after `{ proposedPartner: true }` (no values).
- `GET /admin/registrations/:id/partner-review` (`tournaments.update`, `ParseUUIDPipe`) → `{ data: AdminPartnerReview }`; 404 without a pending proposal.
- Approve: proposal and no `partner` → 409 `PARTNER_DECISION_REQUIRED`; `partner` without a proposal → 422 `PARTNER_NOT_PROPOSED`. Link: lock both players (share), refuse merged/inactive, same rules as entry creation. Create: prepared reads before the tx, `createInTx` after the Registration lock; private, `noindex`. Then sort ids, write `playerAId/playerBId`, erase gender/birth, create the entry. Audit `registration.approve` after `{ partner: 'LINKED'|'CREATED', partnerPlayerId }`.
- Reject / cancel / sweep: erase gender/birth in the same UPDATE.
Non-functional: files < 200 (approval service: decision logic in `registration-partner-decision.ts`); no new dependency.

## Implementation Steps
1. Schema + migration (strip any `DROP INDEX` of partial indexes; CHECK by hand); `_test` apply after the target check; db build.
2. Shared contract + tests; shared build (one build at a time in M — P24a/P24b only read shared).
3. Submit, view, cancel; candidates mapper extraction (`toCandidate`) used by claims and partner review.
4. Partner review service + route; approval decision; reject erase; sweep erase.
5. E2E + worker test; checks.

## Tests (F = must fail on HEAD)
- Shared unit: **F** body refine (partner + 2 ids → invalid; consent false → invalid).
- API e2e (real Postgres): **F** doubles submit with a typed partner → row with partner fields, `playerBId` NULL, flag `PROPOSED_PARTNER`; view shows `{ name, club }` only; **F** singles + partner → 422; **F** MIXED with same-gender partner → `MIXED_PAIR` flag, `needsReview`; **F** approve without decision → 409; **F** link → entry for the pair, ids sorted, gender/birth NULL; **F** create → private noindex player + `player.create` audit + entry; **F** partner-review lists a same-gender name match with `birthDate`; **F** reject / visitor cancel → gender/birth NULL; **F** decided row with gender set → CHECK violation; paid sub-event: proposal registration pays once (state AWAITING → confirm → approve).
- Worker: **F** expiry of a proposal row erases gender/birth.
- Regression: registration + claims suites (`admin-new-profile-claims`, `admin-player-claims`), `online-registration-cross-flow`, `player-merge-account-links`, `cache-tags-coverage`, `permission-coverage`, worker suite.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm db:print-target
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/db exec prisma migrate deploy && pnpm --filter @kamito/db build && pnpm --filter @kamito/shared build
pnpm --filter @kamito/shared test && pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint && pnpm --filter @kamito/worker typecheck
pnpm --filter @kamito/api exec vitest run test/registration-proposed-partner.e2e-spec.ts test/public-account-registrations.e2e-spec.ts test/admin-registrations.e2e-spec.ts test/admin-registration-payments.e2e-spec.ts test/admin-new-profile-claims.e2e-spec.ts test/admin-player-claims.e2e-spec.ts test/online-registration-cross-flow.e2e-spec.ts test/player-merge-account-links.e2e-spec.ts test/cache-tags-coverage.e2e-spec.ts test/permission-coverage.e2e-spec.ts
pnpm --filter @kamito/worker exec vitest run src/public-mail/registration-payment-expiry.test.ts
pnpm --filter @kamito/client typecheck && pnpm --filter @kamito/admin typecheck
```
Migration lands before P24a runs its Playwright suite on the shared `_test` DB (lead sequences).

## Todo List
- [x] F tests red on HEAD · [x] migration + contract · [x] submit/view/cancel · [x] review + approve decision · [x] erase on every exit · [x] e2e + worker green

## Success Criteria
- Two new players can register as a pair online; BTC resolves the partner in the same approval step, with duplicates shown first.
- No partner gender/birth date survives a decision (CHECK + tests).

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Duplicate profiles created | M×M | Candidate list before create; create asks "Đã kiểm tra trùng?" (P25b) |
| Third-party personal data without consent | M×H | Consent tick required by the API; erased at decision; admin-only |
| Missed erase path | L×H | SQL CHECK fails the write; tests on all 4 exits |
| Migration during an event | L×H | Additive nullable columns; outside match hours; rollback = drop 4 columns + CHECK |

## Security Considerations
- Typed partner data is visible to the registrant (name, club) and ADMIN only; never in lookup, Redis, mail, logs or audit values.
- Link/create are ADMIN (`tournaments.update` + the create path's own checks); lock order unchanged.

## Next Steps
- P25b (N): form disclosure, account line, admin review block. Docs: `online-registration.md` (limit #1 resolved, new flow).

## Unresolved questions
- None for the user. Q4 answered A in Validation Session 3.
