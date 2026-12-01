# Planner report — W3 detailing (2026-12-01, HEAD 9d8ed42)

Phase files 16–22 written. `plan.md` has a W3 phases table (and the Later-waves W3 row now points to it). `file-ownership-matrix.md` has a W3 section. Folded in: the W3 UI checklist (`ui-consistency-checklist-w3.md`).

## Groups
| Group | Phases | Why |
|---|---|---|
| G | P16 alone | k6 baseline/after need a quiet 12 GB machine and a tree no one edits |
| H | P17, P18, P21 | file-disjoint; P21 sole owner of schema / `app.module` / route-tag-coverage |
| I | P19, P22 | P19 needs P16 tags + P18 AutoRefresh; P22 needs P17's `clockInZone` move + view fields |
| J | P20 | needs P19's reader + chips; the client dictionaries allow one copy phase per group |

Estimates: P16 2.5 d, P17 2 d, P18 2 d, P19 1.5 d, P20 1.5 d, P21 3 d, P22 2.5 d ≈ 15 d.

## Scope corrections vs the outline / audits (verified in code)
- **B-F3 partly moot.** Event header stats count OFFICIAL only (`public-event-detail.query.ts:61-70`), so dropping `event-<slug>` from start/unStart/saveProgress removes the main stampede. "Remove event tag from entries/info" becomes unnecessary. Per-session schedule tags are skipped (YAGNI, revisit with k6).
- **M1:** `match-lifecycle-tags.test.ts` asserts "not the results strip" today, so it becomes an F test.
- **`player.create` flush:** it is a `players` catch-all (13 loaders). Split into `players-list`; imports flip via `entryChangeTags.includePlayersList`.
- **Schedule writes carry no player tags** (`schedule-tag-context.ts`). P16 adds them (needed by P19).
- **statement_timeout plumbing already exists** (`DB_STATEMENT_TIMEOUT_MS`). P16 only decides the default by a written rule, and remaps 57014 to 503 if enabled.
- **k6 is not installed.** The plan runs `grafana/k6` via WSL Docker. Risk: WSL→Windows localhost reachability; fallbacks listed in P16.
- **F03/F06/F01 done in W1–W2.** P17 reuses `useSessionGridMatches` (no new endpoint); P22 builds on P11's reconcile/base/banner.
- **Backend gaps placed:**
  - P17: `startedAt` in the admin list;
  - P22: `officialAt` + `officialBy` (User.name) in the admin detail;
  - P21: `EventCheckIn` table (**migration**);
  - P19/P20: new endpoints.
- **Admin matches have no busy guard.** `CommittedWork.warnings` exists but `MatchWriteRunner` does not pass it; P17 wires it.
- **antd 5.29 ships `QRCode`**, so no new dependency.
- **`match-drawer-body.tsx` is 199 lines.** P22 must extract (panel, phone rows, back guard).
- **`route-tag-coverage.ts` lists admin write routes only.** P21's check-in needs a `none(...)` entry; P20 needs none.
- **Out of W3 (→ W8 candidates):** bracket search highlight (F12 rest), F20 loaders/error-copy dedupe, check-in badge on the board, the "draw published / first match" email (SMTP gate).

## Schema migrations
- P21: yes, additive `EventCheckIn`.
- P20: only if validation picks "server-stored schedule change" (B).
- Others: none.

## Risks worth the lead's eye
1. WSL Docker → Windows-hosted services for k6.
2. Venue NAT + 600/min page limit once auto-refresh ships (P18 answer needed before match day).
3. Shared `_test` DB serialisation inside group H (three DB-backed suites plus a migration).

## Unresolved questions
See the candidate validation questions in the hand-back. Plus: peak concurrent viewers per event, and production client replica count (decides the Redis lock in P16).
