# W5 docs hand-off (formats)

Notes for the docs pass after each group. The lead keeps it; claims are checked against the code at the time of the pass.

## P27a schema and contracts (group P)
- **`docs/draws-and-groups.md`:** the new columns and their meaning:
  - `SubEvent.hasThirdPlaceMatch` (off by default; can be changed until a main draw exists — enforced in P27c);
  - `Draw.bestPlacedCount` (NULL or 0 = none; max groups − 1 — enforced in P27c);
  - `Match.loserNextMatchId/Side` (the semifinal-loser path to the 3P match, mirroring `nextMatchId/Side`);
  - enum value `BEST_PLACED`;
  - CHECKs: `advancePerGroup` 1..4, `bestPlacedCount` >= 0, `loserNextMatchSide` 1|2;
  - round code `3P` ("Tranh hạng Ba").
- **`docs/architecture-data-and-media.md`:** migration `20261202150000_add_knockout_formats`.
  - Additive.
  - The FK on `Match` and the CHECKs take short locks; deploy outside match hours.
  - Rollback SQL (rehearsed on `_test`): drop the columns and CHECKs, then the enum type swap, only after `BEST_PLACED` count = 0.
  - Roll back the code only before any sub-event uses the new formats, because old code reads `3P` as the last round.
- **`docs/auth-and-rbac.md:246`:** `draw.defaultAdvancePerGroup` range is now 1–4, description "Từ 1 (nhất bảng) đến 4 (nhất đến hạng 4).".
- **Public contracts:** the public bracket gains `sections[].thirdPlace`, and public groups gain `bestPlaced`. Both are null or empty for old draws. The serializer whitelists `LOSER_OF` / `BEST_PLACED` refs.

- **Deploy notes from the P27a review:**
  - Pre-flight `SELECT count(*) FROM "Draw" WHERE "advancePerGroup" NOT BETWEEN 1 AND 4` must be 0. No API path writes anything else, but a manual edit would fail the migration and block later deploys.
  - Run the migration with `SET lock_timeout`, because `ADD COLUMN` on `Match` queues behind long reads.
- **`docs/code-standards.md` §Database:** add the hand-written CHECKs `Draw_bestPlacedCount_check` (NULL or > 0), `Draw_advancePerGroup_check` and `Match_loserNextMatchSide_check`.
- **Draw generation fix (in P27a):** a knockout with 129+ entries used to fail with a 500, because match rows went in as 200-row chunks with non-deferrable self-links. Record the fix in the changelog.

## Lead notes for later phases (from the P27a review)
- **W5 gate:** the setting `draw.defaultAdvancePerGroup` allows 4 from 27a, but the engine and DTO accept 3–4 only from 27b/27c. Check that no build between them is deployed (W5 ships as one).
- **27c, 28b:** "no best-placed" is NULL only (CHECK > 0); write NULL for 0.
- **28a:** `groupLayoutIssues` applies the halves rule to best-placed slots; with M = 1 it is not always satisfiable. Require halves = 0 only for exchanges.
- **28b:** `reopen-impact-loader.ts:69` replaces a stored BEST_PLACED ref with `GROUP_PLACE {group, rank}` on a group-root reopen (the type-mismatch fallback). Change that line.
- **27e:**
  - `components/matches/match-path.tsx:19` labels every source that is not GROUP_PLACE "Vòng loại". Map BEST_PLACED to the group stage, decide what LOSER_OF shows, and re-check the expected "Thua trận #n" line on the 3P page (P29c keeps 3P out of `rounds`; filled sides lose their source).
  - Read `thirdPlace` / `bestPlaced` as `?? null`, because the public Redis cache can serve pre-deploy payloads for one TTL.

- **27c (from the P27b review M1):**
  - Map the engine's CANNOT_PLACE (English; names the failing groups) to a Vietnamese refusal with a "bốc thăm lại" hint.
  - If P27b reports placement too slow for high best-placed counts, cap the count in the DTO and preview.
