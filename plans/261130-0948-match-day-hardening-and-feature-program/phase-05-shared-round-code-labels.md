# Phase 05 — Shared round-code labels (Group B)

**Status: completed (47f8aa9)** · reports: `fullstack-developer-261130-p05-round-labels.md`, `ui-verify-261130-p05-round-labels.md`, `code-reviewer-261130-p05-round-labels.md`

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-05-shared-round-code-labels.md`
Blocked by: group A done. Parallel with P04, P06.
<!-- Updated: Validation Session 1 - user approved Q1 round-label copy; parser stays in competition-engine beside the generator (lead) -->

## Context Links
- Audit F15; checklist `ui-consistency-checklist.md` Adj-2 and Q1 (copy pending the user)
- Codes: `packages/competition-engine/src/round-codes.ts:6-21` (no parser); numbering `derive-matches.ts:66-68` (`number` = round from the section start, code `QF-k` with k = rounds from the section final; sections may differ in size)
- Admin `pages/event-hub/draw-labels.ts:46-55` (QF-n raw); client `i18n/render-bracket-labels.ts:7-14` (GRn raw; qualifying numbered by `round.number`)

## Overview
Priority P2 · pending · effort M (~1 d). One parser in the engine; each app maps it to its own copy. Admin match payloads gain `roundNumber` so both apps print the same qualifying number.

## Key Insights (corrections to the audit)
- The client does **not** depend on `@kamito/competition-engine` (`apps/client/package.json`) → add it (`workspace:*`). All 9 `roundLabel` callers are Server Components → no browser bundle cost. Docker client build already builds `@kamito/client...` deps.
- The same code means different ordinals per section (8-slot section: QF-3 is round 1; 4-slot section: QF-2 is round 1). Admin payloads carry only `roundCode` (`matches/match-result-view.ts:8,52`, `scheduling/match-sheets.service.ts:57` (its `SHEET_INCLUDE` spreads `MATCH_RESULT_INCLUDE`, so one select change covers it), `dashboard/dashboard-pending-matches.service.ts:12,51`) → add `round.number` there; admin `DrawRound` already has `number`.
- `ranking-stage-labels.ts` (admin) and `i18n/ranking-stage-label.ts` (client) label ranking stage codes with their own copy; out of scope, unchanged.

## Requirements
- F: `describeRoundCode(code)` is the exact inverse of the three generators; unknown → `null` → callers show the raw code (today's fallback).
- F (copy = checklist Q1 proposal; if the user declines, the lead supplies replacement strings, structure unchanged): admin F/SF/QF/R unchanged, `GRn` → `Lượt {n}`, `QF-1` → `Vòng loại · Lượt quyết định`, other `QF-k` → `Vòng loại · Lượt {roundNumber}` or `Vòng loại` when no number is known. Client: qualifying unchanged; `GRn` → new key `bracket.rounds.GR` vi `"Lượt {n}"`, en `"Matchday {n}"`.
- NF: signatures stay backward compatible (`roundTitle(code, number?)`, `roundLabel(t, code, number)` unchanged); follow ui-consistency (checklist Adj-2) before writing, `ui-consistency:verifying` after.

## Architecture
```ts
// packages/competition-engine/src/round-codes.ts
export type RoundCodeInfo =
  | { kind: 'F' | 'SF' | 'QF' | 'R'; n: number }   // n = slots in the round: F 2, SF 4, QF 8, R16 16…
  | { kind: 'QUAL'; fromFinal: number }           // QF-1 = qualifying decider
  | { kind: 'GR'; n: number };                    // group matchday
