# P27b code review: group places 1–4 and best-placed slots (engine)

Saved by the lead from the reviewer's hand-back. Worktree F:\wtt-wt\p27b, base 34ca2c4.

**Verdict: request changes.**
- What holds: the hard rules (seeding, halves, first round) on every produced layout, and the golden hashes (genuinely from old code; re-run against main).
- What fails: four problems that only show with more seeds or more groups than the tests use.

## Critical
**C1: winners lose BYEs to runners-up or best slots even when a winner-first layout exists.**
- Cause: the BYE spread ignores winners (`group-to-knockout-placement.ts:121-123`, `quarterByeShares`).
- Examples:
  - 5 groups × 2 + 1 best: winner E1 plays while runner-up B2 gets a BYE, on 29 of 40 seeds;
  - 6 × 1 + 4 best: 33 of 40.
- Scope: with 40 seeds, 16 shapes deny a winner a BYE. Brute force shows 14 of them avoidable; only 2-3-0 and 2-3-1 are forced by Q6.
- A guard was verified in a scratch copy.

## Important
- **I1:** 21 groups × 3 places throws CANNOT_PLACE on about 28% of seeds (|T−B| of partial-tier winners), and previewDraw accepts the shape. Real inputs: 84 entries in groups of 4, or 105 in groups of 5.
- **I2:** the relaxed pass drops quarter separation for every group (6–14 groups, where 1 clash was needed). `relaxed` = `!strictQuarters` rather than actual clashes.
- **I3:** high best-placed counts take seconds inside the 30 s generate transaction. 26-3-24 takes 10.4 s and then throws; 16-4-15 0.5 s; 21-4-20 1.3 s. 70 of 1,224 shapes exceed 200 ms. The node cap bounds node count, not the cost per node.
- **I4:** the pinned allowlists are artefacts of 3 seeds; 40 seeds add more shapes.

## Minor
- **M1:** CANNOT_PLACE lists every group, in English. P27c must map it to Vietnamese with a "generate again" hint.
- **M2:** the golden test hashes positions only. Acceptable.
- **M3:** G=1, N=1 is accepted by preview and refused by placement (pre-existing).

## Verified
- **Determinism:** same seed, same draw.
- **previewDraw bound:** `advance ≥ floor(entries/groups)` is correct.
- **P28a compatibility** (5,928 runs on main 655f7e8):
  - M ≥ 2: 0 clashes.
  - M = 1: 34 clashes left after exchange, which matches P28a I3.
- **Checks:** engine 277 tests, typecheck, build and API typecheck clean; files < 200 lines; ASCII only.

## Re-review after the rework: approve
- **C1:** a winner lacks a BYE only in 2-3-0 and 2-3-1, both proven forced (40 seeds × G 1..8 × N 1..4 × M 0..G−1).
- **I1:** 21-3-x shows 0 failures in 40 seeds. A sweep of G 9..26 (1,224 shapes × 12 seeds) shows 0 throws.
- **I2:** `relaxed` = quarters > 0. Clashes stay at the forced minimum, except 21-3-0 on 2 of 40 seeds, which keeps one extra clash so seed 1 keeps its BYE (accepted).
- **I3:** worst 1.33 s (25-3-24, 12 seeds; it was 10.4 s). 21-4-20 takes 97 ms.
- **I4:** allowlists are replaced by an "always compliant or always forced" assertion.
- **Hard rules and compatibility:**
  - hard rules are 0 everywhere;
  - draws are deterministic;
  - golden hashes pass;
  - P28a on real layouts: M ≥ 2 has 0 clashes, M = 1 keeps 34 (the P28b warning).
- **Checks:** engine 351 tests; typecheck, build and API typecheck clean.

## Lead decisions
- **C1:** winner-first BYEs is a rule, broken only when the hard rules force it:
  - BYEs go to the top seeds first;
  - quarter BYE shares follow the seeds;
  - allowlists are replaced by proven forced shapes.
  - 2 groups × 3 places: keep Q6 (both winners play R1), as a pinned forced shape.
- **I1:** redraw partial-tier winner positions until |T − B| ≤ size − 3G, with a sweep asserting that no accepted shape throws.
- **I2:** quarter clash budget; `relaxed` means real clashes; a positive test.
- **I3:** cheaper nodes and an early room check. Target < 200 ms typical, < 1 s worst for size ≤ 128. Otherwise P27c caps the best-placed count.
- **M1:** name the failing groups; P27c maps the message to Vietnamese.
