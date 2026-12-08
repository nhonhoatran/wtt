# Code review: V5a visual draw reveal (main..v5/05a, db43521..8dc6525)

Date 2026-12-08. Adversarial review + UI-consistency verifying pass (code read only; browser suites left to the lead).

**Score: 7.5/10.** Mostly solid: the reveal is a pure function of the stored rows, never touches `randomSeed`, version bumps cover every draft/publish edit path, switch-off is exactly the extra `revealScreen:false`, cleanup of listeners/timers is correct. One spec violation on group/qualifier-fed main draws after placement (H1) and one live-show robustness bug (M1) should be fixed before merge.

## Scope
- 28 files, +1604/-8. Admin `pages/draw-reveal/*` (12 files), event-hub wiring (3), `app.tsx` route, API `draw-read.service.ts`, shared setting, tests (admin unit 2 + fixtures, admin browser 1, API e2e 1), docs (4).
- Checks run: admin `typecheck` pass, admin `lint` pass, admin unit `draw-reveal-plan` + `draw-reveal-engine-identity` 14/14 pass, API e2e `draw-reveal-switch.e2e-spec.ts` 3/3 pass on `kamito_tt_w1p37b_test` (`db:print-target` verified `_test`). Extra probe: engine `allocateGroups` 21 600 runs (POT_ORDER/SNAKE x units x sizes) always gives contiguous slots 1..n per group.

## Verification of the focus points
| Point | Result |
|---|---|
| Final board = stored draw (group) | OK. Pot = `GroupMember.slot`, target = (group code, slot); 80 engine-backed cases + fixtures. Swap exchanges slots (`group-member-swap.service.ts:34-35`) so no duplicate target after swap. |
| Final board = stored draw (KO, BYE/qualifier/best-placed placeholders) | OK before placement (BYE/QUALIFIER/GROUP_PLACE/BEST_PLACED fixed with `sideSourceLabel` wording, same pairing rule as `bracket-layout.ts`). **Not per spec after placement** - see H1. Replace-entry keeps one entry per slot - OK. |
| No `randomSeed` use / leak | OK. Order key `id:version:reveal`; `randomSeed` never read; e2e asserts still hidden from RESULTS_OPERATOR. |
| Stale guard triggers | `version` bumps via `bumpVersion` on regenerate (`draw-generation.service.ts:70`), group swap (`group-member-swap.service.ts:56`), KO swap/place-qualifiers (`draw-edit.service.ts:54,94`), place-group-qualifiers (`group-qualifier.service.ts:114`), publish/unpublish/replace/withdraw (`draw-post-publish.service.ts:59,75`), qualifying cascade (`:136`). Gap: match reopen un-seating a placed seat (`match-results/reopen-apply.ts:62`) rewrites a MAIN `BracketPosition` without bumping `Draw.version` - pre-existing, see L1. |
| Switch off = current behaviour | OK. Only `revealScreen` added to the two admin views (e2e compares key sets); `toDrawSummary` untouched; `DrawReadService` only used by the admin controller (no public leak). Cost: one `appSetting.findUnique` per view, inside the existing `Promise.all`. |
| Permissions / route | OK. `app.tsx` route inside `AuthGate`, outside `AdminLayout`, `RequireAccess tournaments read`; read-only roles get a standalone button (`draw-panel.tsx`, `!canUpdate`). |
| Keys / autoplay / fullscreen / wake lock cleanup | OK. Each hook removes its listener / clears its interval/timeout on unmount or dep change; wake lock reused, not copied. Reduced-motion block removes both animations and the controls transition. |
| Files < 200 lines | TS/TSX all under (page 143, plan 171). CSS module 232 and browser spec 219 over - L4. |
| Tests meaningful | Yes for identity/determinism/pots/progress; gap: no case for placed seats (H1) or non-contiguous slots (L2). |

## High

