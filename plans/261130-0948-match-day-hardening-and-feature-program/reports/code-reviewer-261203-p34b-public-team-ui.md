# Code review: P34b public team UI (worktree F:/wtt-wt/p34b, uncommitted, on main 308ad97)

## Verdict
Approve. No critical or blocking issues.
- Privacy holds on every client path today. The client renders player names only from fields the API already empties before the tie starts.
- Singles and doubles markup is unchanged: every new branch is keyed on `side.team`, `m.tie` or `competitorKind === 'TEAM'`.
- `getTeam` carries exactly the API's `PUBLIC_TEAM_PAGE_TAGS`.
- i18n is at parity, every file is under 200 lines, and the changed files contain no invisible characters.
- Two Important items are cheap hardening and test gaps, not defects in today's behaviour. Fix I1 before merge (one line). I2 can follow.

## Critical
None.

## Important

**I1 — The rubbers table trusts the API alone to hide players before the tie starts.**
- Where: `apps/client/src/components/matches/tie-rubbers-table.tsx`, `SideCell` (`players.length > 0 && …RubberPlayers`), fed by `r.side1Players`/`r.side2Players`.
- Today this is safe: `loadPublicTie` (`apps/api/src/modules/public-competition/public-tie-detail.ts`) returns `lineups: null` and `side*Players: []` until a rubber has started. The walkover case is covered by `public-team-tie-guards.e2e-spec.ts:37`.
- The risk is that one API invariant is the only gate. Planned W8 work already touches this select (34a M2, narrowing `PUBLIC_TIE_RUBBERS_SELECT`). If a regression ever emits rubber players while `lineups` is null, the tie page prints line-up names for an unstarted tie, and no client test would catch it: the e2e only checks `members[0]` on a tie whose rubber players are empty anyway.
- Repro (thought experiment, no live leak): a payload `{ tie: { lineups: null, rubbers: [{ side1Players: [X], … }] } }` renders X.
- Fix (one line): in `TieRubbersTable`, `const reveal = tie.lineups !== null;` and pass `players={reveal ? r.side1Players : []}` (same for side 2). Add a unit or render test with that payload.

**I2 — The e2e world proves the rendering against the real API payload, but not the refresh path the real desk will drive.**
- What the world gets right: it writes DB rows directly, and the client still reads them through the real API (`publicGet`, no mocks). So the payload shape is the real one, and a client/API contract mismatch would fail.
- The rows themselves match the shapes the API reads:
  - `TeamRubber.games` is `[{score1,score2}]`, which is what `toGames` parses;
  - OFFICIAL rubbers 1–3 plus SCHEDULED rows 4–5 give NOT_PLAYED through `tieScore`;
  - the LIVE tie has a null `games1/2` and its card totals are derived;
  - the final has line-ups saved before play, which is a real desk state and a good privacy fixture.
- Gap 1 (refresh): `w.refresh()` revalidates a broad, hand-picked set: event, schedule, players, strip, draw, groups and match 1–3. The "live tie picks up a finished rubber" test therefore proves only the TTL and AutoRefresh. It does not prove that a real rubber-save mutation invalidates `match-<slug>-<no>` or `schedule-<slug>`, so a missing 32b route-tag rule would go unnoticed.
- Gap 2 (formats): only `FIVE_SINGLES` is seeded. The doubles path (`slotLabels` turns D1/D2 into "Đôi" in the table and line-ups) is never exercised, in unit or e2e.
- Gap 3 (derived state): the group standing rows (`rubbersFor: 5, rubbersAgainst: 1`) are written directly, so the recompute → public path is not covered. That is acceptable for a display phase.
- Fixes:
  - (a) now: add a unit test for `slotLabels` covering `['D1','D2'] → ['Đôi']`, `['A'] → ['A']` and `[] → []`.
  - (b) when 32b merges: drive one rubber confirm through the admin route in a client or API spec, then assert that the tie page and the team page change without the manual `w.refresh()`. Track this as a W7 gate item.

## Minor
- **M1 — `TieLineups`, the `<dl aria-label>`** (`tie-lineups.tsx`).
  - The name duplicates the `h3` right above it, and `dl` has no role that screen readers name, so the label is mostly silent.
  - Prefer `aria-labelledby` pointing to the `h3` id, or drop the label. The e2e locator `dl[aria-label^="Thứ tự thi đấu · "]` would need to change too.
