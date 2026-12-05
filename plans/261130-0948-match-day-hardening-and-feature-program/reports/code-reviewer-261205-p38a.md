# Code review: phase 38a (public team privacy, team links, team registration error)

Branch `w8/p38a` (worktree `F:/wtt-wt/p38a`), commits `ce62637..0277410` (24f6388 docs, 0277410 feat). Judged against the phase-38a spec and phase-38 reqs 1, 2, 3 (error code), 4 and 7.

## Score: 8.5/10. No Critical or High findings. One Medium race, a few Low items.

## Checks run
- API unit `public-tie-detail.test.ts`: 4/4.
- Client unit `team-lineups-and-schedule-links`, `account-error-copy`, `tie-rubbers-table`: 14/14.
- API e2e (p33a test.env, `_test` guard): the new spec plus `public-team-events`, `public-team-tie-guards`, `team-sub-event-guards`, `cache-tags-coverage`, `public-card-query-cost`: 6 files, 32/32.
- `tsc --noEmit` for api and client (includes tests): clean. ESLint on the changed api/client files: clean.
- Not re-run: Playwright `team-events` (the report says 18/18 on a prod build) and `test:print`.

## Q1: does a finished tie still show its rubbers and line-ups? Yes, no regression
`PUBLIC_TIE_RUBBERS_SELECT` has exactly one reader: `publicMatchTotals`, used by the card select and the bracket rounds. It only uses `teamRubbers` when `m.status === 'LIVE'`. The public tie page reads rubbers through its own unfiltered `RUBBERS_SELECT` in `loadPublicTie`. `started` is still rubber-based (`some(r => r.status !== 'SCHEDULED')`), as on main. The public team page never had line-ups: it shows the roster and match cards.

| Tie state (MatchStatus × result) | Card / bracket / team-page totals | Tie page rubbers | Line-ups + rubber names | vs main |
|---|---|---|---|---|
| SCHEDULED, no rubber started | stored (null) | template rows, no scores | `null`, no player row loaded | same output; now 1 query, no player read |
| LIVE (a rubber LIVE or OFFICIAL) | tieScore of OFFICIAL rubbers (still read) | all rubbers | shown (2nd query) | same |
| OFFICIAL NORMAL (decided by rubbers) | stored games1/2 (rubbers no longer read) | all rubbers | shown | same |
| OFFICIAL RETIRED/DQ with ≥1 rubber played | stored | all | shown | same |
| OFFICIAL WALKOVER/DQ, no rubber played | stored (null) | template rows | `null` (intended, doc comment) | same |
| Reopened (OFFICIAL → LIVE, rubbers kept) | tieScore of OFFICIAL rubbers | all | shown | same |
| BYE | filtered by publicScope (NOT_BYE) | n/a | n/a | same |

A tie only becomes LIVE when a rubber starts (`tie-rubber.service.ts:72,108`), so "LIVE or otherwise started" is the same as the rubber-based `started`.

## Findings

### Medium
**M1. When a tie is decided, every card can briefly show it as LIVE 0–0** (`public-live-games.ts:39`, consumed at `public-match.serializer.ts:45` and `public-bracket.serializer.ts:97`).
- Prisma 7.10 here has no `relationJoins`. So `teamRubbers` is a separate IN-batched SELECT after the parent Match SELECT, at READ COMMITTED, outside any transaction. The new `match: { status: 'LIVE' }` filter becomes a join inside that child statement.
- The deciding rubber confirm sets the tie to OFFICIAL in the same transaction (`tie-rubber.service.ts:100-118`). A read that straddles that commit sees the parent as LIVE (old snapshot) and the child as empty, because the match is OFFICIAL in the new snapshot. `tieScore([])` then gives 0–0, shown as LIVE.
- On main, the same read gave the post-commit rubber score (for example 3–1, LIVE). That was stale but correct.
- Where it shows: bracket, schedule, results strip, team page, player page cards, and the match-detail header. On the detail page the header can say 0–0 while the rubbers table below shows the decided tie.
- The window is milliseconds, but it is the most-watched moment of a tie. If the read races the tag revalidation, the wrong value can stay in the Next data cache until the matchday TTL.
- Fix (smallest): `tie-rubber.service.ts:108` already writes `games1/games2` on every non-deciding confirm. So in `publicMatchTotals`, for a LIVE tie whose `teamRubbers` came back empty, return the stored totals (`m.games1 ?? 0`, `m.games2 ?? 0`) instead of `tieScore([])`. Alternatively, use the spec's own fallback from the Risks table: drop the relation filter and keep the LIVE gate in `publicMatchTotals` only.
- Add a unit test: LIVE + `teamRubbers: []` + stored 2/1 → 2/1.