**H1 - Placed group/qualifier/best-placed seats are revealed as lottery balls (spec U4 / Key Insight 5 violated).**
`apps/admin/src/pages/draw-reveal/draw-reveal-plan.ts:150` treats every `source === 'ENTRY' && entry` position as a ball. After `place-group-qualifiers` / `place-qualifiers`, the engine rewrites the seat to `source: 'ENTRY'` and keeps `sourceRef` (`packages/competition-engine/src/fill-placeholder-positions.ts:6`, `best-placed-assignment.ts:51`; persisted by `draw-position-io.ts:23-26`; served as `sourceRef` by `draw-read.service.ts`). Effects:
- group-fed MAIN after placement: button becomes enabled and every group finisher is "drawn" from the "Không hạt giống" pot, although their slots were fixed by the main draw (GROUP_PLACE is deterministic). The audience is told a lottery placed "Nhất bảng A" in slot 1.
- KO + qualifying after placement: qualifier winners are mixed into the unseeded pot with directly drawn players.
- The boss guide (`docs/huong-dan-boc-tham-truc-quan.md` §1, §3) promises these slots "hiện sẵn từ đầu" / button disabled - true only before placement.
The unit test (`draw-reveal-plan.test.mjs` "group-fed main draw has no balls") only covers the pre-placement shape.
Fix: in `buildBracketReveal`, a position is a ball only when `source === 'ENTRY' && entry && !sourceRef`; otherwise fixed. Give `FixedSlot` an optional entry so the board shows the seated name plus origin, e.g. `label: entry ? \`${entry.displayName} (${sideSourceLabel(sourceRef)})\` : ...` (or render name + small origin line). Add a unit case: 4 GROUP_PLACE seats filled (`source:'ENTRY'`, `sourceRef:{type:'GROUP_PLACE',...}`) -> 0 steps, 4 fixed with names; and one mixed KO with 2 filled QUALIFIER seats -> those 2 fixed, rest balls.

## Medium

**M1 - A failed background refetch replaces the running show with an error screen.**
`draw-reveal-page.tsx:97` returns `LoadError` whenever `view.isError`, and `:95` whenever `overview.isError`. The view query refetches on every window focus (`refetchOnWindowFocus: true`); in TanStack Query v5 a failed refetch sets `isError` while keeping `data`. One Wi-Fi blip when the presenter clicks back into the projector window wipes the board mid-livestream (step is kept in the URL, but the screen shows an error until retry succeeds). The spec's intent (F8 "never silently swaps data mid-reveal") is that the pinned result stays on screen.
Fix: only block on errors when there is nothing pinned: `if (!data) return view.isError ? <LoadError/> : <Skeleton/>`, same for overview (`if (!overview.data) ...`); optionally show a small `Alert type="warning"` "Mất kết nối, đang thử lại" when `view.isError && data`.

**M2 - One-frame "Không tải được kết quả bốc thăm" flash on first load.**
`draw-reveal-page.tsx:45-49`: `pinned` is set in a `useEffect`, so the first commit after the view loads has `view.data` but `data === null` and renders the `LoadError` branch (`:97`) before the effect re-renders. Visible as an error flash on the projector at open and after "Tải lại" if `view.data` is null.
Fix: `const data = pinned ?? view.data ?? null;` (keep the effect to freeze it), and make `reload` set `pinned` from `view.data` as today.

## Low

**L1 - Stale guard misses a reopen that un-seats a placed MAIN slot.** `apps/api/src/modules/match-results/reopen-apply.ts:62` resets a MAIN `BracketPosition` to its placeholder without `bumpVersion` on that draw (pre-existing; match versions bump, draw version does not). After H1 is fixed this only changes a fixed label, so impact is small. Option: compare a cheap fingerprint in the page (`positions.map(p => p.source + p.entry?.id).join()`) in addition to `version`/`status`, or bump the MAIN draw version in the reopen path (separate change, wider blast radius).

