# Phase 04a report: per-match livestream link

Worktree `F:/wtt-wt/v4-04a`, branch `v4/04a` (from main `f8b13d7`). Not pushed, not merged.
Spec: `phase-04a-match-livestream-link.md`. UI checklist: `ui-consistency-checklist-p04a.md`.

## Commits
1. docs(plan): UI-consistency checklist (04a)
2. feat(db): `Match.streamUrl`, `Match.streamLabel` + migration `20261207130200_add_match_stream_link`
3. feat(api): `PUT /admin/matches/:id/stream`, url wrapper, public serializer, tags, audit, e2e
4. feat(admin): `MatchStreamField` in drawer header, camera icon on table board card
5. feat(client): `MatchStreamPanel` on match page, `StreamIcon` on match cards, i18n vi/en
6. docs(plan) + report (final commit; sha in the hand-back)

## What was built
- Schema: two nullable TEXT columns on `Match` (+ length CHECKs 2048 / 60). Additive. Rollback SQL in the migration comment block.
- `match-stream-url.ts` `parseMatchStream`: https + no userinfo + no port; link-only `tiktok.com`, `vt.tiktok.com` (www stripped); YouTube `/live/<id>` rewritten to watch URL then `parseVideoUrl` (VIDEO_EMBED_HOSTS respected; `video-url-parser.ts` untouched). Null for anything else.
- `PUT /admin/matches/:id/stream` (`matches.amend`): body `{streamUrl: string|null|'', streamLabel?}`; zod via `parseBody` (422 `VALIDATION_FAILED`, `fields.streamUrl` = "Chỉ nhận link YouTube, Facebook hoặc TikTok (https://)"); label trim, 60, `isSafeText`; row lock `FOR UPDATE` without version check; BYE -> 409 `MATCH_STATE_INVALID`; unchanged -> 200, no audit, no enqueue; audit `match.stream.set` before/after; runs on `CommittedWriteRunner` so response carries `warnings` from the enqueue guard; `Match.version` untouched; any status allowed. Stored URL is normalized (`parsed.url`). A label without a link is dropped.
- Cache: `CACHE_TAGS['match.stream'] = matchTags` (event, schedule, draw, groups if group match, match). Registered in `route-tag-coverage.ts`.
- Admin read model: `stream: {url,label}|null` added to `toMatchResultItem` (so list, schedule and board payloads carry it too).
- Public: card `hasStream?: true` (omitted when none, so no fixture or whitelist churn); detail `stream?: {url,label,embed}` (omitted when none). Embed is recomputed on every read; a stored link whose host left `VIDEO_EMBED_HOSTS` degrades to link-only (https re-checked), never an iframe.
- Admin UI: `match-stream-field.tsx` under the umpire select (gated `useCan('matches','amend')`, any status), URL input + label (shown when a URL is typed) + "Lưu" + "Xóa link", inline error, toasts "Đã lưu/xóa link trực tiếp". Board card: `VideoCameraOutlined` + tooltip "Có link trực tiếp" in the line title (focusable, like the busy badge).
- Client: `MatchStreamPanel` between meta row and layout (null without stream). YouTube/Facebook: existing `VideoEmbedFacade` (click-to-load, CSP unchanged) plus "Mở trên trang gốc" fallback link; TikTok: `.btn-primary` anchor `target=_blank rel="noopener noreferrer"`. Label text LIVE "Xem trực tiếp" else "Xem video trận đấu" (+ en). `StreamIcon` beside LiveBadge/time in `MatchCard` (`role=img`, aria-label `match.stream.available`). Keys `match.stream.{watchLive,watchVideo,available,openExternal}`.

## Decisions on open options (recommended picked)
- Q1 umpire cannot set link: yes (permission `matches.amend`; verified UMPIRE gets 403 in e2e).
- Q2 no per-table default link (per lead decision).
- `hasStream` / `stream` omitted rather than `false` / `null`: optional contract fields, zero churn in existing key-whitelist tests.
- Label dropped when the URL is cleared (nothing to describe).
- DB CHECK length constraints added (spec called them optional); API validation is the primary guard.
- Spec says edit `match-view.ts` for admin detail; the real detail serializer is `match-result-view.ts` (`toMatchResultItem`), edited there instead. No code deleted.
- Tag set: used the existing `matchTags` (also draw/groups tags) instead of a narrower builder, because bracket/group cards show the icon too.

