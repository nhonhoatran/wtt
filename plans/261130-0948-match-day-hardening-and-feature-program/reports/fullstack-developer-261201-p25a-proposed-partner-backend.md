# P25a report: doubles partner without a profile (backend)

Status: DONE. Worktree F:\wtt-wt\p25a (branch w4/p25a), uncommitted. DB target: localhost:5433/kamito_tt_w1p25a_test.

## Tests (F = red before, green after)
- shared `registration-partner-contract.test.ts`: red (module missing), green 10 tests; shared suite 234/234.
- api `registration-proposed-partner.e2e-spec.ts`: red 10/10, green 10/10.
- worker expiry test: new F case red; green 7/7; worker suite 128/128.
- API regression (10 files incl. claims, cross-flow, merge, cache-tags, permission): 76/76.
- Typecheck clean: shared, db, api, worker, client, admin. Lint clean: api, worker.

## Deviations
1. Zod bodies placed to avoid an import cycle: `proposedPartnerBody` + `createRegistrationBody.partner` in public-account-contract.ts; `partnerDecisionBody` + `registrationApproveBody.partner` in online-registration-admin-contract.ts. `registration-partner-contract.ts` holds the flag and `AdminPartnerReview`.
2. `needsReview` ignores the PROPOSED_PARTNER flag (every proposal would otherwise read as "needs review").
3. `prisma format` reflowed alignment of the Registration model (whitespace only); other schema files reverted.
4. Approve returns 409 REGISTRATION_NOT_PENDING from the probe for non-pending rows (same code as before).

## Rollback SQL
```sql
ALTER TABLE "Registration" DROP CONSTRAINT "Registration_partner_shape_check";
ALTER TABLE "Registration" DROP COLUMN "partnerBirthDate", DROP COLUMN "partnerClub", DROP COLUMN "partnerFullName", DROP COLUMN "partnerGender";
DELETE FROM "_prisma_migrations" WHERE migration_name = '20261201130000_add_registration_proposed_partner';
```

## Review fixes (code-reviewer-261201-p25a-proposed-partner-backend.md)
- I2: `proposedPartner` only while PENDING, both views (`row.status === 'PENDING'`). Test: rejected and cancelled rows give null in visitor and admin views (red before, green after).
- I1: no code change, per lead. Never-decided PENDING rows keep partner gender and birth date: known limit (same as NEW_PROFILE precedent) plus a W8 item (close PENDING rows N days after the event ends and clear the fields in the same UPDATE).
- M1: `mapPlayerSlugConflict` only on the create path, after `mapSeedConflict`. No test: a slug P2002 race cannot be forced deterministically without mocks; the rest is covered by the unchanged approve suites.
- M2: `route-tag-coverage.ts` approve route now `tags('entry.create', 'player.create')`.
- M3: `planPartnerDecision(..., role)` throws 403 FORBIDDEN on create without `players.create`. No current role has `tournaments.update` without `players.create`, so the check is covered by the unit test `registration-partner-decision.test.ts` (red before, green after).
- M4: both union members `z.strictObject`; contract test now asserts `{playerId, create}` is invalid (red before, green after).
- M5: new `registration-proposed-partner-flags.e2e-spec.ts` (6 cases): GENDER+AGE flags from the typed partner without playerId; candidates exclude own player and other gender; PENDING-only views; two admins at once 200+409; approve vs cancel 200+409 with consistent row; NUL and bidi control gives 422.
- M6: new shared `safe-text.ts` (`isSafeText`, `UNSAFE_TEXT_MESSAGE`), reused by `payment-settings.ts`, partner name and club, and `newProfileClaimBody` name and club. Unit tests in `registration-partner-contract.test.ts` (C0, C1, bidi) plus the e2e above.
- M7: "Fail closed" comment moved to the fee check; worker test title fixed; `RegistrationState` moved after `day`; visitor field message lower-case 'invalid'.

Evidence (DB localhost:5433/kamito_tt_w1p25a_test): red before fixes: shared 7 failed of 14, api unit 1 + e2e 2 failed. After: shared 240/240; new unit + flags e2e 8/8; phase regression with both partner specs 11 files, 82/82; worker expiry + processors 37/37; typecheck shared, api, worker, client, admin clean; lint api and worker clean. Files under 200 lines (flags spec 129).
