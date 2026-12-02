# Planner report — W6 detailing (2026-12-02, HEAD dc4ce15)

Phase files 30a–30f written (6). `plan.md` has a W6 table + groups paragraph, Later-waves row W6 → "detailed above", W8 row loses P22 M4/M10 (absorbed) and gains W6 follow-ups, owner action 10 (deploy). `file-ownership-matrix.md` has § W6. UI checklist `ui-consistency-checklist-w6.md` (lead's finding-patterns pass) folded in: Blocking 1–5 mapped to phases, deviations listed below. Validation Session 5 not written (lead).

## Groups
| Group | Phases | Why |
|---|---|---|
| U | 30a alone | one additive migration + shared roles/scope/contracts + API helpers + compile-through (API, admin, client fixtures) |
| V | 30b ‖ 30c | API read side + assignment writes vs API write rules; file-disjoint, e2e in turns (or separate `_test` DBs) |
| W | 30d ‖ 30e ‖ 30f | admin hub/users/events vs admin results drawer/list vs client (Playwright only here) |

Estimates: 30a 1.5 d, 30b 1.5, 30c 1, 30d 1.5, 30e 1.5, 30f 0.5 → ~7.5 d agent work, ~4.5 d critical path. No worker phase (ranking, queues untouched).

## Phases (one line each)
- **30a** migration (`UserRole` + UMPIRE, CHIEF_REFEREE; `EventSessionTable.umpireUserId` unique per session; `Match.umpireUserId`, `amendedAt`, `amendedById`; `Event.chiefRefereeName`), matrix + `officials` resource, `matchScopeOf`/`canForceReopen`/`resultTypesFor`/`canEnterMatch`, officials contract, request-context role, `effectiveUmpires`/`umpireMatchWhere`, event field through API, compile-through.
- **30b** `GET /admin/officials` lookup (no emails), PUT table umpire per session, PUT match umpire (not after OFFICIAL, no version bump), session view umpire, session table edits keep umpires, list/detail `umpire` + `canEnter` + `amendedBy`, UMPIRE list scope + desk `filter[umpireId]`, sheets `umpireName`, scheduling `officialBy` (M10).
- **30c** umpire writes only on own matches (403 `MATCH_NOT_ASSIGNED`), no walkover/DQ (403 `RESULT_TYPE_NOT_ALLOWED`), no check-in; umpire frozen at confirm; amend stamps `amendedAt/By` (M4), reopen clears; CHIEF_REFEREE reopen without force via `canForceReopen`.
- **30d** /users roles (cyan/geekblue, help per role), event field "Tổng trọng tài", "Bàn" card line + "Phân trọng tài" modal, sheet line, audit labels, check-in hidden for umpire.
- **30e** drawer info line + per-match umpire field, `canEnter` read-only alert, abandon types by role, force reopen by `canForceReopen`, amended line, start button by `canEnter`, umpire empty text, desk umpire filter.
- **30f** public event quick facts "Tổng trọng tài" (only if Q5 A/C).

## Findings from the code (drive the design)
- Two roles only, matrix in `permissions.ts:38-47`; comment `:18` "later phases add resources here, not new roles" — W6 departs deliberately (rights differ: narrower umpire, wider chief referee); comment to be updated (30a). Compile-through is small: `PERMISSION_MATRIX` and admin `ROLE_LABELS` are the only `Record<UserRoleName,…>`; `user-dtos.ts:4` follows `USER_ROLES`.
- Staff are created by ADMIN with a temp password (TTL 24 h, `auth-and-rbac.md`), no e-mail invite; `/admin/users` is ADMIN-only (`users.*`) → a no-email lookup is needed for a non-ADMIN assigner (checklist Blocking 3).
- Session×table join already exists: `EventSessionTable(sessionId, tableId, order)` (`sessions.prisma`) — natural home for "umpire at table T in session S". But `sessions.service.ts:114-117` deletes and re-creates the rows on every table edit (would wipe assignments); file is 193 lines → extract `replace-session-tables.ts` (30b).
- `officialById` null is the system-walkover sentinel (`match-reopen.service.ts:41`, engine `reopen-impact.ts:81`) → rewriting it on amend (W8 P22 M4 wording) would make auto walkovers reopenable; W6 adds `amendedAt/amendedById` instead.
- Match writes get no actor except confirm (`admin-match-results.controller.ts:22-69`, `match-result.service.ts:49-52`); amend stores none (`match-amend.service.ts:47`).
- Forced reopen hard-coded `actor.role !== 'ADMIN'` (`match-reopen.service.ts:77`); admin shows the force button on `canReopen` (`reopen-preview-modal.tsx:71,99`) → giving CHIEF_REFEREE `reopen` would show a button the API refuses; fixed by shared `canForceReopen` (30a/30c/30e).
- Check-in uses `matches.update` (`admin-event-players.controller.ts:31-36`, admin `event-hub-actions.tsx:30`) → an umpire would inherit it; refused/hidden by scope.
- `scheduling.service.ts:64` → `toMatchDetail(row)` drops `officialBy` (W8 P22 M10); detail does a second user query (`match-query.service.ts:102-106`) → one `match-people.ts` resolver for list, detail, scheduling (30b).
- Admin hides by role only (`useCan`, checklist Blocking 1) → per-row `canEnter` from the API, computed from the request-context viewer (`request-context.ts` + `auth-guards.ts:34-37` gain `role`), so write responses through `MatchWriteRunner` also carry it.
- `homeKind` hard-codes RESULTS_OPERATOR (`menu-groups.ts:157-159`); `nextOnTable` after confirm uses the list (`results-workspace.tsx:66-76`) → server scope covers it.
- Sheets already load session tables (`match-sheets.service.ts:37`); print line at `match-sheets-print-page.tsx:95`.
- Public: no staff name in any public contract; `public-site.md:164` hides "Tổng trọng tài, trọng tài trận"; `presentedBy` (free text) is the exact pattern for a chief referee name (`event-dtos.ts:53`, `event-view.ts:34`, `public-event-detail.query.ts:35,109`).
- PII: registrations need `tournaments.update`, player PII `players.update` (ADMIN) → giving UMPIRE `tournaments` read-only exposes no PII (same as RESULTS_OPERATOR today).

## Migration (one, additive; deploy after the W6 gate, outside match hours)
- 30a `<ts>_add_match_officials`: `ALTER TYPE "UserRole" ADD VALUE 'UMPIRE'`, `'CHIEF_REFEREE'` (unused in the same migration); `EventSessionTable.umpireUserId TEXT` FK → User ON DELETE SET NULL, unique (sessionId, umpireUserId) (NULLs distinct), index (umpireUserId); `Match.umpireUserId TEXT` FK SET NULL + index; `Match.amendedAt TIMESTAMP(3)`, `Match.amendedById TEXT`; `Event.chiefRefereeName TEXT` (skip if Q5 B). No backfill.
- Locks: ADD COLUMN (nullable, no default) brief ACCESS EXCLUSIVE; FK validation scans Match/EventSessionTable (all null) under SHARE ROW EXCLUSIVE incl. User; index builds block Match writes briefly. Set `lock_timeout`.
- Rollback SQL sketch in 30a (step 0: UMPIRE/CHIEF_REFEREE users → locked RESULTS_OPERATOR + sessions deleted; drop FKs/indexes/columns; enum type swap; delete migration row). Rehearse on a `_test` DB at the gate (as W4/W5).
- Code rollback: safe for columns (ignored by old code); unsafe while users hold the new roles (old Prisma client cannot read them) → step 0 first (owner action 10).

## Validation questions for the user (recommendation first; plain wording for asking in Vietnamese)
1. **Who the officials are (30a).** A) Two new account types on the /users page, created like today's staff (temporary password): "Trọng tài" and "Tổng trọng tài"; their rights apply to every event. B) No new types: give existing "Nhập kết quả" accounts a per-event official tag (every match-day button then needs per-event checks; more work, same result for one organizer). C) Names only, no login: the desk keeps entering all scores; names appear on match sheets only.
2. **What an umpire may do (30c/30e).** A) Only on matches assigned to them: start, undo a mistaken start, save games, confirm a normal result or a retirement. Not: walkover, disqualification (the chief referee or desk decides), amend, reopen, check-in. The desk keeps all rights on every match. B) Same as A plus walkover and disqualification. C) Like "Nhập kết quả" on every match; assignment only filters their list.
3. **Chief referee rights and who assigns umpires (30a/30c/30d).** A) Everything "Nhập kết quả" does, plus reopen a result (with password re-entry) when no later match is affected, plus assigning umpires; forced reopen (erasing later results) stays with Quản trị; Quản trị can also assign. B) Same, but only Quản trị assigns umpires (UI checklist default). C) Chief referee = "Nhập kết quả" + assigning, no reopen.
4. **How umpires are assigned (30b/30d/30e).** A) One umpire per table per session, set from the "Bàn" board; a match moved to another table gets that table's umpire; any single match (e.g. a final) can be given to someone else in the score drawer; no change once the result is confirmed; one person cannot hold two tables in one session; no automatic suggestions. B) Stored on each match: "Phân trọng tài" on a table fills its open matches of the session (UI checklist default); matches moved later keep their old umpire, matches scheduled later have none until re-applied. C) Per table and session only, no per-match change.
5. **What the public site shows (30a/30f).** A) The event's chief referee in the event facts, typed by BTC in the event form ("Tổng trọng tài", optional, free text so it can be someone without an account); umpire names stay internal (admin and printed match sheets). B) Nothing new on the public site. C) A, plus the umpire's name on each public match page (UI checklist default; volunteers' names become public, and assignment changes must refresh public pages).
6. **"Who did what" lines in the score drawer (30b/30c/30e).** A) Keep "Chốt lúc … bởi X" (who confirmed) and add "Sửa lúc … bởi Y" after an amend; the drawer header shows "· Trọng tài Z". B) Replace "bởi X" with the last person who amended (the W8 wording; loses who confirmed).
7. **UI pieces and defaults (checklist Q1–Q3, one answer).** A) Accept: new files `match-umpire-field.tsx`, `table-umpire-modal.tsx`, a shared `use-official-options.ts` hook (instead of extending `useCatalogSelect`, since the chief referee is free text); labels "Trọng tài"/"Tổng trọng tài", tags cyan/geekblue, role help per role; no umpire column on wide lists and none in `MatchBody`; umpire name on printed sheets; desk filter "Tất cả trọng tài"; double booking at one session refused (not just warned); board card shows the table's umpire (no "Nhiều trọng tài"). B) List the changes.

