# Phase V5a report: visual lottery draw reveal (2026-12-08)

Branch `v5/05a` from main `db43521`. No migration. Switch `draw.revealScreen.enabled` default false; off = current behavior.

## Commits
See `git log db43521..v5/05a` (3 commits: api+shared, admin page+tests, docs+report).

## Files
- Shared: `packages/shared/src/tournament-settings.ts` (+9, only `drawRevealScreen`).
- API: `apps/api/src/modules/draws/draw-read.service.ts` (+`revealScreen` on groups/bracket; AppSettingsService injected from `../settings/`); new `apps/api/test/draw-reveal-switch.e2e-spec.ts`.
- Admin new (`apps/admin/src/pages/draw-reveal/`): `draw-reveal-plan.ts` (162), `draw-reveal-progress.ts`, `draw-reveal-page.tsx` (144), `-stage`, `-group-board`, `-bracket-board`, `-controls`, `-button`, `use-draw-reveal-{keys,autoplay,fullscreen}.ts`, `draw-reveal.module.css`.
- Admin edited: `app.tsx` (+2 lines: import + route outside AdminLayout), `draws-tab.tsx` (+eventId), `draw-panel.tsx` (+reveal link, standalone button for read-only roles), `draw-action-bar.tsx` (+reveal button first in bar).
- Tests: `apps/admin/test/draw-reveal-plan.test.mjs`, `draw-reveal-engine-identity.test.mjs`, helper `draw-reveal-fixtures.mjs`, `browser/draw-reveal.browser.mjs` (not run).
- Docs: `docs/huong-dan-boc-tham-truc-quan.md` (boss-facing), `draws-and-groups.md` section, `project-changelog.md`, `development-roadmap.md`.

## Tests run (env test.env, DB kamito_tt_w1p37b_test)
- admin typecheck, lint, vite build: pass. Admin unit: 352/352 (14 new: plan, progress, 80 engine-backed group cases + 20 KO).
- shared: build + tests 415/415. API typecheck + lint pass.
- API e2e: draw-reveal-switch (3), draws, draw-group-seeding, draw-pins-and-knockout-units: 36/36.
- Browser spec: `node --check` only (lead runs). It drives the real app (full admin via vite, mocked HTTP), not a fixture/html pair.

## Deviations
1. Browser spec uses real routes (hub + reveal page), no `draw-reveal.fixture.tsx/.html`.
2. Header title uses overview row `name ?? code` (overview has no discipline), not `subEventTitle`.
3. Read-only roles: action bar is shown only to `canUpdate`, so the button also renders standalone in the panel when `!canUpdate`.
4. Route imported statically (matches the other routes), not lazy.
5. Plan builder avoids `bracket-layout.ts` (extensionless imports break node tests); first-round labels computed from rounds/matches with `sideSourceLabel`, same wording.
6. `draw-reveal-controls` confirm via `useConfirmAction`; fullscreen/idle-hide in its own hook file.
7. Screenshots 1920x1080/1366x768 not produced (browser suite is lead's); spec writes them to `test-results/` when run.
8. Applied 2 pending additive migrations (20261207130000/130100) to the `_test` DB so e2e could run; no other DB change.

## Open questions
- Draw `version` on swap/replace: stale guard assumes it bumps (swap uses expectedVersion); not verified in browser.
- Bracket (MAIN) with a pin set: KO pins shown via `Đã ghim` using `draw.pins` only.
- Browser spec selectors (tooltip on disabled button, visibilitychange refetch) unverified by a run.

## Fix round (after review 7.5/10)
Root causes of the two red browser cases:
- B7: spec bug. The spec dispatched a non-bubbling `visibilitychange` on `document`; React Query listens on `window`, so no refetch. Fixed with `bubbles: true`.
- B8: spec bug. `Space` was pressed before the page had mounted its key listener. Spec now waits for "Lượt 0/16".
Real bug found while re-running: the step was re-read from the URL on every render, so fast key presses (clicker) could be lost. Step is now state, mirrored to `?step=` (read from the URL once at open). Key hook also subscribes once (handlers via refs).

Review items:
- H1: a seat with `sourceRef` (group finisher, qualifier, best-placed) is fixed, not a ball; board shows name plus origin ("Nhất bảng A", "Suất vòng loại 1"). 3 new unit cases.
- M1: errors only block when nothing is pinned; a failed refetch shows a "Mất kết nối" warning Alert and keeps the board. M2: `data = pinned ?? view.data ?? null`.
- L2 rows = max slot. L3 untitled sub-event is titled with `subEventTitle` from the sub-event list. L4 CSS split (`draw-reveal-board.module.css`), browser spec split (`draw-reveal.browser.mjs`, `draw-reveal-hub.browser.mjs`, `draw-reveal-support.mjs`), all under 200 lines. L5 stage lists the whole pot with drawn names struck. L6 stage moves to the next pot when the current one is empty. L7 keys ignored while a modal/dialog is open. L8 cursor hidden after idle in fullscreen. Guide: one sentence on seated players.
- L1 (reopen does not bump `Draw.version`): skipped, known.

Results: admin unit 355/355, typecheck, lint, build pass; `draw-reveal*.browser.mjs` 9/9, run twice.

## Fix round 2 (re-review 8/10)
- R1: "Tải lại" now resets the step (`setChosen(0)`); the shown step is also clamped to the plan total. B7 now presses keys before the draw change, asserts "Lượt 0/N", an empty board and no `?step=` after Tải lại, and runs a second case where the new draw is smaller (6 balls).
- R2: `goTo` returns early while there is no plan, so a key press during loading keeps the `?step=` restore position.
- R3: the modal check counts only `.ant-modal-wrap` elements that are displayed and visible.
- R5: warning text is now "Mất kết nối. Bảng vẫn giữ kết quả đang chiếu."
- R6: `BracketPosition.sourceRef` typed as the placeholder object (QUALIFIER, GROUP_PLACE, BEST_PLACED) or null; the cast in the plan builder is gone.
- R4 accepted as designed.
Results: admin unit 355/355, typecheck, lint, build pass; `draw-reveal*.browser.mjs` 10/10.
