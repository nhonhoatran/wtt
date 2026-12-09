# Phase 04b — Session presets, per-match duration, finish time and live forecast (D6) (Wave V4, group V4-B)

**Status: merged into main `e7870f5` (2026-12-08); V3/V4 integration gate GREEN (`tester-261207-v34-integration-gate.md`), subsequent V5/V8/V9 regression recorded** · **Schema migration: YES** (small, additive: `Match.estimatedMinutesOverride`, `Match.finishedAt`, `EventSessionTable.delayMinutes`)
Cook: `/ck:cook --parallel f:\wtt\plans\261204-1108-vttf-boss-feedback-priorities\phase-04b-schedule-session-presets-match-duration-and-live-forecast.md`
Blocked by: V4-A (04a, 04c-1): shares `draws-and-matches.prisma`, `match-card.tsx`, client i18n, public contract/serializer, `match-progress.service.ts`, `reopen-apply.ts`. Runs alone in V4-B.

## Context Links
- Plan **D6** (verbatim rules: `scheduledAt` never auto-changes; forecast = `max(scheduledAt, previous expected end)`; LIVE end = `startedAt` + duration; finished = `finishedAt` else `officialAt`; early = previous end + `schedule.minRestMinutes`, label "có thể vào sớm"; desk "trễ +N phút" per table; shown on TV board, public pages, player schedule with "dự kiến"). Gap analysis B4.
- Docs: `docs/scheduling.md` (§ Tính giờ trận, § Cài đặt, § Tab Bàn, § Revalidate), `docs/match-results.md` (lifecycle, un-start, reopen), `docs/public-site.md` (§ Bảng TV, § Lịch thi đấu của tôi, `formatMatchTime`), `docs/cache-revalidation.md`.
- Code (verified): `apps/api/src/modules/scheduling/{session-timeline.ts (recomputeSessionTimes), match-duration.ts (DURATION_SELECT, matchDurationMinutes), auto-schedule-data.ts:84, schedule-conflict.service.ts:35, schedule-tx.ts, schedule-locks.ts}`; `apps/api/src/modules/sessions/{admin-sessions.controller.ts (35 l.), sessions.service.ts (193 l.), session-view.ts}`; `apps/api/src/modules/matches/match-query.service.ts` (`listForEvent`); `apps/api/src/modules/match-results/{match-progress.service.ts (unStart), reopen-apply.ts, match-write-scope.ts}`; `apps/api/src/modules/public-competition/{public-schedule.query.ts, public-matches.query.ts, public-match.serializer.ts}`; `apps/api/src/modules/public-account/matches/account-matches.service.ts`; `packages/shared/src/{tournament-settings.ts (171 l., schedule.minRestMinutes), public-competition-contract.ts, public-account-views.ts (PublicAccountMatch)}`; admin `pages/event-hub/{session-form-modal.tsx, session-header-menu.tsx, session-grid-cell.tsx (144 l.), table-board-card.tsx, table-board-model.ts, schedule-types.ts}`, `pages/results/match-action-bar.tsx`; client `components/matches/{match-card.tsx, match-meta-row.tsx}`, `components/schedule/{venue-board.tsx, venue-board-model.ts}`, `components/account/my-matches-section.tsx`, `lib/format-date-time.ts`.

## Overview
Priority P1 · Effort ~3 d. (1) Quick session creation Sáng/Chiều/Tối with configurable start times. (2) Per-match duration override for planning. (3) Real finish time (`finishedAt`) and a per-table "trễ +N phút". (4) Display-only **forecast** per scheduled match, behind `schedule.liveForecast` (off).

## Key Insights
- `recomputeSessionTimes` already derives `scheduledAt` from durations on **planning** edits only; D6 forbids live progress from moving it → forecast is computed on read, never written.
- The duration override is a planning input: it goes through `matchDurationMinutes` (one function used by timeline, auto-schedule and conflicts) → one-line change keeps all three consistent; null = format estimate (today).
- `finishedAt` is set by an explicit "Kết thúc trận" (umpire or desk) and cleared by un-start/reopen; absent → `officialAt` (D6). It does **not** bump `Match.version` (no false conflicts, same as umpire assignment).
- A LIVE match running over its estimate must push the next forecast to at least "now", else the forecast is already in the past: expected end = `max(startedAt + duration, now)` (stated extension of D6).
- Early pull only for the first SCHEDULED match right after an actually finished match on a table with nothing LIVE; later matches never move earlier than `scheduledAt + delay` (no cascading early promises).

