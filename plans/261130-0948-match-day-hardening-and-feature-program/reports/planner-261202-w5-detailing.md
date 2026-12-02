# Planner report — W5 detailing (2026-12-02, HEAD 6b95b4d)

Phase files 27a–29c written (10). `plan.md` has a W5 table + groups paragraph, Later-waves row W5 → "detailed above", owner action 9. `file-ownership-matrix.md` has § W5. UI checklist `ui-consistency-checklist-w5.md` (lead's finding-patterns pass) folded into 27a/27d/27e and its blocking items into 27a/28a/28b/29a/29c. Validation Session 4 not written (lead).

## Groups
| Group | Phases | Why |
|---|---|---|
| P | 27a alone | one additive migration + engine/shared types + compile-through in API/admin/client |
| Q | 27b ‖ 28a ‖ 29a | engine only, file-disjoint (28a owns `index.ts`; 27b/29a extend already-exported files) |
| R | 27c ‖ 29c | generation/preview/switch (DB e2e) vs auto-schedule + public serializer (unit only) |
| S | 28b ‖ 29b | best-placed runtime vs 3P runtime; file-disjoint, e2e in turns |
| T | 27d ‖ 27e | admin (routes mocked) vs client (Playwright, real API) |

Estimates: 27a 2 d, 27b 1.5, 28a 1, 29a 1, 27c 1.5, 29c 1, 28b 2, 29b 1.5, 27d 2, 27e 2 → ~15.5 d agent work, ~9 d critical path (P 2 + Q 1.5 + R 1.5 + S 2 + T 2).

## Phases (one line each)
- **27a** migration (`SubEvent.hasThirdPlaceMatch`, `Draw.bestPlacedCount`, `Match.loserNextMatchId/Side` + FK/index, `PositionSource.BEST_PLACED`, 3 CHECKs); engine `LOSER_OF`/`BEST_PLACED`/`loserNext`, round kind `THIRD_PLACE` (`3P`), `bracket-regions.ts` (halves, quarters, seed tiers, `groupLayoutIssues`); shared public contracts (`section.thirdPlace`, `PublicGroups.bestPlaced`), setting max 4; labels in both apps.
- **27b** `placeGroupsInKnockout` for 1–4 places + reserved best slots: 1st/4th one half, 2nd/3rd the other, quarters when possible, never a first-round rematch (G ≥ 2); golden hashes keep old draws replayable.
- **28a** `rankBestPlaced` (per-match points → rule ratios → seeded lot; final only when all groups end) and `assignBestPlaced` (no first-round rematch; one exchange on a first placement when one slot cannot avoid it).
- **29a** `addThirdPlaceMatch` (round `3P` after the final, match number before it), reopen loser cascade, ranking ignores 3P (SF points kept).
- **27c** wizard API: advance 1–4, best count, Vietnamese refusals, group-fed MAIN with places 3–4/best slots, 3P on any MAIN with the switch; switch locked once a MAIN draw exists.
- **29c** auto-schedule follows losers (3P after both SFs, before the final); public bracket returns 3P as `section.thirdPlace`.
- **28b** best-placed loader + `qualified` sync on every recompute, placement into BEST slots, cross-group freeze, amend/reopen rules, spare-slot BYE, admin + public views.
- **29b** `advanceLoser`, walkover settle path, both-withdrawn rule, reopen restore, full 3P e2e (schedule, public, champions, ranking).
- **27d** admin: advance radio 1–4, best field, summaries, "Có trận tranh hạng Ba" switch + list, best card (+ columns extraction), P1 drawer copy.
- **27e** client: best table (+ row-cells extraction), 3P li under the final / phone chip / print sheet, dictionaries.

## Findings from the code (drive the design)
- Cap 1–2 in 5 places: `draw-dtos.ts:14`, `draw-preview.ts:56-57`, `group-to-knockout-placement.ts:23-25`, `tournament-settings.ts:151-160`, admin `draw-labels.ts:11-18`. Types are already generic (`types.ts:12` place, calculator `qualified` `group-standings-calculator.ts:123-128`); `group-qualifier.service.ts:54-62` already loops places 1..advance and `fillGroupPlaces` handles any place; labels "Hạng 3 bảng A" exist (admin `draw-labels.ts:73`, client `GROUP_PLACE_N`).
- Format today lives on the GROUP draw (`Draw.advancePerGroup`, `draws-and-matches.prisma:23`); the MAIN of a group knockout is generated after the group draw is published, with placeholders (`draw-params.service.ts:58-64`). Lifecycle already covers "change later": draft regenerate, published unpublish while `isStructureLocked` is false, GROUP unpublish blocked while a MAIN exists (`draw-post-publish.service.ts`, `DEPENDENT_DRAW_EXISTS`).
- Winner path only: `nextMatchId` (`draws-and-matches.prisma:130-133`), `advanceWinner` (`bracket-advance.ts:19-36`), `settleDeferredWalkover` (`knockout-walkover.ts:17-36`), reopen walk (`reopen-impact.ts:95-103`), auto-schedule feeders from `WINNER_OF` and `nextMatchId` only (`auto-schedule-data.ts:23-31`, `auto-schedule-dependencies.ts:6-15`) → a 3P match today would be `UNRESOLVED_PLAYERS` and unordered.
- Ranking: `knockoutStage` takes the last official match by round number (`stage-reached.ts:15-31`) → with a 3P match both SF losers would fall to 0 points (checklist Blocking 1). Worker passes round codes through (`load-sub-event-results.ts:68-79`), so the fix is engine-only.
- Client crowns the last round's winner (`bracket-derivations.ts:155-158`, `bracket-board.tsx:45,57`); public champions use code `F` (`public-event-detail.query.ts:66`) and stay correct. Splitting 3P out at the serializer keeps every client derivation correct.
- Reopen restore writes `source: ref.type` (`reopen-apply.ts:57`) → a BEST_PLACED ref needs a real enum value (hence the enum migration rather than overloading GROUP_PLACE).
- Group freeze is per group (`groups-placed-guard.ts:8-16`); best-placed is cross-group, so a seated best slot must freeze every group (amend, manual ranks, recompute, withdrawal).
- `DRAW_OF_LOTS` is never automated in groups (`tiebreak-resolvers.ts:204-216`, manual modal); W5 proposes a seeded lot for the cross-group cut only (Q5).
- Near-cap files: `sub-events.service.ts` 199 (27c extracts the create builder), `draw-params.service.ts` 153 (27c extracts `fromGroups`), `bracket.module.css` 188 (27e uses its own module), `match-drawer-body.tsx` 181 (P1 only if the sentence helper moves out).
- Exports/match sheets print raw round codes (`exports/schedule-export.service.ts:60`, `results-export.service.ts:50`): `3P` stays raw like `SF`.
- Checklist line numbers for admin `draw-types.ts:181-183/185-205` do not match the file (163 lines); content is right.

## Research (researcher subagent + one search; sources)
- ITTF has no written group→knockout placement rule; nearest: seeding 3.6.2.3 and nominee separation 3.6.3.8 (1–2 different halves, 3–4 in quarters other than those of the first two) → W5 rule is a documented convention. Group ranking 3.7.5.1–3.7.5.4 (match points → results among the tied → games → points → lots) applies "within a group" only.
- Bronze: World Championships 4.1.12.4 and Veterans 4.8.11.2 give both losing semifinalists bronze; Para 4.7.11.2 plays a bronze play-off; the Olympics play a bronze medal match. No ITTF clause on a walkover in a 3rd-place match.
- Best thirds: UEFA Euro 2024 compares points, goal difference, goals… across equal groups; UEFA/FIFA qualifying with groups of different sizes discards results against the last-placed team. No table-tennis rule for unequal groups found (TTE: group ranking per 3.7.5 "unless otherwise specified").
- Not verified: VTTF rules, WTT regulations, ITTF ranking-points table for joint 3rd, the ITTF T3 leaflet (ittf.com returned 403; Handbook read from mirrors).
- Sources: [ITTF Handbook 2022 (mirror)](https://cdn.megaspin.net/rules/pdf/2022/ittf-rules-all.pdf) · [ITTF Statutes 2026 Ch.3 (HKTTA mirror)](https://www.hktta.org.hk/referee/application/2026_Statutes_Chapter3.pdf) · [TTE Regulated Competitions, Jul 2026](https://www.tabletennisengland.co.uk/content/uploads/2026/08/A-Regulated-Competitions-14.07.26.pdf) · [UEFA Euro 2024 best thirds](https://www.uefa.com/uefaeuro/history/news/028e-1b3221d55b32-0a95528a80d5-1000--uefa-euro-2024-best-third-placed-teams/) · [UEFA Euro 2024 qualifying (results vs 6th discarded)](https://www.wikipedia.com/wiki/Euro_2024_qualifiers) · [UEFA U21 regulations Art. 15](https://documents.uefa.com/r/Regulations-of-the-UEFA-European-Under-21-Championship-2025-27/Article-15-Play-offs-Online) · [Paris 2024 bronze medal match](https://olympics.com/en/paris-2024/videos/felix-lebrun-fra-v-hugo-calderano-bra-men-s-singles-bronze-medal-match-table-tennis-olympic-games-paris-2024)

## Migration (one, additive; deploy after the W5 gate, outside match hours)
- 27a `<ts>_add_knockout_formats`: `ALTER TYPE "PositionSource" ADD VALUE 'BEST_PLACED'` (not used in the same migration); `SubEvent.hasThirdPlaceMatch BOOLEAN NOT NULL DEFAULT false`; `Draw.bestPlacedCount INTEGER` + CHECK ≥ 0; CHECK `advancePerGroup` 1..4; `Match.loserNextMatchId TEXT` (FK → Match ON DELETE SET NULL, index) + `loserNextMatchSide INTEGER` CHECK 1/2. Strip partial-index drops from `migrate diff`. Locks: short ACCESS EXCLUSIVE on Draw/Match for the CHECK/FK validation and index build.
- Rollback SQL sketch (in 27a; docs-manager copies it to `draws-and-groups.md`): drop the Match columns, the Draw CHECKs + column, the SubEvent column; if no `BEST_PLACED` rows remain, swap the enum type (rename, recreate 4 values, `ALTER COLUMN … USING source::text::…`, drop old); delete the migration row. Code rollback only before any sub-event uses 3P/best slots (old code reads `3P` as a last round; old Prisma client cannot read `BEST_PLACED`).
- No backfill: existing draws keep `bestPlacedCount` null, switch off; N ≤ 2 placement output is byte-identical (golden test).

## Validation questions for the user (recommendation first; plain wording for asking in Vietnamese)
1. **Where the third-place match is switched on (27c/27d).** A) A switch "Có trận tranh hạng Ba" in each content's settings, right under "Có vòng loại", off by default; BTC can still change it after the group draw, until the knockout bracket is created. B) Same switch, but frozen as soon as any draw exists (like the other format settings; UI checklist default). C) A tick box in the draw wizard when creating the knockout bracket.
2. **Ranking points when a third-place match is played (29a).** A) Both semifinal losers keep the semifinal points, as today; the match decides only 3rd and 4th place on the bracket. B) Two new rows "Hạng Ba" and "Hạng Tư" in the points table; while BTC leaves them empty, both players still get the semifinal points.
3. **Which "best-placed" extra qualifiers (27c/28b).** A) The next place after those who go through: best runners-up when 1 goes through per group, best thirds when 2, best fourths when 3 (e.g. 3 groups → 3 winners + 1 best runner-up for the semifinals). B) Only best thirds, and only when 2 go through per group (UI checklist default).
4. **Comparing players from groups of different sizes, e.g. groups of 3 and 4 (28a).** A) Compare per match played: points per match, then game ratio, point ratio, games won per match (the order of the content's group rule, without head-to-head), then a lot. B) Leave out each candidate's result against the last-placed player of the bigger groups (as UEFA qualifying does), then compare totals. C) Allow best-placed only when all groups have the same size.
5. **A tie at the cut line between best-placed players (28a/28b).** A) The system draws lots automatically from the draw's recorded random seed and marks those rows "bốc thăm" in the table and the audit. B) BTC orders them by hand with a reason, like group ties today (one more dialog).
6. **Where places 3–4 and best-placed players go in the knockout (27b/28a).** A) 1st and 4th of a group in one half, 2nd and 3rd in the other; in big enough brackets each in a different quarter, so players of one group meet in the semifinal at the earliest; never in the same first match (except a one-group draw); best-placed slots face group winners, and if a best-placed player would meet their own group in the first match the system swaps slots once, recorded in the audit. B) Only avoid first-match meetings; otherwise random.
7. **New UI pieces (checklist Q1, one answer).** A) Yes: admin `best-placed-card.tsx` and the shared `group-standings-columns.tsx`; client `best-placed-standings.tsx`, the shared `standings-row-cells.tsx`, and `bracket-third-place.module.css`. B) No: written inside the existing pages (the bracket CSS then passes 200 lines).
8. **UI defaults (checklist Q2/Q3 + P1, one answer).** A) Accept all: wording "Tranh hạng Ba"; advance options "Nhất đến hạng 3 (3)" / "Nhất đến hạng 4 (4)"; best count typed by BTC (0 = off, max = groups − 1); the same "Đi tiếp" mark for best-placed; admin best card under the group cards, full width; public 3P match under the final (own chip on phones); no "Thua → Tranh hạng Ba" line, no 3rd place in the champion card, nothing on the event overview; match path shows the source line only; no default setting for the best count; drawer copy P1 yes. B) List the changes (e.g. "Tranh hạng 3", the project writes places ≥ 3 as digits).