## Migration rehearsal (`_test` DB `kamito_tt_w1p37b_test`, target verified `_test` first)
- `migrate deploy` from main state applied the previous pending migrations and mine.
- Rollback SQL executed (constraints, columns, `_prisma_migrations` row), `migrate status` showed it pending, redeploy applied it again, `migrate diff --from-config-datasource --to-schema` = "No difference detected" (exit 0).
- Caveat: the rehearsal UPDATE used `LIMIT 1` on whatever Match row exists; the test DB may hold no rows, so the "one linked match" proof is mainly the e2e spec (real rows, links set and cleared on the same DB). Rollback "loses links only" is by construction (DROP COLUMN).

## Tests
- F tests: `match-stream-url.test.ts` (5 tests), `match-stream.e2e-spec.ts` (15 tests: default hidden, UMPIRE 403, operator set, version unchanged, audit row, tags `match-<slug>-<no>` + schedule enqueued, YouTube embed, TikTok null embed, hasStream on cards, no-op write no audit, 5 rejection cases incl. userinfo/javascript:/http/too long/unknown host, label rules, 404 unknown and non-uuid, BYE 409, OFFICIAL match accepts link, clear with null and '', host removed from `VIDEO_EMBED_HOSTS` degrades to link). New files do not exist on `f8b13d7`, so they cannot pass there (red by construction).
- Client unit `match-stream-panel.test.ts` (label by status, facade model, TikTok null); client has no DOM runner so the helper model is tested, not the component.
- Regression run: `cache-tags-coverage`, `public-matches`, `match-results` e2e green; client i18n parity green.
- Gate: `pnpm turbo run lint typecheck --filter='...[main]'` green (17/17). `pnpm turbo run test --filter='...[main]'`: see result line below.

Result: 12/12 tasks green. api 269 files passed (1 skipped, pre-existing), client 77 files / 436 tests, shared 47, worker 23, engines green (full API e2e on `_test` DB, includes cache-tags-coverage, public-matches, match-results, permission/route coverage).

## Browser specs touching these pages (lead runs; not run by me)
- Client: `tests/e2e/event-pages.spec.ts`, `schedule.spec.ts`, `matchday-refresh-and-board.spec.ts`, `knockout-formats.spec.ts`, `team-events.spec.ts`, `accessibility.spec.ts`, `rankings-and-players.spec.ts`, `site-chrome-and-seo.spec.ts` (all render match cards or the match page; none sets a stream, so expect no diff).
- Admin: `apps/admin/test` and the full-flow suite (`vite.full-flow.config.ts`, client `tests/admin-full-flow`) open the results drawer and board; the new field renders for ADMIN/RESULTS_OPERATOR/CHIEF_REFEREE only.
- Suggest one manual/browser check: set a YouTube link in the drawer, open the public page at 390 px and 1440 px, click the facade; set a TikTok link and confirm new tab.

## Docs note for docs-manager
- `docs/match-results.md`: new route `PUT /admin/matches/:id/stream` (permission `matches.amend`, body, 422/409 codes, no version bump, audit `match.stream.set`, warnings field); admin detail/list item `stream`.
- `docs/cache-revalidation.md`: mutation `match.stream` -> tags (event, schedule, draw, groups, match).
- `docs/public-site.md`: public match detail `stream`, card `hasStream`; CSP unchanged (frames only YouTube/Facebook via existing facade; TikTok link-only); "Dữ liệu và cache" row.
- `docs/auth-and-rbac.md`: matrix note: stream link = `matches.amend`, UMPIRE excluded.
- Env note: `VIDEO_EMBED_HOSTS` also governs match embeds; TikTok hosts are fixed link-only.
- Changelog: "Link xem trực tiếp theo trận"; rollback SQL is in the migration file.

## Open items / concerns
- Hot files edited minimally for the V3 merge: `public-competition-contract.ts` (+13 lines near `PublicMatchCard`/`PublicMatchDetail`), `cache-tags.ts` (+2), `route-tag-coverage.ts` (+1), `audit-log-labels.ts` (+1), i18n `match.stream` block after `match.metaLabel` (+6 each), `match-card.tsx` (+2), public match `page.tsx` (+2), `table-board-card.tsx`, `match-types.ts` (+2). Expected conflicts are line-adjacent only.
- Contrast of `--color-data` icon on `--color-surface` not measured (token already used for links on the same pages); checker should confirm.
- Admin component has no unit test (no logic beyond a dirty check; API e2e covers the contract).

