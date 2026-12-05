# Phase 40d — Client loaders, error boundaries, sitemap cache and test stability (Group AG)

**Status: Done, merged into main (27edbef, 2026-12-05)** · **Schema migration: none** · **Effort ~1.5 d** · **Depends on:** main 6e69bd3. File-disjoint from 40a, 40b, 40c, 40e.

Cook: `/ck:cook --auto F:/wtt/plans/261130-0948-match-day-hardening-and-feature-program/phase-40d-client-loaders-boundaries-sitemap-and-test-stability.md`
Worktree `F:/wtt-wt/p40d`, branch `w8/p40d` from main.

## Context links
- Parent: [phase-40](phase-40-runtime-client-and-release-hygiene.md) req 5, 6, 7(a), 8 (contract only), 9.
- Audits: [frontend audit](../reports/ux-audit-261130-0924-frontend-and-match-day-flows.md) F20 · [phase-15 gate](phase-15-w1-w2-regression-gate.md) open concern (1) · plan.md "W7 result" follow-ups (tie spec TTL) and "W8" note (`world.today` stale across midnight).
- Rules: [code-standards](../../docs/code-standards.md) "Frontend", "Song ngữ, SEO và log".

## Already on main (verify, do not redo)
- **F20 tag literals: done.** Every loader in `apps/client/src/lib/public-data.ts:43-162` uses `publicCacheTags` helpers; no string tags remain.

## Current behaviour (verified, open parts)
- **Req 5:** `tests/e2e/error-tracking.spec.ts:33-34` skips the whole "with a DSN" describe when `ERROR_TRACKING_BROWSER_DSN` is unset, which also skips the server-hook test at `:59` (it sets its own server DSN).
- **Req 6:** live + upcoming fetch/merge/slice is duplicated (`app/[locale]/page.tsx:45-50`, `app/[locale]/events/[slug]/page.tsx:38-49`); `HomeTodayMatches` and `EventLiveMatches` are twins (same doc comment, differ in heading id/title/link label and the home grid class). `error.tsx:8,21` and `not-found.tsx:5,11` are the only `'use client'` files that import the runtime `getDictionary`, which bundles both `vi.json` and `en.json` into client JS.
- **Req 7a:** `/sitemap.xml` and every `/sitemap/[id]` chunk call `loadSitemapEntries()` (`lib/sitemap.ts:6-35`), which fetches `/sitemap` with `tags: [], policy: 'none'` (`public-data.ts:93`): each chunk reloads the full event/match/content corpus and the API sanitizes every event info body again (`public-site.query.ts:59-116`).
- **Req 8:** qualifying codes count back from the decider (`QF-1` decider, `QF-2` the round before; `competition-engine/src/round-codes.ts:11-13`). Match cards label `('QF-3', roundNumber)` → "Lượt 1" in a 3-round section; the ranking label passes the code's own number → `rankingStageLabel('QF-3')` = "Lượt 3"/"Round 3" (`i18n/ranking-stage-label.ts:9-11`, pinned by `tests/unit/ranking-stage-label.test.ts:17-18`). A ranking list spans events with different section sizes, so a forward round number cannot be derived from the code alone.
- **Req 9:** board 429 test waits up to 100 s of real time for the limiter window (`tests/e2e/matchday-refresh-and-board.spec.ts:118-135`). Admin full-flow step 8 uses `world.today` from the seed (`tests/admin-full-flow/full-tournament.spec.ts:154,161`) while `rankings.ts:146` already recomputes today. Tie spec fast-forwards 40 s, past the 30 s TTL (`tests/e2e/team-events.spec.ts:160-167`).

