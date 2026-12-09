# Phase 05a — Visual lottery-style draw reveal screen (Wave V5, row 5a)

**Status: merged into main `1ae447c`; review fixes applied, V5 gate GREEN (2026-12-08), browser 10/10 including projector sizes** · **Priority P2** · **Effort ~2 d** · **Schema migration: NO** (timestamp `20261208130000` stays reserved and unused)
Cook: `/ck:cook --auto f:\wtt\plans\261204-1108-vttf-boss-feedback-priorities\phase-05a-visual-lottery-draw-reveal.md`
Blocked by: 02b, 02c, 02e on `main` (done). Develop in worktree `F:/wtt-wt/v5-p05a`, branch `v5/p05a`.
Parallel with: V5c PWA (client app shell), club ranking table (ranking engine/API/public), tail-fix bundle. **This phase touches no file in `apps/client`, no i18n message file and no `app-setting-registry.ts`** (see Related Code Files, shared-file notes).

## Context Links
- Gap analysis row **A7** (`reports/gap-analysis-261204-boss-notes-vs-code.md`): "Màn hình bốc thăm trực quan kiểu xổ số" ❌; draw is one command, fixed `randomSeed`, replayable.
- `plan.md` rule 2 (every behaviour change has a switch; global switch = `AppSetting`), memory rule "keep code, add toggles".
- Draw engine and data: `docs/draws-and-groups.md` § Engine, § Mô hình dữ liệu, § API, § Tách đơn vị và hạt giống rắn (02b), § Ghim hạt giống (02c). Phase files `phase-02b-…md`, `phase-02c-…md`.
- Code read for this plan (verified 2026-12-08):
  - Engine: `packages/competition-engine/src/group-allocation.ts` (`GroupMemberSlot.slot` = "1 = pot 1 … also the round-robin slot"), `group-snake-allocation.ts` (`add()` sets `slot = members.length + 1`, tier by tier), `knockout-generator.ts`, `seeded-random.ts` (`createRng(seed).shuffle`).
  - API: `apps/api/src/modules/draws/{admin-draws.controller.ts, draw-read.service.ts (100 l.), draw-view.ts}`; `canSeeSeed` hides `randomSeed` from roles without `tournaments.update`.
  - Settings: `packages/shared/src/tournament-settings.ts` (180 l., group `draw` holds 4 settings), `apps/api/src/modules/draws/draw-params.service.ts:52,68` (pattern `this.settings.get(tournamentSettings.x)`).
  - Admin: `src/app.tsx:105-106` (print + umpire routes outside `AdminLayout` = full-screen pattern), `pages/event-hub/{draw-panel.tsx (170 l.), draw-action-bar.tsx (126 l.), draw-types.ts (203 l., already over cap — do not grow), draw-labels.ts (`drawSectionTitle`, `drawViewKey`), group-member-list.tsx}`, `pages/umpire/{umpire-scoring-page.tsx (token → CSS custom props), use-screen-wake-lock.ts, umpire-scoring.module.css}`.
  - Tests: admin unit `apps/admin/test/*.test.mjs` (node:test, imports `.ts`), admin browser `apps/admin/test/browser/*.browser.mjs` + `*.fixture.tsx` + `*.html` (mocked API, `request-foundation-support.mjs`), API e2e `apps/api/test/*.e2e-spec.ts`.
- UI checklist: `ui-consistency-checklist-p05a.md` (same folder).

## Overview
BTC runs the draw as today (wizard → `POST /sub-events/:id/draws`, one command, seeded RNG). A new full-screen admin page **"Bốc thăm trực quan"** then reveals that stored result step by step for a projector or the livestream (OBS window capture): pot by pot, ball by ball, each ball landing in its group row or bracket slot. The page **only reads** the draw; it never generates, publishes or writes anything. The reveal order inside a pot is presentation only; every ball lands exactly where the engine put it, so the screen cannot disagree with the draw panel, the public site or the audit.

Global switch `draw.revealScreen.enabled` (AppSetting, default **false** = today: no button, page answers "đang tắt").

