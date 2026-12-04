# Code review: P01a match summary/path switches (af69306, v1/p01a)

Score: 7/10. Product code ready to land. The Playwright test is not: it fails on its first path check.

## Critical (test only, blocks the gate)
1. `apps/client/tests/e2e/event-pages.spec.ts:158-164`: `world.playedMatchNo` is a round-1 match, and on that match the path block never renders. The seed (`apps/api/test/support/public-api-kit.ts:117-131`) builds WS as a 4-entry MAIN draw (SF, F) and plays one SF. A round-1 match has no earlier round, so `feederOf` returns null. Direct entries have `side1Source/side2Source = null` (`derive-matches.test.ts:33`), so `sidePath` adds no source step. `MatchPath` then returns null (`match-path.tsx:53`). As a result, `await expect(path).toBeVisible()` at :164 fails, and the path-off check at :171 (`toHaveCount(0)`) would pass even on HEAD. The implementer report confirms the Playwright test was never run.
   Fix: use the ranking fixture's final, `world.ranking.eventSlug` + `world.ranking.playedMatchNo` (`ranking-browser-fixture.ts:93-101`). SF1 is a BYE and SF2 is played and OFFICIAL, so side 2 gets one "win" step and the path renders. The final is OFFICIAL with a winner, so the summary line renders when switched on. That fixture has no `games` rows, so replace the `Điểm từng ván` check at :172 with a page check such as `getByRole('heading', { level: 1 })` containing `Trận #${no}`. Do not play the WS final in the public world: other specs pin its counts and statuses.

## Important
None.

## Nit
- `event-pages.spec.ts:175-176`: an extra blank line was added, which puts the file at exactly 200 lines. The rule is < 200. Deleting the line gives 199.
- The admin group label is "Hiển thị site công khai" (`app-setting-definition.ts:74`), not "Hiển thị". The settings join the existing `display` group, so this is fine.
- The docs paragraph (`docs/public-site.md:243`) is accurate: keys, defaults, `showMatchSummary`/`showMatchPath`, the `loadMatchContext` fallback, and components kept. It sits in the settings paragraph rather than the match-page section. Acceptable.

## Verified OK
- Matches the spec on definitions, labels, defaults (false/true), `z.boolean()`, boolean editor, contract fields with doc comments, and `getMany` tuple order (two items added before `timezone`, destructure order matches).
- `page.tsx:105-106`: gating sits after the tie/score-table ternary, so the team-tie and individual branches are both covered. Hidden means unrendered through `&&`, with no wrapper, empty heading or margin left behind. `followUp` is still computed for the sidebar.
- `load-match-context.ts:46-53`: no new fetch, because it reuses `getSiteConfig().catch(() => null)`. If `/site` is down, or a cached config predates the deploy, values fall back to the registry defaults (summary off, path on).
- `match-summary.tsx`, `match-path.tsx`, the i18n files and their tests are untouched. Nothing was deleted. The registry spread picks up both keys and there are no name clashes (grep).
- API e2e: the whitelist adds both paths, the defaults are asserted, the flip is asserted, a non-boolean value gets 422, and the `finally` deletes both keys. The shared test covers group, defaults, schema and `resolveAppSetting` fallback.
- `withAppSetting` export: restores in `finally` with a version guard, then refreshes `settings`. No leak to other specs, and no other spec asserts the summary or path blocks.
- File sizes: query 104, settings 129, settings test 119, API e2e 188 lines.

Unresolved: none.
