# Code review — P17 HQ table board + busy-player warning

Worktree `F:\wtt-wt\p17` (branch w3/p17, base 193f037), uncommitted. 13 modified + 8 new files, ~+580/-57 LOC.
Reviewer: code-reviewer, 2026-12-01. Score **8/10**.

## Verified
- API typecheck + lint clean; admin typecheck + lint clean. All touched files < 200 lines (largest new: table-board-tab.tsx 93).
- Test DB printed first: `localhost:5433/kamito_tt_w1p17_test`.
- API e2e: `match-busy-warnings`, `match-progress-auto-start`, `match-results`, `admin-match-list-order` → 4 files / 26 tests pass; `match-concurrency` 5/5 pass; unit `match-result-view.test.ts` 2/2.
- Admin `table-board-model.test.mjs` 7/7; browser `table-board.browser.mjs` 5/5.
- Scratch Playwright probe (scratchpad, not in repo): 6 polls with unchanged data → 5 reads (**no duplicate read per poll** although BoardHeader and BoardGrid both observe the query), and **late badge never appears** (see I1). Control: same probe with one field changed on the last poll → badge appears.

## Critical
None.

## Important
**I1. "Chậm ~N phút" freezes while the polled data is unchanged** — `apps/admin/src/pages/event-hub/table-board-tab.tsx:25` (`tableLanes(session, matches.data.data, new Date())`).
`now` is read only when `BoardGrid` renders. TanStack v5 tracks the props a component reads; `BoardGrid` reads `isLoading`/`data`, and structural sharing keeps `data` the same object when a poll returns the same rows. So a poll with no change does not re-render the grid (only `BoardHeader`, which reads `dataUpdatedAt`, re-renders).
Failure: at 09:00 table T1 is free, next match planned 09:05, nothing else changes in the session → at 09:20 the card still has no "Chậm" badge (or shows "Chậm ~3 phút" from the last render). This is the idle-table case the badge exists for. Verified by the probe above. The current browser test misses it because its 15 s test changes the data.
Fix: read a ticking clock in `BoardGrid`, e.g. `const now = matches.dataUpdatedAt` (re-renders each poll, and polls only run for today's session where "late" matters), or a `useState`/`setInterval` 30 s tick. Add a browser case: unchanged data + `page.clock.runFor` → badge appears.

**I2. A second LIVE match on the same table disappears from the card** — `apps/admin/src/pages/event-hub/table-board-model.ts:37-38`.
`live = own.find(LIVE)` takes only the first LIVE by turn; `next/then` take only SCHEDULED rows. The API now explicitly allows a start on a busy table (TABLE_BUSY is only a warning).
Failure: T1 has #12 LIVE (the operator forgot to confirm it). HQ taps "Bắt đầu" on #13 → TABLE_BUSY toast → after the refetch the card still shows #12 as LIVE, #13 is gone (not first LIVE, not SCHEDULED), and "Trận tiếp" jumps to #14. HQ can no longer see or "Nhập" #13 from the board, which is the exact path this phase adds.
Fix: keep `live: ScheduleMatch[]` (render all, newest `startedAt` first) or add a `{ kind: 'tableBusy', count }` badge plus the extra line. Add a model test for two LIVE rows on one table.

## Minor
- **M1. Redundant entry query** — `busy-match-warnings.ts:29`. `m` comes from `loadMatchLocked` (`MATCH_DETAIL_INCLUDE` → `side1Entry/side2Entry.competitor.player.id / pair.playerA.id/playerB.id`), so own player ids are already loaded. The `tx.entry.findMany` (+ nested competitor/pair loads) adds round trips while the draw/group locks are held. Derive from `m` and drop the query. Statement count was not measured. Without `relationJoins`, Prisma loads each nested relation level as its own SELECT, so the LIVE `findMany` is several statements, not the "one indexed findFirst" the spec assumed. It is still bounded (one IN query per level, not N+1), and it returns early when no match is LIVE.
- **M2. Warning computed before input validation** — `match-progress.service.ts:44` runs the busy query before `validateProgressGames`; a 422 save does that work for nothing. Move it after line 46.
- **M3. Codes are inline literals** — `'PLAYER_BUSY'` / `'TABLE_BUSY'` are not exported constants, unlike `PUBLIC_REFRESH_DELAYED` / `RANKING_RECOMPUTE_DELAYED`. The shape (bare codes in `warnings[]`, in-tx warnings before post-commit ones via `CommittedWork.warnings`) matches the existing contract. Every other `MatchWriteRunner` caller omits `warnings`, so their output is unchanged (an empty list is dropped by `CommittedWriteRunner.run`). `docs/match-results.md:62,214` only lists the delayed codes. That is acceptable because docs are deferred to "Docs after H", but they must be added there. Export `MATCH_PLAYER_BUSY` / `MATCH_TABLE_BUSY` and use them in the e2e.
- **M4. Event-scoped busy check** — tables are `VenueTable` (venue-level, `tournament-catalog.prisma:156`), so two events at one venue on one day can both run LIVE on one table, and shared players across events are missed. The spec says this is intended; record it in the docs.
- **M5. Concurrent starts miss each other** — no lock is added (good: nothing new can block the start). Under READ COMMITTED, two operators starting A and B (same player) at the same moment each see the other as not LIVE yet, so neither gets a warning. This is acceptable for a non-blocking hint. The board does not cover it either: the busy badge is computed for `next` (SCHEDULED) only, so two LIVE matches sharing a player show no badge.
- **M6. Past-day sessions show huge "Chậm"** — `table-board-model.ts:42` uses absolute `now` for any session. On a multi-day ONGOING event, picking yesterday's session gives "Chậm ~1500 phút" on unplayed matches. Gate `late` on `session.date === today` (the caller already knows `live`).
- **M7. Default tab may flash Info** — `event-hub-page.tsx:90`: `canListMatches` comes from async `useCan`. If the event loads first, the hub renders Info (and mounts its queries), then flips to Bàn. This is cosmetic and also happens with URL `tab=results` today.
- **M8. Default session is `ofDay[0]`** — `table-board-tab.tsx:54`, same as the schedule tab. In the afternoon an ONGOING hub opens the board on the morning session. Consider choosing the session that contains now / has LIVE matches (follow-up, checklist parity kept).
- **M9. Test gaps** — the e2e "partner counts" is not deterministic: the fixture sorts the pair ids (`scheduling-fixtures.ts:38`), so the shared player may be playerA, not the partner. There is no PLAYER_BUSY+TABLE_BUSY case and no other-event isolation case. The e2e `it`s depend on each other's state. The model test file has no truncated-input case (listed in the spec Tests).
- **M10.** `labelOf` duplicates `tableLabel` (commented, to keep the model import-free for node tests; acceptable). `<Link><Button>` nests interactive elements, but it is the existing `pending-matches-table.tsx:87` pattern.

## Checked OK
- `startedAt`: set by `start` (`match-result.service.ts:29`) and by save-progress auto-start (`match-progress.service.ts:52`); cleared by un-start (`:28`) and reopen (`reopen-apply.ts:19`); `confirm` keeps `startedAt ?? now`. List and detail use `toMatchResultItem`, so both carry it; additive.
- PLAYER_BUSY: singles `competitor.playerId`, doubles both `pair.playerA/B`, across all sub-events of the event; withdrawn entries still on a LIVE match count (correct: the player is on court). TABLE_BUSY needs a non-null `tableId`. The query uses `[eventId, status]`, has no FOR UPDATE and excludes `id ≠ m.id`. LIVE→LIVE saves skip it (`autoStart ? … : []`). Warnings never throw into the write path except a DB error, which correctly fails the tx.
- Hub: URL tab wins; an invalid or unpermitted URL tab falls back to the computed default; `tables` is gated by `matches.list` like `results`; COMPLETED/other lifecycles stay on Info (browser test). The "Thông tin" click goes to `/events/:id/info`, so Info stays reachable while ONGOING.
- Poll: one query key `[admin-schedule, eventId, grid, sessionId]`, shared with the grid; no duplicate read per poll (probe). A relogin from two observers is deduped by `re-login-modal` waiters.
- "Cập nhật" uses `clockInZone(dataUpdatedAt, event.timezone)`. "Đang đấu từ" uses `timeInZone(startedAt, tz)`. "Late" math is absolute ms, so it does not depend on the timezone.
- States: Skeleton / first-load Result+retry / failed refresh keeps the board / Empty for no sessions or no tables / TruncatedNotice / "Chưa có trận" per card.
- `SessionToolbar` readOnly: a discriminated union. The schedule tab still passes the handlers, the type is enforced, and its rendering is unchanged when `readOnly` is absent.
- `MatchBody` move is byte-identical; `group-tables-view` token swap = same default values (16/12).
- `match-start-button.tsx` (lead-approved): adds `scheduleKey(eventId)` prefix invalidation. Only active schedule queries refetch, so a start from the results page refreshes a mounted hub grid or board.

## Recommended actions
1. Fix I1 (ticking `now`) + browser regression case.
2. Fix I2 (all LIVE rows per lane) + model test.
3. M1/M2 (drop redundant query, reorder), M3 constants; M6 gate.
4. Docs after H: list PLAYER_BUSY/TABLE_BUSY, event-scope limitation (M4/M5).

## Unresolved questions
- I2: render all LIVE rows on the card, or one line plus a "+N đang đấu" badge? (UX call.)
- M8: should the board choose the current session by time when ONGOING, or keep parity with the schedule tab?
