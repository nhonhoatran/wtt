# Phase 09 — Live game totals on public pages (Group C)

**Status: completed (1e49206)** · report: `code-reviewer-261130-p09-live-totals.md` (9/10). No implementer report in `reports/`.

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-09-live-game-totals-on-public-pages.md`
Blocked by: Groups A and B done (P05 changes `render-bracket-labels.ts`, which the scoreboard imports). Parallel with: P07, P08.
<!-- Updated: Validation Session 1 - withdrawal walkovers keep null totals (display handles it); stored-value change left for W8 (lead) -->

## Related Code Files (file ownership, this phase only)
- **Create (API):** `apps/api/src/modules/public-competition/{public-live-games.ts,public-live-games.test.ts}`, `apps/api/test/public-live-game-totals.e2e-spec.ts`
- **Modify (API):** `apps/api/src/modules/public-competition/{public-match.serializer.ts,public-bracket.query.ts,public-bracket.serializer.ts}`
- **Modify (shared, doc comments only):** `packages/shared/src/{public-competition-contract.ts,public-bracket-contract.ts}`
- **Modify (client):** `apps/client/src/lib/match-display.ts`, `apps/client/tests/unit/match-display.test.ts`, `apps/client/src/components/matches/{match-scoreboard.tsx,match-table.tsx,match-sidebar.tsx}`, `apps/client/src/components/layout/results-strip-item.tsx`
- **Delete:** none.
- **Must not touch:**
  - `match-results/**` and the admin match views (stored semantics stay); `packages/competition-engine/**` (`checkGame` is already exported);
  - the other public queries (they inherit the change via `PUBLIC_MATCH_CARD_SELECT`);
  - `apps/client/src/i18n/**` (P05), CSS modules, `match-summary.tsx`, `lib/bracket-derivations.ts`, `docs/**`.

## Context Links
- UX audit F09; checklist Adj-3 (`ui-consistency-checklist.md:86-89`) and Q3 (line 109).
- **Stored semantics:** totals are written on confirm / amend (`match-result.service.ts:52`, `match-amend.service.ts:45`) and nulled on reopen (`match-reopen.service.ts:82`) → LIVE = null. The admin full-flow test reads the admin reopen response (`apps/client/tests/admin-full-flow/results.ts:151-153`), not the public one.
- **Public emitters:**
  - `toPublicMatchCard` (`public-match.serializer.ts:32-54`, totals at `:43-44`): used by the matches list and detail, schedule, groups, results strip and player results;
  - bracket `toMatch` (`public-bracket.serializer.ts:79-95`, totals at `:86-87`; `toPublicBracket` at `:99`); `public-bracket.query.ts:49-77`.
- **Engine:** `match-score-validator.ts:38-53` (`gamesToWin`, `checkGame` → null for a finished legal game); `:112-132` (saved progress: every game but the last is finished); `round-format-view.ts:20-21` (`pickMatchFormat`).
- **OFFICIAL with null totals exists:** group-withdrawal walkovers (`group-withdrawal.service.ts:53-56`).
- **Client totals that show 0 for "unknown":**
  - `match-scoreboard.tsx:24` (side) and `:54` (centre); `results-strip-item.tsx:33`; `match-table.tsx:76`; `match-sidebar.tsx:75` (all verified).
- **Already safe:** `match-card.tsx:56` and `match-score-table.tsx` (`?? ''`), `bracket-match-cell.tsx:56`, `session-table-schedule.tsx:69` (both values checked).
- **OFFICIAL-only, left unchanged:** `match-summary.tsx:14` and `bracket-derivations.ts:94` (the sentence replaces the score for non-normal results, `match-summary-sentence.ts:15`).
- Cache: saveProgress already emits match + draw (+ groups) + schedule tags (`cache-tags.ts:119-124`).

## Overview
Priority P1 (match day). Status: completed. Effort: S (~0.5 d).
- Public payloads give LIVE matches their running total of finished games, derived from saved games with the engine's game check.
- Stored `games1` / `games2` keep meaning "official result".
- The client shows "–" instead of 0 when a total is unknown.

## Key Insights
- **Running total rule:** count only games `checkGame` accepts, and stop once a side reaches `gamesToWin`. The last saved game can still be in play (10-8), so it is not counted.
- **The format is needed** to tell "11-9 finished" from "in play": `pickMatchFormat(round, draw, subEvent)`.
  - The public selects carry no format today → add `{ bestOf, pointsPerGame, winBy }` under round, draw and subEvent: in `PUBLIC_MATCH_CARD_SELECT`, and in the bracket query (round include + draw + subEvent).
  - The serializers stay whitelists. There is no new public field, so `EXPECTED_FIELDS` / `MATCH_CARD_KEYS` are unchanged.
- **Before / after:**
  - LIVE: null → a number (0 before the first finished game, which is true).
  - SCHEDULED: stays null.
  - OFFICIAL: stored values (null for withdrawal walkovers).
- **Client consumers that hide nulls** now simply show live numbers: match-card, score table, bracket cell, session table.
- **Checklist Adj-3:**
  - the en dash `–` is the client's no-value mark;
  - side figure `games ?? '–'`; strip `side.total ?? '–'`;
  - centre: one `–` (not "– – –");
  - styles, dictionaries and the hidden `gamesTotal` prefix unchanged.
- **Cost:** 3 small nested selects per card query (the format table is tiny). This sits inside the F3 / k6 work in W3.

## Requirements
Functional
- Every public match card and bracket match with `status: 'LIVE'` carries `games1` / `games2` = finished legal games won so far. SCHEDULED and OFFICIAL are unchanged.
- No admin endpoint, DB column or stored value changes.
- The client renders `–` for a null total in the scoreboard (sides + centre), results strip, match table and match sidebar.
Non-functional: no new public field; files < 200 lines; Vietnamese and English pages unchanged except for the mark.

## Architecture
```ts
// apps/api/src/modules/public-competition/public-live-games.ts
export const PUBLIC_FORMAT_SELECT = { select: { bestOf: true, pointsPerGame: true, winBy: true } } as const;
/** OFFICIAL and SCHEDULED: stored values. LIVE: finished legal games won so far (0 before the first finished game). */
export function publicGameTotals(m: { status: string; games1: number | null; games2: number | null; games: GameScore[] }, format: ScoreFormat) {
  if (m.status !== 'LIVE') return { games1: m.games1, games2: m.games2 };
  const need = gamesToWin(format); const won = { 1: 0, 2: 0 };
  m.games.forEach((g, i) => { if (won[1] < need && won[2] < need && checkGame(g, format, i + 1) === null) won[g.score1 > g.score2 ? 1 : 2] += 1; });
  return { games1: won[1], games2: won[2] };
}
// toPublicMatchCard: ...publicGameTotals(m, pickMatchFormat(m.round, m.draw, m.subEvent))
// toPublicBracket: per round const format = pickMatchFormat(round, draw, subEvent); round.matches.map((m) => toMatch(m, format))
// apps/client/src/lib/match-display.ts
export const NO_VALUE = '–'; // U+2013
export const gamesTotalText = (g1: number | null, g2: number | null, separator: string): string => (g1 === null || g2 === null ? NO_VALUE : `${g1}${separator}${g2}`);
```
Data flow: admin save-progress → games stored + tags emitted → public read → serializer derives live totals → client renders numbers, or `–` when null.

## Implementation Steps
1. **`public-live-games.ts`** + unit test.
2. **Card select and serializer:** add `matchFormat: PUBLIC_FORMAT_SELECT` to `round`, `draw` and `subEvent` in `PUBLIC_MATCH_CARD_SELECT`. `toPublicMatchCard` spreads `publicGameTotals(...)` in place of `:43-44`.
3. **Bracket:** `public-bracket.query.ts` adds the format to `PUBLIC_ROUND_INCLUDE` (round level), to the draws select and to the subEvent select. `public-bracket.serializer.ts` extends `SubEventRow` / `DrawRow` and passes the per-round format to `toMatch`.
4. **Shared contracts:** doc comment on `games1` / `games2` in both shared contracts: "Games won: official total when OFFICIAL, finished games so far when LIVE, null before start."
5. **Client helper:** `NO_VALUE` + `gamesTotalText` and their tests.
6. **Client components:**
   - `match-scoreboard.tsx`: `:24` → `(games ?? NO_VALUE)`; `:54` → `started ? gamesTotalText(m.games1, m.games2, ' – ') : '–'`.
   - `results-strip-item.tsx:33` → `side.total ?? NO_VALUE`.
   - `match-table.tsx:76` → `started ? gamesTotalText(…, ' – ') : <span aria-hidden="true">–</span>`.
   - `match-sidebar.tsx:75` → `n.status === 'SCHEDULED' ? '–' : gamesTotalText(n.games1, n.games2, '–')`.
7. **Tests:** run them on HEAD first and record which fail; then the regression suites.

## Tests (F = must fail on HEAD)
- **Unit `public-live-games.test.ts` (F, new):**
  - SCHEDULED null stays null; OFFICIAL returns the stored values;
  - LIVE `[]` → 0/0; `[11-9, 7-5]` → 1/0; `[11-9, 9-11, 12-10]` → 2/1;
  - an in-play 10-10 is not counted; a 21-point format; nothing counted after `gamesToWin`.
- **API e2e `apps/api/test/public-live-game-totals.e2e-spec.ts`** (real Postgres; `setupPublicWorld`):
  - Setup: set the event dates around today (results-strip precedent: `public-results-strip.e2e-spec.ts:51`). Pick a WS round-one match with both sides, then `POST /admin/matches/:id/start`.
  - **F** After `save-progress [11-9, 7-5]` (format from the admin detail), totals are 1/0 in:
    - the public match detail, the matches list (live state) and the schedule card;
    - the results strip and the bracket cell (HEAD: null).
  - **F** `[11-9, 11-7, 3-2]` → 2/0.
  - **F** A started match with no saved game → 0/0.
  - After confirm → the stored totals; a SCHEDULED match → null.
  - The field-path snapshot equals `MATCH_CARD_KEYS`.
- **Client unit `apps/client/tests/unit/match-display.test.ts`:** **F** `gamesTotalText(null, 2, ' – ')` = `–`; `(1, 0, ' – ')` = `1 – 0`; `(3, 1, '–')` = `3–1`; `NO_VALUE` is U+2013.
- **Regression:**
  - API: public-bracket (EXPECTED_FIELDS), public-matches, public-schedule, public-results-strip, public-groups-entries, public-players, public-match-dst.
  - Client: unit suite (bracket-derivations, player-match-perspective), typecheck, lint.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm db:print-target   # must print localhost:5433/kamito_tt_phase12_test
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/shared build
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run src/modules/public-competition test/public-live-game-totals.e2e-spec.ts test/public-bracket.e2e-spec.ts test/public-matches.e2e-spec.ts test/public-schedule.e2e-spec.ts test/public-results-strip.e2e-spec.ts test/public-groups-entries.e2e-spec.ts test/public-players.e2e-spec.ts test/public-match-dst.e2e-spec.ts
pnpm --filter @kamito/client typecheck && pnpm --filter @kamito/client lint && pnpm --filter @kamito/client test
```
- Stop the dev worker during API e2e.
- Then the ui-consistency verifying pass for Adj-3. Look at a live match on the client against the local stack: scoreboard, strip, match list, sidebar.

