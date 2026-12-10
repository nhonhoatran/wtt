---
date: 2026-12-10
checked_at: "2026-12-10T15:38:07+07:00"
role: tester
scope: admin-score-input-opening-focus
status: focused-pass-full-suite-running
base_commit: 6ec619ac2165a4554d182a881da927e4abdb2ade
---

# Admin score-input autofocus QA snapshot

The deterministic regression and the original escalation case pass at both 390px and 1440px after the focus guard. Admin lint, typecheck and production build pass. The full `pnpm test:admin-browser` run is still in progress at this snapshot: 113 cases passed, zero failures observed, with no final exit code yet. This report does not claim a complete local suite or green integration CI.

## Failure and regression evidence

[CI 48498637257](https://github.com/nhonhoatran/wtt/actions/runs/48498637257) failed the original operator escalation case at 1440px. Its accessibility snapshot retained game 1 at 11-5 while games 2 and 3 were 5-11. That is an incomplete BO5 result, so the missing winner-change escalation was consistent with the corrupted draft.

The debugger reproduced the cause on the unchanged application: the delayed 80ms opening autofocus moves from the second score cell back to the first between focus/select and text insertion. The text intended for the second cell then overwrites the first. The permanent regression pauses the clock before mounting the modal and places that timer between those input steps.

| Check | Result | Evidence |
|---|---|---|
| Unmodified original case before the fix | 2/2 pass locally; intermittent CI failure remains valid | [original focused log](../../../test-results/ci-fixes-261210/admin-reopen/focused-original.log) |
| New regression against unchanged product code | 0/2 pass, 2 expected failures at the focused-cell assertion, exit 1 | [red log](../../../test-results/ci-fixes-261210/admin-reopen/regression-base-red.log), [source binding](../../../test-results/ci-fixes-261210/admin-reopen/regression-base-red-evidence.json) |
| New regression plus original case after the guard | 4/4 pass, zero skips, exit 0 | [green log](../../../test-results/ci-fixes-261210/admin-reopen/green-focused.log) |

The regression retains the first pair at 5-11, completes the other two games, and checks the escalation notice, exact match URL, copy control, absence of a reopen button and absence of the admin-only instruction. It also verifies zero writes and zero page errors. The original case remains unchanged. Browser contexts are closed in a `finally` block for the new regression.

Exact red command:

```text
node --test --test-concurrency=1 --test-name-pattern "opening amend keeps the score cell" apps/admin/test/browser/score-drawer-hardening.browser.mjs
```

Exact green command:

```text
node --test --test-concurrency=1 --test-name-pattern "opening amend keeps the score cell|an operator who cannot reopen" apps/admin/test/browser/score-drawer-hardening.browser.mjs
```

## Static checks and build

| Command | Result | Evidence |
|---|---|---|
| `pnpm --filter @kamito/admin lint` | Exit 0 | [lint log](../../../test-results/ci-fixes-261210/admin-reopen/admin-lint.log) |
| `pnpm --filter @kamito/admin typecheck` | Exit 0 | [typecheck log](../../../test-results/ci-fixes-261210/admin-reopen/admin-typecheck.log) |
| `pnpm --filter @kamito/admin build` | Exit 0; 4,770 modules transformed | [build log](../../../test-results/ci-fixes-261210/admin-reopen/admin-build.log) |

Vite reports an application chunk larger than 500kB; the build completes successfully. The PowerShell log wrapper renders native stderr as `NativeCommandError` records, including ordinary pnpm command banners. The retained result JSON records the actual process exit code; those banners are not failing lint/typecheck/build results.

## Full suite and source binding

The exact previously failing command, `pnpm test:admin-browser`, started once at 15:31:55 +07:00 with the new regression included. It runs files serially with `--test-concurrency=1`; no retries, exclusions or timeout increases were added. This run includes score-drawer hardening and phone entry/quick-entry tests, including initial autofocus and first-save focus controls. At 15:38:07 +07:00, the run has 113 passing test cases and zero failures observed; completion remains pending. The count excludes five completed suite-summary lines. [Live log](../../../test-results/ci-fixes-261210/admin-reopen/admin-browser-full.log), [snapshot receipt](../../../test-results/ci-fixes-261210/admin-reopen/qa-snapshot.json).

Current source digests match the beginning of the full run and the snapshot:

| File | SHA-256 |
|---|---|
| `apps/admin/src/pages/results/game-score-inputs.tsx` | `fb62773cd8ce5110c832424f39e4a59c0f6e8d7575be2a7327065548d523e3db` |
| `apps/admin/test/browser/score-drawer-hardening.browser.mjs` | `d3e85e712053a3df0ffc7daf7d3b0a2c3580529601130f10d932427a4a83c4b5` |

The red run independently verified that product source still matched base commit `6ec619ac`. Its regression file digest matches this final regression file. [Green source-start receipt](../../../test-results/ci-fixes-261210/admin-reopen/green-source-start.json).

## Remaining gates

- Finish the already running full browser suite, retain its final exit/count and verify unchanged source digests. No additional run is planned without a new failure or source change.
- Run integration CI on the pushed candidate. Local Node is 26.13.1 on Windows; no Node 24 installation was found in the available locations. CI uses Node 24.15.0 and Linux, so local results do not replace that gate.
- Coverage percentages were not collected for this focused change. No database, Redis, migration or external environment was used by the focused browser harness; only HTTP responses were intercepted against the real admin route.
- Staging, physical-device acceptance and production deployment remain separate open gates.

This is a frozen pre-push snapshot. The final local suite receipt will be retained under ignored `test-results/ci-fixes-261210/admin-reopen` and reported separately.
