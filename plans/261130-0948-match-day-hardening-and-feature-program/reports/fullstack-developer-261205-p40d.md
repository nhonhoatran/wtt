# Phase 40d implementation report

Worktree F:/wtt-wt/p40d, branch w8/p40d (from b353f18). Not pushed, not merged. This report is not committed.

## Commits (7, oldest first)
- f6ec39e docs(plan): ui consistency checklist for phase 40d (before any UI change)
- 0d95e3a test(client): scope browser DSN skip, bound 429 wait, read date at full-flow step (reqs 1, 8, 9, plus the tie-spec comment, req 10)
- fcf2e87 test(client): pin now-and-next section markup before refactor (snapshots of the two OLD components, vi + en)
- 67a56a1 refactor(client): share the now-and-next loader and section component (reqs 2, 3)
- 1c0fba7 refactor(client): keep boundary copy out of the runtime dictionary (req 4)
- 9bb8074 perf(client): cache the sitemap corpus for the match-day window (req 6)
- e9002b3 refactor(client): parse ranking stage codes through the engine round-code parser (req 7)

## Files
Created: lib/load-now-and-next.ts, components/matches/now-and-next-matches.tsx, i18n/boundary-copy.ts, tests/unit/{load-now-and-next,now-and-next-matches,boundary-copy,sitemap-loader-cache}.test.ts, plans/.../ui-consistency-checklist-p40d.md (worktree).
Modified: app/[locale]/{page,error,not-found}.tsx, app/[locale]/events/[slug]/page.tsx, components/home/home-today-matches.tsx, components/events/event-live-matches.tsx, lib/public-data.ts (getSitemap, +5/-2 lines), i18n/ranking-stage-label.ts, tests/unit/ranking-stage-label.test.ts, tests/e2e/{error-tracking,matchday-refresh-and-board,team-events}.spec.ts, tests/admin-full-flow/full-tournament.spec.ts.
Not touched: vi/en.json, players/groups components, lib/sitemap.ts, sitemap routes, apps/api, other phases' files.

## Per requirement
1. Error tracking: skip moved into the browser test. With `E2E_ERROR_TRACKING=1` and no browser DSN: server-hook test runs and passes, browser test skipped (desktop and mobile).
2. `loadNowAndNext(slug, limit)`: same `?state=live` / `?state=upcoming` query strings and `false` flag (so same cache entries), `.catch(() => null)`, slice. Both pages use it. `limit` also accepts a promise: the event page reads the limit from home content, and this keeps the two list fetches and the home fetch parallel as before (no added latency).
3. `NowAndNextMatches` + the two thin wrappers. HTML pinned by snapshots taken from the old components before the refactor; they pass unchanged after. Equality test: component output equals the wrapper output.
4. `boundary-copy.ts` (`boundaryCopy`, `boundaryCopyFor`); unit test asserts equality with vi.json/en.json `error` and `notFound` for both locales.
5. Bundle evidence (`next build`, `.next/static/chunks`, `*.js`):
   - Before: total 1,111,631 bytes. 4 chunks (54.6 KB, 56.3 KB, 57.6 KB, 52.5 KB) each hold both full dictionaries and the boundary copy.
   - After: total 1,008,657 bytes (-102,974 bytes, -9.3 percent). 2 chunks (54.6 KB, 57.6 KB) still hold both dictionaries. The boundary copy now also sits in two tiny chunks (4.8 KB, 1.1 KB) with no dictionary.
   - So the saving is real but partial: two bundles still carry the JSON, through other client code outside this phase's files. I did not find which importer; my grep found no `'use client'` file calling `getDictionary`, so likely `format` (which lives in get-dictionary.ts and imports both JSONs) or a similar import. Not chased, not in ownership.
   - The totals are for all `.js` in `.next/static/chunks`, one build each; not gzip sizes.