## Key Insights
1. **No new randomness is needed and none is added.** The result already exists (`GroupMember` rows, `BracketPosition` rows). The reveal is a deterministic function of the stored result. Re-running the engine on the client would need `randomSeed` (hidden from read-only roles, and `draw.generate` audit says knowing it predicts results) and would break after post-draw edits (swap, replace-entry, withdraw). So: **reveal the stored rows, never replay the seed.**
2. **Pots already exist in the data.** Group draw: `GroupMember.slot` = pot/row (POT_ORDER: `pot + 1`; SNAKE: row in order of tiers then unseeded; both give "row k of every group"). KO draw: seed tier of `entry.seed` (1 | 2 | 3–4 | 5–8 | 9–16 | 17–32 | …, same tiers as `seed-positions.ts`), then one pot "Không hạt giống".
3. **Order inside a pot** (presentation only): seeded balls by seed ascending (seed 1 first — matches POT_ORDER "pot 1 to A..G in order" and fixed KO seeds 1/2); unseeded balls shuffled by `createRng(\`${draw.id}:${draw.version}:reveal\`)` from `@kamito/competition-engine` over the pot sorted by `entryId`. Key holds no secret, is identical for every viewer and changes on every regenerate (version bumps), so two screens of one draft show the same sequence.
4. **Everything the page needs is already served** by `GET /admin/draws/:id/groups|bracket` (members with `slot`, `entry.seed`, `entry.displayName`, `entry.unit`, `players[].club`; positions with `section`, `position`, `source`) and `GET /admin/events/:eventId/draws` (sub-event code/name/format, draw kind/status/version). Only the switch value is missing → one additive field `revealScreen: boolean` on the two draw view responses. No new route, no route-tag/cache rule, no permission row.
5. **KO non-ball slots** (`BYE`, `QUALIFIER`, `GROUP_PLACE`, `BEST_PLACED`) are not lottery outcomes; they are shown from the start as fixed labels, with the wording the admin bracket already uses (`bracket-layout.ts:33-40` `makeCell`: `'BYE'`, else `sideSourceLabel(firstRoundSideSource)` from `draw-labels.ts:103`). Group-fed MAIN before `place-group-qualifiers` therefore has 0 balls → button disabled with tooltip.
6. **02e team side lot** is a per-tie A-B-C/X-Y-Z choice recorded by hand, not a draw with pots → out of scope (Next Steps).
7. Size bound: groups ≤ 26 × 20 (01d cap) = 520 balls worst case; KO up to 256 slots. Hence "Hiện hết nhóm này" and auto-play speed; rendering is a static grid with one animated cell, no per-ball DOM animation library.

## Requirements
**Functional**
- F1 Switch off (default): no "Bốc thăm trực quan" button anywhere; direct URL shows `Result` "Màn hình bốc thăm trực quan đang tắt" + hint where to turn it on; API responses unchanged except the new `revealScreen: false` field.
- F2 Switch on: draw panel action bar shows "Bốc thăm trực quan" for every GROUP/MAIN/QUALIFYING draw (DRAFT and PUBLISHED); opens the page in a new tab. Disabled with tooltip "Nhánh này chưa có VĐV để bốc" when the draw has 0 balls.
- F3 Page header: site name, event name, sub-event title + `drawSectionTitle(kind, format)`, status tag ("Bản nháp"/"Đã công bố" via `DRAW_STATUS_LABELS`), progress "Lượt 12/48".
- F4 Stage: current pot title and its balls (drawn ones dimmed/struck, remaining ones listed; > 32 remaining → count only); the current ball big in the centre (name, unit or clubs, seed badge, "Đã ghim" tag if in `draw.pins`); then it lands in the board.
- F5 Board: GROUP → cards A..N, rows 1..size, empty rows as placeholders, filled in reveal order. KO → slots grouped by section (QUALIFYING: one block per section; MAIN: halves 1..S/2, S/2+1..S), fixed labels for non-ball slots from step 0.
- F6 Controls: "Bắt đầu" / "Tiếp" (Space, Enter, →, PageDown — presenter clickers send PageDown/PageUp), "Lùi" (←, PageUp), "Hiện hết nhóm này", "Tự chạy" toggle with speed `Segmented` 2 s / 4 s / 6 s, "Về đầu" (confirm), "Toàn màn hình" (Fullscreen API, hidden if unsupported), Escape leaves fullscreen only. Controls bar auto-hides after 3 s without pointer movement in fullscreen.
- F7 Step survives reload: current step in URL `?step=n` (replace, no history spam). End state = full result + line "Đã công bố xong N VĐV" (wording below).
- F8 Stale guard: the page pins the `version` it opened with; it refetches on window focus; a different version or status → `Alert type="warning"` "Kết quả bốc thăm đã thay đổi (bốc lại hoặc đổi chỗ). Tải lại để công bố từ đầu." with button "Tải lại" (resets to step 0). Never silently swaps data mid-reveal.
- F9 Wake lock while open (reuse `useScreenWakeLock`).
**Non-functional**
- NF1 Result identity: for every draw, the final board equals the stored members/positions (unit-tested, golden-style on real engine output).
- NF2 No new dependency; CSS keyframe animation only; `prefers-reduced-motion: reduce` → no motion, instant placement.
- NF3 Files < 200 lines each; `draw-types.ts` not grown.
- NF4 Readable from 10 m: ball name ≥ 56 px at 1920×1080, board names ≥ 20 px; contrast through antd tokens.
- NF5 Vietnamese UI copy, literals in components like the rest of event-hub (no dictionary in admin).

