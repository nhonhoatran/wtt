# M2 queue and mobile gateway — tester/debugger

Date: 2026-12-11. Workspace `F:/wtt/.worktrees/mobile-dev`, branch `feat/mobile-dev-continuation`.

## Changes and evidence

- Fixed the mobile typecheck error in `queue/view.ts`: the reducer receives a narrowed POINT/SET action after UNDO has been handled. No assertion or duplicated score rule.
- Fixed the staff gateway media-type check: only `application/json`, case insensitive and with optional parameters, is accepted for a body. `application/jsonp`, multiple media types and other JSON subtypes are rejected with 415.
- Reproduced four queue lifecycle failures with behavioral tests before fixing them: a late native storage write raced replacement-screen hydration; a resumed instance reused stale in-memory state after another controller changed the queue; a transient storage read could not recover through reload; an unassigned queue automatically resumed on a later successful read.
- Queue storage operations now serialize per origin/account/match across controller instances. Each start rehydrates persisted state, and reload can retry a failed storage read without deleting existing pending operations. Denied queues remain paused for explicit discard, as already required for conflicts and invalid operations.
- Added delivery-recovery tests for lost acknowledgements, original idempotency keys after failed delivery, taps saved while an ACK is in flight, failed ACK persistence, and Retry-After despite polling. Added lifecycle tests for abort on blur, ignored late ACK, account isolation, storage ownership/restart and denied operations.

The two new queue suites initially produced **4 failed / 7 passed**, confirming the lifecycle defects. After fixes all pass. Previously passing lost-ACK and retry behavior remains covered.

## Verification

| Command | Result |
|---|---|
| `pnpm --filter @kamito/mobile test` | **49/49 pass**, 7 files at this check |
| `pnpm --filter @kamito/mobile typecheck` | Pass |
| `pnpm --filter @kamito/mobile lint` | Pass |
| `pnpm --filter @kamito/client exec vitest run tests/unit/mobile-api-handler.test.ts tests/unit/mobile-read-route.test.ts tests/unit/mobile-staff-body.test.ts tests/unit/mobile-staff-handler.test.ts tests/unit/mobile-staff-route.test.ts` | **130/130 pass**, 5 files |
| `pnpm --filter @kamito/client exec eslint src/lib/mobile-staff-route.ts` | Pass |

## Integration requirements and limits

The screen/session integration must call `stop()` on blur, background and sign-out and provide an `isCurrent` callback that becomes false immediately when the captured session changes. POINT finish/confirmation must wait for pending transport/storage changes; paused conflicting/denied/invalid operations require explicit handling. The controller retains original keys, sequences and pending records and never rebases conflicting edits.

This report covers queue logic and gateway unit tests. It does not claim API/DB integration, full UI/browser, physical-device, secure storage or native lifecycle acceptance. No database/config changes, commit, deploy or publication were performed by this tester/debugger task. Other M2 work continues concurrently.

## Session-controller follow-up — verified

Added `session-controller.test.ts` at the implementation owner's request. Initial run: **13/16 pass**. Passing cases cover revalidation before readiness, storage/network restore failure, password-only input transport, temporary password gate/rotation, permission refusal, ignored late success/401 after account changes, pending token-write/sign-out serialization, background abort/revalidation, 401 token clearing and retaining the token for `PASSWORD_CHANGE_REQUIRED`.

Three invalid returned token cases initially failed: empty token, unsigned database token and ambient cookie-shaped string were persisted before acceptance. The session implementation owner added a signed transport-shape check before persistence and restore (cryptographic verification remains server-side). These cases now pass; malformed persisted tokens also clear without calling the API.

An added `staff-api.test.ts` case also initially failed: a 401 with empty/HTML body became NETWORK/0 because JSON parsing preceded HTTP error handling. With the implementation owner's approval, this tester fixed the parser to preserve the HTTP status with safe fallback codes; non-JSON 401/403 and malformed successful responses are covered. Session implementation files were not modified by this tester.

Final checks after integration: **76/76 mobile tests pass** (including 21 session lifecycle cases and 19 staff API cases), **130/130 mobile gateway tests pass**, mobile typecheck and lint pass.

## Simulated browser integration — 16/16 pass

Added reusable `apps/mobile/tests/umpire-smoke.mjs` and four small support modules. It runs against Expo web preview, intercepting the private API via Playwright routes. Fixture methods/envelopes, optimistic versions, signed token shape, session rotation and point batches match the real mobile controllers and integration specs. Competition score validation/reducer and batch validation are imported from the existing built packages. The fixture does not seed or write a database and explicitly labels its receipt as simulated.

The first run found an integration gap: after reload/re-login with the live endpoint offline, ScoreEntry would not mount the persisted POINT queue. The owner fixed it by owning one shared queue in ScoreEntry, using its durable server mode and retaining pending operations when the mode changes. The final runs now pass offline reload, original idempotency keys and account isolation through the actual UI. Held MATCH_FINISHED operations can cancel finish before resuming, while result confirmation remains blocked until synchronization.

Final receipt `test-results/mobile-m2/umpire-smoke.json`, **2026-12-11T10:42:38Z** (17:42 Bangkok): **16/16 pass**, **83 intercepted requests**, **14 simulated writes**, **0 page exceptions**, **0 fixture errors**. Scenarios: phone Vietnamese/English; temporary password gate/mismatch/rotation; GAME start/validation/mode-switch draft preservation/save/finish/review/confirmation; POINT lost ACK/offline reload/blur/account switch/conflict/held unfinish/assignment denial/score edits/confirmation; tablet viewport; no persisted input passwords or ambient/internal credentials. Review dismissal and read-only state are asserted before screenshots.

Artifacts: `assigned-phone.png`, `game-phone.png`, `point-phone.png`, `assigned-tablet.png` in the same local output directory. The initial failure receipt remains for diagnosis. Browser result is Chromium Expo preview at 390×844 and 820×1180, **not physical native acceptance** and **not real API integration**. Backend integration and a real browser/backend run are separate tasks owned by other agents.

After the GAME state tests and final review fix landed, the fresh full mobile check at **17:44 Bangkok** passes **86/86 tests across 9 files**, plus typecheck and lint. This supersedes the earlier 76-test count. No remaining pending implementation or failed tests in this tester's scope.
