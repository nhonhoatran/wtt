# Code review — P38d accent-insensitive team names + entries roster line

Branch `w8/p38d` (worktree F:/wtt-wt/p38d), commit d4846fc (ce62637..d4846fc), 15 files, +369/−26.
Spec: phase-38d-team-name-accent-order-search-and-roster-line.md. Developer report `fullstack-developer-261205-p38d.md` was not found in either tree.

**Score: 8.5/10.** No critical or high findings. The code is correct and safe. Two medium findings: a regex typo, and "no extra query when off" is only true for the team query (each site still reads its setting).

## Verified (runs, test env p36a, `_test` DB guard)
- `team-name-accent-order-and-search` + `public-team-tie-guards`: 10/10 pass.
- `public-team-events`, `public-player-names`, `cache-tags-coverage`, `public-card-query-cost`: 22/22 pass.
- Client unit `entry-table-team-roster`: 3/3 pass.
- `turbo typecheck lint` for api + client: 9/9 tasks pass.
- Playwright was not run.

## Focus answers
1. **Switch off = today (checked by reading the code).**
   - The where clauses are identical: `teamIds=[]` spreads nothing in all four sites.
   - `publicEntryPageSql` 'raw' inlines `lower(t."name")` with no parameters, and the tie-break is `Prisma.empty`. The SQL differs only by a blank line, and the parameter list is the same.
   - Roster off: `rosters` is null, so the items come from `toSide(row)` and have no `roster` key.
   - But each site still reads its setting, and that read is a DB query (see M2).
2. **Switch on.**
   - Injection: all values are parameterised through `Prisma.sql` and `scopeSql` returns fragments only.
   - Scope: subEventId for admin entries, eventId for admin results, eventSlug for public. Each outer where is already scoped to the same event or sub-event, so there is no cross-event leak.
   - Empty or whitespace search: `normalizePersonName` returns "", so `teamIdsNamed` returns early. `parsePublicSearch` already drops empty input.
   - `nameEn` is `COALESCE`d, which avoids the STRICT NULL.
   - Order tie-break: `lower(name) COLLATE "C"` then `e.id`, which is stable.
   - Cost: one function call per team row inside one event. That is fine.
3. **Privacy: OK.**
   - Same `PLAYER_SELECT`, `toPlayerName` and `createdAt, playerId` order as `public-team-page.query.ts`.
   - Entry ids come from the CONFIRMED-scoped `rows`.
   - `TeamMember` has no status column, so there are no withdrawn members to exclude.
   - `club` and `slug` per member are already on the team page. Nothing new is exposed.
4. **EntryTable: OK.**
   - The line sits inside the name `th`, uses the shared `.visually-hidden` and `.club` (block) classes, and adds no CSS.
   - The unit test proves the markup is identical when there is no roster or an empty one.
5. **Cache: OK.**
   - Entries fetch tags are `event(slug)`, `players()` and `settings()`.
   - Roster add/remove/captain → `entry.update` → `entryChangeTags` → `event(slug)`.
   - Member rename or alias → `player.update` → `players()`.
   - Team rename → `team.update` → `event(slug)`.
   - Either switch → `settings.update` → `settings()`.
6. **Contract:** `roster?` is optional and additive. A `PublicSide` is assignable to `PublicEntryItem`.
7. **Tests:**
   - The on-state cases fail on main: PUT to an unknown setting key does not return 200.
   - The fixtures include Đ/đ, a lowercase "đội", `nameEn` and an alias.
   - afterAll deletes the AppSetting and audit rows. API vitest has `fileParallelism: false`.
   - Gaps are listed under L3.
8. **Rules:**
   - No code deleted, no migration.
   - None of the 38a/38c files are touched: i18n, `side-players`, registry, shared `index.ts`, `public-tie-detail`, tie-guards spec.
   - All touched files are 180 lines or fewer. No secrets.

## Critical
None.

## High
None.

## Medium
- **M1 `apps/api/src/modules/matches/match-query.service.ts:108` regex typo `/^d+$/`, should be `/^\d+$/`.**
  - Numeric and `#N` searches are not skipped. They read the setting, and when the switch is on they run the team scan, whose result `searchWhere` then discards because it returns `{ matchNo }`.
  - Searches made only of the letter d ("d", "dd") are skipped by mistake, so they get no accent-free team match.
  - Fix: `/^\d+$/`, or compute `term` once in `list()` and pass it to both `teamsNamed` and `searchWhere`.
- **M2 Setting reads are uncached DB queries (`AppSettingsService.get` = `findUnique` per call), so "switch off: no extra query" holds only for the team query.**
  - `public-entries.query.ts:32-36` now makes 3 setting reads per uncached render, where main made 1.
  - `public-matches.query.ts:68`, `entries-query.service.ts:58` and `match-query.service.ts:108` each add 1 read per search.
  - Fix: `settings.getMany([...])`, which already exists. In public entries, combine `publicListPageSize`, `teamNamesIgnoreAccents` and `entriesShowTeamRoster`. In public matches, combine pageSize and the accent switch. That gives zero extra round trips on both public paths.
  - The single primary-key read on the admin paths is acceptable.

## Low
- **L1 Screen-reader verbosity.** The roster inside `th scope=row` (`entry-table.tsx:40-47`) makes the row header's accessible name "Hà Nội Thành viên: A, B, C…", which is read again for each cell in the row. The spec asked for this placement, so this is a note only. The fallback would be keeping it as is or moving it to the club cell.
- **L2 Team scan with no teams.** With the accent switch on, every public search runs `teamIdsNamed`, even in events with no TEAM sub-event. The scan is cheap and returns nothing.
- **L3 Test gaps.**
  - No numeric search case, which would have caught M1.
  - The accent order is not tested across a page boundary; only `total` is checked.
  - A zero-member team emits `roster: []` from the API, and only the client side is tested for that.
- **L4 Import order.** The `teamIdsNamed` import sits between unrelated imports in `match-query.service.ts:11` and `public-matches.query.ts:11`. Nit.

## Pre-existing Playwright failure (team-events.spec.ts "a confirmed rubber revalidates the open tie and team pages")
This looks environment-specific, not a product defect.
- **What the test needs:** the full revalidation chain.
  1. The API records the rubber confirm and enqueues tags through `RevalidationEnqueueService`. The route is mapped to `match.saveProgress` + `match.confirm`, which give `event(slug)`, `schedule(slug)`, the draw and `match(slug,no)`. Those cover both the tie fetch and the team page fetch (`event`, `schedule`).
  2. That needs a running worker on the same Redis queue.
  3. The worker POSTs to the client's revalidate endpoint (`CLIENT_INTERNAL_URL` / `REVALIDATE_ALLOWED_HOSTS` must match the client port actually used).
  4. Only then does `page.clock.fastForward(40_000)` trigger the browser poll and `router.refresh`.
- **Why the environment can break it:** the fake clock only moves the browser. The server's `MATCHDAY_REVALIDATE_SECONDS` TTL runs in real time, so if any link in the chain is missing, the page stays stale and the 5 s expect times out. Missing links could be: no worker, the worker posting to a default port while the client runs on an overridden one, or another agent's worker on the same Redis consuming the job and posting to its own client.
- **Why it is probably not this branch:** P38d touches none of this path, and the test passed at the W7 gate (1fe8613).
- **How to confirm:** run it on main with isolated ports, `E2E_WORLD_FILE`, a dedicated worker and `--workers=1`.

## Unresolved questions
- Should the M2 getMany fold also be applied to the admin search paths, or is one read per search accepted there?
- Developer report missing: was the new Playwright roster test run at desktop and 390 px?