**L2 - Group board height trusts `members.length`, not the max slot.** `draw-reveal-plan.ts:114`. If a group ever has a slot gap (legacy rows, future engine change), the ball with slot > count is in `steps` but never rendered, while the identity tests still pass (they compare `revealedUpTo`, not the rendered grid). Engine output is contiguous today (probe above). Fix: `rows: Math.max(0, ...group.members.map(m => m.slot))`, or throw `RevealPlanError` on a gap.

**L3 - Header uses the raw sub-event code when `name` is null** (`draw-reveal-page.tsx:106`, deviation 2 in the dev report). On a projector "MS · Nhánh chính" is less readable than "Đơn nam". The overview row has no discipline; acceptable for now, but consider adding `subEventTitle` data via the existing `['admin-sub-events', eventId]` query when the name is empty.

**L4 - Size cap:** `draw-reveal.module.css` 232 lines and `test/browser/draw-reveal.browser.mjs` 219 lines exceed the 200-line rule (NF3). Split the CSS (e.g. `draw-reveal-board.module.css` for board/slot rules) and the browser spec (B1-B2 hub vs B3-B9 page).

**L5 - Dead CSS / F4 wording:** `.drawn` (`draw-reveal.module.css:72-75`) is unused; the stage lists only remaining balls, while F4 says drawn ones dimmed/struck. Either remove the class or render drawn balls with it.

**L6 - "Hiện hết nhóm này" right after a pot ends** jumps to the end of the *next* pot (`draw-reveal-progress.ts:26-33`) while the stage still shows the finished pot ("Còn 0/4"). Consider switching the stage to the next pot when the current one is exhausted (`potIndexAt` = pot of `steps[step]` when `step > 0` and the last pot is done).

**L7 - Keys work behind the "Về đầu" confirm modal** (`use-draw-reveal-keys.ts`): ArrowRight/PageDown step the board while the modal is open. Skip when `document.querySelector('.ant-modal-wrap')` is open or when `event.target` is inside `[role="dialog"]`.

**L8 - Idle fullscreen keeps the mouse cursor on the projector.** Add `.page[data-idle] { cursor: none; }` (set on the page root) alongside hiding the controls.

## UI-consistency verifying pass (checklist `ui-consistency-checklist-p05a.md`)
| Item | Status |
|---|---|
| Route beside print/umpire, outside AdminLayout, `RequireAccess tournaments read` | Pass |
| One CSS module, colours from `theme.useToken()` as `--r-*` custom props, no raw hex | Pass (`--r-border`, `--r-card` added; fine) |
| Header: section title + `StatusTag` with `DRAW_STATUS_LABELS/COLORS`; site name from identity `siteName.vi` | Pass with deviation: `name ?? code` instead of `subEventTitle` (L3) |
| Loading `Skeleton active`; `LoadError` with retry; off / 0-ball `Result status="info"` + `BackLink` | Pass (error-on-refetch behaviour M1) |
| Controls `Button size="large"` bottom bar, primary "Tiếp", `Segmented` speed | Pass |
| "Về đầu" via `useConfirmAction` | Pass |
| Single window `keydown` hook with cleanup; inputs/modifiers ignored; focused button keeps Space/Enter | Pass (L7) |
| One `aria-live="polite"` node; big ball `aria-hidden` | Pass |
| `useScreenWakeLock` imported, not copied | Pass |
| Stale `Alert type="warning" showIcon` + "Tải lại" | Pass |
| `@keyframes` + `prefers-reduced-motion` block (new, reported) | Pass |
| Fullscreen behind `document.fullscreenEnabled`, hidden when unsupported (new) | Pass |
| Not copied: tab lock, offline queue, back guard, 720 px | Pass |
| Button first in action bar `Flex`, DRAFT and PUBLISHED, only with `revealScreen` | Pass (+ standalone for read-only, deviation 3, reasonable) |
| `href target="_blank" rel="noopener noreferrer"`, `PlaySquareOutlined` | Pass |
| Disabled = `Tooltip` > `span` > disabled `Button`, title "Nhánh này chưa có VĐV để bốc" | Pass |
| No new type in `draw-types.ts` | Pass (RevealSwitch in plan module) |
| Board cells: `[n]` seed before name, second line unit else clubs ` · ` else "Chưa có CLB" | Pass with drift: name is always `strong` (checklist: strong when seeded) - acceptable for a projector |
| KO fixed cells `'BYE'` / `sideSourceLabel()` | Pass before placement; after placement see H1 |
| New copy matches the list | Pass |
| Font sizes: ball name `clamp(2.5rem, 3.6vw, 5rem)` = 69 px at 1920; slots min 20 px | Pass by CSS reading; browser B9 to confirm |

