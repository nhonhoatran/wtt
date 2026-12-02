# P27a implementer report: knockout format schema, contracts, compile-through

Saved by the lead from the implementer's hand-back.

- **Worktree:** F:\wtt-wt\p27a (w5/p27a).
- **Test DB:** `kamito_tt_w1p27a_test`, Redis db 14.

## Migration `20261202150000_add_knockout_formats`
- `ALTER TYPE "PositionSource" ADD VALUE 'BEST_PLACED'` (not used in this migration).
- New columns:
  - `Draw.bestPlacedCount INTEGER`
  - `Match.loserNextMatchId TEXT`, `loserNextMatchSide INTEGER`, with index `Match_loserNextMatchId_idx` and FK (ON DELETE SET NULL, ON UPDATE CASCADE)
  - `SubEvent.hasThirdPlaceMatch BOOLEAN NOT NULL DEFAULT false`
- Hand-added CHECKs: `Draw_bestPlacedCount_check` (>= 0), `Draw_advancePerGroup_check` (1..4), `Match_loserNextMatchSide_check` (1 or 2).
- **Checks on `_test`:** a `migrate diff` after the apply was empty.
- **Rollback rehearsal:** the phase's SQL, including the enum type swap after `BEST_PLACED` count = 0, then a re-deploy back to head. It ran through `createPrismaClient`, because psql is not installed here.

## Code
- **Engine:**
  - `bracket-regions.ts` (116 lines) and its test (92).
  - Round code `3P`, so `describeRoundCode('3P')` = THIRD_PLACE.
  - Types `LOSER_OF` and `BEST_PLACED`; the `ImpactMatch` fields.
- **Shared:**
  - `knockout-round-codes.ts`;
  - `section.thirdPlace` and `PublicGroups.bestPlaced`;
  - the setting `draw.defaultAdvancePerGroup` now has max 4, with description "Từ 1 (nhất bảng) đến 4 (nhất đến hạng 4).".
- **API compile-through:** source JSON, persistence, reopen loader select, public serializer (whitelists `LOSER_OF` / `BEST_PLACED`; drops malformed refs), groups query.
- **Admin labels:** "Tranh hạng Ba", "Thua #12", "Hạng 3 tốt nhất #1", "Nhì bảng tốt nhất #2".
- **Client labels:**

  | Key | vi | en |
  |---|---|---|
  | `rounds.THIRD` | "Tranh hạng Ba" | "Third-place match" |
  | `source.LOSER_OF` | "Thua trận #{matchNo}" | "Loser of match {matchNo}" |
  | `BEST_PLACED_2` | "Nhì bảng tốt nhất #{index}" | "Best runner-up #{index}" |
  | `BEST_PLACED_N` | "Hạng {place} tốt nhất #{index}" | "Best place-{place} #{index}" |
- All 29 files are under 200 lines, with no literal invisible characters.

## Tests: red on HEAD, then green
| Suite | Result after |
|---|---|
| Engine | 256 |
| API serializer unit | pass |
| Admin | 214 |
| Client unit | 368 |
| API specs (draws, match-reopen, public-bracket, public-groups-entries, serializer) | green after the lead's snapshot edit |

Typecheck and lint are clean everywhere.

## Deviations
1. **Snapshot specs:** the pinned field lists in `public-bracket.e2e-spec.ts` (`sections[].thirdPlace`) and `public-groups-entries.e2e-spec.ts` (`bestPlaced`) were outside the file list. The lead applied both; 17/17 pass.
2. **`groupLayoutIssues`:** skips the first-round same-group rule when size < 4, because in a 2-bracket the only match is the final.
3. **`reopen-impact.test.ts`:** its fixtures lack the 2 new `ImpactMatch` fields. Tests are not typechecked, so nothing breaks now; P29a adds them.

## Open
- **Print test:** `pnpm --filter @kamito/client test:print` fails on HEAD: "invariant expected app router to be mounted", from `auto-refresh.tsx:55` `useRouter` rendered by plain `react-dom/server`. CI and turbo do not run it. Assigned to P27e, which owns the bracket print code.
- **Docs:** `docs/auth-and-rbac.md:246` still gives the setting range "1–2". Fix it in the W5 docs pass.
