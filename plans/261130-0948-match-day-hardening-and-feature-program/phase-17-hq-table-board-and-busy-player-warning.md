# Phase 17 — HQ table board and busy-player warning (Group H)

<!-- Updated: Validation Session 2 (2026-12-01) - user: tab "Bàn" after "Lịch thi đấu" AND hub opens on it while ONGOING -> conditional step 7 required; lead: Q1 extractions approved (200-line rule) -->

**Status: completed (2d93744)**

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-17-hq-table-board-and-busy-player-warning.md`
Blocked by: Group G (P16) done. Parallel with: P18, P21.

## Related Code Files (file ownership, this phase only)
- **Create (API):** `apps/api/src/modules/match-results/busy-match-warnings.ts`, `apps/api/test/match-busy-warnings.e2e-spec.ts`
- **Modify (API):** `apps/api/src/modules/match-results/{match-write-runner.ts, match-result.service.ts, match-progress.service.ts}`, `apps/api/src/modules/matches/match-result-view.ts` (`startedAt` only)
- **Create (admin):** `apps/admin/src/pages/event-hub/{table-board-tab.tsx, table-board-card.tsx, table-board-model.ts, schedule-match-body.tsx}`, `apps/admin/test/table-board-model.test.mjs`, `apps/admin/test/browser/table-board.browser.mjs`
- **Modify (admin):** `apps/admin/src/pages/event-hub/{event-hub-page.tsx, session-grid-cell.tsx (MatchBody → import), session-toolbar.tsx (only if a read-only variant prop is needed)}`, `apps/admin/src/pages/results/{match-types.ts (startedAt), match-when-text.ts (+ clockInZone), results-filters.tsx (import clockInZone)}`, `apps/admin/src/api/write-warnings.ts` (2 labels)
- **Conditional (checklist P5):** `apps/admin/src/pages/event-hub/group-tables-view.tsx` (token gaps)
- **Delete:** none.
- **Must not touch:** `results-workspace.tsx`, `match-drawer-body.tsx`, `game-score-inputs.tsx`, `match-score-drawer.tsx` (P22, Group I); `event-hub-actions.tsx`, `draw-entry-action-modal.tsx` (P21); `apps/api/src/modules/revalidation/**` (P16, done); `match-query.service.ts` (P22 adds `officialBy`); `docs/**`.

## Context Links
- UX audit F04 (`plans/reports/ux-audit-261130-0924-frontend-and-match-day-flows.md:44-48`).
- W3 checklist `ui-consistency-checklist-w3.md` §(A) lines 15-27, blocking item 2, Q1/Q2/Q3, P5/P6, copy row A.
- Hub tabs `event-hub-page.tsx:29-40,76-77` (DEFAULT_TAB = 'info'; 'results' gated by `matches.list`). Grid data `use-session-grid-matches.ts:14-34` (15 s poll while live, background header, re-login). Session pick `schedule-tab.tsx:27-30,64-67` + `session-toolbar.tsx`.
- Match line to extract `session-grid-cell.tsx:27-55` (`MatchBody`). Row start `pages/results/match-start-button.tsx`. Deep link `pages/dashboard/pending-match-status.ts:36-38` (`resultsLink`).
- Admin list item has no `startedAt` (`results/match-types.ts:15-44`; API `matches/match-result-view.ts:40-71`). Column exists (`schema/draws-and-matches.prisma:148`).
- Start allows a busy player/table: `match-result.service.ts:22-31` (only `assertReady`); auto-start branch in `match-progress.service.ts` (P11). Warnings channel: `CommittedWork.warnings` (`common/write/committed-write-runner.ts:18-19`) is not passed by `MatchWriteRunner.run` (`match-write-runner.ts:29-41`). Admin `showWarnings` + `WARNING_LABELS` (`api/write-warnings.ts:6-21`).

## Overview
Priority P1 (HIGH). Effort M (~2 d). A "Bàn" hub tab shows one card per table for the chosen session: LIVE match with "Đang đấu từ HH:mm", next and the one after, one-tap "Bắt đầu" / "Nhập", and client-side badges (busy player, free table, running late). The API adds non-blocking `PLAYER_BUSY` / `TABLE_BUSY` warnings on start and on the save-progress auto-start. Already done by W1–W2: 15 s polling (P10), row Start button (P11).

## Key Insights
- No new endpoint: the board reads the same cached query as the grid (`useSessionGridMatches(eventId, sessionId, live)`). Grid and board share one poll.
- Badges are computed in a pure model from the session list (`side*.players[].id`, `status`, `tableId`, `scheduledAt`, `startedAt`). A cross-session LIVE clash is rare and the API warning covers it.
- Busy check is event-scoped: the event's LIVE matches with any shared player id, or the same `tableId`. It uses the `[eventId, status]` index. It never blocks: HQ may call a doubles player whose singles is finishing.
- `startedAt` is an additive field. The list type comment "Older cached responses may not carry it" covers rollout.

## Requirements
Functional
- Tab "Bàn" after "Lịch thi đấu", gated by `matches.list`. Default hub tab unchanged ('Thông tin'), unless Q2 chooses the board when ONGOING (conditional step 7).
- The board follows checklist §A exactly:
  - day/session pills reuse `?day=` / `?session=`;
  - "Cập nhật HH:mm:ss";
  - `Card size="small"` per table in `session.tables` order, grid by breakpoint with `token.margin` gap;
  - lines LIVE → next → then, via the extracted `MatchBody`;
  - `MatchStartButton` on the next SCHEDULED, plus "Nhập" → `resultsLink`;
  - gold badges "VĐV đang đấu ở {bàn}", "Chậm ~{n} phút" and a default "Bàn trống";
  - Skeleton / Result / Empty / TruncatedNotice states.
- API: `POST /admin/matches/:id/start` and a save-progress that auto-starts return `warnings: ['PLAYER_BUSY']` and/or `['TABLE_BUSY']` when applicable; the status is still 200. Admin shows them through `showWarnings`.
- `GET /admin/events/:id/matches` items carry `startedAt: string | null`.
Non-functional: files < 200 lines; no extra request per poll; `ui-consistency:verifying` at 390 and 1440.

## Architecture
```ts
// api match-results/busy-match-warnings.ts
export async function busyMatchWarnings(tx: Tx, m: { id: string; eventId: string; tableId: string | null; side1EntryId: string | null; side2EntryId: string | null }): Promise<string[]>;
// players of both entries (competitor.player | pair.playerA/B) → LIVE match in same event, id ≠ m.id, sharing a player → 'PLAYER_BUSY'; same tableId LIVE → 'TABLE_BUSY'
// WriteOutcome gains warnings?: string[]; MatchWriteRunner passes them as CommittedWork.warnings
// admin event-hub/table-board-model.ts (pure)
export interface TableLane { tableId: string; label: string; live: ScheduleMatch | null; next: ScheduleMatch | null; then: ScheduleMatch | null; badges: BoardBadge[] }
export type BoardBadge = { kind: 'busy'; playerName: string; tableLabel: string } | { kind: 'free' } | { kind: 'late'; minutes: number };
export function tableLanes(session: SessionRecord, matches: ScheduleMatch[], now: Date): TableLane[];
```
Data flow: poll (15 s) → `useSessionGridMatches` cache → `tableLanes()` → cards. Start → API (busy warnings) → toast → list refetch.

## Implementation Steps
1. API: `busyMatchWarnings`; `WriteOutcome.warnings`; call it in `start()` and in the auto-start branch of `saveProgress` (not on LIVE→LIVE saves); `startedAt` in `toMatchResultItem`.
2. E2E `match-busy-warnings.e2e-spec.ts`.
3. Admin types: `startedAt?: string | null` in `MatchListItem`. Move `clockInZone` to `match-when-text.ts`, and results-filters imports it (checklist Q1).
4. Extract `MatchBody` → `schedule-match-body.tsx`; `session-grid-cell.tsx` imports it (no visual change).
5. `table-board-model.ts` + node tests (badges, ordering, late minutes, free table, truncated input).
6. `table-board-card.tsx` and `table-board-tab.tsx`, with the "Đang đấu từ {HH:mm}" line via `timeInZone`. Register the tab in `HUB_TABS`. Add `role="region"` + `aria-label` on each card (checklist P6, conditional on yes).
7. Conditional (Q2 = board default when ONGOING): `activeKey` falls back to 'tables' when `data.lifecycle === 'ONGOING'` and no tab is in the URL.
8. `WARNING_LABELS`: `PLAYER_BUSY: 'Có VĐV đang đấu ở bàn khác'`, `TABLE_BUSY: 'Bàn này đang có trận đang đấu'` (new copy, verify).
9. Conditional P5: `group-tables-view.tsx` literals → `token.margin` / `token.marginSM`.
10. Browser test, then ui-consistency verifying.

## Tests (F = must fail on HEAD)
- API e2e (real Postgres/Redis; `support/match-flow-helpers.ts`):
  - **F** start B while A (same player, other table) is LIVE → 200, `warnings` contains `PLAYER_BUSY`, B is LIVE;
  - **F** start on a table with a LIVE match → `TABLE_BUSY`;
  - **F** save-progress auto-start of a busy player → `PLAYER_BUSY`;
  - a free start has no `warnings`;
  - a doubles partner counts;
  - **F** the list item has `startedAt` after start.
  - Regression: `match-results`, `match-progress-auto-start`, `match-concurrency`, `admin-match-list-order`, `permission-coverage`.
- Admin unit `table-board-model.test.mjs` **F (new)**: lanes per table in order; busy badge names the other table; late = floor((now − scheduledAt)/60 s) only for next SCHEDULED; free when no LIVE; OFFICIAL skipped.
- Browser `table-board.browser.mjs` (Playwright routes, `page.clock`, 390 + 1440), **F**:
  - tab "Bàn" visible with `matches.list`;
  - cards show LIVE / next / then;
  - "Bắt đầu" posts start and shows the busy warning toast;
  - "Nhập" opens `/results?event=&match=`;
  - a refetch after 15 s updates a card.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm db:print-target
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run test/match-busy-warnings.e2e-spec.ts test/match-results.e2e-spec.ts test/match-progress-auto-start.e2e-spec.ts test/match-concurrency.e2e-spec.ts test/admin-match-list-order.e2e-spec.ts test/permission-coverage.e2e-spec.ts
pnpm --filter @kamito/admin typecheck && pnpm --filter @kamito/admin lint && pnpm --filter @kamito/admin test
node --test --test-concurrency=1 apps/admin/test/browser/table-board.browser.mjs
```
Dev worker stopped. The API e2e must not overlap P21's API e2e (one shared `_test` DB): run them one after the other.

## Todo List
- [ ] F tests red on HEAD (recorded)
- [x] API warnings + startedAt
- [x] Extractions (clockInZone, MatchBody)
- [x] Model + board tab + cards
- [x] Conditional steps 7 / 9 per validation answers
- [ ] Browser + ui-consistency verifying

## Success Criteria
- HQ can tell, for each table in one view, what is live since when, what is next, and who is busy or late. The view refreshes every 15 s without extending the idle session.
- Starting a match for a busy player shows a warning toast. Nothing is blocked.
- Grid looks unchanged after the `MatchBody` extraction (browser `schedule` suites green).

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Extra query on every start / auto-start | L×L | One indexed `findFirst`, inside the tx; measured by existing e2e timings |
| Truncated session (cap) hides lanes | L×M | `TruncatedNotice` like the grid; cap is a setting |
| Clock skew makes "Chậm" wrong | L×L | Uses the browser clock against `scheduledAt`; shown as approximate (~) |
| Extraction changes grid rendering | L×M | Pure move; schedule browser suites |

## Security Considerations
Read endpoint unchanged (`matches.list`). Start still needs `matches.update`. Warnings carry codes only, with no names. The busy check uses ids in the same event.

## Next Steps
- Docs after H: `scheduling.md` / `match-results.md` (board tab, warnings).
- P21 may later show check-in status on cards (not in scope).
- Rollback: revert; the API change is additive.

## Unresolved questions
1. Q2: hub default tab when ONGOING (board vs "Thông tin").
2. Q1 extractions (`schedule-match-body.tsx`, `clockInZone` move, board files): approved with W3 validation?
3. Copy for the two warning labels (step 8).

## PM sync — 2026-12-09

Implementation/test items are backfilled against its completed main commit, current source and W3 GREEN rerun (`reports/tester-261201-w3-regression-gate.md`). Historical red-on-base proof and full visual/physical criteria stay open where no complete hand-back exists. A green browser run alone does not certify keyboard/contrast/real QR/phone checks.
