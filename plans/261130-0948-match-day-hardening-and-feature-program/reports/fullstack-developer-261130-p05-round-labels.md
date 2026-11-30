# P05 round labels report

Worktree F:\wtt-wt\p05 (uncommitted). 22 files changed, +103/-35 plus 3 new test files; lockfile +3 lines (client importer link only).

- Engine: `describeRoundCode` (strict inverse of generators) in round-codes.ts; type is a discriminated union (F/SF/QF/R/QUAL/GR as separate members; the spec's combined `kind` union did not narrow in TS).
- API: `roundNumber` in toMatchResultItem (+ select number), match sheet, dashboard pending `round.number`.
- Admin: `roundTitle(code, number?)` via parser; number passed at all call sites (bracket view, format select, grid cell, unscheduled panel, sheets print, round options, results columns, drawer header, pending table). `roundNumber` optional in MatchListItem/sheet type.
- Client: `roundLabel` via parser, `bracket.rounds.GR` vi "Lượt {n}" / en "Matchday {n}", dep `@kamito/competition-engine` workspace:*.

Tests (before on HEAD source / after):
- engine vitest round-codes: 17 pass (parser is new; absent on HEAD).
- admin draw-labels.test.mjs: 0/2 pass before -> 2/2; full admin suite 129 pass.
- client render-bracket-labels: 4 fail/4 pass before -> 8/8; full client suite 294 pass (with test.env for Redis).
- api match-result-view.test.ts: 2 fail before -> 2 pass.
- typecheck: engine, api, admin, client clean. lint: api, admin, client clean (engine has no lint script).
- Not run: api `test/scheduling-outputs.e2e-spec.ts` (DB e2e, heavy); the change is additive fields.

Deviations: union type split (above). ranking-stage-labels.ts calls roundTitle(code) unchanged; QF-1 there now reads the decider copy, other QF-k reads "Vòng loại" (was raw).
Side effect: use-round-options groups by label, so qualifying rounds with different numbers now get separate options (more accurate).
UI screenshots / ui-consistency verifying: not done (no tooling); lead to run.

**Status:** DONE_WITH_CONCERNS
**Summary:** Parser, API roundNumber, admin and client labels implemented, tests green, lint/typecheck clean.
**Concerns/Blockers:** scheduling-outputs e2e not run; UI verifying and screenshots left to lead.