## Boss-facing guide `docs/huong-dan-boc-tham-truc-quan.md`
No AI/tool names, no dev jargon (no API/setting/version/commit words); "BĐH" matches the other two `huong-dan-*` guides. Content issue only: §1 "nút mờ... chờ người đi tiếp từ vòng bảng" and §3 "ô chờ người đi tiếp hiện sẵn từ đầu" are wrong after placement until H1 is fixed (after the fix they hold; consider one sentence that seated finishers/qualifiers show their name from the start).

## Positive observations
- Pure, React-free plan builder with a defensive `RevealPlanError` instead of a wrong board.
- Engine-backed identity tests (80 group + 20 KO) on real allocation output.
- Pinned data + explicit "Tải lại": never swaps the board silently.
- Hooks are small, each with correct cleanup; refs avoid stale closures in autoplay.
- API change is minimal and covered by e2e incl. key-set equality and seed hiding.

## Recommended actions
1. H1: seats with `sourceRef` are fixed (show name + origin); add unit cases; re-check guide wording.
2. M1: keep the pinned board on refetch errors (view and overview).
3. M2: `data = pinned ?? view.data`.
4. L2, L4, L5 cheap cleanups; L1/L6/L7/L8 optional.

## Unresolved questions
- Should placed qualifier winners (randomly placed into Q slots by `fillQualifierSlots` with a placement seed) count as a separate "Suất vòng loại" pot instead of fixed? Spec says fixed; owner may prefer a pot for KO+qualifying events.
- Browser suite B1-B9 not run here (lead).

**Status:** DONE_WITH_CONCERNS
**Summary:** 7.5/10. Reveal faithfully mirrors stored draws pre-placement, no seed leak, stale guard covered by version bumps, switch-off clean; H1 (placed group/qualifier seats shown as lottery balls) and M1/M2 (error screen replacing the live board) need fixes.
**Concerns:** H1 contradicts spec U4 and the boss guide; M1 can blank the projector mid-show.

## Re-review (fix round 7742870..48b5576), 2026-12-08

**Score: 8/10. NOT READY** — one regression (R1) breaks the "Tải lại starts from 0" contract; one-line fix.

Ran: `node --test apps/admin/test/draw-reveal-plan.test.mjs` 15/15; `node --test apps/admin/test/browser/draw-reveal*.browser.mjs` 9/9. Plus a throw-away probe spec (outside the repo, not committed) that reproduced R1.

### Previous findings
| ID | Verdict | Notes |
|---|---|---|
| H1 | Fixed | `draw-reveal-plan.ts:160` only `source==='ENTRY' && entry && !sourceRef` is a ball; everything else is fixed with `seated` name/seed + origin from `sideSourceLabel(sourceRef)` (`:147-151`). Covers both fill shapes in the code: engine `fillPlaceholderPositions` (source ENTRY + sourceRef kept) and `best-placed-fill.ts:21` (source BEST_PLACED + entry). Unit cases: group-fed (no balls, 4 seated with "Nhất/Nhì bảng"), qualifier mix (balls a,b only; Q seats fixed). Final board = stored draw: every position is either a ball target or a fixed slot, B6 still asserts all ball names land on stored positions. |
| M1 | Fixed | `draw-reveal-page.tsx:102-105` block only without data; warning Alert `:124` keeps the board. |
| M2 | Fixed | `:54` `pinned ?? view.data ?? null`. |
| L2–L8 | Fixed | L2 rows = max slot (+unit). L3 `subEventTitle` fallback, query only when unnamed. L4 CSS/spec split. L5 struck drawn names. L6 `potIndexAt` next pot (unit updated 3→0, 4→1). L7 modal/dialog suppression. L8 `.page[data-idle]{cursor:none}`; timer cleanup in `use-draw-reveal-fullscreen.ts:27-30` correct. |
| L1 | Accepted known | — |

