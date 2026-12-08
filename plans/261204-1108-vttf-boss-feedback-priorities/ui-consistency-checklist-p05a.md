# UI consistency checklist - phase 05a (visual lottery draw reveal)

Sized as a new page plus one region of an existing page (one button in the draw action bar): the whole phase for the page, one position for the button. Read 2026-12-08 with search and read only. The code wins over this copy.

Reference chosen (nobody named one): the umpire scoring page (`pages/umpire/umpire-scoring-page.tsx`), level 7. Kind = full-screen admin page outside `AdminLayout` (`app.tsx:105-106`). Family: 2 members of 2 candidates (umpire page, match-sheets print page). The print page is a paper layout, so positions about live behaviour are counted on the umpire page only, and that is said per line.

## 1. Reveal page against full-screen admin pages - from umpire-scoring-page.tsx, 2 members of 2 candidates (routes outside AdminLayout in app.tsx)

Search: `<Route path=`, `RequireAccess`, `theme.useToken()`, `'--u-`, `useScreenWakeLock`, `<Result`, `<LoadError`, `<BackLink`, `aria-live|role="status"`, `useConfirmAction`, `addEventListener('keydown'` over apps/admin/src.

- [ ] route - `/events/:eventId/draws/:drawId/reveal` beside the print and umpire routes, outside `AdminLayout`, inside the auth gate, wrapped in `RequireAccess resource="tournaments" action="read"` - 2 of 2 full-screen routes sit there with `RequireAccess`
- [ ] page holder - one CSS module (`draw-reveal.module.css`) for layout only; colours come from `theme.useToken()` set as custom properties on the root (`--r-page`, `--r-text`, `--r-muted`, `--r-accent`, `--r-accent-bg`), as the umpire page sets `--u-*` - 1 of 1 live full-screen page; `theme.useToken()` used in 89 admin files, no raw hex anywhere in admin
- [ ] header - title line = sub-event title (`subEventTitle`) + `drawSectionTitle(kind, format)`; status through the shared `StatusTag` with `DRAW_STATUS_LABELS`/`DRAW_STATUS_COLORS` as draw-panel.tsx:112 - the shared tag, 3 files read `DRAW_STATUS_LABELS`; site name from identity `siteName.vi` as admin-layout.tsx:25
- [ ] loading / error / off / empty - `Skeleton active` while loading; `LoadError` with retry on a failed read (21 files use it); switch off and 0-ball draws use antd `Result status="info"` with a `BackLink` to the Draw tab, as the umpire "other tab" state and the print page - 2 of 2 members use `Result` for page-level states
- [ ] controls - antd `Button size="large"` row at the bottom (umpire toolbar puts the actions in the thumb zone; here it is the presenter's laptop, same bottom placement); primary = "Tiếp"; speed choice antd `Segmented` (5 files use it) - umpire toolbar, 1 of 1
- [ ] confirm "Về đầu" - `useConfirmAction` (20 files), never `window.confirm` - the shared piece
- [ ] keyboard - one `window` `keydown` listener in a hook with cleanup, as `use-schedule-board.ts:33-37` (1 window listener in admin); keys Space/Enter/ArrowRight/PageDown forward, ArrowLeft/PageUp back; ignored when focus is in an input or a modifier is held
- [ ] live region - one `aria-live="polite"` text node that speaks the ball that just landed; the big animated name is `aria-hidden` - umpire status line pattern (`umpire-status-line.tsx`), 10 admin files use a live region
- [ ] screen on - `useScreenWakeLock()` imported from `pages/umpire/use-screen-wake-lock.ts`, not copied - the shared hook, 2 files use it
- [ ] stale data - antd `Alert type="warning" showIcon` with an action button "Tải lại", as the draw panel's own warnings (`Alert` + action in draw-panel.tsx) - 1 of 1 in the draw area
- [ ] motion - CSS `@keyframes` in the module, plus a `@media (prefers-reduced-motion: reduce)` block that removes them - no precedent (0 `@keyframes`, 0 reduced-motion in admin): new, reported as such
- [ ] fullscreen - `document.documentElement.requestFullscreen()` behind `document.fullscreenEnabled`; button hidden when unsupported - no precedent (0 files): new, reported as such
- [ ] not copied from the umpire page: its tab-owner lock, offline queue, back guard and phone max-width (720 px); this page is read-only and sized for 1920x1080 / 1366x768

## 2. "Bốc thăm trực quan" button against the draw action bar - from draw-action-bar.tsx, 1 position in 1 bar

Search: `target="_blank"`, `<Tooltip`, `href=` over apps/admin/src/pages/event-hub.

- [ ] holder - inside the existing `Flex gap="small" wrap` of `DrawActionBar`, first item, shown for DRAFT and PUBLISHED, only when the view says `revealScreen` - 1 of 1 bar
- [ ] link - antd `Button icon={<PlaySquareOutlined />} href target="_blank" rel="noopener noreferrer"`, as the "Xem trang công khai" button (event-hub-actions.tsx:73); the print button (schedule-actions.tsx:45) omits `rel` - 1 of 2 add `rel`; taken because it is the safer of the two, reported
- [ ] disabled - `Tooltip` wrapping a `span` around the disabled button, title "Nhánh này chưa có VĐV để bốc" - 2 of 2 tooltips in this bar are written that way
- [ ] no new type in `draw-types.ts` (203 lines, already over the cap); the optional `revealScreen` type lives in the reveal module

## 3. Board cells against the group card member row - from group-member-list.tsx

- [ ] seeded entry - seed shown as `[n]` secondary text before the name, name `strong` when seeded - group-member-list.tsx:44-46
- [ ] second line - unit name when the entry has one, else clubs joined with ` · ` (the clubs helper is pasted in 2 files: group-member-list.tsx:19, match-versus-panel.tsx:15; this would be the 3rd copy - extraction proposed, not done in this phase); empty → "Chưa có CLB" as the group card
- [ ] KO fixed cells - `'BYE'` and `sideSourceLabel()` exactly as `bracket-layout.ts:39`; no new wording

## New copy for a person to read
"Bốc thăm trực quan", "Bắt đầu", "Tiếp", "Lùi", "Hiện hết nhóm này", "Tự chạy", "Về đầu", "Toàn màn hình", "Lượt {n}/{N}", "Nhóm bốc {k}", "Hạt giống số 1", "Hạt giống {a}–{b}", "Không hạt giống", "Đã ghim", "{tên} vào bảng {X}", "{tên} vào vị trí {n}", "Màn hình bốc thăm trực quan đang tắt", "Nhánh này chưa có VĐV để bốc", "Kết quả bốc thăm đã thay đổi (bốc lại hoặc đổi chỗ). Tải lại để công bố từ đầu.", "Kết quả đã được hệ thống bốc khi bấm Bốc thăm, màn hình công bố lần lượt.", "Đã công bố xong {N} VĐV".

## Verify (browser)
- 1920x1080 and 1366x768: no horizontal scroll; ball name ≥ 56 px at 1920; board names ≥ 20 px.
- Reduced motion emulated: no running animation after a step.
- Keyboard only: every control reachable, focus ring left to antd.

Cost: 24 project files opened, 21 searches; skill files read: finding-patterns SKILL.md, checklist.md.

## Deviation recorded in lane G (2026-12-08): raw hex on the dark stage

The dark reveal stage uses a fixed palette (`DARK_PALETTE` in `draw-reveal-theme.ts`) and a white plate behind an uploaded logo (`#fff`), so the page now has raw hex, against "no raw hex in admin" above. Accepted: antd tokens in the light algorithm cannot give a projector stage with guaranteed contrast, and the palette is checked by unit tests (AA on page, card, tint and landing flash) and by computed-style checks in `draw-reveal-theme.browser.mjs`. The light theme still comes only from `theme.useToken()`.