## Lead decisions taken as defaults (technical; record in Session 4)
- Split 27→27a–e, 28→28a/b, 29→29a–c by owner; groups P–T; UI phases carry all three features.
- 3P = round `3P` in scope S1 numbered after the final; its match numbered just before the final; semifinals point at it via `loserNextMatchId`; public API returns it as `section.thirdPlace` (rounds never contain it), so client final/champion/next-match/print logic needs no change. This replaces checklist §(F)'s "pick the final by code" lines (satisfied by contract).
- Size < 4, or size 4 with a BYE → no 3P (Vietnamese refusal pointing to the switch).
- Best count on the GROUP draw (`bestPlacedCount`), max groups − 1 (checklist said "max = groups"; all groups = one more per group). Refusals in Vietnamese in the API (checklist §A).
- Best-placed `qualified` stored in `GroupStanding` by the recompute (single source for admin, public, ranking). Once a best slot is seated every group of the draw is frozen; reopen frees all best seats.
- Spare best slots (withdrawals left too few candidates) become BYE on a first placement; BYE vs BYE → refusal.
- Both 3P sides withdrawn → nobody 3rd (match stays pending; both keep SF points).
- Auto-schedule orders 3P after both SFs and before the final; exports keep raw round codes.
- Golden hashes for N ≤ 2 placement (dispute replay); seeded search with node cap and a relaxed (quarters) pass.
- No new AppSetting (best count default 0, switch default off).

## Risks worth the lead's eye
1. Placement search on large brackets (time, relaxed quarters) — exhaustive property tests + node cap (27b).
2. Cross-group freeze and reopen semantics for best-placed (28b) — the most behaviour BTC can trip on during match day.
3. Enum ADD VALUE rollback and code rollback after 3P data exists (27a, owner action 9).
4. Shared `_test` DB turns in S (two API suites) and T (Playwright).

## Unresolved questions
- The 8 validation questions above (Q1 replaces the Session 1 open item "organizer answers on third-place match").
- VTTF / organizer rulebook for group→knockout placement and best-placed comparison — not checked; Q4/Q6 defaults are conventions.
- Short group (withdrawals) under direct places 3–4: a group with fewer eligible players than places still reports "MANUAL_TIEBREAK_PENDING" (existing message, `group-qualifier.service.ts:57-60`); follow-up candidate for W8.
