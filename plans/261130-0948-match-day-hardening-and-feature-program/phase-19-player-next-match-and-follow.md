# Phase 19 — Player next match and follow (Group I)

<!-- Updated: Validation Session 2 (2026-12-01) - user: follow without login, localStorage; chips at top of /players + a line on /account; lead: empty "Trận kế tiếp" shown with EmptyState; chips CSS extraction approved -->

**Status: completed (946941a)**

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-19-player-next-match-and-follow.md`
Blocked by:
- P16: schedule writes emit `player-*`; `players-list` split; tag helpers in `public-data.ts`.
- P18: `AutoRefresh`; dictionaries free again.
Parallel with: P22. Blocks: P20 (reuses the match reader and the chips). **Sole owner of the client dictionaries in Group I.**

## Related Code Files (file ownership, this phase only)
- **Create (API):** `apps/api/src/modules/public-players/{public-player-matches.ts, public-player-upcoming.query.ts}`, `apps/api/test/public-player-upcoming.e2e-spec.ts`
- **Modify (API):** `apps/api/src/modules/public-players/{public-player-results-where.ts (export multi-player side filter), public-player-results.query.ts (use shared row mapper), public-players.controller.ts, public-players.module.ts}`
- **Modify (shared):** `packages/shared/src/public-ranking-contract.ts` (`PublicPlayerUpcoming`)
- **Create (client):**
  - `apps/client/src/components/players/{player-upcoming-section.tsx, follow-player-button.tsx, followed-players-chips.tsx, followed-players.module.css}`;
  - `apps/client/src/lib/followed-players.ts`;
  - `apps/client/tests/unit/followed-players.test.ts`;
  - `apps/client/tests/e2e/player-next-match-and-follow.spec.ts`.
- **Modify (client):**
  - `apps/client/src/lib/public-data.ts` (`getPlayerUpcoming`);
  - `apps/client/src/app/[locale]/players/[slug]/page.tsx`, `apps/client/src/app/[locale]/players/page.tsx` (chips);
  - `apps/client/src/components/players/player-hero.tsx` (follow button slot);
  - `apps/client/src/i18n/{vi.json, en.json}`.
- **Conditional (Q1 chips extraction):** move `.chips` / `.chip` from `components/events/sub-event-chips.module.css` to a shared module only if approved; otherwise `followed-players.module.css` repeats the 6 declarations.
- **Delete:** none.
- **Must not touch:**
  - `app/[locale]/account/**`, `components/account/**` (P20 adds the account chips line);
  - `revalidation/**`, `scheduling/**` (P16 done);
  - `components/common/auto-refresh.tsx` (P18; import only);
  - admin, `docs/**`.

## Context Links
- UX audit F07 (`ux-audit-…:62-66`). W3 checklist §(C) lines 48-57, blocking item 4, Q1/Q2/Q3, copy row C.
- Profile shows OFFICIAL only: `public-players/public-player-results-where.ts:9-16`; client page `app/[locale]/players/[slug]/page.tsx:44-58`. Cross-event card pattern `components/players/player-results-list.tsx:17-18` (event link line + `MatchCard`).
- Results row mapping to copy into a shared mapper: `public-player-results.query.ts:22-33`. Profile visibility `PUBLIC_PROFILE_WHERE` (`public-players.query.ts`) and `publicPlayerIdFromSlug`.
- Hero side slot `components/players/player-hero.tsx:30-33` (`.rankLink` look, `players.module.css:40-41`).
- Tags after P16: `scheduleTags` + start/saveProgress/confirm all carry `player-<slug>` (both forms); `match.saveProgress` etc. (`revalidation/cache-tags.ts`).
- Search fallback today: matches tab `q` (uncached, 60/min, `proxy.ts:65`).

## Overview
Priority P2. Effort M (~1.5 d). The profile gets a "Trận kế tiếp" section with LIVE and the next scheduled matches across public events. Visitors can "Theo dõi" a player (browser-only, no login). Followed players show as chips on `/players` (and on `/account` via P20). No schema change.

## Key Insights
- **Visibility:** private / consent-pending profiles have no page, so no upcoming list. The endpoint returns `data: null` like the profile (200, cache-replaceable).
- **Order:** the enum order SCHEDULED < LIVE < OFFICIAL lets `orderBy: [{ status: 'desc' }, { scheduledAt: { sort: 'asc', nulls: 'last' } }, { matchNo: 'asc' }]` put LIVE first. Limit 3 (constant; YAGNI setting). Excludes voided, BYE and OFFICIAL.
- **Freshness:** loader tags `[player(slug), players(), events(), settings()]`, matchday policy. Start, save, confirm and schedule writes (P16) invalidate `player-<slug>`. The page adds `AutoRefresh` only when an item is LIVE or scheduled today in the event zone.
- **Follow** is client-only: first `localStorage` use in the client.
  - Key `kamito.followedPlayers`: `{ slug, name }[]`, max 20, newest first.
  - try/catch around every access.
  - The server renders the "Theo dõi" state; it is corrected after mount, so there is no hydration mismatch.
  - Chips link to profiles only. Next matches per followed player would need N fetches per page (YAGNI; Q2).
- **DRY:** `publicPlayerSideWhere(playerIds: string[])` and `toPublicPlayerMatch(row)` serve the results query, this phase and P20.

## Requirements
Functional
- `GET /public/players/:slug/upcoming` (SSR-guarded like the other public routes) → `{ data: { items: PublicPlayerResult[] } | null }`:
  - items are LIVE or SCHEDULED matches where the player is on a side;
  - only within `publicScope.matchIn({})`;
  - `officialAt: null`; max 3.
- Profile: `<section aria-labelledby="upcoming">` before results, with heading `t.players.profile.upcoming` ("Trận kế tiếp"). Items as event link line + `MatchCard`. Empty → `EmptyState` `noUpcoming` (Q3 default: shown).
- Follow button in `.heroSide` after `.rankLink`: `<button type="button" aria-pressed>`, "Theo dõi" / "Đang theo dõi", `.rankLink` look.
- `/players` top: `FollowedPlayersChips` renders nothing when the list is empty. Otherwise a labelled `<ul>` of chip links "VĐV đang theo dõi".
Non-functional: no new dependency; no client-side API calls; files < 200 lines.

## Architecture
```ts
// api public-players/public-player-matches.ts
export const publicPlayerSideWhere = (playerIds: string[]): Prisma.MatchWhereInput; // OR side1/side2 competitor player|pair A/B in ids
export const PUBLIC_PLAYER_MATCH_SELECT = { ...PUBLIC_MATCH_CARD_SELECT, officialAt: true, event: { select: { slug, name, nameEn, timezone } } };
export function toPublicPlayerMatch(row): PublicPlayerResult;
// api public-player-upcoming.query.ts → upcoming(slug): resolve player like results(); findMany(where: AND[matchIn, status in LIVE|SCHEDULED, isVoided false, side], take 3)
// shared: export interface PublicPlayerUpcoming { items: PublicPlayerResult[] }
// client lib/followed-players.ts (pure over a Storage-like): readFollowed(storage), toggleFollowed(storage, {slug,name}), MAX_FOLLOWED = 20
```
Data flow: admin start/save/schedule → `player-<slug>` revalidated (P16) → profile render → `getPlayerUpcoming` (Redis, single-flight) → API.

## Implementation Steps
1. API: extract `publicPlayerSideWhere` + mapper; refactor `results()` onto them (no output change: existing e2e green).
2. Upcoming query + controller route + module provider; e2e.
3. Shared contract; build shared.
4. Client loader `getPlayerUpcoming` (tag helpers, matchday).
5. `player-upcoming-section.tsx`; profile page wiring (+ `AutoRefresh` when LIVE/today).
6. `followed-players.ts` + unit test; `follow-player-button.tsx`; hero slot; chips on `/players`.
7. Dictionaries: `players.profile.upcoming`, `noUpcoming`, `follow`, `following`, `players.followedTitle`.
8. E2E; ui-consistency verifying (390 / 1440).

## Tests (F = must fail on HEAD)
- API e2e `public-player-upcoming.e2e-spec.ts` (real Postgres; `setupPublicWorld`), all **F**:
  - SCHEDULED match listed;
  - after `start`, it is first with `status: 'LIVE'`;
  - after confirm, it is gone;
  - doubles partner sees it;
  - unpublished draw → absent;
  - private profile → `data: null`;
  - unknown slug → `data: null`;
  - limit 3.
  - Regression: `public-players`, `public-player-names`, `public-matches`, `cache-tags-coverage`.
- Client unit `followed-players.test.ts` **F (new)**: toggle add/remove; max 20 drops the oldest; malformed JSON → empty; a throwing storage → no-op.
- Client e2e `player-next-match-and-follow.spec.ts` (prod mode, desktop + mobile):
  - **F** profile shows "Trận kế tiếp" with the seeded match;
  - **F** "Theo dõi" toggles `aria-pressed` and survives reload;
  - **F** `/players` shows the chip linking back;
  - axe 0 violations.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm db:print-target
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/shared build
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run test/public-player-upcoming.e2e-spec.ts test/public-players.e2e-spec.ts test/public-player-names.e2e-spec.ts test/public-matches.e2e-spec.ts
pnpm --filter @kamito/client typecheck && pnpm --filter @kamito/client lint && pnpm --filter @kamito/client test
E2E_NEXT_MODE=start E2E_API_MODE=dist E2E_WORKER_MODE=dist pnpm --filter @kamito/client test:e2e --workers=1 tests/e2e/player-next-match-and-follow.spec.ts tests/e2e/rankings-and-players.spec.ts
```
Do not overlap P22's API e2e (shared `_test` DB).

## Todo List
- [ ] F tests red on HEAD (recorded)
- [x] Shared mapper + upcoming endpoint
- [x] Profile section + AutoRefresh condition
- [x] Follow button, storage helper, chips
- [x] Dictionaries and e2e (W3 GREEN rerun)
- [ ] Complete ui-consistency verifying (report retains unrendered states)

## Success Criteria
- A parent opens a player's page and sees the LIVE or next match with table and time, refreshed by tags.
- Following needs no account. Chips persist per browser.
- The results list is unchanged (snapshot of `/players/:slug/results` items equal before / after).

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Side filter OR over pairs is slow | L×M | Same shape as results (indexed `side*EntryId`); `take 3`; e2e logs timing |
| Stale "next" after a schedule move | L×M | P16 player tags on schedule writes; matchday TTL fallback |
| localStorage blocked (Safari private) | M×L | try/catch → button still renders, does nothing, no error |
| Followed name goes stale after a rename | L×L | Chip shows the stored name; profile link is the source of truth; refreshed on next toggle |

## Security Considerations
- Only public profiles and public matches; no new field leaves the API (reuses `PUBLIC_MATCH_CARD_SELECT` whitelist).
- Follow data stays in the visitor's browser: no cookie, no server storage.

## Next Steps
- P20 imports `toPublicPlayerMatch` / `publicPlayerSideWhere` and `FollowedPlayersChips`.
- Docs after I: `public-site.md` (upcoming endpoint, follow).
- Rollback: revert; no data change.

## Unresolved questions
1. Q2: chips placement (default: top of `/players` + a line on `/account`).
2. Q3: empty "Trận kế tiếp" section shown vs hidden (default shown) and its title.

## PM sync — 2026-12-09

Implementation/test items are backfilled against its completed main commit, current source and W3 GREEN rerun (`reports/tester-261201-w3-regression-gate.md`). Historical red-on-base proof and full visual/physical criteria stay open where no complete hand-back exists. A green browser run alone does not certify keyboard/contrast/real QR/phone checks.
