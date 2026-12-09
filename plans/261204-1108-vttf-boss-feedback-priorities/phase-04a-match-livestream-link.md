# Phase 04a — Per-match livestream link (Wave V4, group V4-A)

**Status: merged into main `e7870f5` (2026-12-08); V3/V4 integration gate GREEN (`tester-261207-v34-integration-gate.md`), subsequent V5/V8/V9 regression recorded** · **Schema migration: YES** (small, additive: `Match.streamUrl`, `Match.streamLabel`)
Cook: `/ck:cook --parallel f:\wtt\plans\261204-1108-vttf-boss-feedback-priorities\phase-04a-match-livestream-link.md`
Blocked by: V0 (W8 landed). Parallel with 04c-1. **Schema lane:** this phase edits `draws-and-matches.prisma` and adds its migration first; 04c-1 starts its schema step after this migration is committed.

## Context Links
- Plan priorities row 4a ("Trống = không hiện"); gap analysis B7 (`Match` has no field; `Video` is per event).
- Docs: `docs/match-results.md` (API, permissions, revalidate), `docs/public-site.md` § Content-Security-Policy, § Dữ liệu và cache, `docs/cache-revalidation.md` (every mutation must map to tags), `docs/auth-and-rbac.md` (matrix).
- Code (verified): `apps/api/src/modules/videos/video-url-parser.ts` (`parseVideoUrl`, YouTube/Facebook, `VIDEO_EMBED_HOSTS`), `packages/shared/src/https-url.ts`, `apps/client/src/lib/content-security-policy.ts` (`videoFrameOrigins`: youtube-nocookie + facebook only), `apps/client/src/components/content/video-embed-facade.tsx` (click-to-load iframe), `apps/client/src/components/common/live-badge.tsx`, `apps/client/src/components/matches/{match-card.tsx (67 l., LiveBadge :46), match-meta-row.tsx}`, `apps/client/src/app/[locale]/events/[slug]/matches/[matchNo]/page.tsx`, `apps/api/src/modules/public-competition/{public-match.serializer.ts (PUBLIC_MATCH_CARD_SELECT), public-matches.query.ts:75 detail}`, `apps/api/src/modules/matches/{admin-matches.controller.ts, match-view.ts, matches.module.ts}`, `apps/api/src/modules/revalidation/cache-tags.ts:142`, `apps/admin/src/pages/results/{match-drawer-header.tsx, match-types.ts}`, `apps/admin/src/pages/event-hub/table-board-card.tsx`.

## Overview
Priority P1 · Effort ~1 d. Desk staff paste a YouTube/Facebook/TikTok link on a match; the public match page shows "Xem trực tiếp" (embed for YouTube/Facebook, plain link for TikTok); match cards show a stream icon next to the LIVE badge. Empty field = nothing shown (current behaviour).

## Key Insights
- Reuse `parseVideoUrl` for embeds (DRY); YouTube live URLs use `/live/<id>` which the parser does not accept → a thin wrapper `match-stream-url.ts` maps `/live/<id>` to `/watch?v=<id>` before calling it, without changing what the Videos CMS accepts.
- CSP needs **no change**: embeds come from the two origins already in `frame-src`; TikTok is link-only (`target=_blank rel="noopener noreferrer"`), no iframe.
- Permission: the desk roles = whoever has `matches.amend` (ADMIN, RESULTS_OPERATOR, CHIEF_REFEREE; not UMPIRE). No new action needed.
- Like umpire assignment, setting a link **does not bump `Match.version`** (no false score conflicts); audit + tags only.

## Requirements
- `streamUrl` ≤ 2048, https only, host in allow-list: embed hosts from `VIDEO_EMBED_HOSTS` (default youtube.com, m.youtube.com, youtu.be, facebook.com, fb.watch) + link-only `tiktok.com`, `www.tiktok.com`, `vt.tiktok.com`. Anything else → 422 `VALIDATION_FAILED` `fields.streamUrl` "Chỉ nhận link YouTube, Facebook hoặc TikTok (https://)". Stored normalized (`normalizedUrl` for embeds, URL string otherwise).
- `streamLabel` optional, trimmed, ≤ 60 chars, `isSafeText` (e.g. "Kênh VTTF").
- Any match status may hold a link (pre-match announcement, replay after OFFICIAL).
- Public detail `stream: { url, label, embed: { provider: 'youtube'|'facebook'; embedId } | null } | null`; card `hasStream?: boolean` (optional → no fixture churn).
- Button text: LIVE → "Xem trực tiếp" / "Watch live"; otherwise "Xem video trận đấu" / "Watch match video".

