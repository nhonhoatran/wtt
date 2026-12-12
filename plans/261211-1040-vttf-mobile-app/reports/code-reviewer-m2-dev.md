# M2 dev — independent source review

Date: 2026-12-11. Workspace `F:/wtt/.worktrees/mobile-dev`, branch `feat/mobile-dev-continuation`, base `aef8bb69`.

**Verdict: approve for the development scope after one Medium fix. Score: 9.5/10. No remaining Critical or Important findings in the reviewed scope.** This verdict does not close physical-device, HTTPS staging or store-signing acceptance.

## Scope and independence

Applied `ck-code-review` spec compliance, quality and adversarial checks to the full current files, including untracked source (a plain `git diff` would omit most of M2). Reviewed GAME draft/validation/editor/operation/result controls, session controller/provider, staff gate, assigned list, POINT screen integration, token storage and mobile auth/middleware/match scoping/controllers. Read the reused permission/session/idle/pending-password guards, signed-cookie conversion, match locks/write services and result serializers for context.

This agent previously authored queue/gateway fixes, staff API parsing and behavioral tests in the tester role. Those files are **not represented as independently authored-and-reviewed code** in this source verdict; their functional evidence is in `tester-debugger-m2-dev.md`. The independent review target is the implementation produced by the root/UI/API agents. No implementation edits were made by this reviewer in those files. No DB tests were run during concurrent backend work.

## Stage 1 — spec compliance

| Development requirement | Status and evidence |
|---|---|
| Staff sign-in/me/password rotation/sign-out with existing roles/session policy | Present: dedicated mobile controllers and signed bearer adapter; unchanged web Origin checks; existing session/pending-password/permission guards |
| Assigned matches, detail/live/start/points/progress/finish/unfinish/confirm | Present: mobile controllers reuse existing services, scoped detail snapshot and in-transaction write assignment checks |
| Explicit private gateway and bounded requests | Present and tested separately; allowlist, no ambient Cookie/internal secret, no-store and safe errors |
| Native session ownership and gated UI | Present: SecureStore on native, memory-only web token, generation cancellation, password/permission/session gates |
| Vietnamese/English GAME and POINT screens | Present: shared rules, visible result review, separate finish/confirmation, usable phone/tablet targets |
| Durable scoped point operations and explicit conflict handling | Integrated: one queue owner per screen, persisted base on offline re-entry, foreground/session gates, held unfinish path with confirmation still blocked |
| Checks and documentation | Source tests and browser preview pass; final docs/plan sync/build checks are root-owned completion work. Native and store acceptance remain explicitly external |

No unjustified feature expansion or schema migration was found.

## Stage 2/3 — accepted finding and fix

**R1 — Medium / Data / `apps/mobile/src/features/umpire/match-screen.tsx:26` — GAME draft silently lost on live mode change.**

Before the fix, a queue poll observing GAME → POINT changed the conditional branch and unmounted GameEditor even when its rows were dirty. `usePreventRemove` protects navigation removal; it cannot protect a component removed by conditional rendering. Typed unsaved game rows could therefore disappear without a discard decision. The GAME write preflight mode check did not preserve an already unmounted draft.

**Verdict: Accept; fixed.** `holdingGameDraft` now keeps the GAME editor mounted, disables save and shows a bilingual mode-change notice while edits are dirty. The existing reload/discard or leave action remains explicit. Added browser regression changes the simulated mode to POINT after typing `12` and `0`, asserts those exact values remain and saving is disabled, restores GAME, and completes the match. This regression passes in the final 16-check browser receipt.

No other Critical/Important findings remained after source inspection of the latest changes. Concrete checks included stale response after account switch, late secure-storage writes, background cancellation, shared sibling operation locks/double-submit, uncertain write handling, changed score/side/access snapshots, partial/retirement/normal validation, pending queue blocking finish/confirmation, allowUnfinish bypass limited to the intended action, and auth/assignment/hidden-match boundaries.

## Adversarial candidates rejected with evidence

- **Raw database token accepted as a mobile session:** rejected after the implementation fix. Server `mobile-session.ts` requires a signed transport shape then Better Auth verifies it; the mobile controller now rejects malformed returned/stored values before use. Unit cases cover empty/raw/ambient values and tampered signatures in API tests.
- **Bearer enables arbitrary admin forwarding:** rejected. Gateway paths are explicit; mobile middleware applies only to its prefix. Existing admin/auth Origin rules are not broadened. All mobile private routes still pass the existing live session and permission guards.
- **Reading another umpire's match during re-assignment:** read detail uses a RepeatableRead transaction with assignment check; live re-checks in its own snapshot. Writes re-check assignment inside existing locked services. List scope is ANDed with published/not-BYE/not-voided filters.
- **Held unfinish bypass permits result confirmation while pending points exist:** rejected. The optional bypass is selected only for `unfinish`; common permission/focus/readiness/stale checks still run. Finish and confirm remain blocked, and the browser fixture verifies retained-key resume.
- **Duplicate point after lost ACK or account switch:** tested in the earlier functional phase; the browser integration now demonstrates original-key reconciliation and account-isolated durable queues through actual UI. This is functional evidence, not a claim of independent review of this agent's queue implementation.

## Fresh evidence and limits

- `pnpm --filter @kamito/mobile test`: **86/86 pass**, 9 files, at 17:44 Bangkok.
- `pnpm --filter @kamito/mobile typecheck` and `lint`: **pass** on the latest review source.
- Focused GAME/session/staff API cases: **50/50 pass**.
- Private/public mobile gateway tests: **130/130 pass**, functional tester evidence.
- `node apps/mobile/tests/umpire-smoke.mjs`: **16/16 pass**, 0 page/fixture errors, receipt at `test-results/mobile-m2/umpire-smoke.json`, 2026-12-11T10:42:38Z. HTTP backend is explicitly simulated; 83 intercepted requests and 14 simulated writes, no database mutations.

Physical native safe areas/keyboard/font scaling/screen readers, SecureStore behavior on installed apps, deep links, real-network behavior and app signing remain open acceptance work. Real API integration evidence is produced by the API task and a separate real browser/backend run; this reviewer did not rerun DB suites concurrently or infer native readiness from web preview.
