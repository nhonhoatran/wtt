# Code review: phase 04b (session presets, match duration, finish time, live forecast)

Branch `v4/04b`, worktree `F:/wtt-wt/v4-04b`. Range `eece179..ac9efa6` (35815c1, f2bf3e3, 6f783f9, 6496186, ac9efa6). Tests ran at HEAD `4fca6ea` (with the merged 04c-1 fix rounds). Test DB `kamito_tt_w1p39_test`.

## Score: 7/10
The core is sound. The migration is additive and NULL-safe, D6 holds (no new path writes `scheduledAt` except the planning duration override, which goes through `recomputeSessionTimes`), permissions are right, with umpire scope through `assertMayWrite`. Route-tag rules are in place, and the tests are good. There is 1 high data-loss bug (session edits wipe the table delay). The TV-board forecast is unreadable. The forecast has three probed gaps that make it wrong in common match-day situations.

Counts: High 2, Medium 5, Low 9 (UI findings included).

## Scout / edge cases checked
- Every writer of `EventSessionTable`: `replace-session-tables.ts` (delete + recreate), `umpire-assignment.service.ts`, the new delay service.
- Every writer of Game rows and every reset path of `startedAt`: amend, confirm, save-progress, point log, un-start, reopen, cascade reset.
- 04c-1 merge (`40335fc`): `appendDeskSync(previous, games)`, `assertDeskGamePlayable`, Event `FOR KEY SHARE` mode lock, voided matches not counted. `applyProgressGames` still gets the pre-write `m.games`, so `finishedAtChange` and the desk sync agree. The reopen still clears `finishedAt`. No conflict found.
- Pure `forecastTable` probed with `node --experimental-strip-types` on a scratch copy (results below).

## High

### H1. Any session edit resets every table delay to 0 (silent, no audit)
`apps/api/src/modules/sessions/replace-session-tables.ts:5-10` deletes all `EventSessionTable` rows of the session and recreates them, carrying only `umpireUserId`. `session-form-modal.tsx` always sends `tableIds` on edit (`submit`, `tableIds: values.tableIds`), so `sessions.service.ts:114-116` always calls it.
- Scenario: the desk sets "Bàn 3 trễ +15". The planner fixes the session end time or name. `delayMinutes` goes back to 0, the forecast and the "Trễ +N phút" badge vanish, and the audit log shows only `session.update`.
- Race variant: the delay write takes no lock. If it commits while a session edit waits on the row, the edit's `deleteMany` then deletes the updated row and recreates it with 0 (lost update). If the edit removed the table, the delay write gets P2025 and returns 404 `NOT_FOUND` (acceptable).
- Fix: carry the column in the rewrite (`const keep = new Map(current.map(r => [r.tableId, r]))`, then `delayMinutes: keep.get(tableId)?.delayMinutes ?? 0`). Optionally lock the session row (`lockSessionsInOrder`) in the delay write. Add an e2e: set delay, PATCH the session with the same `tableIds`, delay kept.

### H2. The forecast on the TV board is nearly invisible (contrast about 1.4:1). See UI-1.

## Medium

### M1. An overdue SCHEDULED match is never clamped to now, so the matches after it keep their published times
`apps/api/src/modules/scheduling/schedule-forecast.ts:57-73`. A SCHEDULED match with nothing LIVE before it gets `at = scheduledAt + delay`, even when that time is in the past. Probe at 09:40: A finished 09:00, B (09:00) not yet started because players are late, C (09:30), 30 min each → `B 09:00, C 09:30` (both in the past). C is hidden by the 5-minute threshold. Realistic values: B ≥ 09:40, C ≥ 10:10. This is the most common way a table runs late (a late call). The forecast only reacts once B goes LIVE.
- Fix: for SCHEDULED matches, `at = max(at, nowMs)` (at least for the first not-started match of the table), so the chain is pushed. This extends D6 the same way the LIVE clamp already does. Unit cases: overdue first match, chain after it.

