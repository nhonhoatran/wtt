# Code review: P05 shared round-code labels

Worktree F:\wtt-wt\p05 (branch w1/p05-round-code-labels, base a14d4e4), uncommitted. 22 files changed (+103/-35), plus 3 new tests. Score **8.5/10**. Safe to commit: **yes**. One cosmetic fix is recommended first (M1).

## Verified
- **Parser is an exact inverse of the generators.**
  - `knockoutRoundCode` is only ever called with `2**roundsFromFinal` (derive-matches.ts:67). So F, SF and QF stand for 2, 4 and 8 slots, and any other code is R plus a power of two of at least 16.
  - `qualifyingRoundCode(k)` uses k >= 1, and `groupRoundCode(n)` (round-robin-generator.ts:24) uses n >= 1.
  - The parser rejects leading zeros, numbers that are not powers of two, R below 16, prototype keys (`Object.hasOwn`; the test covers 'constructor') and lowercase codes.
  - The 9-digit cap keeps `n & (n-1)` safe in int32.
  - No other code writes rounds: `round.createMany` only takes the engine plan.
- **Both apps print the same qualifying number.** Both read the DB column `Round.number`:
  - admin: match-result-view.ts:53, match-sheets.service.ts:58, dashboard-pending-matches.service.ts:51
  - client: public-bracket.serializer.ts:103, public-match.serializer.ts:38
  - The number counts from 1 within each section (derive-matches.ts:68) and is stored unchanged (draw-persistence.service.ts:64).
- **API changes only add fields.** The schedule PATCH and score-write responses go through `toMatchDetail`, which calls `toMatchResultItem`, so they carry `roundNumber` too. The existing e2e for the dashboard uses `toMatchObject`, so the extra field does not break it.
- **All call sites are updated** (12 in admin, 9 in client). `group-schedule.tsx` (GR) and `ranking-stage-labels.ts` are rightly left alone.
- **Bundle impact:**
  - Admin already depended on the engine (6 existing imports).
  - Client: I walked the import graph of all 21 `'use client'` modules, and none reaches `render-bracket-labels.ts`. The parser is used on the server only.
  - Docker runs `turbo build --filter=@kamito/client...`, and turbo's `^build` dependency builds the engine first.
- **Lockfile:** +3 lines, only the new client importer link.
- **File size:** every touched source file is under 200 lines (largest: session-grid-cell.tsx, 176).

## Tests run (DB kamito_tt_w1p05_test)
- engine: 243/243 pass
- api unit match-result-view: 2/2 pass
- admin `node --test`: 129/129 pass
- client vitest: 294/294 pass
- api e2e (5 files, 43/43 pass): scheduling-outputs, admin-dashboard, match-results, scheduling, match-reopen-qualifier-and-walkover
- typecheck (admin, client, api) and lint (admin, client, touched api modules): clean

## Critical
None.

## Important
None that block the commit.

## Medium
- **M1** `apps/admin/src/pages/event-hub/use-round-options.ts:36`
  - Problem: when a sub-event has more than one published draw (the usual qualifying + main case), the kind suffix repeats the stage. Options read "Vòng loại · Lượt 1 · Vòng loại" and "Vòng loại · Lượt quyết định · Vòng loại". Before the change they read "QF-2 · Vòng loại".
  - Fix: build `title = roundTitle(...)` once, then `labelled && !title.startsWith(DRAW_KIND_LABELS[round.kind]) ? \`${title} · ${DRAW_KIND_LABELS[round.kind]}\` : title`.
  - Grouping options by number instead of by code is acceptable, and better: the option now matches the text shown in the grid. Before, one "QF-2" option mixed round 2 of an 8-slot section with round 1 of a 4-slot section.

## Minor
- **m1** The implementer report gets the ranking-stage side effect wrong.
  - Admin `stageLabel` handles `/^QF-(\d+)$/` itself before calling `roundTitle` (ranking-stage-labels.ts:13-17), so qualifying ranking labels do not change.
  - The real side effect is narrower. A custom stage code that the rule DTO allows (ranking-rule-dtos.ts:9) but the parser rejects, such as R8, R4, R2 or R24, used to show "Vòng 8" / "Round of 8" and now shows the raw code. This applies in both the admin `stageLabel` and the client `rankingStageLabel`.
  - The built-in codes (stage-code-rows.ts) are not affected, so this is acceptable. Mention it in the changelog.
- **m2** `apps/client/src/i18n/ranking-stage-label.ts:11` (existing behaviour, out of scope): it passes k (rounds from the final) as the number, so the ranking table shows QF-3 as "Lượt 3". The match card shows the same QF-3 round as "Lượt 1". Within the client the two now visibly disagree. Follow-up: use a stage-specific string for QF-k in ranking labels.
- **m3** Test coverage gaps:
  - `match-result-view.test.ts` builds its row with an `as unknown as` cast.
  - No e2e checks the `roundNumber` value in the list, sheet or dashboard payloads.
  - Typecheck still checks the selects (`m.round.number` would not compile without `number: true`). Optional: add a `roundNumber` assertion to an existing qualifying e2e.
- **m4** The types disagree on whether the number can be missing: `PendingMatchRow.round.number` is required (dashboard-types.ts:36), while `MatchListItem.roundNumber` and `Sheet.roundNumber` are optional. This does no harm, because a missing number makes the label fall back to 'Vòng loại'.
- **m5** Still to do: the ui-consistency check (Adj-2) and the screenshots are not done (lead).

## Unresolved questions
- Is "Lượt {n}" acceptable in vi for both the group matchday and the qualifying round (spec Q1)? The copy was approved in Validation Session 1.