## Lead decisions taken as defaults (technical; record in Session 5)
- Split 30 → 30a–30f by owner; groups U–W; numbering kept, W7 starts at 31.
- Effective umpire: not OFFICIAL → match's own ?? table's for the session; OFFICIAL → stored only; frozen at confirm. Assignment writes do not bump `Match.version` and touch no public tag.
- `canEnter` per row from the request-context viewer; no viewer → false.
- Scope enforced inside the locked write; desk roles never scoped.
- `officials` resource: RESULTS_OPERATOR list/read (desk filter), CHIEF_REFEREE list/read/update, ADMIN all; UMPIRE none. UMPIRE `tournaments` read-only.
- Lookup returns active users of every role (umpire roles first), no emails, cap 500.
- `homeKind`: every non-ADMIN role with `matches.list` lands on /results.
- W8 P22 M4 (amender) and M10 (scheduling officialBy) absorbed; W8 gains: umpire suggestions (rotation, own-club conflict), umpire column in exports, dashboard pending-matches not scoped for UMPIRE.
- No new AppSetting; exports unchanged; docs pass after each group.

## Checklist reconciliation (deviations from its defaults)
- Chief referee: role (rights everywhere) + free-text event field for display, not an account picker → no `useCatalogSelect` filter extension, no per-event `canAmend/canReopen` flags (Blocking 1 needs only `canEnter`).
- Chief referee rights "operator + amend/reopen": operator already amends, so = operator + non-forced reopen + assign.
- Who assigns: ADMIN + CHIEF_REFEREE (checklist: ADMIN only) → lookup endpoint (Blocking 3).
- Bulk: per table+session stored on the session table, not copied onto matches → card shows the table umpire, modal states the rule, no "{n} trận".
- Double booking: refused per session (unique), not an API warning.
- Public: chief referee only; umpire on match page left as Q5 C (checklist default).

## Risks worth the lead's eye
1. Role enum rollback / code rollback with new-role users (30a, owner action 10).
2. Umpire reassigned mid-match → 403 on save; draft kept but the umpire must hand over (30c/30e); runbook line.
3. Session table edits silently dropping assignments if `replaceSessionTables` is bypassed (30b F test).
4. Shared `_test` DB turns in V; Playwright only in W (30f).

## Unresolved questions
- The 7 validation questions above.
- Organizer practice: does the chief referee (Tổng trọng tài) usually have a system account, and are umpires volunteers who should not see draws/entries read-only? Defaults assume yes/acceptable.
- ITTF/VTTF basis for "walkover/disqualification decided by the referee, not the umpire" not re-checked in this pass (ITTF Handbook: referee decides disqualification and absence); Q2 B covers organizers who let umpires decide.