### M2. A match started out of order breaks the queue
Same loop. The LIVE branch overwrites `prevEnd` without regard for the SCHEDULED matches before it. Probe at 09:30: A done 09:00, B (09:00) skipped, C LIVE since 09:25 for 40 min, D (10:00) → `B 09:00 (table busy until 10:05), D 10:05` (B's 30 min ignored, realistic ≥ 10:35). Desks often call the next match while a player is missing.
- Fix: treat every not-started SCHEDULED match as waiting for the table. First set the table-free time from the finished/LIVE matches (max over LIVE ends, or the last finished), then lay out the SCHEDULED matches in `orderInSession` order from there. At least never forecast a SCHEDULED match before the end of a LIVE match on the same table.

### M3. A manual "Kết thúc trận" at an undecided score frees the table while play continues, and later saves keep it
`match-play-end.ts:9-13` keeps `current` when the match was not decided before. `match-play-end.test.ts` "keeps a manual finish of an undecided match" pins this. `schedule-forecast.ts:39-40` then counts the LIVE match as finished and drops it from `liveOnTable`. Probe: A LIVE, finish pressed by mistake at 09:05, now 09:10 → next match `early: true, 09:10` ("có thể vào sớm") on public pages and the board while A is still being played. Games 3 and 4 saved afterwards keep the stamp, and the deciding save keeps the old 09:05 instead of the real end. The only fix today is a manual "Hủy kết thúc". In the drawer that button is stale (M4).
- Fix: when `current !== null` and the before-games were undecided, a save that adds a finished game means play went on. Clear the stamp, or restamp to `now` when the new games decide the match. A retirement at 1-1 still works (no more game rows get saved after it). Optional: add a confirm (useConfirmAction) on the board and drawer button.

### M4. The drawer's finish button shows a stale label after it is used (UI, see UI-2)

### M5. Match-card head at 390 px: the forecast squeezes the title (UI, see UI-3)

## Low
- L1. Caching. `getSchedule` and `getMatch` (`apps/client/src/lib/public-data.ts:54-66`) do not carry `tags.settings()`, so switching `schedule.liveForecast` off leaves forecasts on those cached pages until the matchday TTL. `match.finish` and `match.saveProgress` tag only the finished match's detail page, so the next match's detail forecast refreshes only by TTL. This is stated as a risk in the spec. Cheap fix: add `tags.settings()` to both fetches.
- L2. `MatchFinishService.write` (`match-finish.service.ts:32-34`) does not refuse a voided LIVE match, unlike the other match writes (`assertResultEditable`, `openForPoints`). It is harmless (the forecast excludes voided matches) but inconsistent. Add `if (m.isVoided) throw matchStateInvalid(...)`.
- L3. `MatchDurationService.apply` (`match-duration.service.ts:101-108`) skips `SchedulingService`'s `draw.status !== 'PUBLISHED' || isVoided` refusal. An override on a voided or draft match is stored and audited. Mirror the guard.
- L4. Quick create (`session-quick-create-modal.tsx`): (a) No check against sessions that already exist on that date. A user who already created "S01 Sáng 07:30" gets a second overlapping morning session on the same tables. The API has no overlap rule, so only the modal can warn: list that day's sessions and untick presets whose start time is taken. (b) `onCancel={close}` while `busy`: closing mid-loop keeps creating, but `onCreated` is never called, so the list is not reloaded. Disable close while busy. (c) A venue with 0 active tables creates sessions with no tables. Re-running is idempotent through `SESSION_CODE_EXISTS` (good).
- L5. Session form presets: the hidden `nameEn` stays "Morning" after the user renames a preset-filled session in create mode. Clear `nameEn` when `name` is edited away from the preset name.
- L6. Sessions that run past midnight lose the forecast at 00:00 in the event timezone (`schedule-forecast-loader.ts:37` compares `session.date` with today). Rare in VN. Document it, or include yesterday's sessions that still have LIVE or SCHEDULED matches.
- L7. `schedule-forecast.e2e-spec.ts` and `forecast-world.ts` compute "today" once at setup. A run that crosses midnight in the event timezone (17:00 UTC for VN) would flake.
- L8. The TV `.forecast` font-size override relies on CSS bundle order between two module classes of equal specificity (`venue-board.module.css` vs `match-forecast-text.module.css`). Use `.board .forecast` or a size prop (see UI-1).
- L9. `revalidation/match-tag-builders.ts` has a double blank line (l.13-14) and a trailing blank line. Cosmetic.

## UI findings (by hand; the skill was not callable; no browser run per instructions)
- **UI-1 (High).** `match-forecast-text.module.css` sets `color: var(--color-text-muted)` (#404040). `venue-board.tsx:53` passes only `className={styles.forecast}`, which sets size and weight but no colour. So on the TV board (`.board` background `--color-data` #0F285D, text `--color-surface`) the forecast is #404040 on navy: about 1.4:1, unreadable from across a hall. Siblings (`.ahead`, `.when`) inherit the white board colour. Fix: `.board .forecast { color: inherit; }` (or `var(--color-live)` for `early`), or a `tone="onDark"` prop. Also at 1920 roomy (≤4 tables, 28 px meta): "có thể vào sớm · 14:35" with `white-space: nowrap` in the `auto` `.when` column takes about 330 of about 416 px and squeezes the player names (`overflow-wrap: anywhere`). Allow wrapping on the board, or show only "≈14:35" plus a short early marker.
- **UI-2 (Medium).** `match-drawer-body.tsx:172` passes the base copy `detail` to `MatchActionBar`. `use-score-draft-state.ts:20-21` moves the base only when `latest.version > detail.version`, and finish/unfinish never bump the version. Result: in the results drawer, after "Kết thúc trận" the toast says done but the button still says "Kết thúc trận" (a second click POSTs again, idempotent). "Hủy kết thúc" cannot be reached until the drawer remounts or something bumps the version. Same trap as P30e. Fix: give the button `latest.finishedAt` (pass `finishedAt` to `MatchActionBar` from `latest`), or patch the base from the response (`setBase(b => ({ ...b, finishedAt: res.data.finishedAt }))`). The board card is fine (it reads the list query).
- **UI-3 (Medium).** `match-card.tsx:50`: the forecast span goes into `.status` (`flex-shrink: 0`, children nowrap). At 390 px with "Bàn 3" + "15/03 14:00" + "có thể vào sớm · 14:35", `.status` is about 260 of about 334 px. The left "Trận #12 · Đơn nam U15 · Vòng 1/16" wraps to 4-5 lines. The checklist item "wraps no worse than a long table chip" fails. Fix: put the forecast on its own line under the head (or in `.foot`), or let `.status` wrap. The same applies to account cards (they use `MatchCard`).
- UI-4 (Low). Checklist deviations: the override shows as `Typography.Text` "Thời lượng riêng N phút", not a `Tag "{n} phút"`; the delay field sits in the card body, not `extra`, and has no `addonAfter "phút"`; the drawer finish button is not `disabled={actions.busy}`, so it can be clicked during a score save. They work; align with the checklist or update the checklist.
- UI-5 (Low). Early forecasts always show, even 1 minute early ("có thể vào sớm · 13:59" for 14:00). This follows `isForecastWorthShowing`, but early could also respect the 5-minute threshold.
- OK: the admin board at 1920 with 8 tables (delay field `width: 96`, small; forecast line plus green tag; LIVE lines get the finish button next to start/open; the grid columns are unchanged). The quick-create entry appears in both the session menu and the empty state, `canUpdate`-gated. The duration clock button appears only on `movable` (SCHEDULED, editable) slots, with an aria-label. Client i18n parity: vi/en `match.forecast.expected|early` (parity test green). The meta row uses `display: block`. With the setting off, no DOM changes in the client (component returns null).

## Focus checklist
1. Forecast: per-table ordering, walkover/BYE skip, LIVE overrun clamp, delay, other days, switch off (one settings read; no `forecast` key) are correct. Gaps: M1, M2, M3, L6. Team ties: duration uses rubbers × format and the tie is never auto-stamped (officialAt fallback), OK.
2. D6: no new write of `scheduledAt` except the duration override (planning, via `recomputeSessionTimes`, bumps `scheduleVersion`). OK.
3. finishedAt lifecycle: stamped by the finish route and the deciding game (save-progress and point log); cleared by take-back, un-start, reopen and cascade (`RESET_DATA`). OK apart from M3. No interaction problem with the 04c-1 desk sync or the N4 guard.
4. Routes: permissions as specified (`matches.update` + umpire scope / `tournaments.update` / `matches.amend` / `tournaments.list`); no version on finish (by design); duration uses scheduleVersion plus the full schedule lock order; audits present plus admin labels; route-tag rules for the 4 writes; `cache-tags.ts` exports unchanged (cache-tags-coverage green). Delay: H1 plus the race.
5. Migration `20261207130400`: additive. CHECKs are NULL-safe (`IS NULL OR 1..600`; delay is NOT NULL DEFAULT 0). The applied checksum equals sha256 of the file (`6a9b45de…`). `rehearse-v4b-rollback.mjs` PASS (in-tx).
6. Quick create: all active venue tables, idempotent by code; L4.
7. Rules: all changed files < 200 lines (max 187), kebab-case, no deleted code (cache-tags builders moved, exports kept).

## Tests (HEAD 4fca6ea, `_test` DB verified)
- `pnpm turbo run lint typecheck test --filter '...[main]' --continue`: 23/24 tasks green. Lint and typecheck green. api 279 files / 1710 tests passed (1 skipped; the known session-lifecycle red did not appear), shared 373, client 439, worker 142, ranking-engine 43, admin 300/300. competition-engine 2 failed: wall-clock perf tests (`group-placement-properties`, `group-place-unit-exchange`) under parallel load. Rerun alone: 14/14 passed (known flaky, no engine file touched).
- Targeted API e2e (schedule-forecast*, match-finish-and-duration, match-reopen*, scheduling*, auto-schedul*, match-progress*, live-point*, cache-tags-coverage, public-schedule, public-matches, public-account-matches): green. The vitest path filters matched a superset: 195 files / 1204 tests passed.
- Probe: scratch `forecastTable` runs for M1, M2, M3 (outputs quoted above).
- Not run: browser specs (per instructions). Lead to run `table-board.browser.mjs`, `umpire-score-entry.browser.mjs` (UI-2 will not show there unless the mock enforces no version bump), and client `schedule` / `matchday-refresh-and-board` at 390 and 1920 for UI-1 and UI-3.

## Recommended actions (priority)
1. H1: keep `delayMinutes` in `replaceSessionTables`, plus an e2e.
2. UI-1: board forecast colour and wrapping.
3. UI-2: drawer finish button reads `latest.finishedAt`.
4. M1, M2: clamp SCHEDULED to now and lay the queue out after LIVE ends, plus unit cases.
5. M3: clear or restamp a manual undecided finish on the next game save.
6. UI-3: forecast on its own line in the match card.
7. L1-L5 as time allows.

## Unresolved questions
- M1 and M2 extend D6's formula (clamp to now for not-started matches; queue after out-of-order LIVE). Does the lead/owner accept that as a "stated extension" like the LIVE clamp?
- M3: should "Kết thúc trận" ask for confirmation, given it immediately shows "có thể vào sớm" publicly?
- L6: do any events have evening sessions past midnight?

## Re-review (fix round 1)

Range `2db93cb..1f625b2` (code `97553fa`). Test DB `kamito_tt_w1p39_test` (verified with `db:print-target`).

### Score: 9/10
Every High and Medium finding is fixed or closed by a lead decision. No regression found. What is left is Low.

### Earlier findings
- **H1 fixed.** `replaceSessionTables` keys the old rows by `tableId` and carries `umpireUserId` and `delayMinutes`. A reorder keeps both, because the order comes from the new `tableIds` index. A removed table loses its row, and a re-added table starts at 0. The delay write now takes `lockSessionsInOrder` first. Session update takes SubEvent→Session and the umpire write takes `lockScheduleScope`, so no lock cycle is possible. The delay tx locks only the session and then updates the EST row without an FK change, so it needs no KEY SHARE. After the wait, the delay's `findFirst` sees the recreated row, so the lost update is gone. The new e2e `session-table-delay-kept` covers rename, remove and re-add.
- **H2 / UI-1 / L8 fixed.** `.board .forecast` (0,2,0) beats the text component's `.forecast` (0,1,0) whatever the bundle order. It uses `color: inherit` (white on navy) and `white-space: normal`. `max-width: 9em` caps the `auto` `.when` column's max-content, so at 1920 with 4 tables the player names keep their width. On the board, "early" no longer has its own colour. That is acceptable.
- **M1 / M2 fixed (accepted D6 extension).** A property-style scratch run over 200k random queues checked these: 1 to 8 matches; OFFICIAL, LIVE and manually finished matches; walkovers and BYEs with and without a start; delays 0 to 60; rest 0 to 15; now up to 6 h in. Not one violation was found for any of the following:
  - No forecast for a non-SCHEDULED match.
  - Every SCHEDULED match with a time gets a forecast.
  - No forecast before now.
  - Forecasts follow the queue order.
  - No overlap on one table.
  - No forecast before any LIVE end (overrun pushes the queue).
  - No match earlier than `scheduledAt + delay` unless it is `early`.
  - `early` only when nothing is LIVE and the time is before `scheduledAt`.
  Examples: 09:40 → B 09:40, C 10:10. Out-of-order at 09:30 → B 10:05, D 10:35 (the same with +15 delay). Early at 08:50 → B 08:50 early, C 09:30. Overrun → B 09:20. A manual finish frees the table (B 08:55 early).
- **M3 closed by decision.** Popconfirm on "Kết thúc trận". `onPopupClick` and `onConfirm` stop propagation, so clicks in the portal do not bubble to a parent row. Today the button is only used in the board card and the drawer. "Hủy kết thúc" has no confirm. The stamp is kept, as decided.
- **UI-2 fixed.** The drawer passes `latest.finishedAt`. `finishedAt !== undefined` wins over `row.finishedAt`. `disabled={actions.busy}`.
- **UI-3 fixed.** The forecast now sits on its own `.forecastLine` row. `:empty` hides the line when the text component returns null. The 4 snapshot updates only add that empty div to SCHEDULED cards, so they are legit.
- **L1 fixed (partly).** A single `settings` tag on `getSchedule` and `getMatch` is one tag, not an enqueue per event. It matches the other public fetches. `content.write` also emits `settings`, so an article save now marks schedule and match pages stale too. That is cheap and on-demand. Finish/unfinish adds the later SCHEDULED matchNos of the table: one indexed query, bounded by the table queue.
- **L2 / L3 fixed**, with e2e coverage. Legit cases still pass (a published, non-voided SCHEDULED match; a LIVE non-voided finish).
- **L4 fixed.** `taken` compares `YYYY-MM-DD` with the view's `date`, and `HH:mm` with `instantToHhmm`, so the formats match. Close is blocked while busy (mask, Esc, X, Cancel), and an error shows when the venue has 0 tables. **L5 fixed.** `onValuesChange` does not fire for the preset's own `setFieldsValue`. **L7 / L9 fixed. L6** is a documented limitation.
- **UI-5 decision.** `isForecastWorthShowing` now applies the 5-minute threshold to early forecasts too. Late forecasts under 5 minutes were already hidden before this round, so the only change is that "có thể vào sớm" under 5 minutes is hidden. Acceptable: a 1 to 4 minute gain is noise.

### Remaining (Low)
- R1. The finish tag refresh covers only matches with `orderInSession >` the finished match. With M2, an earlier SCHEDULED match that was skipped also gets a new forecast, but its detail page waits for the TTL. These paths also leave later-match detail pages on the TTL: the auto-stamp of the deciding game (save-progress, point log), start, and confirm. The schedule pages are fine (`t.schedule`). Fix if wanted: the same `later` lookup (no `gt` filter) in progress and confirm.
- R2. M1 side effect: a SCHEDULED match of an earlier session today that is never played (postponed, left on the table) now shows "dự kiến <now>" all day. Before, it showed nothing. On cached public pages, that "now" freezes until the matchday TTL. Consider limiting the clamp to sessions that have started and not ended, or hiding forecasts for sessions that are past `endTime`.
- R3. Merge with `v4/04c-2` (`f728ee2`): `git merge-tree` shows textual conflicts in `match-action-bar.tsx` (the destructure line and the `MatchFinishButton` line) and in `match-drawer-body.tsx` (the `MatchActionBar` call). The resolution is mechanical: keep both `liveScoringMode` and `finishedAt` / `disabled`. The API is compatible: 04c-2's `<MatchFinishButton row={match} />` and `<MatchActionBar ...>` still type-check, because the new props are optional. `SessionQuickCreateModal.existing` is required, but 04c-2 does not touch `schedule-tab.tsx`, so the merged tree gets 04b's version.
- Carried: UI-4 checklist deviations (left as built).

### Tests (HEAD 1f625b2)
- Targeted API (vitest, real Postgres): 28 files / 178 tests passed. Specs: schedule-forecast*, match-finish-and-duration, session-table-delay-kept, match-reopen*, cache-tags-coverage, public-schedule, public-matches, settings-replica, app-settings-get-many, scheduling*, officials-assignment, matchday-tag-narrowing, permission-coverage, plus the scheduling, sessions and match-results unit tests.
- Lint and typecheck: api, admin, client, shared all green.
- Unit tests:
  - admin, shared and competition-engine: green.
  - client: 78 files / 439 tests passed with test.env. Run without the env, 4 Redis-integration files fail with "REDIS_URL required"; that is an environment issue, not the code.
- Scratch: a forecast property probe (`node --experimental-strip-types` on a copy of `schedule-forecast.ts`).
- Not run: browser specs (per instructions). The UI at 390 and 1920 was checked by reading the CSS only.
