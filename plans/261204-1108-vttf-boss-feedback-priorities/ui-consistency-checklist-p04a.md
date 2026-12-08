# UI-consistency checklist — P04a: per-match livestream link

Snapshot read 2026-12-07 at `f8b13d7` (worktree `v4/04a`). If this file and the code disagree, the code wins.
Scope: admin results drawer header + table board card; client public match page and match card. Theme = Ant Design (admin, `theme.useToken()` spacing) and `@kamito/ui-tokens` CSS variables with px literals on a base of 4 (client). No dark mode.
Reference (level 7): each surface with the link empty (pre-change look), and the neighbouring pattern of the same job: admin `MatchUmpireField` (drawer header, role-gated, toast on success), client `VideoEmbedFacade` (click-to-load iframe), `LiveBadge` and `.btn-outline`.

## Admin: results drawer header (`match-drawer-header.tsx`)
- Header is a vertical `Flex gap={4}`: title row, `Typography.Text type="secondary"` info line, then `MatchUmpireField` (a full-width `Select`, `maxWidth: 320`, role-gated with `useCan`, returns `null` when not allowed). The new `MatchStreamField` is the next child, same gating style (`useCan('matches','amend')`), returns `null` otherwise.
- Writes go through `useApiMutation` (`successText` toast, `invalidate: [matchDetailKey, matchesKey]`); the umpire field shows errors as toasts. The stream field sets `toastErrors: false` and shows the validation text inline under the URL input (`status="error"`), because the 422 is about one field.
- Controls: `Input` (placeholder "Dán link YouTube, Facebook hoặc TikTok"), optional label `Input`, `Button size="small"` "Lưu", "Xóa link" (`size="small"`, only when a link is saved). Same `maxWidth: 320` as the umpire select so the header column keeps one width.
- Link stays editable in every status (unlike the umpire field, which hides at OFFICIAL).
- [ ] With no permission (UMPIRE, viewers): header looks exactly as today; no empty gap.
- [ ] With permission and no link: one extra block under the umpire select, same gap (4) as the other header rows.
- [ ] Used by both `match-drawer-body.tsx` and `tie-drawer-body.tsx`, so team ties get the field with no extra wiring.

## Admin: table board card (`table-board-card.tsx`)
- `Line` = `Flex vertical gap={token.marginXS}`: secondary title text, `MatchBody`, button row. Icon goes inline next to the title (`Flex align="center" gap="small"`), `VideoCameraOutlined` + `Tooltip` "Có link trực tiếp" with `trigger={['hover','focus']}`, focusable (`tabIndex={0}`, `role="img"`, `aria-label`) like the `busy` badge pattern in the same file.
- Icon only; no editing on the card. Absent when `stream` is null so lines look as today.
- [ ] `ScheduleMatch extends MatchListItem`, so `stream` comes from the list payload (`toMatchResultItem`).

## Client: match page (`matches/[matchNo]/page.tsx`)
- Order: crumbs, eyebrow, `h1`, optional `AutoRefresh`, `MatchScoreboard`, `MatchMetaRow` (dl, `margin: 16px 0 0`, bordered rows, centered from 768px), then `.layout`.
- New `MatchStreamPanel` sits between `MatchMetaRow` and `.layout`, renders `null` without a stream (no wrapper, no empty heading), `margin: 16px 0 0`, same max width as the facade (960px), centered from 768px like the meta row.
- Embed (YouTube/Facebook): reuse `VideoEmbedFacade` (button with thumbnail-less dark 16:9 box, label pill). Fallback anchor "Mở trên trang gốc" under it (`rel="noopener noreferrer" target="_blank"`).
- Link-only (TikTok): `.btn-primary` anchor (min-height 44, focus ring from global) with an external-link glyph (inline SVG, `aria-hidden`).
- Button text: LIVE "Xem trực tiếp"/"Watch live"; other statuses "Xem video trận đấu"/"Watch match video". Optional label shown as muted text next to it.
- [ ] No stream: DOM and spacing identical to today (nothing between meta row and layout).
- [ ] Facade keyboard focus ring uses the existing `:focus-visible` outline (add one for `.facade`, which has none today inside this panel only through a panel-scoped rule; `video-embed.module.css` left untouched).
- [ ] 390 px: panel full width, no horizontal scroll; 1440 px: centered, max 960.

## Client: match card (`match-card.tsx`)
- `.status` is `inline-flex; gap: 8px`: optional table chip, then `LiveBadge` or time/result text. Stream icon goes first inside `.status` after the table chip... rule: beside the `LiveBadge` for LIVE and beside the time for others, so it is the last item before the badge/time (flex order: table chip, icon, badge/time).
- Icon only: inline SVG 14px, `currentColor` on `--color-text-muted`/ink, wrapped `span role="img" aria-label={t.match.stream.available}`; the whole head is already one link, so the icon is not a separate target.
- Cards are also rendered in schedule lists, brackets, group tables, results strip; all pass the same `PublicMatchCard`, so only `hasStream` matters.
- [ ] No `hasStream`: markup unchanged (no empty span).
- [ ] 390 px: head wraps no worse than with a long table chip (icon is 14px + 8px gap).

## Copy (client `match.stream.*`, vi + en; admin copy is Vietnamese like its neighbours)
- vi: watchLive "Xem trực tiếp", watchVideo "Xem video trận đấu", available "Có link xem trực tiếp", openExternal "Mở trên trang gốc".
- en: "Watch live", "Watch match video", "Livestream link available", "Open on the original site".
- [ ] i18n key parity test passes.

## Searches (all must return only the listed files)
- **T1** `<MatchUmpireField` (admin src) -> only `match-drawer-header.tsx`; `MatchStreamField` added next to it.
- **T2** `<VideoEmbedFacade` (client src) -> content video pages + the new panel; component itself untouched.
- **T3** `<MatchCard` / `LiveBadge` use in `match-card.tsx` -> one place; no other card renders the badge for matches.
- **T4** `hasStream`, `stream` in public contract -> optional fields only; fixtures untouched.
