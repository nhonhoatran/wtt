# Code review: phase 40d (client loaders, boundaries, sitemap cache, test stability)

Branch `w8/p40d` (f6ec39e..e9002b3), worktree F:/wtt-wt/p40d. Read-only review.

## Scope
- 22 files, +415/-56. Source: `lib/load-now-and-next.ts`, `components/matches/now-and-next-matches.tsx`, two wrappers, two pages, `i18n/boundary-copy.ts`, `error.tsx`, `not-found.tsx`, `lib/public-data.ts` (getSitemap), `i18n/ranking-stage-label.ts`. Tests: 4 new unit files + snapshot, ranking pin test, 4 e2e/full-flow specs.
- Re-ran: client typecheck + lint clean; client vitest 74 files / 426 tests pass (new 5 files 24/24, sitemap test uses real Redis from the p39 test env). E2E and full-flow not re-run.

## Verdict on focus items
| Item | Result |
|---|---|
| now/next markup | Identical. Snapshot file committed in fcf2e87 (old components still in the tree) and untouched afterwards (`git diff fcf2e87 w8/p40d` on the .snap is empty), so it pins pre-refactor output. JSX is attribute-for-attribute the same; `className={undefined}` is omitted by React, so event section has no `class`. |
| Loader queries/flags/errors/parallelism | Same `?state=live` / `?state=upcoming`, `false` flag, per-list `.catch(() => null)`, slice. Event page: home content, both lists, event content and accounts flag still in flight together (limit passed as a promise that cannot reject). Home page: same 2-way parallel. Cache tags unchanged (getMatches untouched). |
| Boundary copy | Equals vi/en JSON exactly (checked by node); test uses `toEqual` both ways so an added JSON key also fails. V2 02a/02d diffs do not touch `error`/`notFound`. |
| Bundle claim | Verified in the existing `.next`: error boundary maps to chunks `1x8lnzybzqp9f` + `12_46gobvj03f` (4.8 KB, boundary copy only, no dictionary). The two chunks that still carry both dictionaries are referenced only by `account`, `account/register/[eventSlug]`, `reset-password`, `sign-up` manifests: importers are `format` from `get-dictionary.ts` in `components/account/registration-form.tsx:6`, `components/auth/account-panel.tsx:5`, `reset-password-form.tsx:6`, `sign-up-form.tsx:7` (answers the developer's open question). |
| Sitemap | Hard TTL (Redis `PX`, no stale serving), per-tag versions on read; worst case staleness = MATCHDAY_REVALIDATE_SECONDS (30 s in .env.example) for changes the 6 tags miss. See table below. |
| Ranking label | Output identical for every string: old regex accepted `QF-0`, `QF-01`, 10+ digits, but `roundLabel` only reads `number` when `describeRoundCode` returns QUAL, which needs the same `[1-9]\d{0,8}`; where both match, `Number(...) === fromFinal`. |
| 429 test | Still asserts `Too many requests` and now also the probe's 429 + positive `Retry-After`; no retries. Limiter is fixed-window in both paths (memory: `resetAt` only set on new window; Redis Lua: `PEXPIRE` only when INCR == 1), so the probe does not extend it. |
| Error-tracking skip | Correct scope, but see M1. |
| Full-flow date | Correct direction; not run (runner locked to phase12 DB). See L3. |

### Sitemap freshness (API `apps/api/src/modules/revalidation/cache-tags.ts` vs `public-site.query.ts:sitemap`)
| Sitemap input | Mutation | Tag hits sitemap entry? |
|---|---|---|
| event visible / unpublish / cancel / delete / update (tabs, updatedAt) | event.* | yes (`events`) |
| draw publish / unpublish (drawKinds, tabs.matches) | draw.publish/unpublish | yes (`events`) |
| sub-event create/update/delete, discipline/category | subEvent.*, *.write | yes (`events`) |
| articles / pages / videos publish-unpublish | content.write | yes |
| ranking list active (info tab) | rankingList.write | yes (`rankings`) |
| OFFICIAL match URLs (confirm / amend / reopen) | match.* (`matchResultTags`) | **no** -> TTL |
| entryCount (players route) | entry.* (`entryChangeTags`) | **no** -> TTL |
| scheduled matches -> info tab | schedule/session.* | **no** -> TTL |
| draw.postPublishEdit / placeQualifiers (voided match leaves list) | drawTags | **no** -> TTL |
| article/video whose `publishedAt` passes | none | TTL |

No private URL outlives its scope beyond the TTL: every visibility removal (event unpublish, draw unpublish, content unpublish) does carry a listed tag. Accepted window holds.

## Critical
None.

## High
None.

## Medium

**M1. Server-hook test binds a fixed port on both projects; the phase's own check command can collide.** `tests/e2e/error-tracking.spec.ts:9,59-62`. Before, the whole describe was skipped without a browser DSN; now the server-hook test runs in `desktop` and `mobile`. `playwright.config.ts:32` has `workers: 2` and two projects, so the two project instances of this file run in two workers at once, both calling `startCollector(47812)`. The second `listen` emits an unhandled `error` (EADDRINUSE) in the worker -> test failure; and while both run, one collector can receive the other worker's envelope. The phase check (`phase-40d…md:70`, `E2E_ERROR_TRACKING=1 … playwright test tests/e2e/error-tracking.spec.ts`) has no `--workers=1`; the developer ran with `--workers=1`, so this was not exercised. (The browser test on 47811 had the same shape pre-existing, but phase-12 ran it `--project=desktop`.) Fix, either: `test.skip(({ isMobile }) => isMobile, 'Server hook does not depend on the viewport')` on the server-hook test (it uses no page), or listen on port 0 and build the DSN from `server.address().port`.

**M2. Tie-spec comment states a wrong mechanism.** `tests/e2e/team-events.spec.ts:161-162`. `page.clock.fastForward` moves only the browser clock; the server cache TTL is Redis `PX` in real time (`public-response-cache.ts` WRITE). A 40 s fast-forward fires one poll within milliseconds of real time, a few seconds after `page.goto` filled the cache, so the TTL has not expired and the poll can only see the new rubber through tag revalidation. The test therefore *does* prove the revalidation path. The developer's own first run is the evidence: it failed when the worker posted revalidations to the wrong client port; had 40 s cleared the TTL, it would have passed. The comment ("Poll and TTL cannot be separated here; 40 s clears both … rather than tag revalidation alone") will mislead the next maintainer into thinking revalidation is untested here. Replace with: "fastForward advances the page clock only; 40 s > max jittered poll (36 s). The server TTL runs in real time and has not expired, so this assertion proves tag revalidation." (Req 10's premise was the same misconception; no code change needed.)