## Fix round 1 (review `code-reviewer-261207-p04a.md`, 7.5/10)
Fix commit `ed1ecf8` (code); this report update follows in a docs commit.

| Finding | Fix |
|---|---|
| M1 500 on long normalized URL | `parseMatchStream` returns null when the normalized/stored URL exceeds 2048 (all branches, incl. Facebook `normalizedUrl`). Unit + e2e (non-ASCII TikTok and Facebook slug, both 422 with the spec message). |
| M2 inline errors | `match-stream-errors.ts` `streamFieldErrors` maps `errors.streamUrl` / `errors.streamLabel` to their own input, fallback `problem.text` (BYE 409, network). Only the offending input turns red; editing an input hides its own message until the next failed save. Admin unit test `test/match-stream-errors.test.mjs` (4 tests, node --test). |
| M3 desktop icon | `StreamIcon` (now takes `className`) added beside `StatusPill` in `match-table.tsx` (desktop list + team page) and beside the status in `session-table-schedule.tsx`. Venue TV board skipped on purpose: read-only wall display without links, an icon there is not actionable. |
| M4 live link forms | Wrapper only: Facebook `/watch/live/?v=<id>` rewritten to `/watch?v=<id>` (embed); YouTube `/live/<id>/` trailing slash; link-only (no iframe, no CSP change, independent of `VIDEO_EMBED_HOSTS`): Facebook `/share/(v|r)/<code>`, YouTube `/@handle/live`, `vm.tiktok.com`. Unit tests for each plus negatives (`/@x/videos`, `/share/x/`, `/watch/live/` without id). |
| L7/Q2 copy | Unfinished match (SCHEDULED/LIVE) -> "Xem trực tiếp" / "Watch live"; OFFICIAL -> "Xem video trận đấu" / "Watch match video". Model test updated; i18n parity unchanged. |
| L1/Q3 tags | New `revalidation/match-stream-tags.ts` (`matchStreamTags`): event, schedule, draw, groups (group match), match, plus the match players' `player-<slug>` tags. `cache-tags.ts` only imports it (200 lines, was 199; no export change). e2e asserts the player tag. |
| L3 tests | "no enqueue" test now asserts the queue holds no job of this run after a no-op save; label rejection asserts `streamLabel` in the 422 and no `streamUrl`. |
| L4 | After a save the inputs are reset to the stored value (normalized link/label); "Lưu" is disabled when nothing differs. |
| U2 | `.label { overflow-wrap: anywhere }`. |
| U3 | Visible caption "Link trực tiếp" above the URL input plus camera prefix icon. |
| L5 (cheap, done) | Field also invalidates `scheduleKey(eventId)` so the board icon updates without waiting for its poll. |

Recorded as known, not changed: **L2** PUT has replace semantics: `{streamUrl}` without `streamLabel` clears the existing label (admin always sends both). **L6** `cache-tags.ts` is at the 200-line limit; the next tag added by 04c-1 must go into a sibling module (as `match-stream-tags.ts` did). **U4** focus is lost after the facade activates (existing `VideoEmbedFacade` behaviour on the video pages too).

### Docs note additions
- `docs/match-results.md`: label semantics (replace, dropped without URL); accepted link forms (YouTube watch/live/`youtu.be`/`/live/<id>/`, YouTube `/@handle/live` link-only, Facebook watch + `/watch/live/?v=`, Facebook `/share/v|r/` link-only, TikTok `tiktok.com`/`vt.`/`vm.` link-only); stored length cap 2048 applies to the normalized URL.
- `docs/cache-revalidation.md`: `match.stream` tags now include player pages (`match-stream-tags.ts`).

### Fix round 1 gate
`pnpm turbo run lint typecheck --filter '...[main]' --continue`: 17/17. `pnpm turbo run test --filter '...[main]' --continue --concurrency=1`: 12/12 (api 269 passed + 1 skipped, client 77, worker 23 incl. registration-payment-expiry, shared 47, engines green, admin node tests incl. new `match-stream-errors`). No browser specs run. No background run left.
