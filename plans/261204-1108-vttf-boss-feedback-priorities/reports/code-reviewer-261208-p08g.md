# Code review: phase 08 lane G, draw reveal dark stage + logo (2026-12-08)

Range `main..v8/08g` (8fa2cf2..7d948f8), worktree `F:/wtt-wt/v8-08g`. Spec: `phase-08-...-reveal-stage.md` item 5. Context: phase 05a, `ui-consistency-checklist-p05a.md`.

**Score: 8/10. READY after M1 and M2 (both are one-line fixes); the Lows are optional.** There are no High findings. Light is still the default: when `revealOptions` is missing or `theme='light'`, the palette comes from the same tokens as before. Logo on by default matches the spec. The API change only adds a field, and that field holds public data only. The URL-param fix is correct, and I checked the race in a browser.

## Tests re-run by reviewer
- Admin node `test/draw-reveal*.test.mjs`: 22/22.
- Admin browser `draw-reveal-theme` + `draw-reveal` + `draw-reveal-hub`: 17/17.
- API e2e `draw-reveal-switch` on `kamito_tt_w1p37b_test` (checked with `db:print-target`): 4/4.
- Scratch browser probes (not committed):
  - Same-task `t`+`Space` and `Space`+`t`: the URL keeps both `step` and `theme`.
  - `history.length` stays 2, so every write is a replace and back/forward is not polluted.
  - Held `T` keeps flipping the theme (see M2).
  - Focus ring colours measured in dark (see M1).
  - Logos rendered from real 1600x200, 200x800 and 320x320 PNGs at 1366 and 1920. No horizontal scroll. The plate is at most 256x38 (wide logo at 1920) or 32x72 (tall logo). The header is at most 72 px tall and `Tiếp` stays in view.
  - Changing the setting during a show and then refetching flips the screen (see L1).

## High
None.

## Medium
**M1. The focus ring cannot be seen on the dark stage.** Measured in the browser: antd `darkAlgorithm` outlines buttons and Segmented in `rgb(15,40,93)` (`colorPrimaryBorder`) on the page colour `#0b1220`. That is 1.32:1, well under the 3:1 needed for non-text marks (WCAG 1.4.11 / 2.4.7). A presenter tabbing through `Tiếp / Hiện hết / Tự chạy / Sáng-Tối` cannot see where focus is. The dark palette test only checks text colours.
- `apps/admin/src/pages/draw-reveal/draw-reveal-page.tsx:178`
- Fix (smallest): `theme={dark ? { algorithm: theme.darkAlgorithm, token: { colorPrimaryBorder: DARK_PALETTE.accent } } : undefined}`.
- Alternative fix: `.page[data-theme='dark'] :focus-visible { outline: 2px solid var(--r-accent); outline-offset: 2px }` in `draw-reveal.module.css`.
- Either way, add a G4 assertion: focus `Tiếp`, then check ratio(outlineColor, pageBg) >= 3.

**M2. Holding T strobes the whole projector between light and dark.** In `use-draw-reveal-keys.ts:38` the T branch does not ignore `event.repeat`. In the probe, 5 auto-repeat keydowns gave 5 flips. A key held by accident means full-screen white/navy flashing at about 30 Hz, which breaks WCAG 2.3.1 (three flashes). Space and the arrows already move one step per press because of how stepping works, but the theme has no such guard.
- Fix: `if (event.key === 't' || event.key === 'T') { event.preventDefault(); if (!event.repeat) handlers.current.onTheme(); return; }`.
- Add a unit or browser case for it.

## Low
- **L1. The theme follows the live setting, not the pinned payload.** `draw-reveal-page.tsx:94` reads `(view.data ?? pinned)?.revealOptions?.theme`. `view` refetches on window focus, so an admin changing `draw.revealScreen.theme` during a show flips the stage when the presenter's window next gains focus (confirmed in the probe). The logo, on the other hand, comes from the pinned `data`.
  - Fix: use `(pinned ?? view.data)`. "Tải lại" then picks up the new setting, the same way it does for the draw.
- **L2. G6 does not test a wide logo.** `draw-reveal-theme.browser.mjs:625` serves a 1x1 PNG with `width=1600 height=200` attributes. CSS `width/height:auto` uses the image's natural size, so the image renders 1x1 and the 240/64 caps are never hit.
  - Fix: build a real PNG (for example a canvas `toDataURL` of 1600x200 in `page.evaluate`, as my probe did) and assert `img.width <= 240 && img.height >= 20`.
  - The probe shows the CSS itself is fine: the wide logo renders 191x24 at 1366 and 240x30 at 1920.
