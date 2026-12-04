# Code review: P37a team scoring, 0/0 tiebreak, tie lifecycle pins (w8/p37a @ 00f27b5)

Scope: `git show 00f27b5` (8 files, +282/-4). Base main e603973. Worktree F:/wtt-wt/p37a.
Verified: engine 379/379 (worktree). API specs `team-tie-scoring-policy`, `best-placed-qualifiers-edge`, `best-placed-ranking` 9/9 on kamito_tt_w1p37a_test. **These API specs ran on the old resolver** (see I1).
Scratch evidence: C:/Users/Midomax/AppData/Local/Temp/claude/s/128220788235/scratchpad/p37a/zero.test.ts (new code) and old.test.ts (e603973 resolver), same fixture.

## Answers to the key questions

**(a) Where 0/0 happens in individual groups.**
- `COUNT_PLAYED_ONLY` walkovers: `countGames([])` gives 0-0, and nothing is awarded (`team-tie-contribution.ts` `awardRemainingGames` returns early). An entry whose only matches inside the tie set were walkovers, won or lost, has H2H game and point ratio 0/0. A `RETIRED`/`DISQUALIFIED` result before any game finished gives games 0/0 but points that are not 0/0.
- Rules with an overall `GAME_RATIO`/`POINT_RATIO` criterion: an entry with no counted games (walkovers only under COUNT_PLAYED_ONLY, or not played yet in an incomplete group) has an overall 0/0.
- `AWARD_REMAINING_TO_WINNER` (the seeded default and team rules): a complete group cannot produce 0/0. Every official match gives the winner at least the majority of games. The scratch fixture gives the same order before and after.
- A withdrawal under VOID_ALL_RESULTS gives voided matches, so the withdrawn entry has 0/0. Its H2H with another 0-point entry is 0/0 against 0/0, which is level under both semantics. It never qualifies anyway.
- Rubber criteria on individual groups: every entry is 0/0, now every entry is 0/1. Still no split, unchanged.

**Proven reorder (individual, COUNT_PLAYED_ONLY, custom walkover-loss = 1, H2H criteria, advance 2).** A beat B by walkover, C beat A by walkover, B beat C 3-0. All three have 3 points.
- Before: `A#1 q, B#2 q, C#3`. A at 0/0 counted as a sweep.
- After: `B#1 q, C#2 q, A#3`. A at 0/0 is level with C at 0/3, then H2H points put C above A.
- **Qualification flips** (A out, C in).
- A "neutral" reading (0/0 counted as 1/1) would give a third answer: B, A, C.

**(b) Is "0/0 ranks with 0/n" the ITTF / project reading?**
- ITTF 3.7.5.2–3.7.5.4 ranks by match points, then the ratios of rubbers (team), games and points among the tied entries. It recurses on the remaining tied subset, which `resolveTie` does. It does not define a 0/0 ratio. The usual ITTF practice is to count a walkover as a completed win, which is the AWARD mode, so 0/0 only exists in the non-ITTF `COUNT_PLAYED_ONLY` option.
- Any 0/0 rule is therefore a project policy, not a rules reading.
- The old behaviour (0/0 equal to a sweep) is not defensible. A walkover loser could rank level with an unbeaten player. P32a review already flagged this, and `best-placed-ranking.ts:73` already states the intent "0/0 ratios must never win".
- "0/0 = 0" is a reasonable, transitive and simple choice. "Skip / neutral" is equally arguable, and "skip" is non-transitive, so it would need a different algorithm.
- `docs/draws-and-groups.md` defined no 0/0 policy before this commit. The new line documents it.
- Conclusion: defensible, but it is a domain decision that now changes individual-event qualification, not only team events. The planner gate ("validate by criterion and walkover policy") is only half met: see I2.

**(c) Silent reorder of existing finished groups. Not silent where it matters most, but not clean either.**
- Standings are stored (`GroupStanding`). Public and admin views read the stored rows (`group-view.service.ts:11`). There is no migration or backfill, so stored rows keep the old order until the next write to that group.
- Every group write recomputes: confirm, amend, reopen, manual ranks, recompute, withdrawal.
- Placed groups are frozen:
  - Manual ranks, recompute and withdrawal throw `GROUPS_ALREADY_PLACED`.
  - Amend compares fresh and stored ranks and throws `AMEND_CHANGES_PLACED_RANKS` (`match-amend.service.ts:74`).
  - Force-reopen is an explicit, audited reset.
- Unplaced but complete groups are not frozen. See I3 for the three ways they can go wrong.

**(d) Both scoring modes per criterion?** Only partly.
- The engine tests build raw totals, so they do not depend on the scoring mode. They cover all three ratio criteria and their H2H variants for 0/0, n/0, finite and 0/n.
- No test runs `calculateGroupStandings` with real walkover matches under COUNT_PLAYED_ONLY (where the reorder happens) or under AWARD (to show no change). Individual or team, neither exists.
- The API spec covers AWARD for teams only. The phase validation asked for "team standings fixtures for zero-rubber walkover, played-only, and remaining-to-winner policies". See I2.