## Low

**L1. 429 test: trailing fast-forward is not the recovery path.** `matchday-refresh-and-board.spec.ts:139-141`. Recovery is the browser-native `Refresh: <retryAfter>` header on the 429 text page (`proxy.ts` GET branch), timed in real time from when that response was served, i.e. at or just after `resetAt`. The probe wait ends about 2 s later, so the reload is normally done; the `fastForward(40_000)` then only triggers an extra `router.refresh` (harmless) and, if the reload is slow, runs during a navigation. Simpler and equally strict: after the probe assertions, `await expect(board(page)).toBeVisible({ timeout: (retryAfter + 10) * 1000 })` with no `waitForTimeout` / fast-forward. Also note the "deterministic" claim: the old 100 s ceiling was already waiting for the same Refresh; wall time is unchanged (developer says so).

**L2. Bundle number is a sum over all static chunks.** `-102,974 bytes` is total `.js` in `.next/static/chunks`, not a per-page figure. The user-facing effect is better than that framing suggests: the `[locale]` error boundary is loaded eagerly (`async: false`) on every public page, so each public page drops one ~55 KB (uncompressed) dictionary chunk. Record it per page (and gzip) in 40e docs rather than as a total.

**L3. Full-flow step 8 not run; journal field mislabelled.** `full-tournament.spec.ts:156,164`. `today` is the snapshot date; the rule's effective date is computed separately in `rankings.ts:146` (`editWinnerRule`). Across midnight between the two, the journal records `effectiveFrom` = snapshot date, not the saved rule date. Have `editWinnerRule` return its date and log that as `effectiveFrom` (snapshot `asOf` can stay `today`). Run once on the phase12 target before merge.

**L4. Small inconsistencies.** `not-found.tsx` repeats `isLocale`/`DEFAULT_LOCALE` instead of `boundaryCopyFor` (used by `error.tsx`); `NO_MATCHES` is now defined in three files (`page.tsx:30`, `events/[slug]/page.tsx:31`, `load-now-and-next.ts:4`). Cosmetic.

**L5. Ranking pin list misses `3P` and an over-long `QF-1234567890`.** Equivalence holds by reasoning (above); adding both rows would pin it.