## Architecture
```
BTC: wizard ──POST /sub-events/:id/draws──▶ API engine (seeded RNG) ──▶ Draw + GroupMember / BracketPosition rows (unchanged)
                                                                                    │
admin draw panel ── "Bốc thăm trực quan" (only if view.revealScreen) ── new tab ─▶ /events/:eventId/draws/:drawId/reveal
                                                                                    │  (outside AdminLayout, RequireAccess tournaments read)
   GET /admin/events/:eventId/draws  (titles, kind, format)  ─┐                     │
   GET /admin/events/:eventId         (event name, cached key ['admin-event', id]) ─┤
   GET /admin/draws/:id/groups|bracket (+ revealScreen)     ─┴──▶ buildReveal(view, kind) ─▶ RevealPlan { pots[], fixed[], board shape }
                                                                                    │      (pure, admin src, unit-tested)
                                                    step n (URL) ─▶ revealedUpTo(plan, n) ─▶ Stage (pot + current ball) + Board
```
**Data in:** draw view payload (existing) + `revealScreen`. **Transform:** `buildGroupReveal` / `buildBracketReveal` → `RevealPlan` = `{ pots: { key, title, balls: RevealBall[] }[], steps: RevealBall[] (flattened), fixed: FixedSlot[], board }`; `RevealBall = { entryId, name, subLine, seed, pinned, target: { group, row } | { section, position } }`. **Out:** pixels only; nothing written, no audit.

**API change (additive):** `DrawReadService.groups/bracket` read `tournamentSettings.drawRevealScreen` via `AppSettingsService` (already injectable, used by `DrawParamsService`) and return `{ data: { ...toDrawSummary(...), revealScreen, groups|positions… } }`. `toDrawSummary` (used by generate/publish responses) is **not** changed.

**Setting (shared):**
```ts
drawRevealScreen: defineAppSetting({
  key: 'draw.revealScreen.enabled', group: 'draw',
  label: 'Bật màn hình bốc thăm trực quan',
  description: 'Thêm nút "Bốc thăm trực quan" ở tab Bốc thăm: công bố lần lượt từng nhóm, từng VĐV của kết quả đã bốc, để chiếu lên màn hình lớn hoặc phát trực tiếp. Tắt thì ẩn nút.',
  schema: z.boolean(), defaultValue: false, editor: { kind: 'boolean' },
}),
```
Added inside `tournamentSettings` (spread into the registry already) → registry file untouched; admin `/settings` group "Bốc thăm" shows it automatically; `PUT /admin/settings/:key` audits it (`setting.update`).

**Pot titles (new copy):** group: "Nhóm bốc {k}" (k = slot); KO: "Hạt giống số 1", "Hạt giống số 2", "Hạt giống {a}–{b}", "Không hạt giống". Fixed KO labels reuse admin bracket wording: `'BYE'` and `sideSourceLabel()` (`draw-labels.ts:103`) applied to the first-round match side holding the position, as `bracket-layout.ts:33-40` does — no new wording.