- **28b (from the P27b review):** a best slot can face a BYE in proven forced shapes, so the spare-slot path must never produce BYE vs BYE.
- **27c (from the P29a review M3):**
  - Check the 3P shape before calling `addThirdPlaceMatch`: size ≥ 4, no BYE semifinal.
  - Refuse with `THIRD_PLACE_TOO_SMALL` in Vietnamese, rather than mapping the engine's shared `CANNOT_PLACE`.
  - `addThirdPlaceMatch` is generic and keeps `relaxed` for the audit.
- **29b (from the P29a review):**
  - `sourceAfterClear` (`reopen-apply.ts:63-70`) must restore `LOSER_OF {matchNo}` for `viaLoser` cells, not `WINNER_OF`.
  - `ReopenCellView.via` shows loser cells as `'ADVANCE'`; add a value or wording for them.
- **29b (from the P29c review):**
  - Keep the `LOSER_OF` source when `advanceLoser` fills the 3P side, if possible.
  - The e2e checks the auto-schedule preview after an SF reopen.
  - Cover the auto-schedule data mapping with a real 3P draw.
- **Docs (P29c):**
  - `docs/scheduling.md:214` fingerprint is now v3; previews made before deploy get 409 `AUTO_SCHEDULE_STALE` once, and BTC re-runs the preview.
  - The 3P is ordered before the final; once the SFs are official, the final starts no earlier than the 3P's end (soft rule; an unresolvable 3P never blocks the final).
- **27d (from the P27c review):**
  - The GROUP wizard should hint when the 3P switch is on but the expected MAIN (G × N + M) is too small for a 3P match.
  - Read `bestPlacedCount` as `?? 0`; the summary carries null for none.
  - The wizard must send `bestPlacedCount` on regenerate.
- **27d (from the P28b and P29b reviews):**
  - Add an admin `WARNING_LABELS` entry for `FIRST_ROUND_REMATCH` in `apps/admin/src/api/write-warnings.ts`.
  - Add the `ReopenCellView.via` `'LOSER'` value, with wording, to the admin match types and the reopen preview.
- **Known limits from the P28b fix round (W8):**
  - An amend in a withdrawn group winner's own group can rewrite that row's calculator `qualified` flag.
  - A refill after a reopen, followed by a new withdrawal, can hit STRUCTURE_LOCKED.
  - The tie-refusal text has no e2e test.
- **W8 (from the P28b review M6):** placement locks MAIN then the groups, while reopen locks GROUP, then the groups, then MAIN. They can deadlock; this predates W5. Align the order.
- **W8 (from the P27c review M2):** give `DrawParamsError` structured details (`groups`) instead of parsing its English message.
- **28b (from P28a):**
  - Pass `allowExchange` only on a first placement, while no group slot is filled.
  - Surface any leftover `firstRoundClashes` (M = 1 can be unfixable).
  - `byLot` marks rows ordered by lot only once the ranking is final (lead decision after the P28a review). The UI shows "bốc thăm" on those rows.
  - `exchanges[].from` can be a group slot (the same-place swap), not only the best slot. The audit and copy must not assume it is the best slot.
  - FIRST_ROUND_REMATCH warning for the unfixable M=1 shapes: N=1 G=2/4/8/16, N=2 G=2/3/4/8/16, N=3 G=2/3, and seed-dependent N=3 G=6/11. They are pinned in `best-placed-real-layouts.test.ts` (0c56896).
  - `Draw.bestPlacedCount` lives only on the GROUP draw, and a group-fed MAIN reads it from there. The MAIN's column is null, but `params` echoes the count (from P27c).
  - The "M=1 → exchange" test must use a fixable shape, e.g. N=2 G=5/6/7/9/10.
  - Reset best seats before a refill.

## Lead notes
- **P27e must also fix `pnpm --filter @kamito/client test:print`.**
  - It fails on main since W3: `auto-refresh.tsx:55` calls `useRouter`, which needs a mounted app router, but the test renders through plain `react-dom/server`.
  - It also needs extra env vars, such as `MATCHDAY_REVALIDATE_SECONDS`.
  - It is not in CI or turbo.