export function describeRoundCode(code: string): RoundCodeInfo | null; // strict: R + power of two >= 16, no leading zeros, k/n >= 1, case-sensitive
// admin draw-labels.ts
export function roundTitle(code: string, number?: number): string;
```
Admin views: `MatchListItem.roundNumber: number` (list, detail, grid, unscheduled panel all come from `toMatchResultItem`), match sheet `roundNumber`, dashboard pending `round: { code, number }`.

## Related Code Files
- Modify (engine): `packages/competition-engine/src/round-codes.ts`, `round-codes.test.ts`
- Modify (API, additive fields): `apps/api/src/modules/matches/match-result-view.ts` (select `number`, emit `roundNumber`), `apps/api/src/modules/scheduling/match-sheets.service.ts` (`roundNumber: m.round.number`), `apps/api/src/modules/dashboard/dashboard-pending-matches.service.ts`
- Modify (admin): `pages/event-hub/draw-labels.ts`, `pages/results/match-types.ts`, `pages/dashboard/dashboard-types.ts`, call sites passing the number: `pages/results/{results-match-columns,match-drawer-header}.tsx`, `pages/event-hub/{session-grid-cell,unscheduled-panel,match-sheets-print-page,admin-bracket-view,round-format-select}.tsx`, `pages/event-hub/use-round-options.ts`, `pages/dashboard/pending-matches-table.tsx`
- Modify (client): `apps/client/src/i18n/render-bracket-labels.ts`, `apps/client/src/i18n/{vi,en}.json` (`bracket.rounds.GR` only), `apps/client/package.json`, `pnpm-lock.yaml` (importer entry only)
- Create: `apps/admin/test/draw-labels.test.mjs`, `apps/client/tests/unit/render-bracket-labels.test.ts`, `apps/api/src/modules/matches/match-result-view.test.ts`
- Must not touch: `ranking-stage-label(s).ts` (both apps), `group-schedule.tsx` (already builds `GR${day}`), any results file beyond the two named (P10/P11 own them in group D), P04 files (`api/**`, `app.tsx`, layout, auth), P06 queue files.

## Implementation Steps
1. Engine: add `describeRoundCode` next to the generators; export via existing `export *` in `index.ts` (no index edit). Build the package.
2. API: add `number: true` to the round selects and the three output fields; keep everything else.
3. Admin: `roundTitle` maps from the parser (copy above); pass `row.roundNumber` / `detail.roundNumber` / `sheet.roundNumber` / `row.round.number` / `round.number` at the 9 call sites; types get the optional/required field.
4. Client: `pnpm --filter @kamito/client add @kamito/competition-engine@workspace:*`; `roundLabel` maps from the parser (`QUAL` decider → `QUAL_FINAL`, else `format(QUAL, { n: number })`; `GR` → `format(GR, { n })`); add the GR key to both dictionaries (keeps `Dictionary = typeof vi` parity).
5. Verify the lockfile diff is the single importer link; run the checks; screenshots of drawer header, results row and a match sheet with a qualifying match for ui verifying.

## Tests
- Unit (vitest, engine) round-trip: every `knockoutRoundCode(2^1..2^10)`, `qualifyingRoundCode(1..10)`, `groupRoundCode(1..20)` parses back; rejects `''`, `R`, `R0`, `R01`, `R24`, `R8`, `QF-0`, `QF-01`, `GR0`, `gr1`, `QF1` — **fails on HEAD** (no parser).
- Unit (node --test, admin) `draw-labels.test.mjs`: `QF-1` → 'Vòng loại · Lượt quyết định' (**fails on HEAD**: 'QF-1'), `('QF-2', 1)` → 'Vòng loại · Lượt 1', `QF-2` → 'Vòng loại', `QF` → 'Tứ kết', `R16` → 'Vòng 16', `GR3` → 'Lượt 3', `X9` → 'X9'.
- Unit (vitest, client) `render-bracket-labels.test.ts` vi + en: `GR2` → 'Lượt 2' / 'Matchday 2' (**fails on HEAD**: raw), `QF-1` → QUAL_FINAL, `('QF-3', 1)` → 'Lượt 1' / 'Round 1', F/SF/QF/R32, unknown raw. Existing `ranking-stage-label.test.ts` and `tests/i18n-keys.test.ts` stay green.
- Unit (vitest, api) `match-result-view.test.ts`: a qualifying row maps `roundNumber` = `round.number` — **fails on HEAD**.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm --filter @kamito/competition-engine build && pnpm --filter @kamito/competition-engine test
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint && pnpm --filter @kamito/api exec vitest run src/modules/matches/match-result-view.test.ts test/scheduling-outputs.e2e-spec.ts
pnpm --filter @kamito/admin typecheck && pnpm --filter @kamito/admin lint && pnpm --filter @kamito/admin test
pnpm --filter @kamito/client typecheck && pnpm --filter @kamito/client lint && pnpm --filter @kamito/client test
git diff --stat pnpm-lock.yaml   # one importer block
```

## Todo List
- [x] Parser + round-trip tests
- [x] API `roundNumber` (3 views) + unit test
- [x] Admin `roundTitle` + 9 call sites + test (ui-verify counts 8 qualifying-capable sites; recheck count)
- [x] Client dep, `roundLabel`, GR key ×2 + test
- [x] ui-consistency verifying (Adj-2) — closed in the fix round: duplicate "Vòng loại" filter label fixed (use-round-options.ts), custom R-codes restored, in-draw labels without prefix; browser screenshots still owed (lead)

## Success Criteria
No raw `QF-n` / `GRn` in admin list, drawer, grid, sheets, dashboard or client pages for generated codes; the same qualifying round shows the same number in both apps; all tests green, marked ones fail on `206ec6b`.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Copy rejected in validation (Q1) | M×L | Strings live in 2 helpers + 1 JSON key; swap without structure change |
| Lockfile churn beyond the link | L×M | `pnpm add … workspace:*` only; review diff; revert otherwise |
| Stale admin cache without `roundNumber` | L×L | Field optional in labels → falls back to 'Vòng loại' |

## Security Considerations
No new data exposed: round number is already public (client bracket); admin routes keep their permissions.

## Next Steps
P11 edits `results-match-columns.tsx` in group D (keeps the number argument). Docs (after B): note the parser in code-standards "Bốc thăm và vòng bảng". Rollback: revert commit; additive API field is harmless to older admin builds.

## Unresolved questions
1. Q1 copy (checklist) — confirm, especially 'Lượt {n}' meaning both matchday (group) and qualifying round in the client vi file.
2. Prefer hosting the parser in `@kamito/shared` instead (no new client dependency)? Default: engine, as decided.