## Related Code Files
**Create (admin, folder `apps/admin/src/pages/draw-reveal/`)**
- `draw-reveal-plan.ts` (~120 l.) — types `RevealBall`, `RevealPot`, `RevealPlan`; `buildGroupReveal(data: GroupsData)`, `buildBracketReveal(data: BracketData)`, `revealOrderKey(draw)`, `knockoutSeedTier(seed)`. Pure, no React.
- `draw-reveal-progress.ts` (~50 l.) — `revealedUpTo(plan, step)` (Map target → ball), `potIndexAt(plan, step)`, `endOfPot(plan, step)`, `clampStep`.
- `draw-reveal-page.tsx` (~150 l.) — route component: params, 3 queries, switch/empty/error states, version pin + stale alert, step in URL, wake lock, layout.
- `draw-reveal-stage.tsx` (~110 l.) — pot list + current ball.
- `draw-reveal-group-board.tsx` (~80 l.), `draw-reveal-bracket-board.tsx` (~110 l.).
- `draw-reveal-controls.tsx` (~110 l.) — buttons, speed `Segmented`, fullscreen toggle.
- `use-draw-reveal-keys.ts` (~50 l.) — window `keydown` (pattern `use-schedule-board.ts:33-37`), ignores events from inputs/buttons with modifiers.
- `use-draw-reveal-autoplay.ts` (~40 l.) — interval, stops at end/on manual step/when tab hidden.
- `draw-reveal.module.css` (~140 l.) — layout + `@keyframes` + reduced-motion block; colours only from `--r-*` custom props set from `theme.useToken()` (umpire pattern).
- Tests: `apps/admin/test/draw-reveal-plan.test.mjs`, `apps/admin/test/browser/draw-reveal.browser.mjs`, `draw-reveal.fixture.tsx`, `draw-reveal.html`; `apps/api/test/draw-reveal-switch.e2e-spec.ts`; engine-backed identity test `apps/admin/test/draw-reveal-engine-identity.test.mjs` (builds real allocations with `allocateGroups`/`generateKnockout`, maps to view shape, asserts final board = allocation).
- Docs: `docs/huong-dan-boc-tham-truc-quan.md` (boss-facing guide, Vietnamese, no tool/AI names).

**Modify**
- `packages/shared/src/tournament-settings.ts` (+9 l. → ~189) — `drawRevealScreen`.
- `apps/api/src/modules/draws/draw-read.service.ts` (+6 l.) — inject `AppSettingsService`, add `revealScreen` to `groups()`/`bracket()`.
- `apps/admin/src/app.tsx` (+2 l.) — lazy import + route `/events/:eventId/draws/:drawId/reveal` beside the print route, `RequireAccess resource="tournaments" action="read"`.
- `apps/admin/src/pages/event-hub/draws-tab.tsx` (+1 l.) — pass `eventId={event.id}` to `DrawPanel`.
- `apps/admin/src/pages/event-hub/draw-panel.tsx` (+4 l.) — pass `revealHref` (or null) and `revealBallCount` to the action bar; query generic gains `& { revealScreen?: boolean }` (type from `draw-reveal-plan.ts`, not `draw-types.ts`).
- `apps/admin/src/pages/event-hub/draw-action-bar.tsx` (+10 l. → ~136) — "Bốc thăm trực quan" `Button icon={<PlaySquareOutlined />} href target="_blank" rel="noopener noreferrer"` first in the bar (before the draft buttons), Tooltip when disabled.
- `docs/draws-and-groups.md` — 6-line section "Màn hình bốc thăm trực quan (V5a)" + API table note `revealScreen`; link to the guide. `docs/project-changelog.md`, `docs/development-roadmap.md` (docs-manager).
**Delete:** none.
**Must not touch (parallel lanes / shared churn):** `apps/client/**`, `apps/client/src/i18n/**` message files, `packages/shared/src/app-setting-registry.ts`, `packages/shared/src/public-site-*.ts`, ranking files, `draw-types.ts`, `toDrawSummary` in `draw-view.ts`, engine source files (read-only import of `createRng`).
**Shared-file notes for the lead:** `tournament-settings.ts` (settings registry member, one block appended at the end of the `draw` group) — check no other lane edits it; `app.tsx` one route line — the tail-fix bundle may touch `app.tsx`; merge order irrelevant (distinct lines).

