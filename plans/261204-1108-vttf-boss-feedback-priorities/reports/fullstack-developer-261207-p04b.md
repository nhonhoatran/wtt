# Phase 04b report: session presets, per-match duration, finish time and live forecast

Worktree `F:/wtt-wt/v4-04b`, branch `v4/04b` (from `v4/04c-1` merge eece179). Not pushed, not merged.
Spec: `phase-04b-schedule-session-presets-match-duration-and-live-forecast.md`.

## Commits
1. docs(plan): ui-consistency checklist for 04b (done by hand, the skill was not callable)
2. feat(db): migration `20261207130400_add_schedule_forecast_columns` + rollback rehearsal script
3. feat(api): forecast, finish, duration, delay, presets (+ shared contract and settings)
4. feat(ui): admin and client screens
5. docs(plan): this report + phase status (final commit; sha in the hand-back)

## What was built
- **Schema** (additive): `Match.finishedAt`, `Match.estimatedMinutesOverride` (CHECK 1..600 or null), `EventSessionTable.delayMinutes` (NOT NULL default 0, CHECK 0..240). Rollback SQL in the migration comment block.
- **Settings** (`packages/shared/src/schedule-settings.ts`, group `event`): `schedule.liveForecast` (false), `schedule.sessionPreset.morning|afternoon|evening` (07:30 / 13:30 / 18:00, `HH:mm`). Contract `schedule-forecast-contract.ts`: `MatchForecast`, `isForecastWorthShowing` (5 min threshold, `early` always shown), body schemas, `SessionPresetView`. `PublicMatchCard.forecast?` (account list inherits it through `PublicPlayerResult`, so `public-account-views.ts` is untouched).
- **Duration**: `matchDurationMinutes` = `estimatedMinutesOverride ?? <old expression>`; `DURATION_SELECT` carries the column, so timeline, auto-schedule and conflicts agree. `PUT /admin/matches/:id/duration` (`tournaments.update`): schedule locks like `SchedulingService`, `expectedScheduleVersion` (409 `SCHEDULE_VERSION_CONFLICT`), SCHEDULED matches only, `recomputeSessionTimes`, `scheduleVersion` +1, audit `match.duration.set`, tags `match.duration`.
- **Forecast**: pure `schedule-forecast.ts` (`forecastTable`) + `ScheduleForecastService.forSessions` (one settings query when off, then sessions of today in `event.timezone`, one match query). Attached on admin `listForEvent`, public schedule (board and `/info` share the query), public list (not for `completed`) and detail, account matches. Key omitted when off (`withForecast`).
- **Finish**: `POST|DELETE /admin/matches/:id/finish` (`matches.update` + `assertMayWrite`, umpire own table, 403 `MATCH_NOT_ASSIGNED`), LIVE only, idempotent, no version bump, audit `match.finish`/`match.unfinish`, tags `match.finish`. The deciding game also stamps `finishedAt` inside `applyProgressGames` (covers save-progress and the point log); a take-back (undo / desk correction) clears it again; a manual finish at an undecided score survives later saves (`match-play-end.ts`). un-start and reopen (reopened match and cascade resets) clear it.
- **Delay**: `PUT /admin/events/:eventId/sessions/:sessionId/tables/:tableId/delay` (`matches.amend`), 0..240, audit `session.table.delay.set`, tags `session.tableDelay`; `delayMinutes` added to the session view tables.
- **Presets**: `GET /admin/session-presets` (`tournaments.list`) returns Sáng/Chiều/Tối with start times and a code suffix (SANG/CHIEU/TOI).
- **Admin UI**: preset buttons in the session form (create mode; `nameEn` carried as a hidden field), "Tạo nhanh 3 buổi…" in the session menu and the empty state (one `POST /sessions` per ticked preset, codes `D{DD}{MM}-SANG|CHIEU|TOI`, per-preset result tags, a taken code does not stop the others), "Thời lượng riêng" clock button in a placed grid cell + modal, board card: "Dự kiến HH:mm" + "Có thể vào sớm", "Kết thúc trận"/"Hủy kết thúc" on LIVE lines, "Bàn trễ (phút)" field (desk roles), "Trễ +N phút" tag; drawer action bar has the finish button; audit labels.
- **Client**: `MatchForecastText` in match card, match meta row ("Giờ" row) and TV board rows; i18n `match.forecast.expected|early` vi/en; renders nothing when absent/under threshold.
- **cache-tags.ts** was exactly 200 lines: the schedule/match builders moved to `revalidation/match-tag-builders.ts` (now 179), then the 3 new mutations added. Route coverage entries for the 4 new write routes.

