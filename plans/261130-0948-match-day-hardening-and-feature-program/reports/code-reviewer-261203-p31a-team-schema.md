# P31a code review: team schema, kinds, formats, contracts

Saved by the lead from the reviewer's hand-back.

**Verdict: approve after two Important fixes.**

## Important
- **I1: rollback step 0 fails with 23503** as soon as a TEAM sub-event has entries (Entry, Match, BracketPosition and GroupMember are RESTRICT). Reproduced in a transaction.
  - Fix, verified: delete Draw → Match → Entry first, then SubEvent → Competitor → Discipline.
  - Also delete the seeded team scoring rule.
- **I2: `tieScore` cannot mark rubbers NOT_PLAYED** for a tie closed by a whole-team walkover with 0 rubbers. 32b's tie view and 34a's public tie detail depend on it.
  - Fix: add an optional `{ tieOfficial }` argument.

## Minor (lead: apply)
- The line-up FK test hits the wrong constraint. Pin the constraint name.
- Label spelling: use "Tỷ lệ trận con thắng/thua …".
- `PublicTieRubber.resultType`; tighter `RubberView.resultType`.
- 31b must guard one entry per team.
- Interim exposure if 31a is deployed alone (discipline DTO accepts TEAM, seed, registration). Lead: W7 ships as one.
- `draws-and-matches.prisma` is at 199 lines.

## Verified
- **Migration:** additive; the CHECK re-add is safe on existing rows; small locks; the text comparison is correct.
- **Enum swaps** cover every column that uses them.
- **FK deletes:** no newly failing deletes.
- **Presets** match the ITTF orders; majority stop.
- **Worker placeholder** cannot write ledger rows.
- **Ranking:** never includes TEAM.
- **Public privacy:** OK.
- **Seed:** idempotent.
- **Scan:** clean, including the `.prisma` and `.sql` files.
- **Checks:**
  - shared 318;
  - engines;
  - typecheck all;
  - worker 128, client 371;
  - e2e 70/70 on `kamito_tt_w1p31a_test`.