## Requirements (→ phase-40 numbers)
1. **(req 5)** Move `test.skip(!process.env.ERROR_TRACKING_BROWSER_DSN, …)` from the describe into the browser test only. The server-hook test runs whenever `E2E_ERROR_TRACKING=1`.
2. **(req 6)** `lib/load-now-and-next.ts`: `loadNowAndNext(slug, limit)` → live then upcoming, same query strings (`?state=live`, `?state=upcoming`, shared cache entries), same `.catch(() => null)`, sliced to `limit`. Both pages call it.
3. **(req 6)** `components/matches/now-and-next-matches.tsx`: one component with props `{ event, matches, locale, t, headingId, title, link, listClassName? }`. `HomeTodayMatches` and `EventLiveMatches` stay as thin wrappers passing today's ids, copy keys and classes (rendered HTML identical).
4. **(req 6)** `i18n/boundary-copy.ts`: `{ vi, en }` with exactly the `error` and `notFound` strings; `error.tsx` and `not-found.tsx` import it instead of `getDictionary`. `vi.json`/`en.json` are not edited (02a owns them); a unit test asserts the copy equals both JSON sections, so the JSON stays the single source of truth.
5. **(req 6)** Bundle evidence: `next build` before and after; record the client chunk size of the `[locale]` error/not-found boundary and whether `vi.json`/`en.json` content still appears in any client chunk (`grep` a unique dictionary string in `.next/static/chunks`). Claim a saving only if the numbers show one.
6. **(req 7a)** `getSitemap` uses `policy: 'matchday'` and tags `[events, articles, videos, pages, rankings, settings]`, so the index and every chunk share one cached corpus per TTL; tag revalidation still refreshes it on publish. URLs, `lastModified`, chunk limits and 404 rules unchanged.
7. **(req 8, contract only)** Define the qualifying stage contract once: `rankingStageLabel` parses through `describeRoundCode` (`@kamito/competition-engine`, already used by `roundLabel`) instead of its own regex. Output unchanged; tests pin QF-1, QF-k (k ≥ 2), ordinary rounds (R16, QF, SF, F), GROUP, GROUP-n, W and a custom code, and document the known difference with match cards in a test comment. The visible copy fix is an owner decision (see below).
8. **(req 9)** Board 429 test: keep the `Too many requests` assertion; replace the 100 s real-time wait by polling the limiter's reset (read `Retry-After`/reset from a probe response, wait exactly that long plus 2 s, then `fastForward` one poll). If the limiter exposes no reset, keep the wait and document why. No retries around the 429 assertion.
9. **(req 9)** Full-flow step 8: use `todayInTimezone('Asia/Ho_Chi_Minh')` at the time of the step (as `rankings.ts:146`), not `world.today`.
10. **(W7 follow-up)** Tie spec: if the match-day poll interval is shorter than the cache TTL, fast-forward one poll interval (< TTL) so the assertion proves the revalidation path; otherwise keep 40 s and add a comment that the two cannot be separated in this spec.

## Decisions taken
- No switch: rendered HTML, copy and URLs are unchanged; the sitemap is crawler-facing and only gains caching bounded by the match-day TTL plus tag revalidation.
- Wrappers are kept (no deletion) so imports and markup stay stable.
- **Req 8 visible label: owner decision, out of scope.** Options: (A) ranking QF-k (k ≥ 2) shows "Vòng loại" without a number; (B) new copy "Vòng loại – {k} lượt trước lượt quyết định" in ranking only; (C) match cards switch to counting back from the decider. Default: keep current labels.

## Related code files
- **Create:** `apps/client/src/lib/load-now-and-next.ts` · `apps/client/src/components/matches/now-and-next-matches.tsx` · `apps/client/src/i18n/boundary-copy.ts` · `apps/client/tests/unit/{load-now-and-next.test.ts,now-and-next-matches.test.ts,boundary-copy.test.ts,sitemap-loader-cache.test.ts}`.
- **Modify:** `apps/client/src/app/[locale]/{page.tsx,error.tsx,not-found.tsx}` · `apps/client/src/app/[locale]/events/[slug]/page.tsx` · `apps/client/src/components/home/home-today-matches.tsx` · `apps/client/src/components/events/event-live-matches.tsx` · `apps/client/src/lib/public-data.ts` (one line) · `apps/client/src/i18n/ranking-stage-label.ts` · `apps/client/tests/unit/ranking-stage-label.test.ts` · `apps/client/tests/e2e/{error-tracking.spec.ts,matchday-refresh-and-board.spec.ts,team-events.spec.ts}` · `apps/client/tests/admin-full-flow/full-tournament.spec.ts`.
- **Must not touch:** `apps/client/src/i18n/{vi,en}.json`, `app/[locale]/players/[slug]/page.tsx`, `components/players/*`, `components/groups/*` (VTTF 02a/02d), `lib/sitemap.ts` and `sitemap*/route.ts` (no change needed), `apps/api/**`, every file in 40a/40b/40c/40e.
- **V2 overlap:** none.