## Todo List
- [x] F tests fail on HEAD — implementer ran on HEAD with source stashed: API e2e 3 failed (0/0, 1/0, 2/0 expected, null returned), client match-display 3 failed (lead, from implementer hand-back)
- [x] Live totals helper + card / bracket wiring (API 10 files, 73/73)
- [x] Client `–` in the 4 components (reviewer: cosmetic, rendered output same)
- [x] Regression + client checks green (client unit 299/299 with test.env)

Sync note: reviewer M1 (`resultsStrip` tag on match.start/unStart/saveProgress) is in W3 row. Reviewer confirmed +3 format lookups per card query; measure in W3 k6.

## Success Criteria
- After a game is saved as 11-9, every public view of that LIVE match shows 1 – 0 (refreshed by the existing tags).
- No public view shows "0 – 0" for an unknown total.
- Admin responses and DB values unchanged; public field snapshots unchanged.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| A client reads non-null totals as "finished" | L×M | Audited every site (Context Links); all key off `status` / `winnerSide` |
| A wrong format → a wrong live count | L×M | Same `pickMatchFormat` the admin uses; covered by e2e with the real format |
| Extra joins on hot public reads | M×L | Tiny selects; measured in W3 k6 (F3) |
| Cached pages from before the deploy still show null | M×L | The client renders `–`; TTL / tags refresh |

## Security Considerations
No new public field: formats are read for computation only and are not serialized. Totals derive from already-public games.

## Next Steps
- Docs (docs-manager after Group C): public-site.md (live totals meaning).
- Related: P11 (auto-start on the first saved game) makes LIVE more common, and this phase is ready for it.
- Rollback: revert; there is no data change.

## Unresolved questions
1. Should group-withdrawal walkovers store 0/0 like confirm-walkovers do (`group-withdrawal.service.ts:53-56`), for consistency? Out of scope: it changes stored values; candidate for W8.