## Decisions (open options, recommended picked)
- Q1 threshold 5 min (lead decision). Q2 finish button also for the umpire: the drawer action bar is shared with the umpire role, so it shows there (`canEnter` gated); the umpire page of 04c-2 can reuse `MatchFinishButton`. Q3 codes `D1503-SANG` (lead decision).
- A LIVE match with `finishedAt` counts as finished for the forecast (frees the table before the result is confirmed; this is the point of the button).
- Early pull is clamped to now (`max(prevEnd + rest, now)`, only when still before `scheduledAt`), otherwise a match finished hours ago would "may start early" at a past time. Walkover/BYE never played are skipped as "previous finished" so an old officialAt does not fake an early finish.
- Duration override only for SCHEDULED matches (a LIVE match overrunning is the forecast's job); no override for walkover/BYE.
- Delay write takes no schedule lock (single row, forecast only) and needs no version.
- Quick create uses all active tables of the event venue (no table picker; edit the session after for fewer).
- `Match.finishedAt` and `estimatedMinutesOverride` are always present on admin match items (additive); only `forecast` is conditional on the switch.

## Deviations from the spec file list
- `reopen-apply.ts`: only `finishedAt: null` in `RESET_DATA`; the reopened match itself is updated in `match-reopen.service.ts` (one more line there). `live-point.service.ts` not edited: the deciding game goes through `applyProgressGames`. `session-header-menu`, `session-toolbar`, `schedule-tab` edited for the quick-create entry. `use-session-presets.ts`, `forecast-text.tsx`, `match-finish-button.tsx`, `match-tag-builders.ts`, `match-play-end.ts` are small extra files. `public-account-views.ts` and `account-matches` response types untouched.
- No code deleted.

## Migration rehearsal (`_test` DB `kamito_tt_w1p39_test`, target verified `_test`)
- `migrate deploy` ok; `migrate diff` "No difference detected"; `migrate status` up to date.
- `node scripts/rehearse-v4b-rollback.mjs`: seeds a LIVE match with finishedAt + override 45, a session table with delay 15 and two AppSetting rows in one tx, runs the rollback SQL, verifies columns, constraints, settings and migration row gone and the match/session-table rows intact, rolls the tx back: PASS.
- `--cycle`: committed rollback with those rows, `prisma migrate deploy` again, rows kept, new columns back to null/0, seed removed: PASS.

## Tests
- New (red on HEAD by construction: routes, columns, exports missing there): `schedule-forecast.test.ts` (12: on time, LIVE overrun -> now, inside estimate, finished early + rest, officialAt fallback, early never in the past, finished-by-button, no early while LIVE, delay +15, walkover, no cascade, no published time), `match-play-end.test.ts` (4), shared `schedule-settings.test.ts` (4), client `match-forecast-text.test.ts` (3), admin `table-board-model.test.mjs` (+1), API e2e `schedule-forecast` (6), `schedule-forecast-account` (1), `match-finish-and-duration` (8); `match-reopen` e2e extended (reopen clears finishedAt).
- e2e proves: off -> no `forecast` key anywhere and on = off + forecast keys only; on -> late LIVE pushes next to now; public schedule/list/detail and admin agree; delay moves forecast, `scheduledAt` rows unchanged; finish -> early; other day -> none; finish idempotent, version unchanged, umpire other table 403, un-start clears, deciding game stamps and take-back clears; duration recomputes later times (+45 min gap), bumps scheduleVersion, stale 409, 0/601/1.5/'x' 422 with `error.fields.minutes`, planner-only, SCHEDULED-only; delay 241/-1 422 with `fields.delayMinutes`, operator ok, umpire 403, foreign table 404; presets follow settings.
- Gate: `pnpm turbo run lint typecheck test --filter '...[main]' --continue`: lint + typecheck green (17/17); tests: api 278 files passed (1 skipped as before), shared 49, client 78, worker 23, ranking-engine 3, competition-engine 48/49: `group-placement-properties` wall-clock perf test failed under parallel load and passed alone on rerun (known flaky, no engine file changed by this phase). Admin `pnpm test` 301/301.
- Targeted API e2e run alone: cache-tags-coverage, public-schedule, public-account-matches, public-matches, match-reopen, all green.

## Browser specs to run (lead; not run by me)
- Admin: `test/browser/table-board.browser.mjs` (card extra lines, new delay field), `umpire-score-entry.browser.mjs` (drawer action bar gets "Kết thúc trận" next to "Hủy bắt đầu"), `session-grid-refresh.browser.mjs`, `auto-schedule.browser.mjs`, `officials-assignment*.browser.mjs`, `phone-score-entry*.browser.mjs`.
- Admin full flow (`vite.full-flow.config.ts`): `tests/admin-full-flow/schedule-and-withdraw.ts`, `auto-schedule.ts` (session form + grid cell with the new clock button; session create body now may carry `nameEn`).
- Client e2e: `schedule.spec.ts`, `matchday-refresh-and-board.spec.ts`, `account-my-matches.spec.ts`, `player-next-match-and-follow.spec.ts`, `event-pages.spec.ts` as smoke (setting off: no DOM change expected).

## Docs note for docs-manager
- `docs/scheduling.md`: § Cài đặt: `schedule.liveForecast`, `schedule.sessionPreset.morning|afternoon|evening`; § Tính giờ trận: per-match override (planning, 1..600, SCHEDULED only, re-times the table, `scheduleVersion`), forecast rules (D6, `max(scheduledAt + delay, previous end)`, LIVE = max(startedAt + duration, now), finished = finishedAt else officialAt, early = prev end + `schedule.minRestMinutes` clamped to now, today's sessions only, event timezone, display threshold 5 min); § Tab Bàn: delay field, "Dự kiến", "Có thể vào sớm", "Kết thúc trận"; quick create "Tạo nhanh 3 buổi" (codes D{DD}{MM}-SANG|CHIEU|TOI, all venue tables).
- `docs/match-results.md`: `POST|DELETE /admin/matches/:id/finish` (LIVE only, idempotent, no version bump, umpire own table), `finishedAt` stamped by the deciding game / cleared by take-back, un-start, reopen; audit `match.finish|unfinish|duration.set`, `session.table.delay.set`.
- `docs/public-site.md`: optional `forecast {at, early}` on match cards (schedule/board, list, detail, account) only while the switch is on; client text "dự kiến HH:mm" / "có thể vào sớm" / "expected" / "may start early".
- `docs/cache-revalidation.md`: new mutations `match.finish` (lifecycle tags), `match.duration`, `session.tableDelay` (schedule tags); `match-tag-builders.ts` split; forecast also drifts with `now`, TTL is the fallback between invalidations.
- `docs/auth-and-rbac.md`: duration `tournaments.update`, delay `matches.amend`, finish `matches.update` (+ umpire scope), presets `tournaments.list`.
- Changelog: "Buổi nhanh Sáng/Chiều/Tối, thời lượng riêng từng trận, giờ dự kiến theo diễn biến" with the rollback SQL in the migration.

## Open items / concerns
- Forecast is derived at read time and depends on `now`; cached public pages show the value at render time until the next tag or TTL (stated risk in the spec).
- Player-busy forecast (same player on another table) and SMS/Zalo are the spec's follow-ups, not done.
- The forecast query adds one settings read per call to the hot admin board poll (15 s); no extra query for matches when off.

## Fix round 1 (review `code-reviewer-261207-p04b.md`, 7/10)
- **H1**: `replaceSessionTables` carries `delayMinutes` over for tables that stay (removed table: delay goes with the row; re-added: 0). The delay write now locks the session row (`lockSessionsInOrder`), so a concurrent session edit cannot swallow it. e2e `session-table-delay-kept` (rename keeps both delays, table removed loses its delay, re-added starts at 0).
- **H2 / UI-1 / L8**: on the TV board `.board .forecast` inherits the board colour, may wrap, `max-width: 9em` right-aligned (the `auto` column no longer grows to the nowrap width, so player names keep their space at 1920 with 4 tables); font size now set by that one selector (no bundle-order dependency).
- **M1 / M2** (accepted extensions of D6, documented in `forecastTable`): a SCHEDULED match never forecasts before now (also pushes the chain behind it); the table is "free" after every LIVE end and every finished end, and the SCHEDULED matches queue in order from there (a match started out of order delays the skipped ones, later ones follow). Unit tests: the 09:40 example (B 09:40, C 10:10) and the out-of-order case (B 10:05, D 10:35).
- **M3 / Q2** (decision): "Kết thúc trận" asks first (Popconfirm: the table will show as free publicly). A manual finish at an undecided score means play is over with results pending: the stamp is kept, later saves keep it (as before; documented, test unchanged). Hủy kết thúc has no confirm.
- **UI-2 / UI-4**: `MatchActionBar` has a new optional prop `finishedAt` (the drawer passes `latest.finishedAt`), and `MatchFinishButton` takes optional `finishedAt` and `disabled` (the bar passes `actions.busy`). No signature break: both are optional; `row` prop unchanged (04c-2 can keep using it). Checklist deviations (override text instead of Tag, delay field in the body) left as built, checklist unchanged.
- **UI-3 / M5**: the forecast on a match card moved out of `.status` into its own right-aligned line under the head (`.forecastLine`, hidden when empty); account cards use the same card.
- **L1**: `getSchedule` and `getMatch` carry `tags.settings()`, so the settings change path (`settings.update`) refreshes them when `schedule.liveForecast` flips (no new enqueue code needed); finish/unfinish adds the matchNos of the later SCHEDULED matches of the table to the tag context so their match pages refresh too.
- **L2**: finish refuses a voided match (409 `MATCH_STATE_INVALID`). **L3**: duration refuses voided matches and unpublished draws (409 `MATCH_NOT_SCHEDULABLE`). e2e added.
- **L4**: quick create lists the sessions already on that day (info alert), disables presets whose start time is taken, blocks close while creating (mask/Esc/X/Cancel), and shows an error instead of creating when the venue has no active tables; `existing` is a new required prop of `SessionQuickCreateModal` (new component, only `schedule-tab` uses it).
- **L5** (decision): editing the name of a preset-filled session clears the hidden English name (a stale "Morning" would describe another session); editing back does not restore it.
- **L6** (known limitation, recorded): sessions that run past midnight lose their forecast at 00:00 in the event timezone (the loader compares `session.date` with today); not handled, VN events do not run past midnight.
- **L7**: forecast e2e re-aligns the session to today before every test. **L9**: blank lines tidied in `match-tag-builders.ts`.
- **UI-5** (decision): the forecast, late or "có thể vào sớm", is shown only when it differs from the published time by at least 5 minutes (`FORECAST_SHOW_MIN_DIFF_MINUTES`); `isForecastWorthShowing` no longer special-cases `early`. The API still sends `early: true` for any real early pull; only the display threshold changed. Shared and client tests updated.
- Signature changes: none breaking. Added optional `MatchActionBar.finishedAt`, optional `MatchFinishButton.finishedAt` / `disabled`; `isForecastWorthShowing` behaviour change (early below 5 min is hidden).

## Fix round 2

- **R2** (lead decision): the "not before now" clamp of a not-started SCHEDULED match applies only to a session that is running now (session start <= now <= end, wall-clock in `event.timezone`; no end time = open-ended). A session of today that has already ended keeps the published time ("dự kiến" equals the published time, so nothing extra is shown). Implemented as `ForecastOptions.clampToNow` (default true, so existing callers are unchanged); `ScheduleForecastService` computes it per session (`isRunning`). The LIVE-over-estimate clamp is unchanged.
- Tests: unit "clampToNow false keeps the published time / true moves to now"; e2e "ended session keeps published times, running one moves a late match to now" (state reset explicitly in the test).
- **R1** accepted as known. **R3** resolved by the lead at merge.
- Signature changes: none (optional `clampToNow` only).
