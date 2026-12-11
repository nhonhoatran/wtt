---
type: report
date: 2026-12-11
scope: mobile-session-point-api
---

# M2 continuation — review session, POINT integration and API transport

Reviewed root-owned session/gates, assigned/detail/POINT screens, shared prompts, private gateway and API mobile adapters. GAME/result implementation is reviewed and documented separately; this review does not claim independent review of its own authored files. Read against source at 17:38 Bangkok, after the fixes below.

## Findings

| Severity | Finding | Resolution |
|---|---|---|
| Medium | GAME branch trusted a persisted `/live` mode even while its refresh failed; API desk save-progress intentionally also works in POINT mode. A mode switch could leave the wrong editor active. | Owner gated GAME on active/read success/no pending queue; GAME writer now requires a fresh `/live` mode of GAME before mutation. |
| Medium | POINT used cached detail `canEnter` while a new detail request had explicitly denied access. The live service would deny writes, but UI could keep accepting local points until its own refresh. | Owner passes explicit authorization denial to POINT, disables scoring/unfinish, while retaining offline network behavior. Existing server transaction checks remain authoritative. |
| Low | Native Modal portals could remain visible during active-session revalidation even when their parent subtree was hidden. Buttons were disabled, but private prompts remained over the session gate. | Shared prompt now requires ready+focused+foreground, with an explicit exception only for sign-out from password/offline/blocked states. |

No remaining Critical/High finding in the reviewed surface. No signature or authorization bypass found: mobile requires an explicit signed bearer; ambient Cookie is rejected; web Origin/session rules remain separate; guards resolve live DB status/role and write services recheck assignment under lock. Gateway routes/query/body sizes are bounded, responses are no-store, internal secrets are not forwarded and upstream errors use safe failures.

Session generation invalidates old responses and queue ownership on account changes, sign-out and background. Mandatory password changes retain the token but block match operations. POINT uses one scoped queue per screen, persists before transport, holds uncertain/conflicting/denied operations and stops on blur/background/sign-out. Shared match-operation locking prevents point taps during result mutation; finish and confirmation stay separate.

## Evidence and limits

Independent local check: mobile **86/86 pass, 9 files**, mobile lint and typecheck pass. Reviewed [API test report](tester-api-m2-dev.md): **98/98** unique checks across mobile and shared web regressions, plus **1/1 real browser/backend integration with 16 UI steps**, DB outcome checks and fixture cleanup. Reviewed [queue/gateway and simulated UI report](tester-debugger-m2-dev.md): **130/130** gateway tests and **16/16** simulated browser scenarios. Real integration is reported separately and is not inferred from fixtures.

Physical native storage/lifecycle, screen reader/font scaling, deep links, real network, HTTPS/staging and signed packages remain open acceptance. Trusted edge IP extraction follows the existing deployment assumption and still needs staging verification. No deployment or data changes were performed for this review.

## Recommendation

The [independent final review](code-reviewer-m2-dev.md) covers GAME/result and the combined implementation, with the mode-switch draft-preservation fix verified by the final 16-step fixture run. Sync plan/docs with the final results and keep store/native/staging criteria open. No unresolved product question blocks finishing dev verification.
