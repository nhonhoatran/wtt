# Phase 30d — Admin: officials accounts, table assignment on the "Bàn" board, chief referee field, sheets, audit labels (Group W)

**Status: completed** (e96788c) · **Schema migration: no**

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-30d-admin-officials-accounts-table-assignment-and-sheets.md`
Blocked by: 30b, 30c (V). Parallel with: 30e, 30f (file-disjoint). Run ui-consistency (implementing → verifying) against `ui-consistency-checklist-w6.md`.

## Related Code Files
- **Create:** `apps/admin/src/pages/event-hub/table-umpire-modal.tsx`; `apps/admin/test/browser/officials-assignment.browser.mjs`
- **Modify:** `apps/admin/src/layout/menu-groups.ts` (`ROLE_COLORS`); `apps/admin/src/resources/users/{user-labels.ts, user-list.tsx, user-create.tsx}`; `apps/admin/src/resources/events/{event-form-sections.tsx, event-form-values.ts}`; `apps/admin/src/resources/audit-logs/audit-log-labels.ts`; `apps/admin/src/pages/event-hub/{table-board-card.tsx, table-board-tab.tsx, table-board-model.ts, match-sheets-print-page.tsx, event-hub-actions.tsx}`; `apps/admin/test/table-board-model.test.mjs`
- **Delete:** none
- **Must not touch:** `apps/admin/src/pages/results/**` (30e; `use-official-options.ts` and `match-types.ts` read-only), `schedule-types.ts`, `event-labels.ts` (30a), `schedule-match-body.tsx` (no umpire in `MatchBody`, checklist (D)), API, packages, client, `docs/**`.

## Context Links
- Checklist W6: (A) accounts, (B) chief referee field, (D) board, (G) sheets, (H) audit labels; Blocking 5 (homeKind done in 30a). Q7 records the checklist deviations (below).
- Board: `table-board-card.tsx` (66 lines, `Card title` + body lines :46-59), `table-board-tab.tsx` (`BoardGrid` :12-34), `table-board-model.ts` (lanes from `session.tables`).
- Users: `user-list.tsx:45` role ternary, `user-create.tsx:29,43` default + help, `user-labels.ts:16` options. Events form "Thông tin chung" after "Hạng giải" (`event-form-sections.tsx:65`), text keys `event-form-values.ts:51,76`.
- Check-in button: `event-hub-actions.tsx:30` (`canCheckIn = matches.update`) → the API refuses it for UMPIRE (30c `CHECK_IN_NOT_ALLOWED`).
- Sheets: signature line `match-sheets-print-page.tsx:95`.
- Contracts copied: `SessionTable.umpire: {id,name}|null` (30a), `GET /admin/officials` → `{data: OfficialOption[]}`, `PUT /admin/events/:eventId/sessions/:sessionId/tables/:tableId/umpire` body `{userId|null}` → `{data: SessionRecord}`; errors `UMPIRE_ALREADY_AT_TABLE` (409), `OFFICIAL_INACTIVE` (422) (30b); sheet `umpireName` (30b); `useOfficialOptions()` (30a); `matchScopeOf(role)` (30a); audit codes `session.umpire.set`, `match.umpire.set`.

## Overview
Priority P1. Effort ~1.5 d. BTC creates "Trọng tài" / "Tổng trọng tài" accounts on /users, assigns one umpire per table and session from the "Bàn" board, names the event's chief referee, and prints sheets with the umpire's name.

## Key Insights
- Assignment is per table and session (Q4 A): the card shows the table's umpire; per-match changes live in the drawer (30e). So the checklist's "Nhiều trọng tài" line and "{n} trận" count do not apply: the modal states the rule instead.
- Chief referee is a free-text event field (Q5 A): the person need not have an account; rights come from the role. No account picker → no `useCatalogSelect` extension (checklist Q1 third item not needed).
- Only `officials.update` sees "Phân trọng tài" (ADMIN, CHIEF_REFEREE) — hidden otherwise (checklist (C) "hidden, not disabled").

## Requirements (copy exact; vi only)
- (A) `ROLE_LABELS` already has "Trọng tài" / "Tổng trọng tài" (30a). Add `ROLE_COLORS: Record<UserRoleName,string>` beside it: ADMIN `red`, RESULTS_OPERATOR `blue`, UMPIRE `cyan`, CHIEF_REFEREE `geekblue`; `user-list.tsx:45` reads it. `ROLE_DESCRIPTIONS` in `user-labels.ts`: RESULTS_OPERATOR keeps today's sentence; UMPIRE "Trọng tài: nhập và chốt tỷ số các trận được phân; xem giải."; CHIEF_REFEREE "Tổng trọng tài: như Nhập kết quả, thêm mở lại tỷ số và phân trọng tài."; ADMIN: write one in the same style. `user-create.tsx` `extra` = the watched role's sentence (`Form.useWatch('role')`). Default role unchanged.
- (B) `Form.Item name="chiefRefereeName" label="Tổng trọng tài" extra="Không bắt buộc. Hiện ở trang giải công khai."` with `<Input maxLength={200} />`, after "Hạng giải"; trimmed/empty → null like `presentedBy`. Skip if Q5 = B.
- (D) card: first body line `Typography.Text type="secondary"` "Trọng tài: {name}" or "Chưa phân trọng tài"; `Card extra` `Button size="small"` "Phân trọng tài" for `officials.update`. Modal `table-umpire-modal.tsx`: `Modal open title="Phân trọng tài · {bàn} · {buổi}" okText="Phân" cancelText="Hủy" confirmLoading destroyOnHidden`, `Form layout="vertical"`, one `Select aria-label="Trọng tài" allowClear showSearch optionFilterProp="label" placeholder="Chưa phân trọng tài"` (options from `useOfficialOptions`, label = name, role in a secondary suffix only if the checklist verifying asks), one secondary line "Áp dụng cho các trận chưa chốt của bàn này trong buổi, kể cả trận xếp vào sau. Trận đã đổi trọng tài riêng giữ nguyên." Success `message.success('Đã phân trọng tài')`, invalidate `sessionsKey(eventId)`; refusal `message.error(error.message)`.
- `table-board-model.ts`: `TableLane.umpireName: string | null` from `session.tables`.
- (G) sheet: when `umpireName`, line "Trọng tài: {name}" in `.sheetNote` above "Chữ ký trọng tài: ____"; nothing when null.
- (H) `AUDIT_ACTION_LABELS`: `session.umpire.set` "Phân trọng tài theo bàn", `match.umpire.set` "Phân trọng tài trận".
- Check-in: `canCheckIn = matches.update && matchScopeOf(user.role) === 'all'` (identity via `useGetIdentity`).

## Implementation Steps
1. Users (A); events field (B).
2. Model + card + tab wiring + modal (D); audit labels; sheets; check-in gate.
3. Unit + browser spec; ui-consistency verifying.

## Tests (F = must fail on HEAD)
- **F** `table-board-model.test.mjs`: lane `umpireName` from session tables (set / null).
- **F** `officials-assignment.browser.mjs` (routes mocked, real `/events/:id` and `/users` routes like `table-board.browser.mjs`): as ADMIN the card shows "Chưa phân trọng tài", "Phân trọng tài" opens the modal with the exact title, picking + "Phân" sends the PUT body and the card then shows "Trọng tài: …"; a 409 shows its message and keeps the modal; as RESULTS_OPERATOR the button is absent; as UMPIRE the "Có mặt" button is absent in the player console; /users shows cyan/geekblue tags and the create form's help changes with the role; event info tab saves "Tổng trọng tài"; sheet print shows "Trọng tài: …" only when assigned.
- Regression: `pnpm --filter @kamito/admin test`; browser `table-board`, `player-in-event-console`, `auto-schedule`, `discipline-colors`.

## Checks
```bash
cd /f/wtt
pnpm --filter @kamito/admin typecheck && pnpm --filter @kamito/admin lint && pnpm --filter @kamito/admin test
node --test --test-concurrency=1 apps/admin/test/browser/officials-assignment.browser.mjs apps/admin/test/browser/table-board.browser.mjs apps/admin/test/browser/player-in-event-console.browser.mjs apps/admin/test/browser/auto-schedule.browser.mjs
```
Browser specs mock routes (no DB). If a spec needs the real API, source `PHASE_TEST_ENV`, print the DB target and refuse non-`_test`.

## Todo List
- [ ] F tests red on HEAD · [x] users colours/help · [x] chief referee field · [x] board line + modal · [x] sheets · [x] audit labels · [x] check-in gate · [ ] ui verifying

## Success Criteria
- Without help text outside the screens, BTC creates umpire accounts, assigns every table of a session in under a minute from the board, and prints sheets that name the umpire; umpires never see desk-only buttons.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Board card passes 200 lines | L×L | Modal in its own file; card +~10 lines |
| Stale session cache after assignment | M×L | Invalidate `sessionsKey`; board polls every 15 s while today |

## Security Considerations
- UI hides by `useCan`/scope only; the API (30b/30c) is the authority. No emails in pickers.

## Next Steps
- Gate (W6). Docs: `auth-and-rbac.md` (roles, labels), `matchday-runbook.md` (create umpire accounts within 24 h of the event — temp password TTL; assign tables per session; who to call).

## Unresolved questions
- Q4 = B: the modal counts "Áp dụng cho {n} trận chưa chốt…" and the card shows "Nhiều trọng tài" (checklist (D) as written).
- Q5 = B: drop (B) and the field test.

## PM sync — 2026-12-09

PM backfill: implementation is on main; mapped to completed phase commit in plan.md and W6 GREEN result in `plan.md` (2026-12-03). Only checklist items with code/gate evidence are checked. Historical F-red claims without explicit retained proof, full UI-checklist sign-off and coverage-specific requirements remain open. Tests in these historical gates are not represented as a new run on today's changes.
