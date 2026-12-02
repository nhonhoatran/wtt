# P28a code review: best-placed ranking and slot assignment (engine)

Saved by the lead from the reviewer's hand-back. Worktree F:\wtt-wt\p28a, base 34ca2c4.

**Verdict: changes requested.** No Critical findings. The ranking is correct, and so is the assignment up to size 32.

## Important (all reproduced with probes; scratchpad `p28a/`)
- **I1: the capped DFS misses clash-free fills at size 64.**
  - Measured on P27b layouts: N=2 G=22 M=20 missed 7 of 12.
  - The exchange loop solves every best slot × group slot, so it took 3.8 s on real layouts and 108 s on a synthetic one, all inside the 30 s place transaction.
  - It also exchanges for M ≥ 2 when no exchange was needed.
- **I2: an exchange can take a qualifier's BYE** (14 of 60 exchanges).
- **I3: some M=1 shapes are unfixable with a best↔group swap:** N=1 with G=2/4/8, N=3 G=2/3, N=2 G=2. The best slot faces the only winner without a bye.
- **I4: the half rule for best entries is ignored** in the fill and in the exchange.
- **I5: the lot is not pair-stable.** Changing an untied group's candidate flipped tied entries in 130 of 200 seeds.

## Minor
- **M1:** played 0 can rank first.
- **M2:** `byLot` is set on provisional tables.
- **M3:** silent no-op on duplicate ids.
- **M4:** the clash count includes group-vs-group pairs.
- **M5:** the `Partial` criteria map silently skips new criteria.
- **M6:** test gaps.
- **M7:** the exchange takes the first valid target; stale `entryId`.

## Lead decisions
- **I1 + I4:** exact min-cost assignment (Hungarian). Cost: clash · BIG + wrong half · MID + quarter-sharing. Ties broken by rng order.
- **I2:** the swap partner must be the same kind (BYE with BYE), so bye holders never change.
- **I3:** Q6 "never" stays the goal. The single recorded swap may also exchange two group slots of the same place (same tier, e.g. two winners). If no swap fixes the clash, it is kept and P28b shows a FIRST_ROUND_REMATCH warning and records it in the audit.
- **I5:** a per-entry lot key `createRng(\`${lotSeed}:best-placed:${id}\`)`.
- **M2:** `byLot` only when the ranking is final.
- **M1, M3–M7:** fix as suggested.
- **Real-layout property tests:** added after P27b lands on main (rebase).

## Verified
- Contract, candidate rules, criteria mapping and determinism.
- An M=1 exchange works where a valid swap exists.
- `index.ts` exports.
- File sizes and character set.
- Engine 283 tests; typecheck, build and API typecheck clean.

## Re-review after the rework: approve
- **Probes re-run:**
  - size-64 misses 0;
  - worst runtime 13 ms (it was 108 s);
  - no unneeded exchanges;
  - bye theft 0 of 48;
  - avoidable wrong-half fills 0;
  - lot stable.
- **I3:** a brute force over every single swap confirms the remaining M=1 clashes have no swap that keeps seeding, halves, first round and the bye holders.
  - Shapes: N=1 G=2/4/8, N=2 G=2/3/4/8, N=3 G=2/3 (6 of 6 seeds each), and N=3 G=6 (1 of 6).
  - These get `firstRoundClashes = 1` and the P28b warning.
- **Deviation accepted:** an exchange need not bring the best entry's own half issues to 0; candidates are ranked by them first.
- **Test gaps, closed before commit:**
  - the lot-stability test, which did not catch the old lot;
  - the vacuous "byes never move" assertion.

## For P28b
- **Warnings:** a FIRST_ROUND_REMATCH warning plus an audit entry when `firstRoundClashes` > 0.
- **Exchanges:** `allowExchange` only on the first placement.
- **Lot marks:** "bốc thăm" only when final.
- **Refill:** reset best seats before a refill.
- **Q4 trade-off:** walkovers count as played.