**(e) Is best-placed unaffected?**
- The comparator is unaffected (golden pins pass).
- Its inputs are not. The candidate is "the (advance+1)-th row", so a group reorder changes who the candidate is, as in the example above: A becomes 3rd.
- Worse, the new policy pushes 0/0 entries down into the candidate place, where best-placed still ranks 0/0 (played > 0) above every finite game ratio (`best-placed-ranking.ts:69`, pinned by `best-placed-zero-denominator.test.ts:18`).
- So an entry the group ranks last on "nothing contested" can win a best-placed slot because of that same 0/0. See I4.

## Critical

None. No data is lost or written automatically, and placed groups stay protected.

## Important

**I1. The API specs ran against a stale engine `dist`, so there is no API-level evidence for the new semantics.**
- `@kamito/competition-engine` resolves to the gitignored `dist` (`package.json` `main: ./dist/index.js`). The API vitest config has no source alias.
- In the worktree, `dist/tiebreak-resolvers.js` was built at 09:25 and has no `contestedRatio`. The source change was at 09:29.
- So the reported "API specs 56/56" and my 9/9 ran on the old comparator. The new spec happens not to reach a 0/0 path, so it still pins correctly, but nothing at API level exercises the change.
- Fix: `pnpm --filter @kamito/competition-engine build`, then rerun the group, best-placed and team specs. Add a COUNT_PLAYED_ONLY walkover case to an API spec (I2).

**I2. The behaviour change for individual events has no scoring-pipeline fixture and no recorded domain decision.**
- The commit changes qualification for individual COUNT_PLAYED_ONLY groups (proven above), but the notes frame it as a team or "nothing contested" fix.
- Fix:
  - Add the A/B/C fixture above to `group-standings-calculator.test.ts` as a golden test, for both modes. Under AWARD it must stay unchanged; under COUNT_PLAYED_ONLY it should give the new order and the qualification flip.
  - Add a team COUNT_PLAYED_ONLY tie-walkover fixture, with rubbers 0/0, to `group-standings-team.test.ts`.
  - Record the decision in the plan or docs as a domain decision covering individual and team events: "0/0 = 0, n/0 > finite, two n/0 level". Say who decided it (the lead under auto-cook, or the owner).

**I3. Deploy-time divergence between stored and fresh standings for complete, unplaced groups.**
- `place-group-qualifiers` uses fresh `compute` (`group-qualifier.service.ts:45`). The public table and stored `qualified` flags show the old order until something recomputes the group. The bracket can then seat a different 2nd place than the published table shows, without any audit entry explaining the reorder.
- Any later write to such a group reorders it as a side effect of an unrelated action.
- Stored manual ranks on a block that now splits (for example 0/0 against n/0 under a custom overall `GAME_RATIO` rule) are dropped by `manualOrder` (`group-standings-calculator.ts:117`, only blocks longer than 1). The automatic order can reverse an audited manual decision. This is rare with H2H criteria, because the recursion re-splits on H2H points.
- For placed groups, `AMEND_CHANGES_PLACED_RANKS` blames "the new score", but the actual cause is the policy. Any amend is then blocked, even a harmless one, and the only remedy is force-reopen.
- Fix (no code change required):
  - Before deploy, run a dry-run script that calls `GroupStandingsService.compute` for every group and diffs its ranks and `qualified` flags against the stored rows.
  - Report the groups that would change, split into placed and unplaced. A diff is only expected where the rule is COUNT_PLAYED_ONLY or lists an overall ratio criterion.
  - If the list is empty (likely before launch), nothing more is needed. Otherwise the organiser decides for each group whether to run the audited `POST /admin/groups/:id/recompute`.
  - Note this in the W8 release runbook.

**I4. Best-placed still treats 0/0 (played > 0) as the best value, and the golden test pins it.**
- Now that group tiebreaks rank 0/0 last, the two consumers disagree in the most harmful direction (I3 and (e)). The test name at `best-placed-zero-denominator.test.ts:18` freezes that, and the docs line only says best-placed "keeps compareRatio semantics".
- Fix: either apply the same policy in best-placed `GAME_RATIO`/`POINT_RATIO` (`best-placed-ranking.ts:69-70`, reuse a shared `contestedRatio` exported from the engine) and flip that golden expectation, or record it as an explicit open decision in `docs/draws-and-groups.md`, stating that "0/0 beats finite" in best-placed.
- I recommend aligning them, as the same decision as I2. The planner's "protect best-placed" was meant to prevent accidental change, not to keep a known inconsistency.

## Minor

