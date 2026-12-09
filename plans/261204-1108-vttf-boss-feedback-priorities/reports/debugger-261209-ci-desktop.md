---
date: 2026-12-09
role: debugger
issue: ci-run-48205819398-admin-desktop
status: fixed-focused-tests-pass-awaiting-review
---

# CI desktop failure — diagnosis and verified fixes

## Summary

The desktop full-flow job failed in its admin browser step with 409/411 tests passing. Two failures are independent test/layout issues. They reproduce from the exact CI log and local focused runs. The newer wave-9 run `48252418050` has 427/428 pass and the identical phone-layout failure only. Both root causes are fixed locally; **focused suites 10/10 pass, exit 0**. Awaiting independent review/commit and a new remote CI run.

## Evidence

- Authenticated GitHub job log: `test-results/priority-ci-desktop-261209/remote-desktop-utf8.log`.
- CI failure counts: `apps/admin/test/browser/registration-questions.browser.mjs` 1 failure; `apps/admin/test/browser/umpire-phone-fit.browser.mjs` 1 failure; 409 pass.
- Local focused command after rebuilding generated workspace artifacts:
  `node --test --test-concurrency=1 apps/admin/test/browser/registration-questions.browser.mjs apps/admin/test/browser/umpire-phone-fit.browser.mjs`.
  The registration selector failure reproduced; the phone test passed on Windows because the installed Archivo font fits the buttons.
- CI Linux font was identified as DejaVu Sans (`fc-match system-ui`). Injecting that font into the local phone page reproduced the CI geometry exactly: held row height `180.28125px`, side column height `213.71875px` instead of the expected `250px`.
- Reproduction artifacts: `phone-layout-diagnosis.log`, `phone-layout-linux-font.log`, `held-won-360.png` under `test-results/priority-ci-desktop-261209/`.

## Root causes

### Registration question selector

At line 37 the test clicks:

```js
page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)').getByTitle('Chọn một').click()
```

After earlier question editors have been interacted with, two visible option nodes with the same title remain under non-hidden dropdown containers. Playwright strict mode correctly refuses the ambiguous locator. The application’s form is not the failing boundary; the test does not identify the dropdown belonging to question 5.

Fix: helper obtains each clicked combobox’s `aria-controls`, identifies its popup by that listbox id, then clicks the visible titled option in that popup. Strict single-match behavior remains; no `first()`/`nth()`. Ant Design's virtual a11y listbox options are not themselves visible click targets, so the helper uses the enclosing popup's visible title node. Applied to all three type selections in this test.

### Umpire 360px layout

At 360×640 the page has exactly 640px available. In the held-winning state the two action buttons in `.heldAlert` are 188.734px and 123.328px wide under DejaVu Sans. Together with the flex gap they do not fit the 336px content width, so Ant Design wraps them. The held row’s intrinsic height grows from its `min-height:144px` to `180.28125px`. The flex layout then shrinks the `.sides` region from 250px to 213.71875px, violating the test’s position invariant.

Windows passes only because Archivo’s narrower metrics keep both buttons on one line. This is a real cross-platform responsive layout defect, not a flaky assertion.

Fix: under `max-height:700px` the held action group no longer wraps its row. Each button gets `flex:1 1 0`, `min-width:48px`, normal white space and 8px inline padding. Wider labels wrap inside their target; each control reaches 52.28px high with DejaVu Sans, the held row stays 144px, scoring columns stay 250px and page stays 640px.

Rejected full-width stacked buttons: their intrinsic height could itself exceed the 144px reserve. The final fix retains a horizontal row and keeps 48px minimum targets.

## Verification and prevention

| Check | Result |
|---|---|
| Unchanged two-file baseline after workspace build | 8/9 pass; strict dropdown failure reproduced |
| Exact CI DejaVu font injected, original layout | Column `250 → 213.71875`, assertion fails, exit 1 |
| Exact CI DejaVu font injected, candidate/final CSS | Column 250, held row 144, page 640, assertion passes |
| New portable wider-font regression with original layout overrides | Same `250 → 213.71875`, exit 1 |
| Same regression with final CSS | exit 0 |
| `node --test --test-concurrency=1 apps/admin/test/browser/registration-questions.browser.mjs apps/admin/test/browser/umpire-phone-fit.browser.mjs` | **10/10 pass**, 0 skip, 58.5 seconds, exit 0 |
| `node --check` registration test; `git diff --check` changed files | exit 0 |

New tracked regression forces action labels to `"DejaVu Sans", monospace`: CI uses its actual Linux font, machines without that font use comparably wide monospace. It checks the existing geometry invariant, minimum 48px targets, no page scroll and no clipped button text. No font binary is added to the repository. Original assertions are unchanged.

Raw focused result: `test-results/priority-ci-desktop-261209/fixed-focused-regression.log`. Before/after proof: `phone-layout-regression-before.log`, `phone-layout-regression-after.log`; exact font proof: `phone-layout-linux-font-baseline.log`, `phone-layout-linux-font-candidate.log`. Newer remote log: `remote-desktop-wave9.log`.

Changed files:
- `apps/admin/test/browser/registration-questions.browser.mjs` — strict popup scope.
- `apps/admin/src/pages/umpire/umpire-scoring.module.css` — short-screen action wrapping.
- `apps/admin/test/browser/umpire-phone-fit.browser.mjs` — wider-font regression.

## Scope and limits

- Diagnosis and plan preceded all source/test edits; lead approved the minimal changes. Sources remain uncommitted for independent review.
- CI also reported a separate `pnpm audit --audit-level high` failure in `build-test`; that is outside this browser-failure diagnosis and is being handled by the lead.
- CI log download required the existing GitHub credential helper; no credential value was printed or written.

## Remaining

- Independent review, then commit/push with the lead's other CI fixes.
- Full remote CI on the new commit; no claim that the previous red run changed status.
- No full local browser rerun: focused tests cover the modified behavior; the new CI run will provide broad verification.
