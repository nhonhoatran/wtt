# Phase 38 — Team and officials follow-ups (Group AE)

**Status: split into 38a–38d, pending** · **Schema migration: none (38d decided query-time normalization)** · **Depends on:** W7 31a–34b landed and W7 gate recorded.

Do not cook this file; cook the sub-phases (planner notes: [report](reports/planner-261205-p38-split.md)).

## Sub-phases (split 2026-12-05 on main 58ef9f3)
| # | Sub-phase | Req | Switch (default) | Effort |
|---|---|---|---|---|
| 38a | [Public team privacy, team links, team-registration error](phase-38a-public-team-privacy-links-and-registration-error.md) | 1, 2, 3 (error code), 4, 7 (schedule cells) | none | ~1 d |
| 38b | [Admin roster UX and team-entry contracts](phase-38b-admin-roster-ux-and-team-entry-contracts.md) | 3, 6, 7 (best-of-7 sheet), 9, roster UX | none | ~1.5 d |
| 38c | [Umpire pending scope and export columns](phase-38c-umpire-pending-scope-and-export-columns.md) | 8 | `exports.umpireColumn` (false) | ~1 d |
| 38d | [Accent-insensitive team names, entries roster line](phase-38d-team-name-accent-order-search-and-roster-line.md) | 5, 7 (roster line) | `teams.accentInsensitiveNames` (false), `public.entries.showTeamRoster` (false) | ~1.5 d |

- **Parallelism:** all four are file-disjoint, so each runs in its own worktree (`F:/wtt-wt/p38x`, branch `w8/p38x`). At most 3 run at once (execution rules): 38a + 38b + 38c first, then 38d when one frees up (any order works).
- **Single owners:** client i18n = 38a; `app-setting-registry.ts` + shared `index.ts` = 38c; 38d's keys go into existing, already-spread settings files.
- **Landing:** 38a → 38b → 38c → 38d onto main, then one AE gate (the four phases' checks + admin browser + client e2e `team-events`). VTTF V2 starts after the gate. 02e rebases over 38a/38b edits (`public-tie-detail.ts`, `team-roster-modal.tsx`, `sub-event-labels.ts`, `sub-events.service.ts`).
- **Policy items recorded as "keep current behaviour; owner may change later":** withdrawn-team page (38a), tie-v1 rules (38b), automatic umpire suggestions (38c).

## Scope and files

Complete reviewed W6/W7 work that is already in the backlog, while keeping unrequested W7 features excluded.

- **Client contract:** add the existing server's `TEAM_REGISTRATION_UNSUPPORTED` code to the public account error contract and localized copy, where absent.
- **Team routes/search:** `apps/api/src/modules/public-competition/{public-tie-detail.ts,public-entry-page.query.ts,public-team-page.query.ts}` and shared name normalization/database migration only if diacritic-insensitive ordering/search requires it; `apps/client/src/components/` team page, bracket, event overview, and entries view.
- **Admin roster UX:** team member-count title; distinguish “add player” versus “add pair”; Esc rename cancellation; “full” line; clear captain; focus behavior when full; roster line on entries tab (`apps/admin/src/pages/event-hub/` and client entries surface as owner mapping requires).
- **Officials:** pending matches scope for UMPIRE, umpire columns in schedule/results exports; suggestions only if rotation and own-club conflict rules are specified in source tests/docs before coding.
- **Tests:** API public-team, admin team-entry, client team-event, umpire scope, export, search/sort.

## Requirements

1. Narrow the public tie-rubber select to required fields and retain the client-side reveal guard `tie.lineups !== null`; test a malformed payload with `lineups: null` and non-empty player arrays so privacy does not rely solely on the API.
2. Harden public/API selection: fetch rubber players only when the tie is LIVE or otherwise started; keep the client reveal guard. Deduplicate player-name rendering where the same shape appears in rubber and roster tables. Ensure line-up `<dl>` naming points at its heading or remove redundant labeling.
3. Preserve and test team-entry contracts: discipline-kind update must not race a new team entry; replace-entry cleanup must only touch ties/matches affected by that replacement across draws. Add the missing cross-draw scope fixture. Verify `TEAM_REGISTRATION_UNSUPPORTED` reaches the correct public-account error union and copy before adding a duplicate constant.
4. Set a policy for withdrawn-team routing before changing it: current team page returns 404 when a team has no confirmed entries. Preserve that behavior unless a product requirement and test establish a withdrawn-page experience.
5. Add normalized team names only after query/index design is reviewed. Keep raw names for display, stable slug routing, and current API response shape. Add accent-insensitive sort/search tests for Vietnamese names.
6. Preserve approved permissions: roster/captain mutations use the recorded `entry.update` policy; rename uses `team.update`.
7. Follow existing W6 grant for clickable team cells only. Complete link coverage for team cells and the entries-tab roster line; preserve singles/doubles markup. Add a table-sheet test at best-of-7 to catch print overflow.
8. Umpire suggestions need an explicit policy for rotation, own-club conflicts, and manual override. Until specified, implement no automatic suggestion algorithm; pending-match scope and export columns remain independent.
9. Keep current tie-v1 rules unless a separate contract is approved: no blank-score rubber start, no rubber un-start, no wrong-player correction after a rubber starts, and official rubbers beyond a reopened decision point remain counted. Preserve current re-confirm reason behavior pending a domain decision.

## Validation

- Privacy/API serialization unit and e2e, including the null-lineup/non-empty-rubbers payload at client render layer.
- Vietnamese diacritic search/sort fixtures, both locales; no roster names leak into pre-start tie pages.
- Admin UI keyboard, captain clearing, empty/full roster, and locale tests; permissions regression for `entry.update` versus `team.update`.
- Team kind-change versus concurrent insert and replace-entry across multiple draws API tests; admin best-of-7 tie sheet print test.
- Umpire read-scope and export tests across ADMIN/RESULTS_OPERATOR/UMPIRE; avoid adding team data to unrelated exports.

## Risks

- Normalized name storage likely needs a migration and backfill; make it additive, indexed, and rollback-safe before implementing.
- Product choices (withdrawn page and automatic umpire suggestion policy) must not be guessed under --auto. Keep those sub-items pending while executing independent changes.

## Exit criteria

Independent API/client/admin follow-ups pass, policy-sensitive items have a recorded decision, and excluded optional W7 work remains untouched.
