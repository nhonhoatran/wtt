# Mobile CI follow-up — strict environment verification

Date: 11/12/2026. Branch `feat/mobile-dev-continuation`, baseline `63291803`. Independent debugger/tester scope: the two failures discovered by [Linux CI 48808890114](https://github.com/nhonhoatran/wtt/actions/runs/48808890114), and the subsequent three-file correction. No production source, schema, shared environment file or database outside the dedicated test target was changed by this task.

**Local fixes verified; review APPROVED 9.5/10, zero Critical/Important findings.** Remote CI on the corrected source remains a separate gate.

## Root causes and correction review

| Failure | Evidence | Correction reviewed |
|---|---|---|
| Mobile browser cannot load public events | Remote Next log returns `GET /api/mobile/v1/events?page=1 503`; GAME receipt has no completed steps. The public reader calls required `PUBLIC_REVALIDATE_SECONDS`, `API_FETCH_TIMEOUT_MS`, and live readers also require `MATCHDAY_REVALIDATE_SECONDS`. The new CI job omitted these; the previous local wrapper inherited dev values. | `createMobileBrowserRun` now supplies test defaults `5000`, `60`, `30` while preserving explicit overrides. Installed client validation remains unchanged. No error swallowing or test retry was added. |
| Generic API permission coverage rejects the mobile sign-in route | Remote API run: 1879 pass, 1 failure, 2 existing skips. The failing assertion reports exactly `MobileAuthController.signIn (mobile/auth/sign-in)` as an unexpected public route. | Permission coverage permits that exact controller/handler/path only and asserts the entire public mobile route list equals that one item. A different public mobile route still fails. Runtime session/permission guards and mobile endpoints are unchanged. |

The existing `MobileAuthController` has class-level `RequireSession`; only `signIn` has `Public`. The corrected audit matches this intended login boundary. Both auth and umpire integration tests still exercise bearer/session/role/assignment checks.

## Verification environment

Ignored verifier: `test-results/mobile-ci-261211-minimal/verify.mjs`. It parses only the `mobile-browser` job variables from the current workflow and copies a small OS/tool-path allowlist. It replaces the database and Redis addresses with the already provisioned isolated test services: `127.0.0.1:35433/kamito_tt_mobile_m2_test` and Redis port `36380`. No root dotenv loader or previous `testEnv()` environment blob is imported.

The worktree root `.env` is absent, so the API Vitest config cannot read it. The retained client `.env.local` exists; the verifier sets `__NEXT_PROCESSED_ENV=true` to disable its parsing. This installed `@next/env` behavior was independently checked: the loader reports the file descriptor but returns no parsed keys and adds none of the three timing variables. Expo already receives `EXPO_NO_DOTENV=1` through the tracked runner. No environment file was renamed, edited or deleted.

The three timing variables are explicitly asserted absent from the verifier's input. An ignored copy of the baseline contract loaded from `git show 63291803:scripts/mobile-browser-contract.mjs` returns all three absent; the corrected contract returns `5000/60/30`. This comparison is retained as `contract-red-green.json`; a second full browser baseline run was unnecessary because the Linux failure already supplies that evidence.

## Fresh checks

| Check | Result | Retained evidence |
|---|---|---|
| Contract tests, including invalid targets, preview secret isolation, defaults and explicit `8000/120/15` overrides | **2/2**, zero skips | `test-results/mobile-ci-261211-minimal/contract.log`, `contract.json` |
| Tracked browser runner with strict job environment and dotenv parsing disabled | **1/1**, 29.30 seconds; exit 0 | `fixed-minimal.json`; `test-results/mobile-browser-f4e82ddf-4c00-4588-abd4-685bba481ddd/result.json` and logs |
| Real GAME and POINT UI | **16 steps**, no page errors; both final states validated in PostgreSQL by the probe | `test-results/mobile-m2-real-96664e8d-f1cf-4e73-a9f8-620faa0f9800/{game,point}-receipt.json` |
| Permission coverage + mobile auth + mobile umpire | **30/30**, three files, zero skips; exit 0 | `permission-mobile-api.log`, `permission-mobile-api.json` under the minimal verifier directory |
| ESLint on `apps/api/test/permission-coverage.e2e-spec.ts` | Exit 0 | Fresh command run after correction |
| Syntax of both contract files; `git diff --check` on all three corrected files | Exit 0 | Fresh command output |

The real browser check includes signed-out event/detail/schedule reads, temporary-password rotation, assigned GAME start/save/finish/unfinish/confirm, POINT/UNDO/score correction, an actual offline queued point and reconnect, and official-result database assertions. It remains Chromium preview acceptance, not installed-native validation.

## Cleanup and limits

- Before each database run, no other active test connection existed. After each run, event/player/user/session/entry/match/point counts returned to **0**; the existing **2** configuration audits were unchanged. Mobile-browser Redis namespace keys returned to **0**.
- Owned ports **8082/3101/35431** were free after verification; both runner cleanup outcomes were `fulfilled`. Preview's exit 1 is the expected forced Windows cleanup after the browser's successful exit 0, not a failed test.
- SHA-256 of the root dev `.env`, retained client `.env.local`, and retained mobile `.env.local` matched before/after. No values were printed or saved in the report.
- Runtime for fresh verification: Windows / Node **26.13.1**. This validates the missing-environment correction locally under CI-equivalent inputs; corrected **Linux / Node 24.15** CI still must complete. Native devices, HTTPS staging, signed packages and store distribution remain open.
- Existing `pg` query deprecation warning remains; no failed test or crash occurred in these runs. The full 1882-case API suite was not rerun locally because only the route audit test changed; remote CI supplies the broad gate.

Recommended next step: commit/push the corrected runner contract, contract assertions and exact route audit, then inspect the new CI on that SHA. Keep the first remote failure as historical evidence.
