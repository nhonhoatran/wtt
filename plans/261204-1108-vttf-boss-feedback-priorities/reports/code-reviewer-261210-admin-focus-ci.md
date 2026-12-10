# Admin score-input focus CI follow-up review

Review snapshot: 2026-12-10 15:37 +07:00. Base: `6ec619ac2165a4554d182a881da927e4abdb2ade`.

**Verdict: 9.5/10, no critical or blocking finding in the two-file candidate. Approved for normal commit and push to obtain integration CI. The full local admin browser suite and CI on the pushed commit remain pending; this review does not declare either gate green or production acceptance complete.**

## Scope and source binding

| File | SHA-256 |
|---|---|
| `apps/admin/src/pages/results/game-score-inputs.tsx` | `fb62773cd8ce5110c832424f39e4a59c0f6e8d7575be2a7327065548d523e3db` |
| `apps/admin/test/browser/score-drawer-hardening.browser.mjs` | `d3e85e712053a3df0ffc7daf7d3b0a2c3580529601130f10d932427a4a83c4b5` |

Freshly recomputed hashes match [green-source-start.json](../../../test-results/ci-fixes-261210/admin-reopen/green-source-start.json). Only the focus component and its browser regression change product/test behavior. The original operator escalation test is byte-for-byte unchanged against the base.

## Diagnosis and requirements

[CI 48498637257](https://github.com/nhonhoatran/wtt/actions/runs/48498637257) passed 428/429 admin browser cases. Its desktop failure retained the first game as 11–5 while the test requested 5–11; the next two games were correct. That incomplete draft correctly did not trigger the winner-change warning. Permissions and outcome analysis do not need to change.

The debugger's [unchanged-source reproduction](../../../test-results/ci-fixes-261210/admin-reopen/autofocus-baseline.json) proves the cause at both 390 and 1440 px. With the clock paused before amendment mount, the existing 80 ms timer moves focus from cell `0-1` to `0-0`; subsequent keyboard insertion produces exactly 11–5. Both source snapshots are identical; the reproduction records no HTTP writes or page errors. A focused unmodified test passing locally 2/2 does not negate this timing-dependent failure.

The reviewed plan requires preserving a score control already reached by the operator, retaining initial autofocus otherwise, keeping permissions and score analysis intact, and proving the regression red on base. The implementation meets that scope.

## Implementation and boundary review

- The timer reads the current root and its `ownerDocument.activeElement` when it fires. It skips focus only when this component is gone or already contains focus. It does not consult another drawer or a global score selector.
- Any focused control inside that root is preserved, including a quick-entry switch or segmented control. Focus outside the score root retains the existing first-cell behavior; preserving an independently focused reason field is outside this patch's claim.
- `autoFocusFirst` remains read once at mount. The SCHEDULED-to-LIVE transition cannot schedule a second opening focus. Timer cleanup still runs on unmount, and the existing target selector excludes disabled cells.
- The patch changes neither the 80 ms threshold nor modal focus trapping, permissions, score draft updates, result validity, HTTP requests, or dependencies. `contains(null)` is safe and falls through to the original first-cell focus.

No blocking focus, lifecycle, security, or data-boundary issue was found in these checks. An additional independent adversarial check was requested from an existing teammate because all agent slots were occupied; no separate subprocess pass is claimed at this snapshot.

## Regression quality and verification

The new browser case pauses time before the amendment opens, enters the first side's `5`, focuses/selects the second side, then advances the opening timer before inserting `11`. It checks retained focus and both game values before completing the remaining games and checking the same escalation message, copied link, and absent reopen action. It also asserts no writes and no page errors and closes its context in `finally`.

This tests a controlled scheduling boundary through the real rendered component. It does not insert a wait to hide the race, retry the test, or relax the existing permission assertion. The [red-on-base evidence](../../../test-results/ci-fixes-261210/admin-reopen/regression-base-red-evidence.json) records the new regression failing at both widths with product source identical to HEAD. The unchanged regression source then passed with the production guard.

Independently read the retained logs and result files:

| Check | Result |
|---|---|
| Original escalation plus deterministic regression, 390/1440 px | 4/4, zero failures/skips; [log](../../../test-results/ci-fixes-261210/admin-reopen/green-focused.log) |
| Admin lint | Exit 0; [result](../../../test-results/ci-fixes-261210/admin-reopen/admin-lint-result.json) |
| Admin typecheck | Exit 0; [result](../../../test-results/ci-fixes-261210/admin-reopen/admin-typecheck-result.json) |
| Admin production build | Exit 0; [result](../../../test-results/ci-fixes-261210/admin-reopen/admin-build-result.json) |
| Fresh diff whitespace check | `git diff --check` exit 0 |
| Full local admin browser suite | Running; no final result claimed |
| CI on the candidate's pushed commit | Pending |

Candidate commit/push may overlap the running local suite. Keep both final local and remote integration outcomes open until their summaries complete. Any new failure requires investigation and relevant revalidation; neither the old CI result nor focused QA closes those gates.
