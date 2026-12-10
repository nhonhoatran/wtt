# Phase 22 — Phone score entry and conflict panel (Group I)

<!-- Updated: Validation Session 2 (2026-12-01) - user: quick mode on phones only (xs); lead: venue model unknown -> phone layout below sm only, tablets keep desktop entry -->

**Status: completed (ac8c08c); release follow-up 2026-12-10: focus candidate `8e9add55` has final review 9.5/10 approved and focused tests pass; full admin browser suite/next release HEAD CI pending**

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-22-phone-score-entry-and-conflict-panel.md`
Blocked by:
- P17: it moved `clockInZone` out of `results-filters.tsx` and added `startedAt` to `match-types.ts` / `match-result-view.ts`.
- P11 (done): base / banner / stored draft.
Parallel with: P19.

## Related Code Files (file ownership, this phase only)
- **Modify (API):** `apps/api/src/modules/matches/{match-result-view.ts (officialAt in item), match-query.service.ts (officialBy name in detail)}`
- **Create (API):** `apps/api/test/admin-match-official-by.e2e-spec.ts`
- **Create (admin):** `apps/admin/src/pages/results/{game-score-phone-rows.tsx, game-quick-entry.ts, match-conflict-panel.tsx, use-drawer-back-guard.ts, results-filters-phone.tsx}`, `apps/admin/test/{game-quick-entry.test.mjs, match-conflict-text.test.mjs}`, `apps/admin/test/browser/phone-score-entry.browser.mjs`
- **Modify (admin):**
  - `apps/admin/src/pages/results/{game-score-inputs.tsx, match-drawer-body.tsx (≤ 199 lines after: moves code out), match-score-drawer.tsx, amend-scores-modal.tsx (`initialGames?`), match-official-result.tsx (by/at line), match-types.ts (`officialAt`, `officialBy`), results-filters.tsx (xs: chip + drawer)}`;
  - `apps/admin/src/pages/results/results-workspace.tsx` (only if the back guard needs the open-id setter; prefer the hook in `match-score-drawer.tsx`).
- **Delete:** none.
- **Must not touch:** `use-match-actions.ts` contract (read only; the conflict data comes from the existing reconcile fetch), `match-write-reconcile.ts`, `match-draft-storage.ts`, `pages/event-hub/**` (P17/P21 done), the API write services, `docs/**`.

## Context Links
- UX audit F02 (`ux-audit-…:31-36`), F11 (`:86-90`), Q1/Q2 (`:142-143`). W3 checklist §(F) lines 82-92, blocking item 1, Q1/Q3, copy row F; W1 checklist §a2 (still binding).
- Inputs grid: `game-score-inputs.tsx:22-24,55-56` (min column widths), `:38-41` (auto-focus 80 ms on every open, incl. SCHEDULED), `:44-49,93` (Enter-only advance), `:73` (`inputMode="numeric"`, no `enterKeyHint`).
- Drawer body is **199 lines** (`match-drawer-body.tsx`): conflict alert at `:136`, banner `:137`. Conflict text `match-types.ts:91`; mapping `use-match-actions.ts:51`; alert piece `match-problem-alert.tsx:9-19` (`action` prop).
- Official view has no who/when (`match-official-result.tsx:4-17`). DB has `officialAt` / `officialById` (`schema/draws-and-matches.prisma:149-151`), written at `match-result.service.ts:49`. `User.name` (`schema/auth.prisma:11`). Detail read `match-query.service.ts:100-104`; item mapper `match-result-view.ts:40-71`.
- Back button: drawer open uses `replace: true` (`results-workspace.tsx:25-35`). Discard guard `match-score-drawer.tsx:30-35,61-63` ('Bỏ tỷ số đang nhập?'). The only router blocker is `pages/ranking/ranking-rules-unsaved-guard.ts:3-35` (data router `useBlocker`).
- Filters ≈ 6 rows on a phone (`results-filters.tsx:7-11,19-40`).

## Overview
Priority P1 (HIGH for F02). Effort M–L (~2.5 d). Already done by W1–W2: lost-response reconcile, stored draft, re-login, Start as primary, auto-save on game done, remote-change banner (P11).

Left for this phase:
1. Phone layout: one row per game with large inputs, `enterKeyHint`, auto-advance after 2 digits, no auto-focus while SCHEDULED.
2. Optional quick mode (Q3): tap the game winner, type the loser's points.
3. Android Back while dirty asks before leaving.
4. Filters collapse on xs.
5. The 409 conflict alert becomes a panel comparing the saved copy (with who/when) and the typed one, with "Giữ bản đã lưu" / "Sửa theo bản của tôi".

## Key Insights
- **Phone = `!screens.sm`** via `Grid.useBreakpoint()` (checklist). Desktop keeps the grid unchanged.
- **Auto-advance:** after 2 digits, unless the value could still grow ("1" waits; "11" advances). Also advance when the value reaches 2 digits in a 21-point format. Max 3 digits stays.
- **Quick mode** (Q3 default yes, xs only): `Segmented` side picker per game + one input for the loser's points. Winner points = `max(pointsPerGame, loser + winBy)` from `detail.format`. A pure helper is unit-tested; it writes the same `GameDraft` so validation, auto-save and confirm are unchanged.
- **Conflict data** needs no new request: P11's reconcile already re-reads the detail on 409 (`fetchQuery`). The panel reads the cached detail (`matchDetailKey`) and the draft. Who/when = new `officialBy` / `officialAt`, only for OFFICIAL. For a LIVE conflict, the line is "Đã lưu tạm: …" without who.
- **Body stays < 200 lines:** the conflict panel, phone rows and back guard are separate files (checklist Q1), and the body only swaps two JSX lines and imports.
- **Back guard:** `useBlocker(dirty)` in `match-score-drawer.tsx`. It confirms with the existing discard copy; proceed → close the drawer and clear the stored draft (same as "Bỏ và đóng").

## Requirements
Functional
- API admin detail and list item: `officialAt: string | null`. Detail: `officialBy: { name: string } | null` (`User.name` by `officialById`; null if the user is gone).
- Phone rows (xs): "Ván n" label + two `Input size="large" inputMode="numeric" enterKeyHint="next"`. `aria-label`s are unchanged, as are status colours and messages. Desktop grid is unchanged.
- No auto-focus while `status === 'SCHEDULED'`; LIVE keeps the 80 ms initial focus only when the operator has not already focused a control inside that score grid. The mount-time option remains unchanged.
- Quick mode (conditional on Q3 yes): per game a `Segmented` [side1, side2] + a "Điểm bên thua" input. Typing fills both scores. Switching back to full entry keeps the values.
- Back while dirty → `useConfirmAction` 'Bỏ tỷ số đang nhập?'; cancel keeps the drawer; OK closes and clears the stored draft.
- Conflict panel (replaces the conflict `MatchProblemAlert` only):
  - title `MATCH_CONFLICT_TEXT`;
  - body "Đã lưu: 3–0 (11–9, 11–7, 11–5) · {tên} {HH:mm}" / "Bạn nhập: …";
  - actions `size="small"`: "Giữ bản đã lưu" (= `reloadFromProblem`) and "Sửa theo bản của tôi" (opens `AmendScoresModal` with `initialGames` = typed; only if OFFICIAL and `canAmend`; otherwise W1's info line "Báo quản trị viên mở lại trận #N").
- Official view: line "Chốt bởi {tên} lúc {HH:mm}" (new copy, verify) under the winner.
- Filters on xs: a "Bàn {x} ▾" chip (or "Bộ lọc") opening a `Drawer placement="bottom"` with the same controls; sm+ unchanged.
Non-functional: files < 200 lines; no new dependency; tokens only (no `fontSize: 12`, no `padding: 24`); ui-consistency verifying at 360, 390 and 1440.

## Architecture
```ts
// results/game-quick-entry.ts (pure)
export function quickGame(format: { pointsPerGame: number; winBy: number }, winner: 1 | 2, loserPoints: number): { a: string; b: string };
export function shouldAdvance(value: string, pointsPerGame: number): boolean; // 2 digits, or cannot grow within max legal score
// results/match-conflict-panel.tsx
export function MatchConflictPanel(props: { saved: MatchDetail; typed: GameScore[]; timeZone: string; canAmend: boolean; onKeepSaved(): void; onAmendMine(): void }): JSX.Element;
// results/use-drawer-back-guard.ts
export function useDrawerBackGuard(dirty: boolean, onLeave: () => void): void; // react-router useBlocker
```

## Implementation Steps
1. API: `officialAt` in `toMatchResultItem`; detail adds `officialBy` (one `user.findUnique` when `officialById` is set); e2e.
2. Admin types; `match-official-result.tsx` by/at line.
3. Pure helpers + node tests (quick entry, advance rule, conflict text lines).
4. `game-score-phone-rows.tsx`; `game-score-inputs.tsx` switches on breakpoint and applies the focus rule + `enterKeyHint`.
5. Quick mode (conditional Q3).
6. `match-conflict-panel.tsx`; body swaps the conflict alert for the panel; `AmendScoresModal initialGames`.
7. `use-drawer-back-guard.ts` in `match-score-drawer.tsx`.
8. `results-filters-phone.tsx` + `results-filters.tsx` xs switch.
9. Browser test; ui-consistency verifying.

## Tests (F = must fail on HEAD)
- API e2e `admin-match-official-by.e2e-spec.ts` (real Postgres):
  - **F** after confirm, the detail has `officialBy.name` = the confirming user and `officialAt` ISO; the list item has `officialAt`;
  - a SCHEDULED match → nulls.
  - Regression: `match-results`, `admin-match-list-order`, `match-concurrency`.
- Admin unit **F (new)**:
  - `quickGame` (11-pt: loser 9 → 11-9; loser 10 → 12-10; 21-pt: loser 19 → 21-19; winner side 2 swaps);
  - `shouldAdvance` ("1" no, "11" yes, "3" in 11-pt yes);
  - conflict lines format with en dash and ", ".
- Browser `phone-score-entry.browser.mjs` (Playwright routes, `page.clock`; 360, 390, 1440):
  - **F** xs: one row per game, no horizontal overflow at 360 px (`scrollWidth <= clientWidth` on the drawer body);
  - **F** typing "11" advances focus;
  - **F** no focus on open while SCHEDULED;
  - **F** quick mode fills 11-9;
  - **F** dirty + history back → confirm; cancel keeps the drawer;
  - **F** a 409 whose reconcile shows an OFFICIAL copy by "Trọng tài B" → panel lines, and "Sửa theo bản của tôi" opens amend prefilled;
  - sm+: the grid is unchanged (W1 suite `score-drawer-hardening` green).

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm db:print-target
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run test/admin-match-official-by.e2e-spec.ts test/match-results.e2e-spec.ts test/admin-match-list-order.e2e-spec.ts test/match-concurrency.e2e-spec.ts
pnpm --filter @kamito/admin typecheck && pnpm --filter @kamito/admin lint && pnpm --filter @kamito/admin test
node --test --test-concurrency=1 apps/admin/test/browser/phone-score-entry.browser.mjs apps/admin/test/browser/score-drawer-hardening.browser.mjs
```
Do not overlap P19's API e2e (shared `_test` DB).

## Todo List
- [ ] F tests red on HEAD (recorded)
- [x] API officialBy/At + e2e
- [x] Pure helpers + tests
- [x] Phone rows, focus rule, auto-advance, quick mode (if yes)
- [x] Conflict panel + amend prefill
- [x] Back guard, xs filters
- [ ] Browser + ui-consistency verifying (360/390/1440); `match-drawer-body.tsx` < 200 lines

## Success Criteria
- A Bo5 3–1 on a 390 px phone needs at most about 9 taps in full mode and about 7 in quick mode (audit baseline about 11). Counted in the browser test by recorded clicks + key events.
- No horizontal overflow at 360 px for Bo7.
- When two operators disagree, the second sees what was saved, by whom and when, and can keep it or amend with their own scores in one tap.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Auto-advance jumps on a legit 3-digit deuce score (e.g. 101) | L×L | Advance only when the value cannot grow into a legal score for the format |
| Blocker fires on in-app navigation (prev/next match) | M×M | Guard only router navigations leaving `/results` or popstate; drawer's own prev/next already uses the discard prompt |
| Quick mode mis-assigns winner | L×H | Segmented shows names; confirm modal still lists games; validation unchanged |
| Body passes 200 lines | M×L | Extraction plan above; checked in Todo |

## Security Considerations
`officialBy` exposes a staff display name to admin users only (admin endpoints, `matches.read`). No public change. Draft storage is unchanged.

## Next Steps
- Docs after I: `match-results.md` (phone mode, quick mode, conflict panel, officialBy).
- Remaining P11 M1 (drafts not cleared on logout) stays in W8.
- Rollback: revert; the API change is additive.

## Unresolved questions
1. Q3 quick mode on phones (default yes, xs only).
2. Venue model (audit Q1): phone per table vs central desk. Affects whether phone mode is the default on tablets (`sm`).
3. Copy "Chốt bởi {tên} lúc {HH:mm}" and "Điểm bên thua" (new, verify).

## PM sync — 2026-12-09

Implementation/test items are backfilled against its completed main commit, current source and W3 GREEN rerun (`reports/tester-261201-w3-regression-gate.md`). Historical red-on-base proof and full visual/physical criteria stay open where no complete hand-back exists. A green browser run alone does not certify keyboard/contrast/real QR/phone checks.

## Release focus follow-up — 2026-12-10

The 80 ms opening callback could steal focus from the second score cell before text insertion, replacing the first score and leaving the amended game incomplete. This surfaced as P11's operator escalation assertion failing in the desktop admin browser step of [CI 48498637257](https://github.com/nhonhoatran/wtt/actions/runs/48498637257) on `6ec619ac`; it is not an operator-permission defect. The unchanged-source diagnostic and new regression reproduce it at both 390 and 1440 px.

The candidate guard checks the active element in this grid's owner document and keeps it when already within the grid; otherwise the existing 80 ms first-cell focus remains. It does not claim to preserve unrelated controls outside the grid. Source and new regression are limited to `game-score-inputs.tsx` and `test/browser/score-drawer-hardening.browser.mjs`.

New regression red on baseline: 2/2. Original operator-escalation plus new regression green on candidate: 4/4, both widths, no retries. Candidate source is committed as `8e9add55`; [final review](../261204-1108-vttf-boss-feedback-priorities/reports/code-reviewer-261210-admin-focus-ci.md) approves 9.5/10 with no blocker. Admin lint/typecheck/build exit 0; the full `pnpm test:admin-browser` run is still in progress. Evidence lives in `test-results/ci-fixes-261210/admin-reopen/`. Keep both existing open checklist items: the new focused red/green evidence does not certify historical red-on-base for all P22 cases or the full visual/physical matrix. CI on the next release HEAD remains open.