6. Sitemap: `getSitemap` now `policy: 'matchday'`, tags events, articles, videos, pages, rankings, settings. Unit test (real Redis, DB 15, own key namespace, local fake API): 3 loads within the TTL cause 1 upstream `/sitemap` fetch; each of the 6 tags refetches after invalidation. Checked the test fails (3 fetches) with the old `none` policy.
7. `rankingStageLabel` now parses via `describeRoundCode`. Outputs verified identical against the old implementation (the same new pin test passes on both versions). Pinned QF-1, QF-2/3/12, R16/R32, QF, SF, F, W, GROUP, GROUP-1, QF-0, QF-x, custom, in vi and en. A comment-documented test records the known match-card difference (QF-3 in a 3-round section: card "Lượt 1", ranking "Lượt 3"). No visible label change.
8. 429 test: assertion `Too many requests` unchanged. It now probes the limiter (429 with `Retry-After`), asserts the header is a positive integer, waits exactly `Retry-After + 2` s, fast-forwards one poll, expects the board. No retries. The limiter does expose `Retry-After`; the window is fixed and refused requests do not extend it (public-rate-limit.ts). The wait is bounded and exact instead of a 100 s ceiling; the test still takes 1.0 min real time because the configured window is about a minute, so no wall-clock saving here, only determinism.
9. Full-flow step 8 now reads `todayInTimezone('Asia/Ho_Chi_Minh')` at the step (snapshot date and journal entry).
10. Tie spec: poll period = `MATCHDAY_REVALIDATE_SECONDS` (30 s) with +-20 percent jitter (24 to 36 s), so a poll can fire before the TTL ends; they cannot be separated. Kept 40 s and added a comment saying so (the spec's "otherwise" branch).

## Checks
- `pnpm turbo run lint typecheck --filter @kamito/client`: pass (needed `pnpm turbo run build --filter @kamito/db` first, the worktree had no `packages/db/dist`; that is an environment step, not a code issue).
- Client unit tests: 74 files, 426 tests pass (before this phase's last additions run: same count after, includes new files).
- `next build` before and after: pass.
- E2E (production client, `E2E_NEXT_MODE=start`, desktop project, `--workers=1 --retries=0`, own ports 3140/3141/3142, `CLIENT_INTERNAL_URL` and `REVALIDATE_ALLOWED_HOSTS` pointed at 3141):
  - matchday-refresh-and-board: 8/8 pass three times in a row (429 test 1.0 min each).
  - team-events: 10/10 pass. A first attempt failed 1 test (confirmed-rubber revalidation); cause was my own run config: the worker posted revalidations to the env's default client URL instead of port 3141. Not a code issue; re-run with the override passed. No retry used.
  - error-tracking with `E2E_ERROR_TRACKING=1`, no browser DSN, both projects: 4 pass, 2 skipped (the browser test).
  - site-chrome-and-seo, content-home, event-pages, content-pages, rankings-and-players (desktop): 47 pass, 11 skipped (viewport), 0 fail.
  - Mobile project was run only for error-tracking.
- Full-flow: NOT run. `scripts/admin-full-flow.mjs` refuses any target except `localhost:5433/kamito_tt_phase12_test`; I was given only the `kamito_tt_w1p39_test` env. It aborted at the target check before taking the lock or touching anything (no lock file created). The change is a date read already typechecked and linted with the spec; needs a lead run on the phase12 test target.

## Deviations
- `NowAndNextMatches` has one extra optional prop `className` (section class) besides the spec list: the home section is `class="container"`, the event one has none; needed for identical HTML.
- `loadNowAndNext` limit accepts `number | PromiseLike<number>` (see req 2).
- Phase file status line not edited (lead owns it).
- `code-reviewer`/`tester` agents not spawned (told a separate reviewer verifies).
- UI checklist is hand-written in the worktree and committed first, as asked.

## Open questions
- Req 8 visible wording (options A/B/C) still an owner decision; labels unchanged.
- Who else still ships both dictionaries to the client (2 chunks)? Candidate for a later phase.
- Sitemap can now list a route up to 30 s (match-day TTL) after unpublish unless a listed tag is revalidated; owner accepted. Match publish does not obviously revalidate the `events` tag; I did not check what tags the API revalidates for a match going official.
- Full-flow desktop run needed (above).

**Status:** DONE_WITH_CONCERNS
**Summary:** All 10 requirements implemented in 7 commits on w8/p40d; lint, typecheck, build, 426 unit tests and the affected e2e (board 3/3, team-events, error-tracking, home/event/seo/rankings) pass.
**Concerns/Blockers:** Full-flow desktop run not done (runner is locked to the phase12 test DB target I was not given). Bundle saving is 103 KB total but two chunks still carry both dictionaries. 429 test is deterministic now but still about 1 minute.

## Fixes (after review 8.5/10 and UI check)
Six more commits on w8/p40d, all on top of e9002b3:
- M1: server-hook error-tracking test now skips unless project is `desktop` (no page used, fixed port 47812). Run with the config default workers (2) and both projects: 3 passed, 3 skipped (2 browser tests, 1 mobile server-hook), no EADDRINUSE.
- M2: tie-spec comment now says fastForward moves only the browser clock, the server TTL runs in real time, so the assertion proves tag revalidation.
- L1: 429 test: waitForTimeout and fastForward removed; board awaited with `timeout: (retryAfter + 10) * 1000`. 429 text and 429 status assertions kept, no retries. Passed (1.0 min).
- L4: `boundaryLocale()` added to boundary-copy.ts; not-found.tsx uses it with `boundaryCopyFor`; `NO_MATCHES` exported once from load-now-and-next.ts and imported by both pages (unused `PublicMatchCard` imports removed).
- L5: `3P` and `QF-1234567890` added to the ranking pin list (vi and en); passes.
- L3: `editWinnerRule` (admin-full-flow/rankings.ts, outside the spec's owned list, requested by coordinator) now returns the effective date it asserted in the dialog; step 8 journals `effectiveFrom` from it plus `snapshotAsOf`. Full-flow still not run (phase12 target).
- Checklist: SectionHeading line now names `div.head > div > h2.title` + `a.link` from section-heading.module.css (not global `.section-title`), counts 7 before merge / 5 render it after; MatchCard 8 before, 7 after.
Re-run: eslint and tsc clean; client unit 74 files / 426 tests pass (with test env); client rebuilt; error-tracking (default workers) 3 pass / 3 skipped; matchday-refresh-and-board + team-events desktop `--workers=1 --retries=0`: 18/18 pass. Sitemap TTL/tags unchanged.
