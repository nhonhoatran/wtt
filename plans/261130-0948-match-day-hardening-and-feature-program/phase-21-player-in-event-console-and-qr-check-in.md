# Phase 21 — Player-in-event console and QR check-in (Group H)

<!-- Updated: Validation Session 2 (2026-12-01) - user: check-in once per event by operators + admins (matches.update); desk checks in by name search; QR on match sheet opens that match for score entry; no per-player QR, no in-app scanner -->

**Status: completed (4b062e5)** · **Schema migration: YES** (new `EventCheckIn` table)

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-21-player-in-event-console-and-qr-check-in.md`
Blocked by: Group G done. Parallel with: P17, P18. Sole owner of `packages/db/**`, `app.module.ts` and `route-tag-coverage.ts` in Group H.

## Related Code Files (file ownership, this phase only)
- **Create (DB):** `packages/db/prisma/migrations/<ts>_add_event_check_ins/migration.sql`
- **Modify (DB):** `packages/db/prisma/schema/{players-and-entries.prisma (model EventCheckIn + Player back-relation), tournament-event.prisma (Event back-relation)}`
- **Create (API):** `apps/api/src/modules/event-players/{admin-event-players.controller.ts, event-player-overview.query.ts, event-player-search.query.ts, event-check-in.service.ts, event-players.module.ts, event-player-dtos.ts}`, `apps/api/test/admin-event-players.e2e-spec.ts`
- **Modify (API):**
  - `apps/api/src/app.module.ts`;
  - `apps/api/src/modules/revalidation/route-tag-coverage.ts` (check-in = `none('check-in is not shown on public pages')`);
  - `apps/api/src/modules/entries/{entry-errors.ts, entries.service.ts}` (F12 mixed-language copy: "Entry đang…" → "Đăng ký đang…").
- **Create (admin):** `apps/admin/src/pages/event-hub/{player-in-event-drawer.tsx, player-in-event-rows.tsx, use-player-in-event.ts, player-check-in-tag.tsx, match-sheet-qr.tsx}`, `apps/admin/test/browser/player-in-event-console.browser.mjs`
- **Modify (admin):**
  - `apps/admin/src/pages/event-hub/event-hub-actions.tsx` (header action + `?player=` opener);
  - `apps/admin/src/pages/event-hub/draw-entry-action-modal.tsx` (`initialOperation?: 'replace' | 'withdraw'`);
  - `apps/admin/src/pages/event-hub/match-sheets-print-page.tsx` (QR per sheet);
  - `apps/admin/src/resources/audit-logs/audit-log-labels.ts` (`event.checkIn` label).
- **Delete:** none.
- **Must not touch:**
  - `event-hub-page.tsx`, `session-grid-cell.tsx`, `schedule-match-body.tsx` (P17);
  - `pages/results/**` (P22 later; the console links into `/results`, no edits);
  - `group-card.tsx` (its withdraw flow is reached through `DrawEntryActionModal` mode `group-member`);
  - `packages/shared/src/permissions.ts` (no new permission; reuse `matches.update`);
  - admin `package.json` / `pnpm-lock.yaml` (antd ships `QRCode`; no new dependency);
  - `docs/**`.

## Context Links
- UX audit F12 (`ux-audit-…:92-96`), F01 rec 6 (QR on sheets, `:28`). P11 deferred the sheet QR here (`phase-11-score-drawer-hardening.md:15`).
- W3 checklist §(E) lines 70-80, blocking item 3, Q1/Q2, copy row E.
- Today's flows:
  - entries "Rút" (`event-hub/entry-columns.tsx:103-118`); after publish the API refuses `ENTRY_IN_PUBLISHED_DRAW` (`api entries/entries.service.ts:116-124,133`; hint `entry-errors.ts:6`);
  - bracket cell modal `draw-entry-action-modal.tsx:30-39,83,112-113` (defaults to 'replace'; modes `cell` / `group-member`);
  - group withdraw button `group-card.tsx:105-109`;
  - walkover via score drawer abandon (`resultsLink`, `dashboard/pending-match-status.ts:36-38`).
- Draw write routes `draws/admin-draws.controller.ts:103-116` (`replace-entry`, `withdraw-entry`). Entries `entries/admin-entries.controller.ts:29-48`.
- Roles: ADMIN (all) + RESULTS_OPERATOR (`matches` list/read/update/confirm/amend, tournaments read-only) (`packages/shared/src/permissions.ts:36-45`).
- No check-in model (checklist blocking 3); no QR code anywhere; antd 5.29 ships `QRCode`. Print page `match-sheets-print-page.tsx` (169 lines).
- Player search piece `components/player-lookup-select.tsx` (`/admin/players/lookup`, global).

## Overview
Priority P2 (morning-of). Effort L (~3 d).
1. A "VĐV trong giải" drawer from the hub header: search a player of this event and see every entry, draw/group slot and open match. Each row carries its right action, using existing dialogs and endpoints.
2. Check-in: "Có mặt" per player per event (new table), visible as a tag in the console.
3. QR on each printed match sheet → `/results?event=&match=` (paper-to-digital, F01).
`?player=<id>` on any hub URL opens the console, so a QR or link can point straight at a player.

## Key Insights
- **Read model:** one endpoint returns the whole player-in-event view. Entries join competitor → player / pair, so doubles count; plus draw positions or group memberships and LIVE/SCHEDULED matches. The drawer never stitches 4 endpoints together.
- **Search scope:** the event's players (confirmed or withdrawn entries), not the global lookup. A new `GET …/players?q=` keeps the result list short. `PlayerLookupSelect` is reused only for its look (it is bound to `/admin/players/lookup`); a scoped `Select` with the same option label (`playerOptionLabel`) is written in `use-player-in-event.ts`.
- **Check-in:** per (event, player) with time and actor; undo deletes the row. Not public, so no cache tags.
  - Per day? Multi-day events would need `(eventId, playerId, date)`. Default is per event (Q). A day key is a one-column change if chosen.
  - Merged players keep their row on the old id (merge never deletes players); acceptable for transient match-day data.
- **QR meaning (default, checklist Q2 alternative noted):** the sheet QR opens that match in the score drawer. Check-in happens at the desk by name search. A per-player printed QR adds nothing when the desk holds the paper. No in-app camera scanner: phones open the URL with their own camera.
- **Permissions:** read + check-in = `matches.list` / `matches.update` (operators run the desk). Entry/draw actions keep their own gates (`tournaments.update`) and are hidden otherwise.

## Requirements
Functional
- `GET /admin/events/:eventId/players?q=` (`matches.list`) → `{ data: { id, name, club, checkedInAt }[] }`: max 20; `q` ≥ 2 chars over `normalizedName`; players with an entry in the event.
- `GET /admin/events/:eventId/players/:playerId` (`matches.list`) → `{ data: { player, checkIn: { at, byName } | null, entries: [...], slots: [...], openMatches: [...] } }`:
  - `entries[]`: subEvent code/name, status, stage, `inPublishedDraw`;
  - `slots[]`: drawId, kind, positionId or groupId + code, entryId;
  - `openMatches[]`: id, matchNo, status, table, scheduledAt, ready, version.
  - 404 when the player has no entry in the event.
- `POST /admin/events/:eventId/players/:playerId/check-in` `{ present: boolean }` (`matches.update`): upsert/delete; audit `event.checkIn` with `after.present`; returns the overview.
- Drawer (checklist §E):
  - `Drawer width="min(720px, 100vw)" destroyOnHidden`; share the width constant with `match-score-drawer.tsx` by import, otherwise a local constant with a comment;
  - groups: entries → slots → open matches;
  - actions:
    - "Rút" = `ConfirmActionButton` with entry-columns copy;
    - "Rút khỏi nhánh" = `DrawEntryActionModal initialOperation="withdraw"`;
    - "Rút khỏi bảng" = same modal in `group-member` mode;
    - "Xử thua WO" = link to `resultsLink(match)`;
  - check-in `Button` "Có mặt" / undo, `Tag color="green"` "Đã có mặt" / default "Chưa điểm danh";
  - refetch after each action.
- Sheet QR: `antd QRCode` (size fits the sheet header, `bordered={false}`) encoding `new URL(resultsLink(m), location.origin)`; printed in black on white.
Non-functional: files < 200 lines; one migration, additive only; no new dependency.

## Architecture
```prisma
model EventCheckIn {
  eventId       String
  event         Event    @relation(fields: [eventId], references: [id], onDelete: Cascade)
  playerId      String
  player        Player   @relation(fields: [playerId], references: [id], onDelete: Cascade)
  checkedInAt   DateTime @default(now())
  // Admin User.id; plain string like Match.officialById.
  checkedInById String
  @@id([eventId, playerId])
}
```
Data flow: desk → search (scoped) → overview → action (existing endpoint) → refetch overview. Check-in → new endpoint → audit → overview.

## Implementation Steps
1. Schema + migration (`prisma migrate diff --from-schema-datasource … --to-schema-datamodel … --script`, reviewed by hand); apply to the `_test` DB only after the target check; `pnpm --filter @kamito/db build`.
2. API queries + service + controller + module (+ `app.module.ts`); `route-tag-coverage.ts` entry; copy fix in `entry-errors.ts` / `entries.service.ts`.
3. E2E `admin-event-players.e2e-spec.ts`.
4. Admin: `use-player-in-event.ts` (search + overview queries, `useApiMutation` for check-in), drawer + rows + tag; header action in `event-hub-actions.tsx`; `?player=` opener.
5. `DrawEntryActionModal.initialOperation` (default unchanged 'replace').
6. `match-sheet-qr.tsx` + print page wiring; check the print preview at A4.
7. Audit label; browser test; ui-consistency verifying (390 / 1440 + print).

## Tests (F = must fail on HEAD)
- API e2e (real Postgres; `support/draw-fixtures.ts`, `entries-fixtures.ts`):
  - **F** search finds a singles player and a doubles partner;
  - **F** overview lists 2 entries across sub-events, the published-draw slot, the group slot and the open match;
  - **F** check-in → `checkIn.at` set + audit row; `present:false` → null;
  - operator role may check in;
  - operator role cannot reach `withdraw-entry` (403, unchanged);
  - player without entries → 404;
  - the publish-refusal message starts "Đăng ký đang".
  - Regression: `entries`, `draw-post-publish`, `draw-withdrawn-entries`, `permission-coverage`, `cache-tags-coverage` (new route listed), `audit-service`.
- Migration: `pnpm --filter @kamito/db exec prisma migrate status` clean on the `_test` DB; the generated SQL holds only CREATE TABLE + FKs.
- Browser `player-in-event-console.browser.mjs` (Playwright routes, 390 + 1440), all **F**:
  - header action opens the drawer;
  - search → rows;
  - "Rút khỏi nhánh" opens the modal with withdraw selected;
  - "Có mặt" toggles the tag;
  - `?player=` opens directly;
  - print page renders one QR per sheet with the match URL.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm db:print-target
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/db exec prisma migrate deploy && pnpm --filter @kamito/db build
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run test/admin-event-players.e2e-spec.ts test/entries.e2e-spec.ts test/draw-post-publish.e2e-spec.ts test/draw-withdrawn-entries.e2e-spec.ts test/permission-coverage.e2e-spec.ts test/cache-tags-coverage.e2e-spec.ts test/audit-service.e2e-spec.ts
pnpm --filter @kamito/admin typecheck && pnpm --filter @kamito/admin lint && pnpm --filter @kamito/admin test
node --test --test-concurrency=1 apps/admin/test/browser/player-in-event-console.browser.mjs
```
Migration lands before P17/P18 run their API/client e2e on the shared `_test` DB (lead sequences); never two API e2e suites at once.

## Todo List
- [ ] F tests red on HEAD (recorded)
- [x] Migration on `_test`, db build
- [x] API module + e2e
- [x] Console drawer, header action, `?player=`
- [x] Modal default, sheet QR, audit label
- [ ] Browser + ui-consistency verifying (incl. print)

## Success Criteria
- Morning-of absence for a player in 2 sub-events: search once, then act per row from one drawer. This replaces about 9 clicks + 2 searches per sub-event (audit) with 1 search + 1 action per entry.
- The desk sees who has checked in.
- A printed sheet's QR opens that match's score drawer on a signed-in phone.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Migration on production during an event | L×H | Additive table only; deploy outside match hours; rollback = drop table (no other column touched) |
| Overview query heavy for big events | L×M | Scoped to one player; indexed by entry/competitor; e2e timing logged |
| Wrong action offered (published vs draft draw) | M×M | API returns `inPublishedDraw` + slot kind; rows pick the action from it; e2e covers both |
| QR unreadable on small print | L×L | Fixed module size; print preview check |
| `event-hub-actions.tsx` grows past 200 | L×L | Drawer state lives in `use-player-in-event.ts`; actions file gains about 10 lines (97 → ~107) |

## Security Considerations
- Admin-auth endpoints with explicit permissions. Check-in carries actor id + audit.
- The QR encodes an admin URL only. Opening it still needs a signed-in admin session with permissions, so no secret sits in the QR.
- No public exposure of check-in.

## Next Steps
- Docs after H: `draws-and-groups.md` / `match-results.md` (console, check-in, sheet QR), `deployment-guide.md` (migration note).
- Possible follow-ups (not W3): check-in badge on the P17 board; bracket search highlight (audit F12 rest) → W8.
- Rollback: revert code + `DROP TABLE "EventCheckIn"` migration down (written in the phase report).

## Unresolved questions
1. Check-in per event (default) or per event day.
2. QR meaning: sheet QR → match (default) vs per-player QR → console `?player=` vs player self check-in from `/account`.
3. Who may check in: `matches.update` (operators + admins, default) vs admins only.

## PM sync — 2026-12-09

Implementation/test items are backfilled against its completed main commit, current source and W3 GREEN rerun (`reports/tester-261201-w3-regression-gate.md`). Historical red-on-base proof and full visual/physical criteria stay open where no complete hand-back exists. A green browser run alone does not certify keyboard/contrast/real QR/phone checks.
