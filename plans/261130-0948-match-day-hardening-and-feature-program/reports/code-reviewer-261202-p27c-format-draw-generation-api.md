# P27c code review: draw generation and preview API for the new formats

Saved by the lead from the reviewer's hand-back. Worktree F:\wtt-wt\p27c, base 59a4064.

**Verdict: approve with one Important fix.**

## Important
**I1: a default advance of 3 or 4 locks the GROUP wizard and zeroes seed suggestions.**
- Where: `draw-params.service.ts:80-91`.
- Cause: a defaults-only call (`{kind}`, the wizard's first call and the seed suggestion) gets 422 ADVANCE_TOO_LARGE for groups of 3.
- Lead decision: clamp only the default (`body ?? clamp(setting, 1, smallest − 1)`), with an e2e test.

## Minor
- **M1:** map CANNOT_PLACE only for group-fed draws. Hint "Hãy bốc thăm lại." only. (Fix now.)
- **M2:** the engine's English message is parsed for group names. → W8: structured `DrawParamsError` details.
- **M3:** a dedicated message for the 3P switch lock; lowercase "nhì bảng" mid-sentence. (Fix now.)
- **M4:** the GROUP wizard gives no early warning that the MAIN will be refused for a too-small 3P shape. → P27d hint.
- **M5:** the summary's `bestPlacedCount` is null while `params` echoes 0, so the UI reads `?? 0`. The current wizard resets best to 0 on regenerate until P27d. → P27d.
- **M6:** a MAIN after a GROUP withdrawal still uses the stored advance and best. Filling is P28b's job, and W5 ships as one.

## Verified
- **3P on a real KO-8:**
  - order QF×4, SF#13→L15/1, SF#14→L15/2, 3P#15, F#16;
  - regenerate and delete are clean;
  - the public bracket shows `thirdPlace`.
- **Switch lock:** editable with GROUP only; 409 with a MAIN draft or a published MAIN; runs under `lockSubEvent`.
- **Unequal groups:** the refusals are correct.
- **Preview and generate:** the same refusals.
- **Unchanged:** old formats; permissions.
- **Audit:** includes `bestPlacedCount`, `thirdPlaceMatch` and `separationRelaxed`.
- **Checks:**
  - API typecheck and lint clean;
  - unit 10/10;
  - draw-formats e2e 9/9;
  - regression 12 files / 98 tests and 6 more files / 17 tests on `kamito_tt_w1p27c_test`.