## Requirements
- Settings (new file `schedule-settings.ts`, group `event`): `schedule.liveForecast` boolean false; `schedule.sessionPreset.morning` `'07:30'`, `.afternoon` `'13:30'`, `.evening` `'18:00'` (text, `^([01]\d|2[0-3]):[0-5]\d$`).
- `estimatedMinutesOverride` 1–600 or null; `delayMinutes` 0–240 (default 0); CHECKs in SQL.
- Forecast only for sessions whose date is today in the event timezone; other days → none. Output per match `{ at: ISO, early: boolean }`; UI shows it when `early` or `|at − scheduledAt| ≥ 5 min` (`FORECAST_SHOW_MIN_DIFF_MINUTES`).
- Copy: admin "Dự kiến {HH:mm}", Tag "Có thể vào sớm", field "Bàn trễ (phút)", button "Kết thúc trận" / "Hủy kết thúc"; client vi `match.forecast.expected` "dự kiến {time}", `match.forecast.early` "có thể vào sớm"; en "expected {time}", "may start early".

## Architecture
```
pure  scheduling/schedule-forecast.ts   forecastTable(queue, {now, delayMinutes, minRestMinutes}) → Map<matchId,{at,early}>
db    scheduling/schedule-forecast-loader.ts  loadForecasts(db, sessionIds, now): setting off → empty; today's sessions only;
      matches (non-voided, DURATION_SELECT + status/startedAt/finishedAt/officialAt/scheduledAt) + table delays
reads admin listForEvent · public schedule (board, /info) · public matches list/detail · account matches  → `forecast?`
writes POST|DELETE /admin/matches/:id/finish · PUT /admin/matches/:id/duration · PUT .../sessions/:sid/tables/:tid/delay · GET /admin/session-presets
```
forecastTable (per table, `orderInSession` asc):
```ts
let prevEnd: number|null = null, prevActual = false; const liveOnTable = queue.some((m) => m.status === 'LIVE');
for (const m of queue) {
  const dur = zeroDuration(m) ? 0 : m.minutes * MIN;
  if (m.status === 'OFFICIAL') { prevEnd = t(m.finishedAt ?? m.officialAt) ?? (t(m.startedAt ?? m.scheduledAt)! + dur); prevActual = true; continue; }
  if (m.status === 'LIVE') { prevEnd = Math.max(t(m.startedAt)! + dur, now); prevActual = false; continue; }
  if (!m.scheduledAt) continue;
  const base = t(m.scheduledAt)! + delay * MIN; let at = base, early = false;
  if (prevEnd !== null && prevEnd > base) at = prevEnd;
  else if (prevEnd !== null && prevActual && !liveOnTable && prevEnd + rest * MIN < t(m.scheduledAt)!) { at = prevEnd + rest * MIN; early = true; }
  out.set(m.id, { at, early }); prevEnd = at + dur; prevActual = false;
}
```

## Related Code Files
- **Create:** migration `<ts>_add_schedule_forecast_columns/migration.sql`; `packages/shared/src/schedule-settings.ts`; `apps/api/src/modules/scheduling/{schedule-forecast.ts, schedule-forecast.test.ts, schedule-forecast-loader.ts, match-duration.controller.ts, match-duration.service.ts}`; `apps/api/src/modules/match-results/match-finish.service.ts` (+ routes in `admin-match-results.controller.ts`); `apps/api/src/modules/sessions/{session-table-delay.service.ts, session-presets.ts}`; `apps/api/test/{schedule-forecast.e2e-spec.ts, match-finish-and-duration.e2e-spec.ts}`; admin `pages/event-hub/{session-preset-buttons.tsx, session-quick-create-modal.tsx, match-duration-modal.tsx, table-delay-field.tsx}`; client `components/matches/match-forecast-text.tsx`
- **Modify:** `packages/db/prisma/schema/{draws-and-matches.prisma, sessions.prisma}`; `packages/shared/src/{app-setting-registry.ts, public-competition-contract.ts (forecast?), public-account-views.ts (forecast?), index.ts}`; `apps/api/src/modules/scheduling/{match-duration.ts, scheduling.module.ts}`; `apps/api/src/modules/sessions/{admin-sessions.controller.ts, session-view.ts, sessions.module.ts}`; `apps/api/src/modules/match-results/{admin-match-results.controller.ts, match-progress.service.ts (unStart clears finishedAt), reopen-apply.ts (clears finishedAt), match-results.module.ts}`; `apps/api/src/modules/matches/{match-query.service.ts, match-view.ts}`; `public-competition/{public-schedule.query.ts, public-matches.query.ts}`; `public-account/matches/account-matches.service.ts`; `apps/api/src/modules/revalidation/cache-tags.ts` (`match.finish`, `session.tableDelay`, `match.duration` → schedule tags); if 04c-1 landed: `apps/api/src/modules/live-scoring/live-point.service.ts` (set `finishedAt` when the deciding game is saved); admin `pages/event-hub/{session-form-modal.tsx, session-header-menu.tsx, session-grid-cell.tsx, table-board-card.tsx, schedule-types.ts}`, `pages/results/{match-action-bar.tsx, match-types.ts}`, `resources/audit-logs/audit-log-labels.ts`; client `components/matches/{match-card.tsx, match-meta-row.tsx}`, `components/schedule/{venue-board.tsx, venue-board-model.ts}`, `components/account/my-matches-section.tsx`, `i18n/{vi,en}.json`
- **Delete:** none · **Must not touch:** `session-timeline.ts` logic (only via `matchDurationMinutes`), `sessions.service.ts` (193 l., new files instead), stream (04a) and umpire UI (04c-2) files.

