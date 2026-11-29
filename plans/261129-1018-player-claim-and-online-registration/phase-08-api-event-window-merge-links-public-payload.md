# Phase 08 — API: event registration window, public event payload, player-merge account links (Wave 1)

Cook: `/ck:cook plans/261129-1018-player-claim-and-online-registration/phase-08-api-event-window-merge-links-public-payload.md`
Blocked by: P01, P02, P03. Parallel with P04–P07, P09–P13.

## File ownership (this phase only)
- `apps/api/src/modules/events/{event-dtos.ts,event-write-data.ts,event-view.ts,event-registration-window.ts (new),event-registration-window.test.ts (new)}`
- `apps/api/src/modules/events/events.service.ts` — **two call-site edits only, net-zero lines** (file is at 200): pass the effective timezone (+ `current` on update) into `toEventFields`
- `apps/api/src/modules/public-events/public-event-detail.query.ts`
- `apps/api/src/modules/players/{player-merge.service.ts,player-merge-preview.ts,player-merge-account-links.ts (new)}`
- `apps/api/test/{event-registration-window,player-merge-account-links}.e2e-spec.ts` (new)
- Must not touch: `sessions/session-time.ts` (import only), `players/{players.service,players.module,player-creation.service}.ts` (P06), `public-event-contract.ts` (P02), `entries/**`, admin module dirs.