- **M2 — Free doubles in line-ups.** D1 and D2 each render a "Đôi" chip, so the line-up shows two identical "Đôi" terms. This matches the spec, but reads as a duplicate. Consider grouping them into one row, or "Đôi 1/Đôi 2", if a person agrees (it is a copy question).
- **M3 — Link coverage is uneven within one page.**
  - Team names link in bracket cells, cards, match tables, standings and entries.
  - They are plain text in the bracket champion box (`bracket-champion.tsx:28`), the overview champions (`events/[slug]/page.tsx:66`) and the schedule session table (`session-table-schedule.tsx:63`, where `schedule.event.slug` is in scope).
  - This is within the lead's grant (bracket cells, cards, tables). Note it for the W8 sweep.
- **M4 — Self-links on the team page.** Every card and table row links the team's own name back to the current page, with no `aria-current`. This is harmless. Optional: let `MatchTable`/`MatchCard` skip the link when `side.team.slug === current`.
- **M5 — Withdrawn team → 404.** This is 34a M3, deferred to W8. A bracket side of a WITHDRAWN team now has a team link that reaches `notFound()`. Known and accepted; listed so the W8 item is not lost.
- **M6 — English terminology split.** The tie page says "Matches" (`match.rubbers`) while the standings column says "Rubbers" (`groups.rubbers`). Vietnamese is consistent in meaning ("Các trận" / "Trận con"). This is as specified, but a person may want one English word. The en e2e also does not assert the standings "Team"/"Rubbers" headers.
- **M7 — The privacy e2e checks one member only.** The scheduled-tie test asserts that only `w.winner.members[0]` is absent. Asserting that all three saved members (A/B/C) are absent costs one loop.
- **M8 — DRY.** The literal `{ seed: null, quota: null, players, team: null }` is built twice, in `RubberPlayers` and `TeamRosterTable`. `TeamRosterTable` could reuse `RubberPlayers`, or both could use a small `PlayerNames` helper.
- **M9 — Copy keys.** `teams.player`/`teams.club` duplicate `players.name`/`players.club` (same values). They were requested by the spec, so this is acceptable.

## Verified
- **Privacy, every path (with `tie.lineups` null):**
  - The match page renders `TieLineups` only inside `m.tie.lineups && …`.
  - Rubber players come only from `side*Players`, which the API empties until a rubber is non-SCHEDULED (`started = teamRubbers.some(status !== 'SCHEDULED')`). Walkover and DQ are covered by an API test.
  - Team sides carry `players: []`. Bracket, cards, tables, standings, entries, scoreboard (one team avatar, no `slice(0,2)`), strip, venue board and summary all go through `sideName`/`SidePlayers`, so they print team names only.
  - The team page shows the roster (public by Q7) but no line-ups.
  - Profiles are untouched (Q7 A). `player-match-perspective` matches on `side.players`, which is empty for teams, so "Đồng đội:" is never printed for a team.
  - The e2e final fixture has side 1's line-up saved before play, and the page does not show it.
- **No regression for singles and doubles:**
  - `sideName`/`sideClubs` fall through unchanged when `team` is null (unit test).
  - `SidePlayers` is unchanged without `team`.
  - Bracket cell, card and table only gain an `eventSlug` prop.
  - Standings `team=false` by default gives identical cells.
  - `EntryTable` keeps its default `nameTitle = t.name`.
  - Scoreboard and match page branches are keyed on `m.tie`, so singles keep `MatchScoreTable`.
  - The entry counts of SINGLES and DOUBLES give the same strings through `entryCountLabel`.
  - The best-placed table is unchanged (lead decision).
- **Caching:**
  - `getTeam` tags are `[tags.event(slug), tags.schedule(slug)]`. The API's `PUBLIC_TEAM_PAGE_TAGS` is `[t.event, t.schedule]` from the same shared `publicCacheTags`.
  - Coverage of those two tags: `team.update` (rename), `entry.*` (roster and captain), `player.update/merge` (`entryChangeTags` → event) and lifecycle (schedule) cover every visible field. The team query reads no settings, so no `settings` tag is needed.
  - The policy is `matchday`, the same as schedule and matches, which suits the live tie totals. There is no AutoRefresh, the same as the matches tab.
  - `{data:null}` becomes `notFound()` after `isUrlPart`. The metadata and the page share the `cache()`d fetch.
  - An unknown team slug returns 404 (asserted in e2e).