## Implementation Steps
1. **ui-consistency:finding-patterns** on session form/menu, grid cell actions, table board card, results action bar, public match card/meta row, venue board, account matches.
2. Schema + migration (CHECKs `Match_duration_override_check`, `EventSessionTable_delay_check`) + rollback comment; apply on `_test`; rehearse rollback.
3. Settings file + registry spread. `matchDurationMinutes`: `m.estimatedMinutesOverride ?? <current expression>`; `DURATION_SELECT` adds `estimatedMinutesOverride: true`.
4. Pure `schedule-forecast.ts` + unit tests (cases below); loader with one query per call (sessions → event tz → today filter).
5. Writes: finish `POST` (LIVE, effective-umpire scope via `assertMayWrite` read path; `UPDATE … SET "finishedAt"=now() WHERE id=$1 AND status='LIVE' AND "finishedAt" IS NULL`), `DELETE` (LIVE only, clears); audit `match.finish` / `match.unfinish`; permission `matches.update`. Duration `PUT` (`tournaments.update`, `expectedScheduleVersion`; schedule lock as `SchedulingService.schedule`, then `recomputeSessionTimes` if the match has a session; bump `scheduleVersion`; audit `match.duration.set`). Delay `PUT` (`matches.amend`; audit `session.table.delay.set`). Presets `GET /admin/session-presets` (`tournaments.list`) → `[{key:'MORNING',name:'Sáng',nameEn:'Morning',startTime}, …]`. un-start/reopen set `finishedAt: null`.
6. Reads: attach `forecast` where listed (admin `ScheduleMatch.forecast?`, `PublicMatchCard.forecast?`, `PublicAccountMatch.forecast?`; optional fields, omitted when off).
7. Admin UI: session form (create mode) `session-preset-buttons.tsx` "Sáng / Chiều / Tối" prefill name, nameEn, startTime; header menu "Tạo nhanh 3 buổi" → `session-quick-create-modal.tsx` (date, checkboxes, tables default = all venue tables) calling the existing `POST /sessions` once per preset, codes `D{DD}{MM}-SANG|CHIEU|TOI`, result list per preset (409 `SESSION_CODE_EXISTS` shown, others continue). Grid cell menu "Thời lượng riêng…" → `match-duration-modal.tsx` (InputNumber phút, "Theo thể thức" clears; warning "Giờ công bố của các trận sau trên bàn sẽ đổi"). Board card: `table-delay-field.tsx` (InputNumber 0–240, desk roles), "Dự kiến HH:mm" + Tag "Có thể vào sớm" on next/then when on, "Kết thúc trận" on LIVE rows. Drawer action bar: "Kết thúc trận" / "Hủy kết thúc" for LIVE.
8. Client: `match-forecast-text.tsx` (renders nothing when absent/under threshold) used by match card, meta row, venue board next/then lines, account matches; `formatClock` in event tz.
9. **ui-consistency:verifying** (board at 1920×1080 8 tables, 390 px cards).

## Rollback SQL
```sql
ALTER TABLE "EventSessionTable" DROP CONSTRAINT "EventSessionTable_delay_check", DROP COLUMN "delayMinutes";
ALTER TABLE "Match" DROP CONSTRAINT "Match_duration_override_check", DROP COLUMN "estimatedMinutesOverride", DROP COLUMN "finishedAt";
DELETE FROM "AppSetting" WHERE "key" LIKE 'schedule.sessionPreset.%' OR "key" = 'schedule.liveForecast';
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '<ts>_add_schedule_forecast_columns';
```
Before code rollback with overrides set: run "recompute" (any session edit) so `scheduledAt` returns to format estimates.