## Implementation steps
1. Baseline: `next build` and record chunk sizes; run the affected e2e specs once on main.
2. Req 5 skip move (test only).
3. Loader + component + wrappers; markup unit test compares rendered HTML before/after.
4. Boundary copy + equality test; rebuild and record chunk evidence.
5. Sitemap loader policy/tags; unit test that two `loadSitemapEntries()` calls within the TTL issue one upstream fetch (mock fetch layer as existing `public-data` unit tests do).
6. Ranking label contract + tests.
7. 429, full-flow and tie spec changes.
8. Checks, then tester and code-reviewer.

## Tests
- **Unit:** loader order/slice/null handling; `NowAndNextMatches` renders the same HTML as both old components for a fixed input; boundary copy equals JSON for vi and en; sitemap loader single upstream fetch within TTL and refetch after tag invalidation; ranking stage labels (unchanged outputs).
- **E2E (client prod):** `error-tracking.spec.ts` with `E2E_ERROR_TRACKING=1` and no browser DSN → server-hook test runs and passes, browser test skipped; `matchday-refresh-and-board.spec.ts` (429 and recovery) 3 consecutive green runs; `team-events.spec.ts`; `seo*`/sitemap spec if present; home and event overview specs.
- **Full-flow:** desktop run once (midnight fix is a read of the current date; also unit-check the step helper if extracted).

## Checks
```bash
cd /f/wtt && : "${PHASE_TEST_ENV:?lead sets the per-phase test env file}" && set -a && . "$PHASE_TEST_ENV" && set +a
pnpm db:print-target; case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm turbo run lint typecheck --filter @kamito/client
pnpm --filter @kamito/client test
pnpm --filter @kamito/client build
E2E_NEXT_MODE=start pnpm --filter @kamito/client exec playwright test tests/e2e/matchday-refresh-and-board.spec.ts tests/e2e/team-events.spec.ts
E2E_ERROR_TRACKING=1 E2E_NEXT_MODE=start pnpm --filter @kamito/client exec playwright test tests/e2e/error-tracking.spec.ts
```

## Success criteria
- Server-hook error-tracking test executes without a browser DSN.
- Home and event overview HTML unchanged (unit + e2e); one loader and one component.
- Bundle numbers recorded before/after; any saving claim backed by them.
- One upstream `/sitemap` fetch per TTL for the index plus all chunks.
- 429 test green 3/3 without weakening the assertion; full-flow step 8 date is computed at the step.

## Risks
| Risk | L×I | Mitigation |
|---|---|---|
| Sitemap stale for up to the match-day TTL after a match becomes official | M×L | crawler-facing only; tags still refresh on publish; owner may ask for `policy: 'none'` back (one-line revert) |
| Boundary copy drifts from JSON | L×L | equality unit test fails on any drift |
| 429 reset read is not exposed | M×L | keep the bounded wait and record it; never retry the assertion |
| Wrapper markup differs by a class | L×M | HTML equality unit test |

## Security
- No new data reaches the client; boundary copy is static text. Sitemap still lists only public URLs from the same API response.

## Rollback
Revert the branch commit. No schema or setting.

## Next steps
- 40e documents the sitemap cache, boundary copy and the error-tracking spec change.
- Owner: req 8 copy choice (A/B/C).

## Gate result (2026-12-05)
- Work: `w8/p40d` commits f6ec39e..e9002b3; review fixes 4f96980..965ae15. Gated on `w8/p40-int` 0e39f45. Not merged into main.
- Review (`code-reviewer-261205-p40d.md`): 8.5/10 first pass, 9.5/10 after fixes. M1 (server-hook test skipped off desktop, no port clash) and M2 (tie-spec comment) fixed; L1, L3, L4, L5 fixed. L2 (wording) and L6 (informational) open.
- UI check (`ui-verify-261205-p40-public.md`): the planted copy with a hand-written heading failed; the real branch (e9002b3) renders `SectionHeading` with its link and matches main. Open: checklist counts in `ui-consistency-checklist-p40d.md` need correcting (not edited in this sync).
- Gate: client unit 426 pass; client Playwright prod, CSP enforce, 264 pass / 0 fail / 30 skipped; matchday 429 test 3/3; error-tracking 3 pass / 3 skip; full-flow desktop and mobile green, step 8 `effectiveFrom` 2026-12-05. The earlier "full-flow not run" concern is closed.
- Bundle: static chunks 1,099,154 B vs 1,202,108 B on the p38 build (−8.6%). Not a clean pre-40 baseline, so the per-page dictionary claim is unverified (carried to 40e).
- Sitemap: every unpublish path is tag-covered. OFFICIAL match results, entry counts and schedule changes reach the sitemap by the 30 s TTL only (accepted).
