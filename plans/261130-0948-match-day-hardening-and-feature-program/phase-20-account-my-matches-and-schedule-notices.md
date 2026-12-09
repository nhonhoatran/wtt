# Phase 20 — Account "my matches" and schedule-change notices (Group J)

<!-- Updated: Validation Session 2 (2026-12-01) - user: schedule-change notice = A (per-browser snapshot, no migration, no email); lead: no auto-refresh on /account; order AccountPanel -> MyPlayers -> MyMatches -> Registrations -->

**Status: completed (85012dc)**

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-20-account-my-matches-and-schedule-notices.md`
Blocked by: P19 (match reader `publicPlayerSideWhere` / `toPublicPlayerMatch`, `FollowedPlayersChips`, dictionaries). Runs alone in Group J (the client dictionaries can have only one owner per group, and P19 holds them in Group I).

## Related Code Files (file ownership, this phase only)
- **Create (API):** `apps/api/src/modules/public-account/matches/{public-account-matches.controller.ts, account-matches.service.ts, public-account-matches.module.ts}`, `apps/api/test/public-account-matches.e2e-spec.ts`
- **Modify (API):** `apps/api/src/app.module.ts` (register module), `apps/api/src/modules/public-account/claims/public-claim-view.ts` (`profileSlug`), `apps/api/src/modules/public-account/common/public-player-brief.ts` (select `slug`, `isPublicProfile` for the claim view only). `route-tag-coverage.ts` is untouched: it lists admin write routes only.
- **Modify (shared):** `packages/shared/src/{public-account-contract.ts (route `matches`), public-account-views.ts (`PublicAccountMatches`, `PublicClaimView.profileSlug`)}`, `packages/shared/src/public-account-contract.test.ts`
- **Create (client):**
  - `apps/client/src/components/account/{my-matches-section.tsx, schedule-change-notes.tsx}`;
  - `apps/client/src/lib/public-account/seen-schedule.ts`;
  - `apps/client/tests/unit/seen-schedule.test.ts`;
  - `apps/client/tests/e2e/account-my-matches.spec.ts`.
- **Modify (client):**
  - `apps/client/src/app/[locale]/account/page.tsx`;
  - `apps/client/src/lib/public-account/account-loaders.ts` (`getMyMatches`);
  - `apps/client/src/components/account/{my-registrations-section.tsx (event link), claim-list-item.tsx (profile link), account.module.css}`;
  - `apps/client/src/i18n/{vi.json, en.json}`.
- **Conditional (Q answer B, server-side change record):** `packages/db/prisma/schema/draws-and-matches.prisma` + new migration (`Match.previousScheduledAt`, `previousTableId`, `scheduleChangedAt`), `apps/api/src/modules/scheduling/{scheduling.service.ts, auto-schedule-apply.ts, release-schedule-slots.ts}`, `apps/api/src/modules/sessions/sessions.service.ts`. Only with an explicit "B"; default A touches none of these.
- **Delete:** none.
- **Must not touch:** `public-players/**` (P19; import only), `components/players/**` (import only), `public-account/{claims,registrations}/**` except the files listed, admin, `docs/**`.

## Context Links
- UX audit F08 (`ux-audit-…:68-72`), Q7 (`:148`). W3 checklist §(D) lines 59-68, blocking item 4, Q1/Q3, copy row D.
- `/account` loads claims + registrations only (`app/[locale]/account/page.tsx:30`). Session-scoped loader pattern `lib/public-account/account-loaders.ts:17-26` (no publicGet, no shared cache). Route decorator `public-account/common/public-account-route.decorator.ts` (SSR secret + public session). Controller pattern `public-account/registrations/public-registrations.controller.ts:15-36` (reads not rate-limited).
- Claims link players via `PlayerClaim.playerId` + `status APPROVED` (`schema/online-registration.prisma:24-51`, index `[playerId, status]`).
- Registration card: plain `<h3>` despite `event.slug` (`components/account/my-registrations-section.tsx:61`); claim item name not linked (`claim-list-item.tsx:15,23`); view has no slug (`public-account-views.ts:10-15`).
- No stored previous schedule anywhere (checklist blocking 4). Decision mails exist only for claims and registrations (`packages/shared/src/account-notice-job.ts:3`); the SMTP provider is still an owner gate.

## Overview
Priority P2. Effort M (~1.5 d). `/account` gets "Lịch thi đấu của tôi": LIVE and upcoming matches, then recent results, for every player the visitor has an APPROVED claim on, including private profiles (shown only to that account). Registration cards link to the event; approved claims link to the profile when public. Schedule-change notice, default A: in-app and per-browser. The page remembers the time and table it last showed per match (localStorage) and marks "Đổi giờ: 10:40 → 11:10" / "Đổi bàn: 2 → 5". No schema change by default. No email.

## Key Insights
- **Privacy (audit Q7):** the endpoint is session-scoped and no-store. Match cards reuse the public whitelist (`toPublicPlayerMatch`), so opponents show exactly as on public pages. Matches are within `publicScope.matchIn({})` (published events/draws), so a private claimed player sees only public matches of theirs.
- **Default A for "schedule changed":** no migration, no change to the six scheduling write paths, works the first time something moves after a visit. Limits:
  - nothing on the first visit;
  - per device;
  - no push or email.
  Option B (server columns written by every schedule write) and email (needs SMTP live + batching) are validation answers.
- **No auto-refresh on `/account`** (private, per request; checklist Q3 default).
- Order (checklist §D): one list, server order. LIVE first, then SCHEDULED by time (limit 10), then OFFICIAL of the last 7 days, newest first (limit 5).

## Requirements
Functional
- `GET /public/account/matches` (`PublicAccountRoute`) → `{ data: PublicAccountMatches }`, where `PublicAccountMatches = { items: (PublicPlayerResult & { forPlayerIds: string[] })[] }`. Built from the caller's APPROVED claims only; 0 claims → `{ items: [] }`.
- `PublicClaimView.profileSlug: string | null`: the slug only when APPROVED and `isPublicProfile`, otherwise null.
- Account page order: AccountPanel → MyPlayers → **MyMatches** → Registrations (Q3 default) + the followed-chips line from P19 under MyMatches when non-empty.
- `MyMatchesSection`, per checklist §D:
  - `<section aria-labelledby>` + `.section-title` + `<ul className={styles.list}>`;
  - each item = event link line + `MatchCard`;
  - empty → `EmptyState` `account.matches.empty`.
- `ScheduleChangeNotes` (`'use client'`): for each SCHEDULED item, compare `{scheduledAt, table.code}` with `seen-schedule` storage. A difference → `StatusPill variant="pending"` "Đổi giờ: {cũ} → {mới}" / "Đổi bàn: {cũ} → {mới}" on that card. Then the snapshot is saved; notes stay visible until reload.
- Registration card `<h3>` holds `<Link className="text-link" href=/{locale}/events/{slug}>`. Approved claim name links to `/players/{profileSlug}` when set.
Non-functional: files < 200 lines; one API round-trip per page load; no schema change (A).

## Architecture
```ts
// api public-account/matches/account-matches.service.ts
async list(userId): Promise<PublicAccountMatches> {
  const ids = (await prisma.playerClaim.findMany({ where: { publicUserId: userId, status: 'APPROVED', playerId: { not: null } }, select: { playerId: true } })).map(...);
  if (!ids.length) return { items: [] };
  const side = publicPlayerSideWhere(ids); // from P19
  const [open, recent] = await Promise.all([
    findMany({ where: AND[matchIn, side, status in LIVE|SCHEDULED, isVoided false], orderBy: [{status:'desc'}, {scheduledAt asc nulls last}, {matchNo asc}], take: 10, select: PUBLIC_PLAYER_MATCH_SELECT + side player ids }),
    findMany({ where: AND[matchIn, side, status OFFICIAL, officialAt >= now-7d], orderBy: { officialAt: 'desc' }, take: 5, ... }),
  ]);
}
// client lib/public-account/seen-schedule.ts (pure over Storage): diffSeen(stored, items) → Map<key, {timeFrom?, timeTo?, tableFrom?, tableTo?}>; remember(storage, items) — key `${eventSlug}:${matchNo}`, keep ≤ 200 entries
```
Data flow: visitor → `/account` (SSR, session cookie) → `callPublicAccount('matches')` → API (no cache) → section → client island diffs against localStorage.

## Implementation Steps
1. Shared: route + types (+ contract test); build shared.
2. API service/controller/module; register in `app.module.ts`; `profileSlug` in claim view.
3. E2E `public-account-matches.e2e-spec.ts` (reuse `support/public-account-kit.ts`).
4. Client loader `getMyMatches`; `my-matches-section.tsx`; page order; chips line (import from P19).
5. `seen-schedule.ts` + unit test; `schedule-change-notes.tsx`.
6. Links in registration card and claim item.
7. Dictionaries: `account.matches.{title, empty, timeChanged, tableChanged}`.
8. Conditional B (only if chosen): migration + 4 write paths set `previous*` / `scheduleChangedAt` when an already-placed match moves, and the API sends `scheduleChange` per item. Notes then render from the server (no storage).
9. E2E + ui-consistency verifying.

## Tests (F = must fail on HEAD)
- API e2e `public-account-matches.e2e-spec.ts` (real Postgres; public session via kit):
  - **F** an approved claim on a player with a SCHEDULED match → listed;
  - **F** a LIVE match comes first;
  - **F** an OFFICIAL match within 7 days is listed after;
  - PENDING / REJECTED claim → nothing;
  - another user's claims are never visible;
  - no session → 401;
  - unpublished draw → absent;
  - **F** a private claimed player is listed for its claimer only;
  - **F** `claims[].profileSlug` is set for a public approved profile and null for a private one.
  - Regression: `public-account-claims`, `public-account-isolation`, `public-account-registrations`.
- Client unit `seen-schedule.test.ts` **F (new)**: no stored entry → no note; time change → from/to; table change; storage throws → no notes; cap 200.
- Client e2e `account-my-matches.spec.ts` (prod mode, desktop + mobile):
  - **F** the signed-in visitor with an approved claim sees "Lịch thi đấu của tôi" with the match and an event link;
  - **F** after an admin `PATCH /admin/matches/:id/schedule` and reload, the card shows "Đổi giờ";
  - axe 0.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm db:print-target
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/shared build && pnpm --filter @kamito/shared test
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run test/public-account-matches.e2e-spec.ts test/public-account-claims.e2e-spec.ts test/public-account-isolation.e2e-spec.ts test/public-account-registrations.e2e-spec.ts test/permission-coverage.e2e-spec.ts
pnpm --filter @kamito/client typecheck && pnpm --filter @kamito/client lint && pnpm --filter @kamito/client test
E2E_NEXT_MODE=start E2E_API_MODE=dist E2E_WORKER_MODE=dist pnpm --filter @kamito/client test:e2e --workers=1 tests/e2e/account-my-matches.spec.ts tests/e2e/public-account.spec.ts tests/e2e/online-registration.spec.ts
```

## Todo List
- [ ] F tests red on HEAD (recorded)
- [x] Shared contract + API endpoint + claim profileSlug
- [x] Account section, links, chips line
- [x] Schedule-change notes (A) or migration path (B, only if chosen)
- [x] Dictionaries and e2e (W3 GREEN rerun)
- [ ] Complete ui-consistency verifying (LIVE/OFFICIAL, English and other listed states unverified)

## Success Criteria
- After approval, a player opens `/account` and sees when and where the next match is, with a link to the event and to their profile.
- A schedule move since the last visit is marked on that card.
- No other user's data and no non-public match ever appears (isolation e2e).

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Leaking a private player's matches to others | L×H | Endpoint keyed by session user; isolation e2e; public pages unchanged |
| "Đổi giờ" missed on first visit / another device | H×L | Documented limit of A; B is the upgrade path |
| A burst of moves (auto-schedule) floods notes | M×L | Notes only show from→to per card; no list of history |
| `app.module.ts` conflict | L×M | Group J has a single phase |

## Security Considerations
- `PublicAccountRoute` (SSR secret + verified public session); no-store; not in the shared Redis cache.
- The whitelist serializer stays in use; `profileSlug` only for public profiles.
- localStorage holds event slug, match no., time and table: public data, no PII.

## Next Steps
- Docs after J: `online-registration.md` (account matches, links), `public-site.md` (account section).
- Email "draw published / first match" stays out of W3 (needs the SMTP gate + batching); candidate for W4 with payment notices.
- Rollback: revert; A has no data change.

## Unresolved questions
1. Schedule-change notice: A per-browser snapshot (default) / B server-stored previous time + table (migration) / C email (SMTP gate).
2. Recent results window (7 days, 5 items): confirm.

## PM sync — 2026-12-09

Implementation/test items are backfilled against its completed main commit, current source and W3 GREEN rerun (`reports/tester-261201-w3-regression-gate.md`). Historical red-on-base proof and full visual/physical criteria stay open where no complete hand-back exists. A green browser run alone does not certify keyboard/contrast/real QR/phone checks.
