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