## Implementation Steps
1. Run `ui-consistency:finding-patterns` check against `ui-consistency-checklist-p05a.md` (already written); keep it open while building.
2. **Shared:** add `drawRevealScreen` to `tournament-settings.ts` (snippet above). Build `@kamito/shared`.
3. **API:** `DrawReadService` constructor gets `private readonly settings: AppSettingsService` (`AppSettingsModule` is `@Global()` and already injected into `DrawParamsService`; no module change). In `groups()` and `bracket()`: `const revealScreen = await this.settings.get(tournamentSettings.drawRevealScreen)` inside the existing `Promise.all`; spread after `toDrawSummary(...)`.
4. **API e2e** `draw-reveal-switch.e2e-spec.ts`: (a) default → `revealScreen === false` on groups and bracket, for ADMIN and a read-only role; (b) `PUT /admin/settings/draw.revealScreen.enabled {value:true}` → `true`; (c) response keys otherwise identical to before (snapshot of `Object.keys(data).sort()` minus `revealScreen`); (d) `randomSeed` still absent for the read-only role; (e) audit row `setting.update` for the flip. Reset the setting in `afterAll`.
5. **Plan builder** `draw-reveal-plan.ts`:
   - `revealOrderKey = (d) => \`${d.id}:${d.version}:reveal\``.
   - Group: pots = distinct `slot` ascending; ball target `{ group: code, row: slot }`; within pot: seeded (`entry.seed != null`) by seed asc, then the rest = `createRng(key + ':' + slot).shuffle(sortedByEntryId)`.
   - KO: balls = positions with `source === 'ENTRY' && entry`; tier = `knockoutSeedTier(entry.seed)` when `seed <= (draw.seedCount ?? 0)`, else unseeded pot; pots ordered by tier; same in-pot ordering rule; `fixed` = all other positions with their label.
   - `subLine` = `entry.unit?.name ?? clubs (deduped, ' · ')` — third copy of the clubs helper (see checklist; extraction deferred).
   - `pinned` = `draw.pins?.some(p => p.entryId === ball.entryId)`.
   - Defensive: duplicate target or entry → throw `RevealPlanError` → page shows `LoadError`-style Result "Không dựng được màn hình bốc thăm cho nhánh này" (never a wrong board).
6. **Unit tests** `draw-reveal-plan.test.mjs`: POT_ORDER 3 groups/12 entries; SNAKE with pins; uneven last pot (13 entries/4 groups); KO 16 with 4 seeds + 3 BYE; QUALIFYING 2 sections; group-fed MAIN (0 balls, fixed GROUP_PLACE labels); same input twice → same order; version change → different unseeded order, same final board; final board = input for all cases; seed order inside pot. `draw-reveal-engine-identity.test.mjs`: 20 seeds × {POT_ORDER, SNAKE, SNAKE+unit, KO+pins+balance} from the real engine → final board equals engine output.
7. **Progress helpers** + tests in the same unit file (step 0 = nothing, last step = all, `endOfPot`, clamp out-of-range `?step=`).
8. **Page + parts** (steps 8a–8d each < 200 lines):
   a. `draw-reveal-page.tsx`: queries — overview `drawsOverviewKey(eventId)` (`draw-labels.ts:53`, same fetch as `draws-tab.tsx:32`), event `['admin-event', eventId]` (same key as `EventHubPage`), view `drawViewKey(drawId)` with `refetchOnWindowFocus: true`, `staleTime: 0`. Determine kind from overview row. States: loading `Skeleton`, error `LoadError`, `revealScreen === false` → `Result status="info"`, 0 balls → `Result` "Nhánh này chưa có VĐV để bốc" + `BackLink`. Version pin in `useRef` on first success.
   b. Stage + boards render from `revealedUpTo`; the ball that just landed gets `data-new` (CSS pulse 600 ms); `aria-live="polite"` region announces "{name} vào bảng {X}" / "vào vị trí {n}".
   c. Controls + keys + autoplay; fullscreen via `document.documentElement.requestFullscreen()` guarded by `document.fullscreenEnabled`.
   d. CSS: grid 2 columns at ≥ 1280 px (stage 35 % / board 65 %), stacked below; font sizes via `clamp()`; reduced-motion block.