- **i18n:**
  - vi/en key sets are identical (script over both JSONs: 0 one-sided keys, 0 placeholder mismatches).
  - All copy goes through the dictionaries; the new components hard-code no strings.
- **Accessibility:**
  - Tables have a hidden `<caption>` and a `ScrollRegion` label.
  - Rubber rows use `th scope="row"`.
  - Each winner has a hidden "winner:" prefix.
  - The heading order is h2 → h3 for line-ups.
  - Team links are real `<Link>`s, not nested inside the card's head link.
  - The scoreboard's hidden total label switches to `tieTotal`.
  - axe is clean on the tie and team pages (e2e).
- **Rules:**
  - Largest file: `public-data.ts` at 163 lines. Largest new file: the e2e world at 146.
  - No U+00A0/00AD/200B–200F/202A–202E/2060–2064/FEFF in the 26 changed or new files (node scan).
  - `git diff --check` is clean.
  - The CSS uses only tokens on the 4 base. The chip is a fourth local copy (Q8 default).
- **Checks run (phase env `kamito_tt_w1p34b_test`, Redis db 14):** `typecheck` 0, `lint` 0, unit 62 files / 376 tests passed, `test:print` 2 files / 9 tests passed.
- **E2E (the 6 specs from the phase's Checks, both projects, dev client, same DB and Redis):** 82 passed, 5 skipped, 1 failed. All tests in `team-events.spec.ts`, `event-pages`, `knockout-formats`, `rankings-and-players` and `accessibility` passed.
  - The single failure is `matchday-refresh-and-board.spec.ts:118`, "429 on a refresh reloads itself once the window is over" ([desktop]): `toBeVisible` found no element.
  - Rerun on p34b with `--repeat-each=3`: it failed 2 of 3 times.
  - Baseline: the same test on main 308ad97 (F:/wtt, same env, `--project=desktop --repeat-each=3`) also failed 2 of 3 times.
  - Conclusion: the failure was already there before this phase and is not caused by it. The test is timing-sensitive under the dev server (it exhausts the page rate limit and then waits for the board to recover), and P34b changes no rate-limit, board or middleware file. Logs are in the scratchpad: `review-p34b-e2e.log` and `review-main-baseline-e2e.log`.

## Unresolved
- Who adds the post-32b "real mutation refreshes tie and team page" spec (I2b): 32b, or the W7 gate?
- M2 copy: two "Đôi" rows, or "Đôi 1/Đôi 2"? (person)
- M6: should English use one word, "Matches" or "Rubbers"? (person)
- `matchday-refresh-and-board` 429-recovery test: it failed 2 of 3 runs on main as well as on p34b. Who owns stabilising it (a board/rate-limit phase), and does the W7 gate accept it as a known flake?
- From 34a, still open: 31b's slug helper must emit `[A-Za-z0-9_-]{1,128}`. Otherwise `isUrlPart` makes every team link a 404.

**Status:** DONE
**Summary:** P34b approved. No critical issues; privacy, singles/doubles regression, cache tags and i18n parity verified, and typecheck, lint, unit and print checks are green.
**Concerns/Blockers:** I1 (client-side reveal guard, one line) is recommended before merge. I2 is a test-realism gap to close once 32b's write routes exist. E2E: 82 passed, 5 skipped, 1 failed. The failure is the board 429-recovery test, and it fails 2 of 3 runs on main too, so this phase did not cause it.

## Lead follow-up (fix round)
- **Lead decisions before review:**
  - The roster line on the entries tab moves to W8.
  - Bracket, card and table cells link to the team page.
  - Team wording on the entries heading.
  - Best-placed unchanged (no best-placed for TEAM in v1).
- **Fixed after review:**
  - I1: client guard, with a unit test;
  - slotLabels tests;
  - English "Rubbers";
  - duplicate keys removed;
  - the scheduled-tie check covers all members.
  - Results: unit 380/380, print 9/9, prod team-events 14/14.
- **W7 gate:** a refresh spec driven from the scoring desk after 32b (I2b).
- **W8:**
  - the flaky board 429 test (fails on main too);
  - M1–M5 and M8;
  - fix the T11/L seed bundle note in the checklist.