Browser spec changes are legitimate, not weakened: B7 `bubbles:true` is needed for React Query's window `visibilitychange` listener; B8 waits for "Lượt 0/16" before pressing (listener-mount race, not a product bug); B6 heading now "Hạt giống số 2" reflects intended L6 behaviour.

Key hook via refs (`use-draw-reveal-keys.ts:12-28`): single subscription, handlers read at call time, cleanup on unmount — no stale closures. Fast presses: `goTo` writes `stepRef` synchronously, so N presses between renders give N steps. URL mirror uses `replace:true`, so no history entries, no back/forward or URL→state loop (state is never re-read from the URL after the first press).

### New findings
**R1 (High, regression) — "Tải lại" keeps the old step.** `draw-reveal-page.tsx:96` `reload` clears `?step` and swaps `pinned`, but `chosen` (`:72`) is only set in `goTo` and never reset; once the operator has pressed any key, `step = chosen` survives. Probe: PageDown x4 → draw changes → Tải lại → screen shows "Lượt 4/13", 4 names of the *new* draw already on the board, URL without `?step` (a browser reload would then jump to 0). If the new draw has fewer balls, `chosen` is also unclamped (header "Lượt 12/8"). B7 misses it because it opens at `?step=4` and never presses a key (chosen stays null). Fix: in `reload` call `setChosen(0)` (or `goTo(0)` after `setPinned`), and extend B7 with one key press before the change.

**R2 (Medium) — a key press before the plan is built wipes the restore position.** Hooks run during loading; `goTo` with `total=0` bounds to 0, sets `chosen=0` and deletes `?step` (`:77-87`). On a slow venue network, reloading at `?step=20` and tapping the clicker while the skeleton shows restarts the ceremony at 0. Not reproducible with instant mocked HTTP. Fix: `if (!plan) return;` at the top of `goTo` (or ignore when `total===0`).

**R3 (Low) — modal check `document.querySelector('.ant-modal-wrap')` (`use-draw-reveal-keys.ts:19`).** antd keeps a hidden `.ant-modal-wrap` after close unless `destroyOnHidden`. Today's global modals (re-login, step-up) use `destroyOnHidden`, so safe; a future modal without it would silently kill the clicker for the rest of the show. Prefer checking a visible wrap (e.g. `[...].some(el => el.offsetParent)`), or `.ant-modal-wrap:not([style*="display: none"])`.

**R4 (Low) — stage header after a pot ends.** With L6 the just-drawn ball card (e.g. seed 1, tag "Hạt giống 1") sits under the next pot's heading "Hạt giống số 2 · Còn 1/1". Intended per L6; mention to owner if it reads oddly on the projector.

**R5 (Low) — warning text "đang thử lại" (`:124`).** React Query only retries on the next focus/visibility/refetch trigger after retries are exhausted; wording promises an active retry. Cosmetic.

**R6 (Low) — `BracketPosition.sourceRef` typed `string | null` (`draw-types.ts:67`)** while the API returns an object; the plan casts through `unknown`. Correct at runtime; type is wrong for other readers.

### Verdict
NOT READY until R1 is fixed (with a B7 extension); R2 recommended in the same commit. R3–R6 optional.
