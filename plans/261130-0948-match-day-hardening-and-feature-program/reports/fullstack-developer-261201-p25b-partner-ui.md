# P25b report: doubles partner without a profile (UI)

Worktree F:\wtt-wt\p25b, branch w4/p25b (from 3672029). Not committed.

**Status:** DONE_WITH_CONCERNS

Concerns:
1. Unlisted-file gap: 422 mapping for a typed partner. The API's 422 (and the client zod failure) reports key `partner`, which `validationState` turns into the generic form message. A field-level message needs an `onInvalid` in `lib/public-account/registration-actions.ts` (P24a's file, not in my row). I did not edit it. Mitigation: the submit gate also refuses the text the API refuses (`isSafeText` on name and club), so the generic message is reachable only by a forged post.
2. `use-online-registrations.ts` (`RegistrationDecisionBody`, no `partner`) is not in my row either. The decision modal builds the body through a typed helper (`withPartner`) instead of widening that type. One-line widening later is optional.
3. Client Playwright: 1 flake in a 62-test run (mobile, my disclosure test, `selectOption` timed out while the page kept reloading). Green in three other runs. The receipt tests in `registration-payment.spec.ts` need `STORAGE_DRIVER=local UPLOAD_LOCAL_DIR=...` exported (test.env has `s3`); with it all pass (as in P24a).

See the final message for counts, strings, the commit message and the checklist deviations.