- **L3. The admin draw view now runs extra reads on every request.** `draw-read.service.ts:47,79` still calls `settings.get(drawRevealScreen)` separately, and `loadDrawRevealOptions` then does a second settings `getMany` and a `mediaAsset` lookup. These views are hit by the event hub and the reveal poll.
  - Fix: fold `drawRevealScreen` into the `getMany` in `draw-reveal-options.ts`, so it is one settings read plus at most one media read.
  - DRY: `LOGO_MIN_WIDTH = 320` and the logo lookup are copied from `public-site.query.ts:13,50`. Extract `loadSiteLogo(prisma, settings, env)`. The `RevealOptions` (admin) / `DrawRevealOptions` (API) shape could live in `@kamito/shared`.
- **L4. `tournament-settings.ts` is 210 lines, over the 200-line rule.** A cheap split: move `DRAW_REVEAL_THEMES` and the three `drawReveal*` settings into `packages/shared/src/draw-reveal-settings.ts` (`export const drawRevealSettings = {...}`) and spread them into `tournamentSettings`. Keys and access paths stay the same.
- **L5. `StatusTag` on the dark stage is a light pill** (`#f5f5f5` background with dark text). It is readable, but it is the only light element on the stage. It is cosmetic and can be left as it is.
- **L6. Light flashes before the draw loads.** The skeleton and loading state are always light, even when the saved theme is dark, because the setting arrives with the draw view. On a projector this shows a short white flash on open. Accept it, or note it in the guide.

## Checks that passed
- **Defaults and header.**
  - The light vars are identical to the old ones; `--r-flash` and `--r-empty` map to the tokens the CSS used before.
  - The older API without the field gives light with no logo (G1).
  - Logo order is image, then wordmark, then text. `onError` falls back to the wordmark and is keyed by URL, so a new URL tries again.
  - `headLeft` has `min-width:0` and the logo has `flex:none`, so the header cannot overflow (probe).
  - The only change to the light look is `align-items: baseline` to `center` in the header, which is acceptable.
- **API, security and read-only roles.**
  - `revealOptions` holds theme, showLogo, logoStyle and a logo URL that the public site already exposes. No ids, no alt text, no storage keys.
  - `site.logoMediaId` is checked as a uuid by the setting schema, and only READY media gets through `toPublicImage`.
  - The only new error paths are DB errors.
  - `DrawReadService` has no manual `new` anywhere, so the `API_ENV` injection is safe.
  - The read-only role e2e covers the field.
- **URL params.**
  - `updateRevealParams` reads `window.location.search` when it is called, as the react-router v7 data router expects.
  - Writes always replace and never push. Same-task combos keep both params.
  - `reload` now deletes only `step`, so the theme survives "Tải lại", which is the intended change.
  - The R1/R2 step logic is unchanged (`chosen` + `stepRef`, `total===0` guard), and B5/B7 pass. There is no effect or loop: theme state is derived, not synced.
- **T key.**
  - T is ignored in text fields and in `[role=dialog]` or an open `.ant-modal-wrap`.
  - With a Segmented radio focused, T works but Space and the arrows still go to the radio (old rule kept).
  - Ctrl/Alt/Meta are ignored. Clickers send PageUp/PageDown and do not clash with T.
- **Dark contrast** (palette math matches the browser read in G4).
  - Text on page, card, accent-bg and the flash start colour is at least 4.5:1.
  - The BYE label is muted italic; the empty seat is a `--r-empty` dash at 3:1 or more as a decorative mark. They have different colours and styles, so they stay distinct.
- **ui-consistency (p05a) by reading the code.**
  - Route, `RequireAccess`, `StatusTag`, `Result/LoadError`, the one window keydown hook, `useScreenWakeLock` and the live region are all unchanged.
  - The new toggle is antd `Segmented`, as the speed control is.
  - One deviation: the checklist says "no raw hex in admin", but `DARK_PALETTE` and the plate `#fff` are raw hex. This is justified as a fixed stage palette with AA tests. Record it in the checklist rather than change the code.

## Recommended actions
1. M1: make the focus ring visible in dark, and add an assertion.
2. M2: ignore `event.repeat` for T.
3. Optional: L1 (pinned theme), L2 (real wide PNG), L3 (fold the settings reads / logo helper), L4 (split the settings file).

## Unresolved questions
- Should the dark stage also restyle `StatusTag` (L5)? This is an owner taste call.
