# Phase 08 — Quyết định owner 2026-12-08: khóa điểm sau kết thúc, 38px trang trọng tài, quy tắc BXH CLB, nền tối + logo màn bốc thăm

**Status: merged and pushed on main `b9aecec5`; V8 gate GREEN including E2 held-tap follow-up; migration `20261208140000` rehearsed** done on v8/int (2026-12-08); reviews E 7.5→ready (+ follow-up 8→ready), F 8.5→ready, G 8→ready; gate xanh ([báo cáo](reports/tester-261208-v8-integration-gate.md)); chờ duyệt merge
**Priority:** P2 · **Size:** S–M · **Migration:** 1 (lane F, slot `20261208140000`)

## Context Links
- Phase 07: [phase-07](phase-07-tail-fixes-umpire-lock-live-lows-and-retention-purge.md) (07.2 lock, 360px overflow note)
- Phase 06a: [phase-06a](phase-06a-club-unit-ranking-table.md) (L2/L6 open, rule frozen on snapshot via `20261208130101`)
- Phase 05a: [phase-05a](phase-05a-visual-lottery-draw-reveal.md) (light theme, no logo decided earlier)
- Reviews: `reports/code-reviewer-261208-p07.md`, `reports/code-reviewer-261208-p06a.md`, `reports/code-reviewer-261208-p05a.md`

## Overview — owner answers (2026-12-08)
1. **Retention days customizable** — already: `dataRetention.pendingPurge.days` (30–3650) in Cài đặt → Tài khoản công khai. No code. Only confirm label/help text in docs.
2. **Turn ON "chặn bấm điểm sau khi kết thúc trận"** — owner decision overrides "default = current": `liveScoring.refuseTapsAfterFinish` default `true`. Switch stays (can turn off in Cài đặt → Giải).
3. **Fix the 38px overflow** of the umpire phone page at 360×640 (no scroll at 360×640, 390×844 unchanged look).
4. **Club ranking rules customizable** per ranking list (defaults = current behavior):
   - `unitPairCounting`: `PER_PLAYER` (default, today) | `ONCE_PER_UNIT` (same-unit doubles pair counts once: points of one player).
   - `unitKindFallback`: boolean, default false. When a kind filter is set and the entry's unit is another kind, fall back to the player's stint unit of the filtered kind at that date.
   - `unitIncludeHidden`: boolean, default true (today). Off → hidden units excluded from new drafts.
   - TOP_N: when admin picks "Top N", form pre-fills N = 5 (suggestion only; no DB default).
   - Frozen on snapshot with the other unit rule fields (same pattern as `20261208130101`), shown in public rule text.
5. **Draw reveal: dark stage + logo**
   - New setting `draw.revealScreen.theme`: `light` (default) | `dark`; plus an on-screen toggle (Sáng/Tối) that only changes the current screen (kept in URL `?theme=`).
   - Logo: show the site brand logo (01b: `site.logoStyle` / `site.logoMediaId`, wordmark fallback) in the header, behind `draw.revealScreen.showLogo` (default true when the screen is on).

## Lanes (parallel, separate worktrees)
| Lane | Scope | Env | Files (main areas) |
|---|---|---|---|
| E | items 2 + 3 | p39 | `packages/shared/src/officials-settings.ts`, umpire phone page CSS/components, umpire browser specs, guide `docs/huong-dan-*` umpire, changelog |
| F | item 4 | p36c | `packages/db` rankings.prisma + migration `20261208140000_add_ranking_unit_rule_options`, ranking-engine unit attribution/table, worker load-unit-contributions, API ranking list validation/contract, admin list form, public rule text, tests |
| G | item 5 | p37b | `packages/shared/src/tournament-settings.ts`, `apps/admin/src/pages/draw-reveal/*`, draw read API field (theme/showLogo/brand), browser spec, `docs/huong-dan-boc-tham-truc-quan.md` |

Shared-file touches: `docs/project-changelog.md` (append only). F owns the only migration.

## Requirements / Success Criteria
- E: setting default true; with it off behavior = phase 07 off; existing e2e that assume "taps accepted after finish" updated to set the switch off explicitly. 360×640: `document.scrollingElement.scrollHeight <= innerHeight` on the umpire page in every state (normal, alert shown, finished block). 390/1440 screenshots unchanged in layout. Umpire + score-drawer browser specs green.
- F: defaults reproduce today's numbers exactly (regression: existing unit-table e2e unchanged). New engine unit cases for each option; API validation; admin form fields shown only when unit table on; public rule text mentions the non-default options. Migration add-only with rollback SQL; rehearse rollback on `_test`.
- G: light default unchanged; dark passes WCAG AA contrast for names/headings (≥4.5:1); toggle by button and key `T`; logo renders with wordmark fallback, never breaks layout at 1366×768 / 1920×1080; draw-reveal browser specs green + new cases.
- All: files <200 lines, Vietnamese UI text, never delete existing code, lint/typecheck/build + targeted tests; review per lane; integration gate (full) before merge; STOP for owner OK before merge/push.

## Risks
- E: flipping a default changes production behavior at deploy — intended (owner decision); note in changelog + umpire guide ("muốn đấu tiếp bấm Hủy kết thúc").
- F: `ONCE_PER_UNIT` needs a rule for which player's points count (decision: the higher of the two; equal → first by name) — document.
- G: brand logo media URL must be allowed by admin CSP (same origin media) — check.

## Next Steps
After merge: update plan.md owner list (close items 1–5), journal.