9. **Wire-up:** route in `app.tsx`; `draw-panel.tsx` passes `revealHref = view.data?.revealScreen ? \`/events/${subEvent.eventId}/draws/${ref.id}/reveal\` : null` (`SubEventRecord` has no `eventId`: `DrawPanel` gets a new prop `eventId`, passed by `draws-tab.tsx:88` from `event.id`) and ball count from `buildReveal` (memoised) to `DrawActionBar`.
10. **Browser spec** `draw-reveal.browser.mjs` (mocked API, fixture renders the page via router at `?case=`): see Success Criteria B1–B9. Screenshots 1920×1080 and 1366×768 attached to the review report.
11. `pnpm --filter @kamito/admin typecheck`, lint; affected tests only (tiered gate): admin unit file(s), admin browser `draw-reveal.browser.mjs` + `draw-group-seeding.browser.mjs` + `draw-pins-and-presets.browser.mjs` (action bar regression), API e2e `draw-reveal-switch` + `draws.e2e-spec.ts`.
12. Docs (docs-manager): guide `docs/huong-dan-boc-tham-truc-quan.md` (how to turn on, run the draw first without showing the panel on the projector, open the screen, keys/clicker, "kết quả đã được máy bốc khi bấm Bốc thăm; màn hình chỉ công bố lần lượt"), `draws-and-groups.md` section, changelog, roadmap.
13. Code review (code-reviewer), fix, then lead merges.

## Todo List
- [x] Setting `draw.revealScreen.enabled` in `tournament-settings.ts`
- [x] `revealScreen` on `GET /admin/draws/:id/groups|bracket`
- [x] API e2e `draw-reveal-switch.e2e-spec.ts`
- [x] `draw-reveal-plan.ts` + `draw-reveal-progress.ts`
- [x] Unit tests (plan, progress) + engine identity test
- [x] Page, stage, boards, controls, keys, autoplay, CSS module
- [x] Route in `app.tsx`; button in `draw-action-bar.tsx`; props in `draw-panel.tsx`
- [x] Browser spec + fixture + html; screenshots 1920×1080 / 1366×768
- [ ] Walk `ui-consistency-checklist-p05a.md`
- [x] Docs: guide, draws-and-groups section, changelog, roadmap
- [x] Code review + fixes

## Success Criteria
**Unit (node:test, `apps/admin/test`)**
- U1 For every fixture and every engine-generated draw (≥ 80 cases), board after the last step == stored members/positions; no ball lost or duplicated.
- U2 Pots: group pots = distinct slots ascending; KO pots = 1 | 2 | 3–4 | 5–8 | … | unseeded; seeds ascending inside a pot.
- U3 Determinism: same `(id, version)` → same step order; version+1 → unseeded order differs (for a pot ≥ 4) but final board identical.
- U4 Group-fed MAIN before placement → 0 steps, all slots fixed labels; after placement still 0 balls (GROUP_PLACE is fixed) — button disabled.
- U5 Malformed payload (two balls same target) → `RevealPlanError`.
**API e2e** (`draw-reveal-switch.e2e-spec.ts`)
- A1 default `revealScreen: false` on both endpoints, ADMIN and read-only role. (F on HEAD: field missing.)
- A2 after PUT setting true → `true`; audit `setting.update` row exists.
- A3 other keys unchanged; `randomSeed` still hidden from read-only role.
- A4 existing `draws.e2e-spec.ts`, `draw-group-seeding.e2e-spec.ts`, `draw-pins-and-knockout-units.e2e-spec.ts` green.
**Admin browser** (`draw-reveal.browser.mjs`, mocked API)
- B1 switch off: draw panel has no "Bốc thăm trực quan" button; direct URL shows "đang tắt" Result. (F on HEAD for the URL.)
- B2 switch on: button present for DRAFT and PUBLISHED, `target="_blank"`; disabled + tooltip on a 0-ball MAIN.
- B3 group draw 4×4: step 0 board empty; Space ×5 → 5 names placed in the expected cells (expected = plan order computed in the spec from the same fixture); ← removes the last.
- B4 "Hiện hết nhóm này" jumps to end of pot; progress text "Lượt 8/16".
- B5 reload with `?step=7` restores 7 placed names.
- B6 KO 16 with 3 BYE: BYE cells labelled from step 0; final board matches fixture positions.
- B7 version change on refetch → warning Alert + "Tải lại" → step 0.
- B8 `prefers-reduced-motion: reduce` (emulated) → no running animation (`getAnimations().length === 0` after a step).
- B9 1920×1080 and 1366×768: no horizontal scroll, ball name font-size ≥ 56 px at 1920; no page errors.
**Done =** all above green, checklist walked, docs merged, owner sees a demo on staging projector size.

