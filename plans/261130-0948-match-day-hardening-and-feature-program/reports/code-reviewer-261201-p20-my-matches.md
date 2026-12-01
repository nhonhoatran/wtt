# Code review — P20 account "my matches" + schedule-change notices

Worktree `F:\wtt-wt\p20` (w3/p20, base main f07b5ae), uncommitted. Score **8/10**.

## Verification run (all green)
- DB target printed: `kamito_tt_w1p20_test`, Redis db 7.
- `@kamito/shared` build + typecheck + test: 173/173. (no lint script in shared)
- API typecheck + lint clean. API e2e `public-account-matches`, `-claims`, `-isolation`, `-registrations`, `permission-coverage`: 46/46.
- Client typecheck + lint clean; client unit 57 files / 336 tests.
- Client e2e prod (`E2E_NEXT_MODE=start`, API/worker dist, ports 3170/3171/3179, CI=1, --workers=1): `account-my-matches` + `public-account` + `online-registration` 30/30 (desktop + mobile). Ports confirmed free afterwards.

## Critical
None.

## Important
1. **`profileSlug` returns the DB slug, not the public `p-<uuid>` slug** — `apps/api/src/modules/public-account/claims/public-claim-view.ts:29`, `common/public-player-brief.ts:7`.
   `Player.slug` is `slugifyVietnamese(fullName)` (`packages/db/src/domain/player-identity.ts:21`); every public link uses `publicPlayerSlug(id)` ("a stable public URL never reveals a player's legal name", `packages/shared/src/public-player-slug.ts:4`; `public-player.serializer.ts:24`, `public-bracket.serializer.ts:57`).
   Failure: player with alias "Bé Na" (legal name Nguyễn Thị A). Claim card shows "Bé Na" (brief whitelist hides legal name) but the link is `/vi/players/nguyen-thi-a`, so the legal name lands in the HTML, browser history and logs. The proxy then needs an API lookup + 301 to `p-<uuid>` (`proxy.ts:74-81`), one extra hop per click and per prefetch.
   Fix: `profileSlug: … ? publicPlayerSlug(row.player.id) : null`, drop `slug` from `CLAIM_PLAYER_SELECT`. Update `public-account-matches.e2e-spec.ts:117-118` and `account-my-matches.spec.ts:14-15,33`, which assert the DB slug.

## Minor
2. **Redundant third query** — `account-matches.service.ts:59-63`. `PUBLIC_SIDE_SELECT` already returns `competitor.player.id` and `pair.playerA/B.id` (`public-bracket.query.ts:9-17`), so `forPlayerIds` can come from `row` before `toPublicPlayerMatch`. Today it adds 1 findMany plus Prisma's nested queries, and a window where entries change between reads, so `forPlayerIds` can be `[]`.
3. **Open/recent queries are not a snapshot** — `account-matches.service.ts:37-58`. Failure: a match goes LIVE→OFFICIAL between the two parallel reads and appears twice, giving a duplicate React key `${slug}:${matchNo}` (`my-matches-section.tsx:22`). Fix: dedupe `rows` by id.
4. **Blast radius**: `/account` now throws (error boundary) if the matches read fails or times out (`account-loaders.ts:24`, `page.tsx:31-33`). This is the heaviest read on the page (~2×20 Prisma statements without relationJoins), and its failure also blocks claims/cancel. Consider `getMyMatches().catch(() => ({ items: [] }))`-style degradation, or accept it explicitly. Rolling deploy (old API → 404) degrades to empty correctly.
5. **Table pill vs card label** — `schedule-change-notes.tsx:27,43` shows raw `table.code`; MatchCard shows `displayName ?? "Bàn {code}"` (`lib/match-display.ts:8`). With named tables: card "Sân chính", pill "Đổi bàn: 2 → 5". Store/display `tableName(...)`, or format the code with `schedule.tableCode`.
6. **DRY**: `fill` (`schedule-change-notes.tsx:19`) duplicates `format` from `i18n/get-dictionary.ts:12`. `yesterdayUtc` is copied from `public-player-upcoming.query.ts:9` (could live in `public-scope` or a small shared util).
7. **RSC payload**: the client island gets the whole `PublicAccountMatch` (sides, games, `forPlayerIds`) for every item (`my-matches-section.tsx:27`). Pass `{ key, status, scheduledAt, tableCode, timeZone }` only.
8. **Isolation spec not extended**: `public-account-isolation.e2e-spec.ts:26-36` still lists "the eight visitor handlers". The 9th (matches) gets revoked/expired-session and missing-secret probes only through guard metadata (permission-coverage) and 401/wrong-secret in the new spec. Follow-up: add `() => kit.get(R.matches, cookie)`.
9. **Test gaps** (API): no doubles case (claimed player as `pair.playerB` → `forPlayerIds`), no two-claimed-players-meet dedupe, no OPEN_LIMIT=10 / RECENT_LIMIT=5 cap test. The logic reads correct; untested.
10. **e2e brittleness**: `account-my-matches.spec.ts:52` hard-codes the ICU vi-VN output `HH:mm dd-MM`. A Chromium ICU bump would break it. `formatMatchTime`'s doc comment says "dd/MM HH:mm" (pre-existing mismatch). The schedule move is a direct DB write, not the spec's admin `PATCH /admin/matches/:id/schedule`. That's acceptable because `/account` is no-store, but it's a deviation.
11. **seen-schedule not cleared on sign-out**: event slug + match no. of a (possibly private) claimed player's matches persist on a shared device. The data is public and the behaviour is in the spec ("no PII"), so this is informational only.

## Verified OK
- Endpoint: `PublicAccountRoute` (permission-coverage 9/9 with both guards), userId from session only, no params → no IDOR; `Cache-Control: no-store` asserted; only `status: 'APPROVED'` + non-null playerId; Set-deduped ids.
- Scope: `publicScope.matchIn({})` on both reads, `isVoided:false`, SCHEDULED only when `event.endDate >= yesterday UTC`, `CONFIRMED` entry for open matches, results without status filter (same as public results). Ordering LIVE→SCHEDULED by time (nulls last)→eventId→matchNo; results `officialAt desc, id`. Two claimed players on one match = one row, both ids.
- Private claimed player listed for claimer only; public `/players/:slug/upcoming` null; opponents through `toPublicMatchCard` whitelist (key-whitelist test). `profileSlug` null for PENDING / private / inactive / merged. All `PublicClaimView` producers use `PUBLIC_CLAIM_SELECT`.
- seen-schedule: blocked storage (browserStorage try/catch), throwing get/set, junk JSON, non-tuple entries all → no note; 200 cap evicts least-recently-shown (`remember` moves shown keys to the end). Note only when both old and new are set. The snapshot is saved on mount, so the note shows once and is gone on the next load. That matches the spec ("notes stay visible until reload"). `router.refresh` keeps it (effect deps unchanged). StrictMode double-run handled. No hydration mismatch (state starts null).
- Pill time uses `formatMatchTime(…, event.timezone)`, same as MatchCard.
- Page order AccountPanel → MyPlayers → MyMatches (+ followed chips) → Registrations; no AutoRefresh; event link on registration cards; claim → profile link; i18n keys symmetric vi/en; all touched files < 200 lines.

## Unresolved questions
- Should `/account` degrade (empty matches) rather than fail when the matches read fails (item 4)?
