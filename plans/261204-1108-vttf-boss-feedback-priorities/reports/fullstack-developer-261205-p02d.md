# Phase 02d report (worktree F:/wtt-wt/v2-02d, branch v2/02d)

Commits: 686678a db, cef650d engine, f1078c3 api (+shared contract, seed rule, public-groups-entries key list), 6e26761 ui checklist, b85f0c4 admin, f1ed752 client, dcdf90b e2e type fix, 7d18365 client i18n strings.
Migration: 20261205130100_add_group_rule_dq_points_and_lots (3 ADD COLUMN + CHECK; no DROP INDEX; schema diff vs _test DB empty). Rollback rehearsed on _test: BEGIN..ROLLBACK (still applied), COMMIT (migration pending), migrate deploy re-applied.
7d18365 holds groups.lotMark/lotNote vi+en (same keys 02a adds); drop it when merging after 02a, or the client step does not typecheck standalone without it.
Tests: engine 404 pass (40 files); api new e2e 8 pass; regression 6 files 30 pass; admin 276 pass; client 407 pass (71 files); browser 4 pass; typecheck 14/14; lint 9/9.

## Fixes (after review + UI checks)
Commits: see `git log` v2/02d top 5 (engine, api, admin, client, plan checklist).
- M2: group card shows an info Alert "Xếp tay" when ranks are lot-decided; the manual modal lists byLot rows in ranges (open tie = same rank; lot run = consecutive ranks with equal points, per-range validation). Limit: two adjacent lot blocks with equal points look like one range; the API then rejects the order (INVALID_MANUAL_RANKS). e2e: manual ranks over a lot win, byLot clears, 2 group.autoLot audits (second has lots []), 1 group.manualRanks.
- L1 engine: no lot when no counted results (tested). L2: autoDrawLots needs DRAW_OF_LOTS last, 422 on fields.autoDrawLots (tested; seed rule already ends with it). L4 before.lots sorted by rank. L7 explicit audit stub in drift script. L10 adjacent-block engine test.
- Admin: Tag role="note" + aria-label; wording "dang dở".
- Public: badge like .seed, tokens only; space between rank and mark; byLot masked while best-placed provisional (tested, 3 new client tests).
- M1 (lot ranks feed ranking points GROUP-n) kept as is; docs-manager to note, owner to confirm.
- Checklist corrected per both UI reports.
Counts: engine 406 pass (40 files); api phase+regression 7 files 46 pass (e2e lots now 9); admin 276 pass; browser 4 pass; client 410 pass (71 files); drift script test 2 pass; typecheck 14/14; lint 9/9.

### Fixes, round 2
- HIGH: modal submit now sends the stored manualRank of every row it does not show (`manual-tiebreak-payload.ts`, API contract unchanged). Tests: admin unit `manual-tiebreak-payload.test.mjs` (3; the first fails without the helper: B/A would be dropped); API e2e `group-tiebreak-lots-manual-block.e2e-spec.ts` (3: 4 players, 1 qualifier, manual top block + lot bottom block; full payload keeps s2 as qualifier; a bottom-only payload hands the top block back to the lot, documenting the replace-all contract).
- Public: `.lotMark` side margin removed (real space kept). Checklist: "Xếp tay" default style on purpose.
- Counts: admin unit 279 pass; browser 4 pass; client 410 pass (71 files); lots e2e 12 pass (2 files); typecheck 14/14; lint 9/9.
