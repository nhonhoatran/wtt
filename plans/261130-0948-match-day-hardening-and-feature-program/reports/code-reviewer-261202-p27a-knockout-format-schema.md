# P27a code review: knockout format schema and contracts

Saved by the lead from the reviewer's hand-back. Worktree F:\wtt-wt\p27a, base 9550079.

**Verdict: approve.**
- The diff matches the spec and stays off the must-not-touch list.
- All files are under 200 lines.
- No behaviour change for existing draws: the public JSON only gains `thirdPlace: null` and `bestPlaced: null`.

## Important
**I1 (existing, outside the diff, on the path 27a extends): a knockout with 129+ entries fails at generation.**
- **Where:** `draw-persistence.service.ts:17-21, :98` inserts matches in chunks of 200 rows, in plan order.
- **Why:** `Match_nextMatchId_fkey` and the new loser FK are not deferrable, so a link into a later chunk fails with 23503.
- **Proved:**
  - A rolled-back DB probe of the 23503.
  - An engine probe: size 256 has 56 links crossing into chunk 2; 128 entries have none.
- **Lead:** fix in 27a (insert targets first), with an F test.

## Minor (lead decisions)
- **M1:** the `groupLayoutIssues` exemption should key on one group, not size < 4. Fix in 27a.
- **M2:** test fixtures lack the new `ImpactMatch` fields; the `round-codes.test.ts` narrowing. Fix in 27a.
- **M3:** setting max 4 lands before the engine and DTO accept 3–4. Kept, because W5 ships as one; checked at the gate.
- **M4:** NULL vs 0 meaning "none". NULL only, with CHECK > 0. Schema comment fix. In 27a.
- **M5:** whitespace-only schema changes; the `sourceRef` comment. Fix in 27a.
- **M6:** stale comments (27a); `code-standards.md` CHECK list (docs pass).
- **M7:** `match-path.tsx:19` labels BEST_PLACED / LOSER_OF "Vòng loại". → 27e.
- **M8:** deploy pre-flight query; `lock_timeout`. → docs hand-off.

## Answers
- **No extra DB CHECK** on `bestPlacedCount < groupCount`; 27c enforces it in the API.
- **FK behaviour** matches `nextMatchId`.
- **Rollback SQL** re-verified inside a rolled-back transaction.
- **`toPublicSource`** is an integer whitelist, so no entry ids pass through.

## For later phases (in docs-handoff-261202-w5.md)
- **28b:** `reopen-impact-loader.ts:69` falls back from BEST_PLACED to GROUP_PLACE.
- **27e:** read the new public fields `?? null`, because cached payloads may lack them.
- **28a:** require halves = 0 only for exchanges.

## Checks
- **Engine:** 256 tests.
- **Shared:** 271.
- **Admin:** 214.
- **Ranking engine:** 36.
- **API specs on `kamito_tt_w1p27a_test`:** 8 files, 71/71.
- **Typecheck and lint:** clean everywhere.
- **Migration:** checksum, catalog and empty diff verified.
