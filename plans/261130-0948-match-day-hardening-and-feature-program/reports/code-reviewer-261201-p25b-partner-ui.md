# P25b code review: doubles partner without a profile (UI)

Saved by the lead from the reviewer's hand-back; the reviewer's harness forbids report files.

**Verdict: approve-with-fixes.**

## Important
- **I1: the approve-modal OK button always builds `partner.create`.**
  - After an overridable 422 on a link, "Duyệt với lý do ghi đè" creates a private duplicate of the person BTC just matched.
  - Probe: link → 422 → reason → OK posts `partner.create`.
  - Fix: re-send the refused decision while asking, and disable the link buttons until the override reason is ready.
- **I2: the new e2e depends on shared per-worker world state.**
  - `online-registration.spec.ts:159` publishes the MS draw and never restores it.
  - `online-registration.spec.ts:137` approves the partner into MD.
  - With CI `--workers=1` and alphabetical file order, the new spec fails on every run.
  - Fix: restore the draw in try/finally, and use a unique partner.

## Minor
- **M1:** unsafe text disables submit without saying why. Trim before the gate.
- **M2:** the shared runner passes only `issue.path[0]`, and the API's `partner.*` 422 errors go through `validationState`. Use one partner-level message.
- **M3:** React 19's form reset unticks controlled checkboxes and radios after a failed submit. NEW_PROFILE has the same problem.
- **M4:** a failed partner-review load does not refresh the stale row.
- **M5:** API field errors `partner.create.*` are not mapped onto the fields.
- **M6:** there is a literal U+202E in `registration-form-state.test.ts:53`. On main, `registration-partner-contract.test.ts` had literal NUL/BEL/NEL; the lead escaped them in a4a1077.
- **M7:** the partner date field reuses `birthDateHint`, whose English text is written for the registrant.
- **M8:** once `RegistrationDecisionBody.partner` is typed, drop `ApproveBody` and `withPartner`.
- **M9:** test gaps:
  - the disclosure clears a picked partner;
  - override after a link;
  - `canCreate=false`;
  - a failed review load;
  - the 409 refresh assertion.

## Verified
- **Checks:**
  - typecheck and lint, client and admin
  - client unit tests: 357/357
  - new client spec: 6/6
  - new admin spec: 5/5
  - `player-claims`: 11/11
- **Behaviour:**
  - disclosure semantics, hidden inputs, `registrationRaw`, submit gate
  - privacy: name only, PENDING only, no echo
  - admin request bodies and the `players.create` rule
  - extractions unchanged
- **Standards:**
  - files under 200 lines
  - vi/en key parity
  - F tests red on HEAD

## Questions and the lead's answers
1. Should the typed partner show in the inbox VĐV column and in the modals? Yes (UI D1).
2. A typed partner who later registers from their own account on a fee sub-event can pay twice. This is a known limit and is documented.
