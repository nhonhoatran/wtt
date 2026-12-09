# Phase 29c — API: third-place match in auto-schedule and in the public bracket (Group R)

**Status: completed** (d77c5ae) · **Schema migration: no**

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-29c-third-place-auto-schedule-and-public-bracket-api.md`
Blocked by: P27a (P), P29a (Q). Parallel with: P27c. Unit tests only in R (P27c owns the shared `_test` DB in R); the end-to-end proof runs in P29b (S).

## Related Code Files
- **Create:** `apps/api/src/modules/scheduling/auto-schedule-third-place.test.ts`
- **Modify:** `apps/api/src/modules/scheduling/{auto-schedule-types.ts, auto-schedule-data.ts, auto-schedule-dependencies.ts}`; `apps/api/src/modules/public-competition/{public-bracket.serializer.ts, public-bracket.serializer.test.ts}`
- **Delete:** none
- **Must not touch:** `draws/**`, `sub-events/**` (P27c), `match-results/**`, `groups/**`, `public-competition/public-groups.query.ts` (P28b in S), packages, apps other than API.

## Context Links
- Auto-schedule: a side's feeder comes only from `WINNER_OF` (`auto-schedule-data.ts:23-31`); `preceding` uses `nextMatchId` only (`auto-schedule-dependencies.ts:6-15`); a side with no players and no feeder makes the match `UNRESOLVED_PLAYERS` (`:31`) and no dependency keeps it after the semifinals; pending order `a.round - b.round || a.matchNo - b.matchNo` (`auto-schedule-engine.ts:46-47`).
- Public bracket: rounds grouped by section in number order (`public-bracket.serializer.ts:103-118`); the client takes the last round as the final (`apps/client/src/lib/bracket-derivations.ts:155-158`, `bracket-board.tsx:45,57`), so a `3P` round inside `rounds` would crown the 3P winner (UI checklist W5 §(F)).
- Contracts (copied): P27a `PublicBracketSection { section; rounds; thirdPlace: PublicBracketRound | null }` (serializer emits null today); stored source `{type:'LOSER_OF', matchNo}`; `THIRD_PLACE_ROUND_CODE = '3P'` from `@kamito/shared`; P29a 3P round number = final + 1, its match number = final − 1.

## Overview
Priority P2. Effort S (~1 d). The auto-schedule proposal treats the 3P match as depending on both semifinals (losers' players reserve rest) and orders it before the final; the public bracket returns the 3P round in `section.thirdPlace`, never in `rounds`, so every client derivation (final, champion, next match, print split) stays correct unchanged.

## Key Insights
- Splitting at the serializer keeps the checklist's (F) "final stays the final" lines true by contract; the client only adds a place to show `thirdPlace` (P27e).
- Possible players of a 3P side = all possible players of its semifinal until that semifinal is OFFICIAL, then exactly its loser: the same conservative rule winners use.
- Ordering: the 3P match sorts as round `final − 0.5` (after the semifinals, before the final); dependencies still prevent it from being placed before both semifinals end + rest.

## Requirements
```ts
// auto-schedule-types.ts
export interface AutoSide { players: AutoPlayer[]; feederNo: number | null; /** Which result of the feeder fills this side. */ takes: 'WINNER' | 'LOSER' }
// auto-schedule-data.ts: SELECT round.code; side(): LOSER_OF {matchNo} → feederNo + takes 'LOSER';
//   AutoMatch.round = code === THIRD_PLACE_ROUND_CODE ? number - 1.5 : number; fingerprint `algorithm: 3`
// auto-schedule-dependencies.ts: LOSER side → feeder OFFICIAL ? the losing side's players : resolvePlayers(feeder); feeder counts as a dependency
// public-bracket.serializer.ts: rounds with code '3P' → section.thirdPlace (one per section at most); others → rounds
```
- No change for draws without a 3P round (fingerprints change once because of `algorithm: 3`; proposals are short-lived).
- Exports and match sheets keep raw round codes (`3P`), as they do for `SF`/`QF` today (lead decision).
Non-functional: files < 200 lines.

## Architecture
`loadAutoSchedule` rows → `AutoMatch` (sides with `takes`) → `autoScheduleDependencies` (players + feeders through winners and losers) → `planAutoSchedule` (order by adjusted round). Public: `PublicBracketQuery.bracket` → `toPublicBracket` → `{ sections: [{ section, rounds, thirdPlace }] }`.

## Implementation Steps
1. Types + data mapping + dependency resolution; unit tests on hand-built `AutoMatch` lists (8-draw with SF, F, 3P).
2. Serializer split + unit tests (rounds without 3P stay identical).
3. Typecheck, lint, existing scheduling/public unit tests.

## Tests (F = must fail on HEAD)
- **F** `auto-schedule-third-place.test.ts`: with both SFs scheduled, the 3P match is assigned (HEAD: `UNRESOLVED_PLAYERS`), starts ≥ the later SF end + `minRest`, reserves all four SF players while SFs are open; after SF results only the two losers; with one table the 3P match is placed before the final.
- **F** `public-bracket.serializer.test.ts`: a draw with rounds QF, SF, F, 3P → `rounds` = QF, SF, F and `thirdPlace.code === '3P'`; a draw without 3P → `thirdPlace: null` and `rounds` unchanged.
- Regression unit: `auto-schedule-engine.test.ts`, `auto-schedule-conflict.test.ts`, `schedule-conflict.test.ts`, `public-live-games.test.ts`.

## Checks
```bash
cd /f/wtt
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run src/modules/scheduling src/modules/public-competition
```
No DB (unit tests only). P29b re-runs `auto-scheduling.e2e-spec.ts` and `public-bracket.e2e-spec.ts` with a real 3P draw.

## Todo List
- [ ] F tests red on HEAD · [x] auto-schedule losers · [x] 3P ordering · [x] serializer split · [x] regression unit green

## Success Criteria
- "Gợi ý xếp lịch" schedules the 3P match after both semifinals and before the final; the public bracket never treats the 3P match as the final.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Fingerprint change makes an open proposal STALE once | L×L | Expected; BTC re-runs the proposal |
| Float round key breaks a strict integer assumption | L×L | Only used for sorting; test covers ordering |

## Security Considerations
- Serializer remains a whitelist; `thirdPlace` uses the same `toMatch` mapping.

## Next Steps
- P29b proves both paths end to end; P27e renders `thirdPlace`. Docs: `scheduling.md` (3P ordering), `public-site.md` (bracket contract).

## Unresolved questions
- None for the user.

## PM sync — 2026-12-09

PM backfill: implementation is on main; mapped to completed phase commit in plan.md and W5: `reports/tester-261202-w5-regression-gate.md`. Only checklist items with code/gate evidence are checked. Historical F-red claims without explicit retained proof, full UI-checklist sign-off and coverage-specific requirements remain open. Tests in these historical gates are not represented as a new run on today's changes.