## Todo List
- [x] finding-patterns (checklist written by hand) · [x] F tests red · [x] schema/rollback (rehearsed with rows, `scripts/rehearse-v4b-rollback.mjs`) · [x] settings · [x] duration override · [x] forecast pure+loader · [x] finish/delay/presets API · [x] read attach · [x] admin UI · [x] client UI · [x] code review and fix rounds 1–2 (`97553fa`, `ed0bdfa`) · [ ] verifying (ui-consistency:verifying at 1920×1080 with 8 tables and 390 px cards; broad browser gate passed, named visual fixture not signed off) · [x] integration gate on v34/int (GREEN, report `tester-261207-v34-integration-gate.md`)

Report: [fullstack-developer-261207-p04b.md](reports/fullstack-developer-261207-p04b.md) · [code-reviewer-261207-p04b.md](reports/code-reviewer-261207-p04b.md)

## Success Criteria (F = must fail on HEAD)
- **F** `schedule-forecast.test.ts`: on time; previous LIVE overrun → next = now-based; previous finished early (finishedAt) → `early`, at = end + rest; officialAt fallback; delay +15 shifts all scheduled; walkover zero duration; chain never earlier than scheduled+delay after the first.
- **F** `schedule-forecast.e2e-spec.ts`: setting off → no `forecast` key anywhere (admin list, public schedule/list/detail, account) and responses deep-equal to before; on → values; `scheduledAt` unchanged after finish/delay.
- **F** `match-finish-and-duration.e2e-spec.ts`: finish idempotent, version unchanged, umpire other table 403 `MATCH_NOT_ASSIGNED`, un-start clears; duration override recomputes later times and bumps `scheduleVersion`, stale → 409; delay 241 → 422; presets endpoint returns settings.
- Regression: `scheduling*.e2e-spec.ts`, `auto-scheduling.e2e-spec.ts`, `public-schedule.e2e-spec.ts`, `public-account-matches.e2e-spec.ts`, `match-results.e2e-spec.ts`, client unit/e2e board.

## Checks
```bash
cd /f/wtt && : "${PHASE_TEST_ENV:?lead sets the per-phase test env file}" && set -a && . "$PHASE_TEST_ENV" && set +a
pnpm db:print-target; case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/db exec prisma migrate deploy && pnpm --filter @kamito/shared test
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api exec vitest run src/modules/scheduling test/schedule-forecast.e2e-spec.ts test/match-finish-and-duration.e2e-spec.ts test/scheduling.e2e-spec.ts test/auto-scheduling.e2e-spec.ts test/public-schedule.e2e-spec.ts test/public-account-matches.e2e-spec.ts
pnpm --filter @kamito/admin typecheck && pnpm --filter @kamito/client typecheck && pnpm --filter @kamito/client test
```

## Switch
| Key | Default | Read where | Effect |
|---|---|---|---|
| `schedule.liveForecast` | `false` | `schedule-forecast-loader.ts` (all read paths) | On: `forecast` attached + shown; off: payloads identical to today |
| `schedule.sessionPreset.*` | 07:30/13:30/18:00 | presets endpoint | Prefill only |
| `Match.estimatedMinutesOverride` | null | `matchDurationMinutes` | null = format estimate (today) |
| `EventSessionTable.delayMinutes` | 0 | forecast only | 0 = no shift; never touches `scheduledAt` |

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Forecast promises a time players miss | M×M | label "dự kiến", early only right after a real finish; BĐH still calls players (D6) |
| Extra query on hot public reads | M×L | one query per request for today's sessions only; matchday cache TTL |
| Override silently shifts published times | L×M | modal warning; audit; only planning role |
| Stale forecast in cached pages | M×L | tags on finish/delay/duration; TTL fallback |

## Security Considerations
- Finish: same scope as score entry (umpire own match). Delay: desk roles (`matches.amend`). Duration/presets: planning (`tournaments.*`). Public payload adds only times/flags.

## Next Steps
- 04c-2 (umpire UI) next. Follow-up: player-busy forecast (player on another table), SMS/Zalo "sắp tới lượt".

## Unresolved questions
- Q1 Show threshold 5 min? Alternative: 1 min (matches the "Chậm ~N phút" badge).
- Q2 Should desk "Kết thúc" also be offered to UMPIRE on the umpire page (04c-2)? Recommended yes (finish button there).
- Q3 Quick-create codes `D1503-SANG`: OK, or `S01…` continuing the sequence?

## Lead decisions (Session 2 — override defaults above where they differ)
- Show forecast only when it differs from scheduledAt by ≥5 min. Umpire page gets the "Kết thúc trận" button. Session codes like D1503-SANG.
See [decisions](decisions.md).