## Architecture
```
Admin drawer / board card ─PUT /admin/matches/:id/stream {streamUrl|null, streamLabel?}─▶ MatchStreamService
  lock Match row (FOR UPDATE, no version check) ─▶ update ─▶ audit match.stream.set ─▶ commit ─▶ CACHE_TAGS['match.stream'] (event, schedule, match)
Public: PUBLIC_MATCH_CARD_SELECT += streamUrl ─▶ card.hasStream ; detail.stream via parseMatchStream(url) (embed computed, never stored)
Client match page ─▶ <MatchStreamPanel> (facade embed or link) ; MatchCard ─▶ stream icon beside LiveBadge
```
Schema: `Match { streamUrl String?  streamLabel String? }` (add after `umpireUserId` block with a one-line comment). No CHECK needed beyond app validation (length CHECK optional: `char_length("streamUrl") <= 2048`).

## Related Code Files
- **Create:** migration `<ts>_add_match_stream_link/migration.sql`; `apps/api/src/modules/matches/{match-stream.controller.ts, match-stream.service.ts, match-stream-url.ts, match-stream-url.test.ts}`; `apps/api/test/match-stream.e2e-spec.ts`; `apps/admin/src/pages/results/match-stream-field.tsx`; `apps/client/src/components/matches/match-stream-panel.tsx` (+ `.module.css`); `apps/client/tests/unit/match-stream-panel.test.ts` (if the client unit runner covers components; else a model test of the label/variant helper)
- **Modify:** `packages/db/prisma/schema/draws-and-matches.prisma`; `packages/shared/src/public-competition-contract.ts` (`hasStream?`, `PublicMatchStream`, `PublicMatchDetail.stream?`); `apps/api/src/modules/matches/{matches.module.ts, match-view.ts (detail `stream`)}`; `apps/api/src/modules/public-competition/{public-match.serializer.ts, public-matches.query.ts}`; `apps/api/src/modules/revalidation/cache-tags.ts` (`'match.stream'`); `apps/admin/src/pages/results/{match-types.ts, match-drawer-header.tsx}`; `apps/admin/src/resources/audit-logs/audit-log-labels.ts`; `apps/client/src/components/matches/match-card.tsx`; `apps/client/src/app/[locale]/events/[slug]/matches/[matchNo]/page.tsx`; `apps/client/src/i18n/{vi,en}.json`; `docs/` (docs-manager after merge)
- **Delete:** none
- **Must not touch:** `video-url-parser.ts` (videos behaviour stays), `content-security-policy.ts` (no change needed), live scoring files (04c-1), schedule/forecast files (04b), `match-summary.tsx` (V1 1a).

