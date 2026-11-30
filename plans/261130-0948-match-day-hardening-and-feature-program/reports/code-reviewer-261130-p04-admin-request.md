# Code review: P04 admin request and mutation foundation

Worktree F:\wtt-wt\p04 (branch w1/p04-admin-request-foundation, base a14d4e4), not committed. Spec: phase-04 (+ Validation Session 1). Read-only review; tests and probes run.

## Scope
- 10 modified and 10 new files (+172/-51 tracked plus about 600 new lines). Every file is under 200 lines (largest: http-client 137, re-login-modal 128, browser test 168).
- Only the pilot screen changed (`git diff --stat` checked).

## Tests run (DB kamito_tt_w1p04_test confirmed via print-db-target, NODE_ENV=test)
- API vitest (background-request, auth-guards, session-idle-refresh e2e, permission-coverage e2e): 4 files, 17/17 pass.
- Admin unit tests (`pnpm --filter @kamito/admin test`): 136/136 pass.
- Admin typecheck and lint, API typecheck: clean.
- Browser tests request-foundation + player-claims (--test-concurrency=1): run 1 25/25, run 2 25/25.
- Probes (scratchpad copies of the harness, no source edits):
  - ACCOUNT_DISABLED → /login reason. The reason was missing in 4/8 dev runs and 3/10 production-build runs (`vite build` + `vite preview`). Stubbing out the removal (peek semantics) gave 10/10. Details are under deviation 5.
  - A stale 401 after re-login: inconclusive. A focus refetch did not fire, and Refine's query retry masked the late 401.

## Score: 7.5/10

## Critical
None.

## Important

### I1. Sign-out reason lost on the login page (product bug, affects production; the cause behind deviation 5)
- Where: `apps/admin/src/pages/login-page.tsx:21` `useState(() => REASON_MESSAGES[takeSignedOutReason() ?? ''] ...)` and `providers/current-user.ts:246-254`.
- Cause: `takeSignedOutReason()` removes the sessionStorage key inside a render-phase initializer. Navigation to /login runs as a React Router v7 transition. Refine's logout `onSuccess` calls `go()` and then `invalidateAuthStore()` immediately, which interrupts that render. React throws away the uncommitted LoginPage render and mounts it again from scratch. The initializer runs again and reads `null`.
- Evidence: the login DOM is committed exactly once (MutationObserver), but storage is read twice (production) or four times (dev, StrictMode doubles each read): `get=ACCOUNT_DISABLED ; get=null` → MISSING. When it passes there is a single read. The order is always "set → navigate → read", so it is not a race between the redirect and the storage write.
- Is it a product bug? Yes, and it predates P04. It reproduces in the production bundle (3/10). It hits every 401 → /login path, and P04 adds one more (ACCOUNT_DISABLED from `useApiMutation`).
- Fix (about 8 lines). Add `peekSignedOutReason()` and `clearSignedOutReason()` to `current-user.ts`. In LoginPage:
  - `const [reason] = useState(() => REASON_MESSAGES[peekSignedOutReason() ?? ''] ?? null);`
  - `useEffect(() => clearSignedOutReason(), []);`
  - An effect runs only after commit, and running it twice under StrictMode is harmless.
  - Do not use effect + setState with `take`: StrictMode's second effect run would set it back to null.
- Test: restore the assertion in `request-foundation.browser.mjs` (ACCOUNT_DISABLED test). No extra wait is needed; the bug was in the product, not in the test.
- Ownership: `current-user.ts` is not listed in file-ownership-matrix.md, so the lead must assign it.

### I2. Double-submit window after a successful write once `invalidate` is used (P10/P11 will use it)
- Where: `use-api-mutation.ts:84-87`.
- Problem: `run` awaits `invalidateQueries` (which waits for active refetches, up to the 30 s read timeout) before `onSuccess`. Meanwhile `mutation.isPending` is already false, so `busy` is false: the OK button is enabled and the modal/drawer is still open.
- Scenario: a "Bắt đầu" click or a score save on slow venue Wi-Fi, followed by a second click, sends a duplicate write.
- The pilot passes no keys, so it is not affected today.
- Fix: `const [settling, setSettling] = useState(false)` around the post-success block, with `busy: mutation.isPending || settling`. Alternatively, fire the invalidation without awaiting it, before `onSuccess`.

### I3. Re-login cancel race: the modal can reopen and stay on /login
- Where: `re-login-modal.tsx:97-100`.
- Problem: `cancel` calls `settle(false); logout()`. The cached user is only forgotten after the sign-out POST.
- Scenario: any 401 landing in that window goes through `authProvider.onError` → `handle` → `loadCurrentUser()` (still cached) → a new waiter → `setOpen(true)`. The provider wraps the /login route, so the modal stays over the login page.
- Fix: a `signingOut` ref, set in `cancel` and `signOutToLogin`, with `handle` returning false while it is set; reset it after a successful `submit`. Also call `forgetCurrentUser()` first in `cancel`.

### I4. Missing tests for decisions this phase made
- No test for the Refine-query 401 → modal path (`auth-provider.ts:55-59`). A list GET answered 401 should open the modal; after sign-in the list should reload.
- No test that UNAUTHORIZED opens re-login (Validation Session 1, Q1).
- The ACCOUNT_DISABLED reason assertion was dropped (see I1).

