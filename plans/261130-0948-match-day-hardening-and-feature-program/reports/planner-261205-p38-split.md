# Planner — phase 38 split (2026-12-05, main 58ef9f3)

## Result
| # | File | Req | Switch (default) | Migration |
|---|---|---|---|---|
| 38a | phase-38a-public-team-privacy-links-and-registration-error.md | 1, 2, 3 (error code), 4, 7 (schedule cells) | none | no |
| 38b | phase-38b-admin-roster-ux-and-team-entry-contracts.md | 3, 6, 7 (best-of-7 sheet), 9, roster UX | none | no |
| 38c | phase-38c-umpire-pending-scope-and-export-columns.md | 8 | `exports.umpireColumn` (false) | no |
| 38d | phase-38d-team-name-accent-order-search-and-roster-line.md | 5, 7 (roster line) | `teams.accentInsensitiveNames` (false), `public.entries.showTeamRoster` (false) | no |

All four are file-disjoint and can run in parallel worktrees. With the cap of 3 agents: 38a+38b+38c, then 38d. Land in the order a→b→c→d, then one AE gate, then V2.

## Scout findings (differ from the phase-38 text)
- **Req 1 client part is already done:**
  - the reveal guard is in `tie-rubbers-table.tsx:46`;
  - the malformed-payload test is in `tests/unit/tie-rubbers-table.test.ts:20`;
  - 34a M1 (`findUnique`) and the non-member line-up filter are also on main.
  - What is left: narrowing `PUBLIC_TIE_RUBBERS_SELECT`, and the lazy line-up read in `loadPublicTie`.
- **Req 3 code is already done:** the I4 kind guard and the I6 `matchIds` scoping. Open:
  - the kind-change **race is real** (a `NO KEY UPDATE` lock does not block the FK `KEY SHARE` of a sub-event insert, and `assertTeamRules` reads outside the transaction), so 38b fixes it with row locks;
  - the cross-draw case has no test.
- **Req 6 ("entry.update"/"team.update") is cache-tag policy**, not RBAC. All five team routes need `tournaments.update`. 38b pins both.
- **TEAM_REGISTRATION_UNSUPPORTED:**
  - present in `TEAM_ERROR_CODES` and thrown raw by the submit service;
  - missing from `PublicAccountErrorCode`, `visitor-errors.ts` and the client copy.
  - 38a adds it, with no duplicate constant.
- **Admin "roster line" already exists** ("{n} VĐV · Đội trưởng …"). The missing roster line is the **client** entries tab (deferred in 34b), so it went to 38d, which owns the entries query.
- **Admin "Đã đủ" line exists.** The W8 items are the missing full stop and the focus being lost when the add row unmounts.

## Req 5 decision: no migration
- `normalize_public_player_name(text)`, an IMMUTABLE function from 20261115032757, already exists. Its parity with `normalizePersonName` is pinned by `public-player-names.e2e-spec.ts:58-62`.
- Search is substring. A btree index cannot serve it, and `pg_trgm` is not installed.
- Sorting is per sub-event over few rows.
- So: query-time normalization behind a switch, default = today's order and search.

## Policy items recorded as "Decision: keep current behaviour; owner may change later"
- Withdrawn-team page: 404, pinned by tests (38a).
- Tie-v1 rules, req 9 (38b).
- Automatic umpire suggestions: not implemented (38c).

## Switch reasoning
- **No switch:**
  - privacy and refactor work (38a 1–4);
  - error-copy fix (38a 5);
  - the schedule-table team link, which falls under the W7 lead grant for cells/cards/tables (38a 6);
  - concurrency fixes and test pins (38b);
  - admin copy and keyboard fixes listed as W8 items by the lead (38b);
  - the umpire pending scope, which applies the recorded W6 Q2 A read scope (38c).
- **Not linked:** the champion box and overview champions stay plain text, because they are outside the grant.
- **Switches:** the export column (38c) and the two 38d behaviours.

## Overlap with VTTF V2 (sequential; 38 lands first)
- 02e edits files that 38 also edits:
  - `public-tie-detail.ts` (38a);
  - `team-roster-modal.tsx`, `sub-event-labels.ts`, `sub-events.service.ts` (38b);
  - `tie-sheet-rubbers.tsx`, `match-sheets-print-page.tsx`, but only if the 38b best-of-7 test forces a CSS fix (38b touches only the CSS module).
- 02a: no shared file. 38b avoids `entries-toolbar.tsx`, `entry-labels.ts`, `entry-columns.tsx`, `add-*-form.tsx`; 38c avoids `entries-export.service.ts`.
- 02a's `normalizeUnitKey` is unrelated to 38d.

## Files written
- phase-38a/b/c/d (4 new).
- phase-38-team-and-officials-follow-ups.md: sub-phase table, parallelism, landing order.
- plan.md: row 38 now reads "split into 38a–38d, pending".

## Unresolved questions
1. Owner: should the 38b admin UX fixes ("Bỏ đội trưởng", doubles "Thêm cặp") get a switch? That would need an admin AppSetting reader; there is none today.
2. Owner: should the 38a schedule-table team link get a switch, despite falling under the W7 grant?
3. Owner: should the dashboard summary counts and an UMPIRE's exports be limited to their own matches? Default: no.
4. Owner: should the admin entries list sort accent-insensitively? Default: no, as for players.
5. Copy for `TEAM_REGISTRATION_UNSUPPORTED`, "Số VĐV/cặp/đội" and "Bỏ đội trưởng" is proposed; the p38a/p38b ui-consistency checklists may change it.