### Low
**L1. The "narrowed select" pin cannot fail on main** (`public-team-tie-select-and-withdrawn.e2e-spec.ts:45-60`). The LIVE 1-1 and OFFICIAL stored-totals assertions hold with the old select too. Nothing proves that OFFICIAL or SCHEDULED ties skip the rubber read. Suggest a unit assertion on the `PUBLIC_TIE_RUBBERS_SELECT.where` shape, or a query-log count. The spec only asked for a pin, so this is optional.

**L2. Vanished-row edge** (`public-tie-detail.ts:49-85`). If the match is deleted or voided between the two reads, `detail` is null while `started` is true. The tie page then gets `lineups: { side1: [], side2: [] }` and nameless rubbers instead of a null tie. This is harmless: no data leaks and the page renders. Noted only.

**L3. Schedule links to withdrawn teams lead to a 404** (`session-table-schedule.tsx:63`). This is consistent with the bracket and the recorded decision (keep current behaviour), and is pinned by the API and e2e tests. It is for the owner to decide, not a defect.

**L4. Shorter accessible name on the line-up list** (`tie-lineups.tsx:21`). The `<dl>` is now named by the team name only (it was "Thứ tự thi đấu · team"). The preceding h2 gives the context, and the spec asked for this. Ids `lineup-{matchNo}-side{1,2}` are unique, since there is one `TieLineups` per page. Fine.

**L5. No test for an empty (TBD) side in the schedule table.** The code path is unchanged (`side ? … : sideSourceLabel(...)`, no link), so the risk is negligible.

### Verified OK
- **Privacy (Q2).** An unstarted tie issues one `findUnique` with `{ teamRubbers }` only, and no Player/TeamMember rows are read. The only other public path to `teamLineups` is none: grep finds a single public reader. Team sides in `PUBLIC_SIDE_SELECT` carry the team name only, and `toSide` returns `players: []`. The cache path is unchanged: the payload shape is the same and line-ups were already gated. Client guards are kept: `tie-rubbers-table.tsx:46` `reveal = tie.lineups !== null`, and the page renders `TieLineups` only when `m.tie.lineups` is set.
- **Registration error (Q3).** `HttpException({code, message}, 422)` gives the same status and body as the old `UnprocessableEntityException({code, message})`, and the e2e test asserts code and message. The new member is in the union (`public-account-contract.ts:50`), in `ERRORS` (`visitor-errors.ts:27`), and in vi/en copy matching the spec text exactly. `TEAM_ERROR_CODES` keeps its single entry and no second constant was added. `team-sub-event-guards:104` still passes.
- **Schedule team links (Q4).** The link uses `schedule.event.slug`, giving `/{locale}/events/{slug}/teams/{teamSlug}`, the same route the other cells use. `SidePlayers` ignores `eventSlug` for singles and doubles, and the unit test compares that markup byte for byte. Null sides keep the plain source label. The `inlineLink` style inherits colour and has no underline, so print output is unaffected.
- **Withdrawn-team 404 (Q5).** No query change. Pinned at the API level (`data: null`) and in client e2e (404 plus a 200 control).
- **Query cost and cache (Q6).** `public-card-query-cost` passes. The tie page adds one indexed `findUnique` for started ties only. Cache tags are unchanged (same tables read), and `cache-tags-coverage` passes.
- **Tests and rules (Q7).**
  - The new API unit test fails on main by construction: main's single select contains `teamLineups`, so the recorder returns `detail` without `teamRubbers`, and the code throws a TypeError.
  - The client unit test fails on main: `player-names` is missing, the `<dl>` still has `aria-label`, and the schedule has no team href.
  - The only code removed is what the spec ordered: the `TIE_SELECT` split and the raw exception. `RubberPlayers` is still exported.
  - No switch is needed (the spec says none).
  - All touched files are ≤155 lines. No secrets: the only match is a reference to `process.env.SSR_INTERNAL_SECRET`.

## Unresolved questions
1. M1: use the stored-totals fallback or drop the relation filter? Either keeps the privacy and cost goals; the fallback keeps the narrowing.
2. Should the schedule link (and the bracket) skip WITHDRAWN team sides, instead of linking to a 404? This is the existing owner decision, carried over.