## Risk Assessment
| Risk | L × I | Mitigation |
|---|---|---|
| Audience thinks the screen "draws" live while the result was fixed earlier → trust issue | M × H | Guide + on-screen footnote at step 0: "Kết quả đã được hệ thống bốc khi bấm Bốc thăm, màn hình công bố lần lượt." Result equals audit `draw.generate`; BTC may show the draw version/time. |
| BTC shows the draw panel (full result) on the projector before the reveal | M × M | Guide: open the reveal tab on the projector, keep the hub on the laptop; button opens a new tab. |
| Draft regenerated/swapped mid-reveal → screen shows old result | L × H | Version pin + focus refetch + blocking warning (F8). |
| Slot semantics differ from "pot" in future engine changes | L × M | Engine-identity test (U1) on real engine output for both modes; doc note in `group-allocation.ts` comment already states slot = pot. |
| Big draws (500 balls) tedious | M × L | "Hiện hết nhóm này", autoplay 2 s, pot list shows count only > 32. |
| Projector contrast/washed-out light theme | M × M | Token colours, large bold type; dark variant listed as unresolved question. |
| Shared-file conflict with parallel lanes | L × L | Only `tournament-settings.ts` + one `app.tsx` line shared; no client/i18n/registry edits. |
**Rollback:** set `draw.revealScreen.enabled = false` (instant, no deploy). Code rollback = revert the merge commit; no migration, no data written, so nothing to undo in the DB.

## Security Considerations
- Route behind `AuthGate` + `RequireAccess tournaments read` — same audience that already sees drafts in the hub. No public exposure of drafts.
- Reveal order key uses `draw.id:version`, never `randomSeed`; `randomSeed` visibility rules unchanged (A3).
- Read-only page: no write calls, no audit noise. Setting flip audited by existing `setting.update`.
- `target="_blank"` with `rel="noopener noreferrer"`. No `dangerouslySetInnerHTML`; names rendered as text.

## Next Steps
- **V5a-2 (deferred, YAGNI):** public read-only replay at `/[locale]/events/[slug]/draws/[subEventCode]/reveal` for PUBLISHED draws only — needs client i18n keys (vi/en) and a public payload with `slot`; wait until V5c PWA lane has merged the client shell/i18n files. The pure plan builder could then move to `packages/shared` so both apps share it.
- Live sync of the step to viewers' phones (needs persisted state + polling) — only if the boss asks after seeing V5a.
- Team side lot (02e) ceremony view — not a pot draw; out of scope.
- Extract the third copy of the clubs-text helper (`group-member-list.tsx`, `match-versus-panel.tsx`, reveal) into one admin helper in a later tidy-up.

## Decisions taken (planner, no user questions)
1. Reveal the stored result; never re-run the engine client-side, never use `randomSeed` on screen.
2. Pot = `GroupMember.slot` (groups) / seed tier (KO); in-pot order = seeds asc, then deterministic shuffle keyed `id:version:reveal`.
3. Admin-only full-screen page in this phase; public replay deferred (V5a-2) to avoid client/i18n churn with V5c.
4. Global AppSetting `draw.revealScreen.enabled`, default false, delivered via an additive `revealScreen` field on the two existing admin draw view endpoints; no migration (`20261208130000` unused).
5. Page is read-only (no publish button on it); publish stays in the draw panel.
6. Light antd-token theme as the umpire page; no new theme piece.
7. Step kept in URL for reload safety; no server-side reveal state.

## Unresolved questions
1. Dark "stage" theme for projectors (nested `ConfigProvider` with `theme.darkAlgorithm`, no precedent in admin) — owner preference?
2. Pot wording: "Nhóm bốc 1" vs "Nhóm hạt giống 1" vs "Pot 1" — owner to pick (default "Nhóm bốc").
3. Should the page show sponsor/brand logo (01b brand mark) in the header for livestream branding?
4. Should "Bốc thăm trực quan" also be allowed for roles with only `tournaments.read` (e.g. media staff running the projector) — current plan: yes, same as draw view.

## PM sync — 2026-12-09

Implementation, API/unit tests, review/fixes, docs and full browser gate are mapped to `tester-261208-v5-integration-gate.md`. B9 projector cases pass at 1920×1080 and 1366×768; screenshot files are retained in `F:/wtt-wt/v9-int/test-results/draw-reveal-{1920x1080,1366x768}.png`. Full checklist sign-off remains open; a passing browser suite is not a complete calibrated visual review.
