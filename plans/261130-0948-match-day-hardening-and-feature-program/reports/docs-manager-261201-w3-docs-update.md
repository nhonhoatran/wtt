# Docs update: W3 phases P16, P17, P18, P21, P22 (on main 8a55e71)

**Status:** DONE_WITH_CONCERNS

## Files changed (line counts after edit, cap 800)
| File | Lines | Change |
|---|---|---|
| docs/cache-revalidation.md | 260 | Lifecycle tags (no `event-*`, `results-strip`, `player-*`); `player.create` → `players-list`; schedule emits player tags; new section on client single-flight and micro-cache; `PLAYER_BUSY`/`TABLE_BUSY` labels; no-tag route for check-in |
| docs/code-standards.md | 674 | 57014 → 503 `DB_BUSY_RETRY` + `Retry-After: 2` (table and notes) |
| docs/deployment-guide.md | 758 | `API_DB_STATEMENT_TIMEOUT_MS` default 15 000; deploy order client before API; preflight row (health + Traefik); W3 migration subsection with rollback; `DB_BUSY_RETRY` troubleshooting row; header note |
| docs/matchday-runbook.md | 53 | NEW: rate-limit runbook (600 → ~3000 before match day), TV reload, preflight checklist, `pnpm test:load:matchday` guards |
| docs/match-results.md | 339 | Start/save-progress now send `results-strip`; new "Cảnh báo bận khi bắt đầu trận"; new "Nhập trên điện thoại và xung đột" (phone rows, quick entry, paste, 409 panel, officialBy/officialAt, back guard, filter sheet); `DB_BUSY_RETRY` error row; stale "chờ W3 P16" row removed |
| docs/public-site.md | 556 | Route `/events/:slug/board`; results-strip tag list; `players-list` tag row; new "Tự làm mới và bảng TV (W3, P18)" section; proxy 429 `Refresh` header; stale P16 open-issue removed |
| docs/scheduling.md | 347 | New "Tab Bàn của hub giải" (H3); QR on match sheets (80 px, top-right, print from public admin URL) |
| docs/architecture-players-and-imports.md | 174 | New "Console VĐV trong giải và điểm danh (W3, P21)": endpoints, permissions, `EventCheckIn`, audit `event.checkIn`, migration |
| docs/system-architecture.md | 431 | Hub bullet: tab Bàn and "VĐV trong giải" with links |
| docs/architecture-data-and-media.md | 193 | Migration list item 23 (`20261201100000_add_event_check_ins`) |
| docs/project-changelog.md | 455 | New top entry 2026-12-01 (W3: commits a9395a4, 2d93744, c6ca751, 4b062e5, ac8c08c) |
| docs/development-roadmap.md | 168 | W3 bullet: P16, P17, P18, P21, P22 done on main; P19, P20 in progress (not merged) |

Verification: each behaviour claim was checked against `git grep` on HEAD 8a55e71 (tags, error mapping, env default, busy warnings, board/AutoRefresh/proxy Refresh, check-in controller and permissions, quick-entry, conflict copy, QR size/placement, hub tabs, migration SQL). Scoped link/anchor check over docs/*.md: 747 links, 0 new broken; 4 pre-existing missing links to `plans/261125-.../tester-261125-client-figma-regression.md` (already tracked in plan W8). `validate-docs.cjs` not run (per instructions).

## Concerns/Blockers
1. Hand-off named `draws-and-matches.md` or an "admin guide"; neither exists. The hub content went to `system-architecture.md` (hub bullet), `scheduling.md` (Tab Bàn) and `architecture-players-and-imports.md` (P21 console). Lead may want a dedicated admin/event-hub doc later.
2. `deployment-guide.md` would have passed 800 lines with the match-day runbook, so the runbook and load-test instructions went to the new `matchday-runbook.md` (a whole-section split, not a P01-style split). Other near-cap files were not restructured.
3. `architecture-data-and-media.md` migration list ends at `20261128…`; the three 2026-11-29 migrations (player claims, registrations, account link constraints) were already missing before this pass. Only item 23 was added; the list is not complete.
4. Some facts come from the hand-off or code comments and were not re-measured: the 8-tables-on-1920×1080 fit, the P16 k6 numbers (p99 < 1.5 s, no request > 5 s), and the Traefik/staging status. These are marked as unverified where they matter (Traefik "chưa kiểm").
5. The admin tab is labelled "Lịch thi đấu" in code, but older docs say "Lịch & kết quả". I did not rename it in the existing text, to keep the change scoped.
6. P19 and P20 are not documented yet (still in progress); they need a docs pass when merged.
7. `docs/codebase-summary.md` / repomix was not regenerated; it is outside the scope given.

## Unresolved questions
- Should the hub and event-day admin flows (Tab Bàn, VĐV trong giải, Nhập tỷ số) get their own admin guide file, or stay inside the current topic docs?
- Does the migration list in `architecture-data-and-media.md` need a full catch-up for 2026-11-29 migrations?