**L6. Sitemap cache write can be skipped on busy match days (informational).** `api-client.ts` skips the write when the global generation moved during the upstream fetch; every revalidation (each `match.saveProgress`) bumps it. With many tables scoring, a slow `/sitemap` build may often not be stored, degrading to the old per-request behaviour (never worse). Not a correctness issue.

## Edge cases checked (scout)
- Event page `wantMatches=false`: no home fetch, `NO_MATCHES`, as before.
- `limit` promise rejection impossible (`.catch(() => null)` before `.then`).
- Snapshot CSS-module class hashes are path-relative (vitest stable strategy); passed from the worktree path.
- Sitemap unit test: React `cache()` has no request scope in vitest, so the 3 loads really go through `publicGet`/Redis; developer confirmed it fails (3 fetches) under `none`.
- Boundary copy JSON keys equal; `boundaryCopyFor('fr')`/undefined -> vi.

## Positive
- Snapshot-before-refactor commit ordering makes the "identical HTML" claim auditable.
- Loader keeps the event page's fetch fan-out without an added round trip; tested with a pending limit.
- Sitemap tag list covers every visibility-removal mutation; real-Redis test with per-tag invalidation.
- 429 test strengthened (probe status + header) without retries.

## Recommended actions
1. M1: skip server-hook test on mobile or use port 0.
2. M2: rewrite the tie-spec comment.
3. L3: run full-flow on phase12 target; log the rule date from `editWinnerRule`.
4. L1/L2/L4/L5 optional; L2 wording for 40e docs.

## Metrics
- Typecheck: 0 errors. Lint: 0. Unit: 426/426.
- Score: **8.5/10**

## Unresolved questions
- Is `E2E_ERROR_TRACKING=1` ever run with `--workers` > 1 or with other specs in the same run (Sentry stays initialised in the Playwright worker after `register()`)?
- Owner choice for req 8 copy (A/B/C) still open.
- 40e: does the owner want `events` added to `matchResultTags` so official results reach the sitemap immediately, or is the 30 s TTL enough? (Recommend TTL; adding `events` would churn every event card on each confirm.)

**Status:** DONE_WITH_CONCERNS
**Summary:** Refactors are output-identical (snapshot predates the refactor), loader parallelism and cache keys unchanged, boundary copy single-sourced, sitemap staleness bounded by the 30 s TTL with all unpublish paths tag-covered, ranking label provably identical.
**Concerns:** Server-hook e2e now collides on fixed port 47812 when both projects run with the config's 2 workers; tie-spec comment misstates that fast-forward ages the server TTL; full-flow not run.

## Re-check (fix commits 4f96980..965ae15)
Diff-only review, no test runs (nothing looked wrong).
- **M1 resolved.** `error-tracking.spec.ts:59-61`: server-hook test skips unless `testInfo.project.name === 'desktop'`, so only one worker binds 47812 under the config's 2 workers. `async ({}, testInfo)` is the standard Playwright form; `eslint src` does not lint tests.
- **M2 resolved.** `team-events.spec.ts:161-163`: the comment now says the fast-forward moves only the browser clock, the server TTL runs in real time, and the assertion therefore proves tag revalidation.
- **L1 resolved.** `matchday-refresh-and-board.spec.ts:134-140`: the probe and its 429/`Retry-After` assertions stay; no fixed wait or clock advance; the board is awaited for `(retryAfter + 10) s`, which fits inside the 180 s test timeout. No retries.
- **L3 resolved (code).** `editWinnerRule` returns the date it checked in the dialog; the journal logs `effectiveFrom` (the rule date) and `snapshotAsOf` separately. A full-flow run on the phase12 target is still outstanding.
- **L4 resolved.** `boundaryLocale` is shared by `boundaryCopyFor` and `not-found.tsx` (the link still uses the checked locale); `NO_MATCHES` is exported once from `load-now-and-next.ts`. The shared constant is never mutated (`slice`/spread only).
- **L5 resolved.** `3P` (the `bracket.rounds.THIRD` key exists in vi and en) and `QF-1234567890` are pinned.
- L2 (wording for the 40e docs) and L6 (informational) are unchanged, as expected.

**Final score: 9.5/10.** No merge blockers in the code. Before merge: run the admin full-flow once on the phase12 test target (step 8 has not been run).

**Status:** DONE
**Summary:** All requested fixes are correct and limited to their findings; only the full-flow run is still to do before merge.