- M1. `team-tie-scoring-policy.e2e-spec.ts:63`: the "known gap" test calls `resolveFormat(prisma, {format})` directly. It proves that resolveFormat ignores the discipline, not that a team sub-event created through `POST /sub-events` gets the default rule. That is acceptable as a pin (`sub-events.service.ts:44` confirms there is no team-rule selection). Consider creating the team sub-event through the API instead.
  - The default rule also differs in `pointsUnfinishedLoss` (1 against 0 for the team rule), which the gap note does not mention.
- M2. Tests 3, 4 and 5 of the same spec depend on each other (reopen → flip → withdrawal). Running one with `-t` will fail. Add a comment or `describe.sequential`.
- M3. The `contestedRatio` doc comment says "worth 0 here, never a sweep". Add a short note that this makes 0/0 level with 0/n, so the ordering contract is visible where it is implemented and does not live only in the test name.
- M4. The implementer report says "No shared contract change, so no admin/client typecheck". That is fine. The reported counts should note that the API ran against a stale engine `dist` (I1).

## Positive

- The change is narrow and made at the criterion level, with `compareRatio` untouched. The ordering is a valid total preorder and the sort is consistent.
- The engine tests cover every ratio criterion, its H2H variant, two n/0 entries staying level, and the criteria that are unaffected.
- The v1 lifecycle pins assert real stored behaviour: null `games1/games2` after reopen, OFFICIAL rubbers kept, the tie leaving the table, 3-2 becoming 4-1 with rubbers still counted, and withdrawal walkovers stored as null while the derived totals are 7/1, 4/4 and 0/6.
- No schema, contract or migration change. Docs are updated.

## Recommendation on the 0/0 change

**Land it as is, for all events, not only team events, on these conditions:**
- (1) I2: a golden calculator fixture for both modes, and the decision recorded.
- (2) I1: rebuild the engine and rerun the API specs.
- (3) I3: a dry-run diff before deploy, plus a runbook note.
- (4) I4: align best-placed or record it explicitly as an open decision. I prefer aligning in the same change.

Why not limit it to team events:
- Team rules use AWARD mode, where 0/0 cannot occur in a complete group, so the limit would make the fix a near no-op.
- Individual COUNT_PLAYED_ONLY groups would keep the indefensible "0/0 = sweep".
- One criterion would have two meanings.

Why not revert:
- The old behaviour is the bug. A revert only makes sense if the owner prefers a different 0/0 policy ("neutral"), and that is a forward change too.
- If the owner explicitly wants a say before individual qualification changes, keep the commit on the branch and get a yes or no on "0/0 = 0, level with 0/n" using the A/B/C example above. Without that answer, the auto-cook mandate allows the lead to take the recommended option.

## Unresolved questions

1. Should the owner confirm "0/0 = 0" (against neutral 1/1) for individual COUNT_PLAYED_ONLY events, or does the lead's auto-cook decision suffice?
2. Should best-placed adopt the same 0/0 policy now (preferred) or later?
3. Is there any production or staging data on COUNT_PLAYED_ONLY rules or custom overall-ratio rules? The dry-run in I3 answers this.
4. Should a team group sub-event automatically select the team rule? This is a product decision, and it is still open.

**Status:** DONE_WITH_CONCERNS
**Summary:** The 0/0 change is correct in direction and well-scoped in code, but it changes individual qualification under COUNT_PLAYED_ONLY (proven), the API evidence ran on a stale engine dist, and best-placed now disagrees with the group policy.
**Verdict:** Approve with conditions. Land it for all events once I1–I3 are done and I4 is aligned or explicitly recorded. Do not limit it to team events, and do not revert unless the owner picks a different 0/0 policy.

## Lead follow-up (fix round, w8/p37a)
- Decision: 0/0 = 0 for individual and team events and for best-placed game/point ratios (lead-chosen 2026-12-04 under the owner's --auto instruction, owner may veto). Shared `compareContestedRatio` in ratio-compare.ts; `compareRatio` unchanged.
- I1: engine rebuilt before every API run. 15 API spec files, 63/63 on kamito_tt_w1p37a_test (the earlier 56/56 and 9/9 ran on the stale dist).
- I2: golden fixtures in new group-standings-zero-denominator.test.ts (calculator test file is already over 200 lines) and group-standings-team.test.ts, both modes. COUNT_PLAYED_ONLY red on the old resolver; AWARD green on both.
- I3: scripts/check-group-standings-drift.mjs (read-only, target-guarded, placed/unplaced split) + node test; runbook in docs/deployment-guide.md. Run on the test DB: 0 groups, exit 0.
- I4: best-placed GAME_RATIO/POINT_RATIO aligned; golden flipped ('finite' before 'nothing').
- M1: known-gap test goes through POST /sub-events and records unfinished loss 1 vs 0. M2: lifecycle tests use a fresh group each. M3: comment moved to compareContestedRatio. M4: counts corrected.
- Engine 385/385 (37 files). API typecheck and lint clean.