## Context Links
- `apps/api/src/modules/events/event-dtos.ts:39-63`, `event-write-data.ts`, `event-view.ts`, `events.service.ts:32-90` (create computes `timezone` at :35; update calls `toEventFields(body)`; timezone change → `reconvertSessionsTimezone` at :79); `public-events/public-event-detail.query.ts:41-117` (draws already filtered to PUBLISHED)
- **Timezone helper to reuse (the schedule's):** `apps/api/src/modules/sessions/session-time.ts` — `zonedTimeToInstant(date, time, timeZone)` (wall clock → UTC, DST-safe), `instantToHhmm(instant, timeZone)`; date part via `todayInTimezone(timeZone, instant)` from `@kamito/shared`. Wall-clock-preserving re-conversion precedent: `sessions/session-timezone.ts` (`reconvertSessionsTimezone`).
- `apps/api/src/modules/players/{player-merge.service.ts,player-merge-preview.ts}`, existing specs `test/player-merge.e2e-spec.ts`, `test/player-merge-concurrency.e2e-spec.ts`
- Lock order `docs/draws-and-groups.md:173-185`

## Consumes (from Wave 0, exact)
- Prisma (P01): `Event.registrationOpensAt DateTime?`, `Event.registrationClosesAt DateTime?` (UTC instants) + CHECK `Event_registration_window_check` (both null or opens<closes); `PlayerClaim` (kind CLAIM_EXISTING|NEW_PROFILE; `playerId` nullable — NULL for pending/rejected NEW_PROFILE; status PENDING|APPROVED|REJECTED|REVOKED|CANCELLED; partial uniques `PlayerClaim_player_approved_key`, `PlayerClaim_user_player_active_key`); `Registration` (playerAId, playerBId?, CHECK A<B, status PENDING|…).
- Shared (P02): `registrationWindowInput` = `{opensDate:'YYYY-MM-DD', opensTime:'HH:mm', closesDate, closesTime}` (wall clock in `Event.timezone`; refine wall opens<closes) `.nullable()`; `AdminRegistrationWindowView = {opensDate, opensTime, closesDate, closesTime, opensAt: ISO, closesAt: ISO}`; `PublicRegistrationWindow {opensAt: string; closesAt: string}` (ISO UTC); `PublicEventDetail.registration?: PublicRegistrationWindow | null`; merge conflict codes `CLAIMED_BY_DIFFERENT_USERS`, `PENDING_REGISTRATION_CONFLICT`.
- Fixtures (P01): `createClaim`, `createRegistration`; kit `PublicAccountKit` (P03); `createEventFixtures`, `createPlayer` (existing).

## Overview
Priority P1. Status: completed. (a) `registrationWindow` on admin event create/PATCH/GET (existing routes; `event.update` tags already refresh `event-<slug>`), entered/returned in the **event timezone** like the schedule (decided 2026-11-29 by user), stored as UTC instants. (b) Public event detail fills `registration`. (c) Merge moves account links of the source to the target inside the merge tx, or refuses.

## Key Insights
- Window DTO: optional `registrationWindow: registrationWindowInput` (all four parts together; `null` clears; absent = unchanged). `event-registration-window.ts` (pure): `windowColumns(input, timezone)` → `{registrationOpensAt: zonedTimeToInstant(opensDate, opensTime, tz), registrationClosesAt: …}`; after conversion opens ≥ closes (DST edge) → 422 `fields.registrationWindow` "Giờ đóng phải sau giờ mở"; `null` → both null. `windowView(row, timezone)` → `AdminRegistrationWindowView` via `todayInTimezone(tz, instant)` + `instantToHhmm(instant, tz)`, or null.
- Effective timezone: create = the `timezone` already computed at `events.service.ts:35` (`body.timezone ?? default setting`); update = `body.timezone ?? current.timezone`. Call sites become `toEventFields(body, { timezone })` / `toEventFields(body, { timezone: body.timezone ?? current.timezone, current })` — line-for-line replacement, file stays 200 lines.
- Timezone change without a window in the PATCH body: keep the wall clock (08:00 stays 08:00), exactly like `reconvertSessionsTimezone` — `toEventFields` re-converts the stored instants `current tz → new tz` when `current` has a window. Window in body + timezone change: body wall clock read in the **new** timezone.
- `diffEventFields`' `comparable()` formats every `Date` as date-only → a window change within the same day would look unchanged and be dropped. Compare `registrationOpensAt/ClosesAt` by `toISOString()` (key-based, in `event-write-data.ts`); audit before/after shows ISO.
- `toEventFields` must strip `registrationWindow` from `...rest` (not a column). DB CHECK violation (Prisma raw error code `23514`) stays as backstop → 422 `fields.registrationWindow`.
- Public payload: `registration = opensAt && closesAt ? {opensAt: iso, closesAt: iso} : null`. Clients derive per-sub-event "closed" from existing `drawKinds`/`hasGroups` (published draws only).
- Merge order already: lock sub-events (of entries) → players FOR UPDATE; account-link rows updated afterwards → global order SubEvent → Player → PlayerClaim/Registration (same as other writers).
- Pending NEW_PROFILE claims have `playerId = NULL` → every claim query filters by `playerId` (source/target) and so ignores them; nothing else changes. Approved NEW_PROFILE claims carry a playerId and follow the claim rules below like any claim.
- Merge rules (`analyseAccountLinks(db, targetId, sourceId): MergeConflict[]` used by preview **and** merge; `moveAccountLinks(tx, targetId, sourceId) → {claimMoves, registrationMoves}`):
  - Claims: source APPROVED by U and target APPROVED by V≠U → `CLAIMED_BY_DIFFERENT_USERS`. Else every source PENDING/APPROVED claim → `playerId = target`; if the same user already has an active claim on target, keep the stronger one (APPROVED > PENDING) and set the other CANCELLED (keeps partial uniques valid).
  - Registrations: only PENDING ones are re-pointed (source → target, re-sorted). Conflict `PENDING_REGISTRATION_CONFLICT` if a re-pointed row would contain target twice, or a player of it already has another PENDING row in that sub-event. Terminal rows keep the source id (history; FK valid since merged players are kept).
- Audit `player.merge` `after` gains `claimMoves: {id, action:'moved'|'cancelled'}[]`, `registrationMoves: string[]`.

## Implementation Steps
1. `event-registration-window.ts` (wall clock ⇄ instants with the session helpers, re-convert on timezone change, view) + `event-registration-window.test.ts` (vitest unit: `Asia/Ho_Chi_Minh` 2026-12-01 08:00 → `2026-12-01T01:00:00.000Z`; `America/New_York` across DST; round-trip view; tz change keeps 08:00; opens==closes after conversion → error); wire into dtos/write-data (strip key, ISO comparable)/view; two `events.service.ts` call sites.
2. Public detail query select + map.
3. `player-merge-account-links.ts`; extend `MergeConflictCode` + `Db` pick in preview; call mover in merge service after pair moves.
4. E2E `event-registration-window.e2e-spec.ts`: create (timezone `Asia/Ho_Chi_Minh`) with `{opensDate:'2026-12-01', opensTime:'08:00', closesDate:'2026-12-10', closesTime:'20:00'}` → DB `2026-12-01T01:00Z`; GET returns same wall clock + ISO; PATCH only `timezone: 'Asia/Tokyo'`→ still 08:00 wall clock, instants shifted, audit diff present; PATCH window same day 08:00→09:30 → saved (ISO comparable); PATCH null clears; opens ≥ closes → 422 `fields`; missing part / `24:00` → 422; public `/api/v1/public/events/:slug` returns ISO `registration` (and `null` when cleared); revalidate job for `event-<slug>` enqueued (probe); RESULTS_OPERATOR PATCH 403; existing session times unchanged by window edits.
5. E2E `player-merge-account-links.e2e-spec.ts`: source claimed by U, target free → moved; both by U → one CANCELLED, one APPROVED on target; U vs V → preview conflict + merge 409 `MERGE_CONFLICT` `issues[].code`; pending (source, X) → (target, X) sorted; pending (source, target) → conflict; pending (source, X) + pending (target, Y) same sub-event → conflict; REJECTED row keeps source; a PENDING NEW_PROFILE claim of U (playerId NULL) is untouched and no conflict; an APPROVED NEW_PROFILE claim on source moves like a normal claim; audit fields present.
6. Existing `player-merge*.e2e-spec.ts`, `events*.e2e-spec.ts`, `public-events.e2e-spec.ts` unchanged and green.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run src/modules/events/event-registration-window.test.ts src/modules/sessions/session-time.test.ts test/event-registration-window.e2e-spec.ts test/scheduling.e2e-spec.ts test/player-merge-account-links.e2e-spec.ts test/player-merge.e2e-spec.ts test/player-merge-concurrency.e2e-spec.ts test/events.e2e-spec.ts test/events-guards.e2e-spec.ts test/public-events.e2e-spec.ts
```

## Todo List
- [x] Window wall-clock ⇄ UTC via `zonedTimeToInstant`/`instantToHhmm` + unit test
- [x] DTO/view/write (strip key, ISO comparable, tz-change re-conversion) + 422 mapping; `events.service.ts` net-zero
- [x] Public payload field
- [x] Merge analyser + mover (NULL-playerId claims ignored)
- [x] Unit + 2 e2e specs + regressions green

## Success Criteria
Window wall clock entered in event timezone round-trips exactly (GET = what admin typed) and survives a timezone change; `wc -l events.service.ts` ≤ 200; no merge leaves two APPROVED claims on one player or a PENDING registration pointing at a merged player; preview and merge agree.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Merge tx slower | L×L | Few rows, indexed |
| PATCH semantics surprise admin UI | L×M | All-four-parts-or-null object; P13 sends whole object |
| Window lost on same-day edit (date-only diff) | H×M (if missed) | ISO comparable for window keys + e2e case |
| DST / timezone change shifts window | L×M | Same helpers + re-conversion rule as sessions; unit cases incl. New York |

## Security Considerations
Window is public data by design; merge audit stores ids only.

## Next Steps
Feeds P11 (CTA), P13 (form), P14 (merge ‖ submit spec), P16. Rollback: revert; columns stay null = feature off.
