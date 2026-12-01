# Code review: P19 player next match + follow (worktree F:\wtt-wt\p19, branch w3/p19, base 662dc89)

Score: 8.5/10. No critical issues. One important logic gap (stale past SCHEDULED matches), the rest minor.

## Scope
- API: public-player-matches.ts (new), public-player-upcoming.query.ts (new), results-where/results.query refactor, controller, module, e2e spec.
- Shared: `PublicPlayerUpcoming`.
- Client: followed-players.ts, follow-player-button, followed-players-chips, followed-players.module.css, player-upcoming-section, profile and /players pages, hero, public-data loader, i18n, unit and e2e tests.

## Verification run (by reviewer)
| Check | Result |
|---|---|
| shared build, client typecheck, api typecheck | pass |
| `pnpm --filter @kamito/api lint` (`eslint src test`) | clean |
| `pnpm --filter @kamito/client lint` (`eslint src`) | clean |
| `eslint src tests` (client) | 16 errors, all pre-existing in untouched files outside the package lint scope (see below) |
| client unit tests (with test.env) | 55 files / 328 pass. Without env, 3 Redis integration files fail on `REDIS_URL required`, which is expected |
| API e2e `public-player-upcoming` + `public-players` (kamito_tt_w1p19_test) | 2 files / 21 pass |
| client e2e prod mode, `--workers=1`, ports 3190/3191/3199, `player-next-match-and-follow` + `rankings-and-players` | **34/34 pass** (desktop + mobile). Servers stopped afterwards |

The DB target was printed first: `localhost:5433/kamito_tt_w1p19_test`, Redis db 6. No hook blocked the run. The fresh worktree also needed `@kamito/ui-tokens build` before `next build`.

The 16 lint errors come from these older commits, not from P19:
- `public-account.spec.ts:11` (no-empty-pattern): 671a9a7.
- `content-fixture.ts:134`: 59279ac.
- `content-settings.ts:21` (no-unsafe-finally): 59279ac / 7b2c805.
- `lighthouse-audit.mjs` (13 no-undef, file has no node globals): 53828a7.

They are not new on main. The package lint script is clean on main and in the worktree.

Screenshots (390 and 1440), under `apps/client/test-results/artifacts/`:
- **`upcoming-*.png`:** the section sits after the bio and before the results. The event link line and MatchCard show "Trận #1 · Đơn nam · Chung kết 23:00 01-12". The "Cập nhật lúc" line sits above the section. The "Theo dõi" button uses the `.rankLink` look (white 2px outline on ink, full width on mobile). No overflow.
- **`followed-chips-*.png`:** the "VĐV ĐANG THEO DÕI" label and chip sit under the h1, above the filters. Chip padding comes from `.chipLink`. `composes` works under Turbopack in both `next build` and runtime, and the override order is correct.

## Critical
None.

## Important
**I1. Past, never-played SCHEDULED matches become the "next match" and push real upcoming matches out.**
- Where: `apps/api/src/modules/public-players/public-player-upcoming.query.ts:19-28`.
- The filter is only `status in (LIVE, SCHEDULED)` with `scheduledAt asc`, and there is no lower bound on time or event dates.
- Events have no "finished" state: the lifecycle is derived from dates. Withdrawals in a published draw do not auto-walkover (P21 "Xử thua WO" is manual). So abandoned or unprocessed matches stay SCHEDULED forever.
- Scenario: last year's event left match #47 (scheduled 2025-06-01) unconfirmed. Every visit to that player's profile shows it first under "Trận kế tiếp", because the oldest date sorts first. With 3 such rows the real next match is hidden entirely (`take: 3`).
- Fix: keep LIVE always, and limit SCHEDULED to events that have not ended. For example:
  `{ OR: [{ status: 'LIVE' }, { status: 'SCHEDULED', event: { endDate: { gte: yesterdayUtcDate } } }] }`.
  Using yesterday covers the event zone offset. Optionally add `scheduledAt: null OR >= now - 12h`.
- Add an API e2e case: a SCHEDULED match in an event whose `endDate` is in the past is absent.

## Minor
- **M1. Withdrawn player still shows pending matches.** `upcoming` does not check the player's own entry status. A player with an entry that is WITHDRAWN but not yet walked over still shows "Trận kế tiếp". This matches the public event schedule, so nothing leaks, but the UX is misleading. Fix: add `status: { not: 'WITHDRAWN' }` on the player's side entry. Product decision.
- **M2. Upcoming endpoint failure takes down the whole profile.**
  - Where: `apps/client/src/app/[locale]/players/[slug]/page.tsx:51`.
  - `Promise.all([getPlayerResults, getPlayerUpcoming])`: if the upcoming endpoint 5xxs or times out, the profile shows the error page. Before, only the results call could do that.
  - Fix: degrade it with `getPlayerUpcoming(slug).catch(() => null)`, which the page already renders as an empty section. Or accept it as consistent with the results call.