## Medium / Minor
- M1. A late 401 can reopen the modal right after a successful re-login.
  - Where: `re-login-modal.tsx:45-63`.
  - Scenario: a request sent with the dead cookie is answered after `settle(true)` → `handle` → modal again.
  - Not reproduced: Refine's query retry masks it. P10's raw polls call `requestRelogin` directly, so they are exposed.
  - Cheap guard: when no modal is open, probe a raw `apiFetch('/auth/me')` first (not `loadCurrentUser`, which would cache null and make AuthGate bounce). On 200, return true.
- M2. Any HTTP response clears the network flag, including a 502/504 from nginx while the API is down (`http-client.ts:118`). The banner then hides while the server is unreachable (Validation Q2). The browser `online` event also does not clear the flag; it relies on RQ refetch-on-reconnect. Optional: treat 502/503/504 with a non-JSON body as a network failure.
- M3. The text for a signed-out problem, and for any 401 that is not a re-login code, is the raw English server message, for example "Session expired after inactivity" or "Account is disabled" (`api-problem.ts:32`). With the toast default it appears as a toast; the pilot shows it in its Alert after a cancel. Map these codes to Vietnamese text in `use-api-mutation` (the REASON_MESSAGES copy).
- m1. `run` is documented as "never throws", but a throwing `onSuccess` or invalidation propagates (`use-api-mutation.ts:86-87`).
- m2. `clearProblem = mutation.reset` while a write is pending detaches the observer, so `busy` becomes false. Close + reopen + submit could send a second write; this predates P04.
- m3. The `!isReloginCode` branch in `handle` is unreachable, because both callers filter first.
- m4. `app.tsx`: `ReloginProvider` is not re-indented.

## Deviation verdicts
1. Success toast + warnings toast together: **accept.** This matches 20+ existing call sites (`message.success(...)` then `showWarnings`) and the existing player-claims test. Update the plan's contract line ("success: successText toast, then showWarnings") so P10/P11 copy the real behaviour.
2. `hasReloginHandler()` export: **accept.** It lives in the new file and is the smallest way to decide synchronously inside Refine `onError`. Awaiting `requestRelogin` instead would hold the onError mutation for as long as the modal is open, and fall through to a second logout.
3. The handler signs out by itself (reason note): fine, but see I3.
4. Value import of `@kamito/shared` in http-client: fine (unit tests load it).
5. Dropped "Tài khoản đã bị khóa" assertion: **reject.** Root cause is I1, a product bug that is reproducible and deterministic in nature, not flakiness in the test. Fix the product and restore the assertion. It is not related to the 1440 px width (it is load and timing dependent).
6. Content-based dialog locators and the `pressUntil` retry: acceptable. The retry only re-clicks while nothing was sent, so it cannot hide a duplicate write.

## Focus checks
- Timeouts: GET/HEAD 30 s and other methods 75 s via `defaultTimeoutMs`. `MATCH_DAY_WRITE_TIMEOUT_MS = 20_000` is used by the pilot. `0` disables the timer. The timer also covers reading the body, and is cleared in `finally`. OK.
- Abort handling:
  - The client uses its own controller, not `AbortSignal.any`.
  - A caller abort rethrows the caller's `reason`, or an AbortError, never TIMEOUT.
  - A signal that is already aborted is handled.
  - The abort listener is `once` and is removed in `finally`.
  - Aborts and timeouts do not set the network flag. OK.
- Background header:
  - The API sets `touch:false` only for GET/HEAD whose header is exactly `'1'`; array values are rejected and Express lowercases header names.
  - `resolve()` still runs `getSession`, the active check, max age and idle; the e2e test proves that only background reads past the idle limit give a 401.
  - A client can only shorten its own session. No CORS layer is involved, and nginx passes the header through. OK.
- Re-login:
  - The retry runs exactly once (a second 401 becomes a problem, with no new request); the typed note is kept (browser test).
  - One modal with a shared waiter list. Different user → reload to `/`; mustChangePassword → /change-password.
  - No automatic 401 loop: `handle` uses the cached identity and makes no network call. Loops are only possible through repeated user sign-ins.
- Offline banner: `useSyncExternalStore` with a stable `subscribe` and `onlineManager` + network flag; shell only; c1 copy. OK (see M2).
- P10/P11 contract: `run`/`busy`/`problem`/`clearProblem`, per-values `stepUp`, `reconcile` returning `D | undefined`, `problem.error` (P11 reads `preview`/`issues`), `background`, `signal` and `timeoutMs` all match what phases 10 and 11 copy. Gaps: I2, and P11's "onLanded" must live inside its own `reconcile`, because the hook's `onSuccess` does not say whether data was reconciled.
- Copy reuse: REASON_MESSAGES, loginErrorMessage, STEP_UP_Z_INDEX and CLAIM_ERROR_MESSAGES are reused; the TIMEOUT and NETWORK copy follows the spec. M3 is the remaining gap.

## Safe to commit?
Not yet. First fix I1 and restore the assertion (about 10 lines, plus the lead's ownership decision for current-user.ts). I2 and I3 are small; doing them now is preferred, because P10/P11 copy this hook. They could also be logged as an explicit P10/P11 prerequisite. Everything else can follow.

## Unresolved questions
1. Who owns `apps/admin/src/providers/current-user.ts` for the I1 fix (it is not in the matrix)?
2. Should I2 be fixed in P04 (preferred) or noted as a P10/P11 prerequisite?