## Implementation Steps
1. **ui-consistency:finding-patterns** on the results drawer header, table board card, public match page (scoreboard/meta row) and match card.
2. Schema + migration (+ rollback comment); apply on `_test`, rehearse rollback in a transaction with one linked match.
3. `match-stream-url.ts`: `parseMatchStream(value, allowedHosts?) → { url, embed } | null`:
   ```ts
   if (!isHttpsUrl(v)) return null; const u = new URL(v); const host = bare(u.hostname);
   if (LINK_ONLY.has(host)) return { url: u.toString(), embed: null };
   const live = /^\/live\/([A-Za-z0-9_-]{6,32})$/.exec(u.pathname);
   const parsed = parseVideoUrl(live && isYouTube(host) ? `https://www.youtube.com/watch?v=${live[1]}` : v, allowedHosts);
   return parsed ? { url: parsed.normalizedUrl, embed: { provider: parsed.provider, embedId: parsed.embedId } } : null;
   ```
4. `PUT /admin/matches/:id/stream` (`@RequirePermission('matches','amend')`), zod body `{ streamUrl: string|null|'' , streamLabel?: string|null }`; BYE → 409 `MATCH_STATE_INVALID`; unchanged value → 200 no audit; audit `match.stream.set` `before/after {streamUrl, streamLabel}`; returns `{data: {streamUrl, streamLabel}}` + `warnings` from the enqueue guard. Admin detail adds `stream {url,label}|null`.
5. `cache-tags.ts`: `'match.stream'` = event + schedule + match tags of that match (same context loader as `match.saveProgress`, without `results-strip` / player tags).
6. Public: select `streamUrl`, `streamLabel`; card `hasStream: m.streamUrl !== null`; detail `stream` from `parseMatchStream(m.streamUrl)` (a stored link whose host is later removed from `VIDEO_EMBED_HOSTS` degrades to link-only, never to an iframe outside CSP).
7. Admin UI: `match-stream-field.tsx` under the drawer header (visible with `useCan('matches','amend')`): `Input` placeholder "Dán link YouTube, Facebook hoặc TikTok", optional label input, "Lưu" (`size="small"`), "Xóa link"; toast "Đã lưu link trực tiếp" / "Đã xóa link trực tiếp"; inline field error from `fields.streamUrl`. Table board card: small `VideoCameraOutlined` icon with tooltip "Có link trực tiếp" when set (no editing on the card).
8. Client: `match-stream-panel.tsx` rendered after `MatchMetaRow` when `m.stream`: embed → reuse `VideoEmbedFacade` (title = match title); link → button-styled anchor with external-link icon. `MatchCard`: when `hasStream`, a stream icon (`aria-label` = t.match.stream.available) beside `LiveBadge` for LIVE, beside the time for others. Copy keys `match.stream.{watchLive, watchVideo, available, openExternal}` vi/en.
9. **ui-consistency:verifying** (390 px and 1440 px; keyboard focus on the facade; contrast of the icon).

## Rollback SQL
```sql
ALTER TABLE "Match" DROP COLUMN "streamLabel", DROP COLUMN "streamUrl";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '<ts>_add_match_stream_link';
```
Loses stored links only; code rollback safe at any time (old code ignores the columns).

## Todo List
- [x] finding-patterns · [x] F tests red · [x] schema/migration/rollback · [x] url wrapper + tests · [x] API route + tags + audit · [x] public serializer · [x] admin field + board icon · [x] client panel + card icon · [x] code review and fix round 1 (`ed1ecf8`, round 2 `54abc42`) · [ ] verifying (browser at 390 px and 1440 px, keyboard focus on the facade, icon contrast; browser suite passed, complete visual/keyboard checklist not signed off) · [x] integration gate on v34/int (GREEN, report `tester-261207-v34-integration-gate.md`)

Report: [fullstack-developer-261207-p04a.md](reports/fullstack-developer-261207-p04a.md) · [code-reviewer-261207-p04a.md](reports/code-reviewer-261207-p04a.md)

## Success Criteria (F = must fail on HEAD)
- **F** `match-stream-url.test.ts`: youtube watch/live/youtu.be → embed; facebook video → embed; tiktok → link; `http://`, `javascript:`, unknown host, userinfo → null.
- **F** `match-stream.e2e-spec.ts`: RESULTS_OPERATOR sets → 200, version unchanged, audit row; UMPIRE → 403; bad host → 422 `fields.streamUrl`; clear with null; public detail `stream.embed` for YouTube, `embed: null` for TikTok; card `hasStream`; revalidate job enqueued with the match tag.
- Regression: `public-matches.e2e-spec.ts`, `match-results.e2e-spec.ts`, client unit + e2e match page, CSP enforce test unchanged.

## Checks
```bash
cd /f/wtt && : "${PHASE_TEST_ENV:?lead sets the per-phase test env file}" && set -a && . "$PHASE_TEST_ENV" && set +a
pnpm db:print-target; case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/db exec prisma migrate deploy && pnpm --filter @kamito/shared test
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api exec vitest run src/modules/matches/match-stream-url.test.ts test/match-stream.e2e-spec.ts test/public-matches.e2e-spec.ts test/match-results.e2e-spec.ts
pnpm --filter @kamito/admin typecheck && pnpm --filter @kamito/client typecheck && pnpm --filter @kamito/client test
```

## Switch
Per-match data switch: `Match.streamUrl` **null (default) = nothing shown** anywhere, identical to today. No global setting (YAGNI). Allowed embed hosts stay the existing deployment env `VIDEO_EMBED_HOSTS`.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Facebook live embeds refuse some pages/videos | M×L | facade shows the link too ("Mở trên Facebook") |
| Link posted to wrong match | M×L | audit + clear button; desk-only permission |
| Card icon crowds 390 px layout | L×L | icon only, label in `aria-label`; verifying at 390 px |

## Security Considerations
- https-only, host allow-list, no userinfo/port; embeds only from CSP-listed origins via the click-to-load facade (no third-party request before click); TikTok opens externally with `noopener noreferrer`. Label passes `isSafeText`. Admin write needs `matches.amend`.

## Next Steps
- 04c-2 later adds its live-score block on the same match page (runs after this phase). Follow-up: stream link per table/session (one stream per table is common) if BTC asks.

## Unresolved questions
- Q1 Allow UMPIRE to set the link? (recommend no). Alternative: `matches.update` + assigned scope.
- Q2 Per-table default link (camera per table) instead of per match? Alternative: `EventSessionTable.streamUrl` inherited by matches.

## Lead decisions (Session 2 — override defaults above where they differ)
- Desk roles only (not umpires); no per-table default link.
See [decisions](decisions.md).