- **M3. Toggle label changes with state.**
  - Where: `follow-player-button.tsx:21-23`.
  - The label switches between "Theo dõi" and "Đang theo dõi" while also exposing `aria-pressed`. Screen readers then announce the state twice ("Đang theo dõi, pressed"). WAI-ARIA APG says a toggle's label should not change.
  - The spec asked for both. The simplest fix is to keep `aria-pressed` and a constant `aria-label` = follow label. Axe does not flag it.
- **M4. Stored name staleness and locale.**
  - Where: `player-hero.tsx:35` passes the locale-picked name (`pickLocalized(locale, name, nameEn)`).
  - Following on /en stores the English name, and the /vi chip then shows it.
  - Renames are never refreshed, because "refreshed on next toggle" actually unfollows.
  - Cheap fix: in the button's mount effect, if the player is followed and the stored name differs, rewrite the entry in place without reordering.
- **M5. Layout shift on /players for followers.** `followed-players-chips.tsx:12`. The chips appear after hydration and push the filter form and table about 60px down (desktop screenshot). This costs CLS on /players for followers only. Acceptable for localStorage. Optionally reserve space or fade in.
- **M6. No cross-tab sync.** There is no `storage` event listener. If another tab unfollows, the button stays "Đang theo dõi", and one click re-follows. Low impact.
- **M7. Slug used raw in the chip href.** `followed-players-chips.tsx:19` interpolates the stored slug into the href without `encodeURIComponent`. It is same-origin and only self-writable, so it is not a security issue. Values like `a/../../x` produce odd in-site paths. `isFollowed` could check the slug pattern.
- **M8. Test hygiene.** `public-player-upcoming.e2e-spec.ts` restores group matches with `scheduledAt: null` instead of their original value (finally block). This could change later specs that read `setupPublicWorld` group times if the seed sets them. Save and restore `scheduledAt` with the rest.
- **M9. Statement count.** No `relationJoins`, so the nested `PUBLIC_MATCH_CARD_SELECT` issues about 15-20 batched statements per call. The count is fixed (not N+1) and the same as results. Each profile render now makes 3 API calls that each re-resolve the player. They are Redis-cached with single-flight, so this is fine. The side filter has the same EXISTS/OR shape as results, which is acceptable with `take: 3`.

## Verified OK
- **Privacy.**
  - The `PUBLIC_PROFILE_WHERE` lookup returns `data: null` (200) for private, inactive and unknown players (e2e).
  - `publicScope.matchIn({})` excludes draft or cancelled events, unpublished draws and BYE. Voided matches are excluded.
  - Output goes through the same `toPublicMatchCard` whitelist as results, and the API e2e asserts the key whitelist.
  - Opponents are serialized exactly as on results and event pages.
- **Doubles.** `publicPlayerSideWhere` covers singles and pair A/B. The e2e covers both pair members.
- **Ordering.** Postgres enum ordinal SCHEDULED < LIVE, so `status desc` puts LIVE first. Then `scheduledAt asc nulls last`, eventId, matchNo. The limit of 3 is e2e-covered.
- **Guard and secret.** The route is on the same `@UseGuards(SsrInternalGuard)` controller. `route-tag-coverage` only registers admin mutations, so the public GET needs no entry.
- **Results refactor output is identical.** Same select spread and identical mapper body. The `public-players` e2e and `rankings-and-players` client e2e are green.
- **Freshness.**
  - Loader tags: player/players/events/settings, matchday policy.
  - Start, unStart, saveProgress, confirm, amend and reopen emit `player-<slug>`.
  - `schedule.update` and `session.*` go through `loadScheduleTagContext` with both slug forms.
  - draw publish/unpublish emit `events`; placeQualifiers and postPublishEdit carry the player slugs of the entries.
- **AutoRefresh.**
  - Shown only when an item is LIVE, or scheduled today by comparing `todayInTimezone(eventTz)` with the match instant in the same zone.
  - Not shown on non-match days: the e2e idle player has no "Cập nhật lúc".
  - Uses the event zone of the first qualifying item.
- **Follow.**
  - SSR and the first client render are both `false`, then corrected in an effect, so there is no hydration mismatch.
  - `browserStorage()` catches the throwing getter. The e2e blocked-storage case shows no page errors.
  - Corrupt JSON or a foreign shape reads as `[]`. The list is de-duplicated, capped at 20 and newest first (unit tests).
- **i18n.** en and vi have the same keys. "VĐV" in the short label, "vận động viên" in headings.
- **Size and lint.** All files are under 200 lines. Lint and typecheck pass.

## Recommended actions
1. Fix I1 (end-date bound plus an e2e case) before merge.
2. Optional: M2 `.catch(() => null)`, M4 name refresh on mount, M3 constant aria-label, M8 restore of `scheduledAt`.

## Unresolved questions
- M1: should a WITHDRAWN entry's pending matches be hidden from the player's "next matches"? This is a product call.
