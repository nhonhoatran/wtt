# Phase 38d — Accent-insensitive team names and the entries-tab roster line (Group AE)

**Status: implemented, awaiting merge** · **Schema migration: none (decided below)** · **Effort ~1.5 d** · **Depends on:** main 58ef9f3. File-disjoint from 38a, 38b, 38c.

Cook: `/ck:cook --auto F:/wtt/plans/261130-0948-match-day-hardening-and-feature-program/phase-38d-team-name-accent-order-search-and-roster-line.md`
Worktree `F:/wtt-wt/p38d`, branch `w8/p38d` from main.

## Context links
- Parent: [phase-38](phase-38-team-and-officials-follow-ups.md) req 5, req 7 (entries-tab roster line).
- Reviews: [p34a](reports/code-reviewer-261203-p34a-public-team-api.md) M5, Q1, Q2 ("normalized column → W8"); [p34b](reports/code-reviewer-261203-p34b-public-team-ui.md) lead follow-up ("roster line on the entries tab moves to W8"); [phase-34b](phase-34b-public-team-names-tie-page-and-team-page.md) :32 (roster as one secondary `.club` line).
- Precedent: `packages/db/prisma/migrations/20261115032757_add_player_public_name_key/migration.sql` and parity test `apps/api/test/public-player-names.e2e-spec.ts:58-62`.
- No V2 overlap: VTTF 02a's `normalizeUnitKey` is about club/unit keys, a separate helper with no shared file.

## Current behaviour (verified)
- **Public entries order** (`public-entry-page.query.ts:22`): `lower(t."name") COLLATE "C"`, so "Đà Nẵng" sorts after "z". Pinned by `public-team-tie-guards.e2e-spec.ts:71`.
- **Public match search** (`public-matches.query.ts:37-40`): team `name`/`nameEn` `contains` with `mode: 'insensitive'`, so "ha noi" does not find "Hà Nội". Pinned at `:76`.
- **Admin search:** entries search (`entries-query.service.ts:31`) and results search (`match-query.service.ts:44`) match the team only through `competitor.displayName contains` (raw); players already match accent-free through `normalizedName`.
- **Public entries tab:** team rows show the name and club only; there is no roster line.

## Decision: no migration (evidence)
1. The DB already has the IMMUTABLE function `normalize_public_player_name(text)` (migration 20261115032757). Its parity with the shared `normalizePersonName`, including Đ/đ and NBSP, is pinned by `public-player-names.e2e-spec.ts:58-62`. Reuse it as is; the internal name is not renamed.
2. Search is substring (`contains` / `strpos`). A btree index on a stored normalized column cannot serve that; only `pg_trgm` could, and it is not installed. Today's team search is already an unindexed scan bounded by the event join.
3. Sorting runs per sub-event over at most `maxEntries` team rows, which `publicEntryPageSql` already joins. Calling the function per row costs nothing measurable.
4. A stored column would add a trigger, a backfill and a rollback for no measured gain. Revisit if one event reaches thousands of teams (W8 k6 had no team traffic).

## Requirements (→ phase-38 numbers)
1. **(req 5) Shared helper** `apps/api/src/modules/teams/team-name-search.ts`: `teamIdsNamed(db, normalized, scope: { eventId } | { eventSlug } | { subEventId })`. Raw SQL with `strpos("normalize_public_player_name"(t."name"), $n) > 0 OR strpos("normalize_public_player_name"(COALESCE(t."nameEn", '')), $n) > 0`, joined through Competitor → Entry → SubEvent (→ Event), any entry status, `DISTINCT t.id`.
2. **(req 5) Search, switch on.** Each search ORs `{ competitor: { teamId: { in: ids } } }` into its existing branches; raw matches are kept, so results are a superset of today's.
   - Public match search: `sideNamed` gains optional `teamIds`.
   - Admin entries search: scoped to the sub-event.
   - Admin results search: scoped to the event.
   - Switch off: no extra query, identical where clauses.
3. **(req 5) Public entries order, switch on.** The team branch of the CASE becomes `"normalize_public_player_name"(t."name")`, followed by a new tie-breaker `lower(t."name") COLLATE "C"` before `e."id"`. Player and pair branches are unchanged. `publicEntryPageSql` gains a 5th parameter, `teamOrder: 'raw' | 'accentInsensitive' = 'raw'`.
4. **Raw names untouched:** display, slugs and API response shapes are unchanged (req 5).
5. **(req 7) Roster line, its own switch on.** `PublicEntryList.items` becomes `PublicEntryItem[]`, where `PublicEntryItem = PublicSide & { roster?: PublicPlayerName[] }`.
   - The API adds `roster` to team items of the page in one batched `teamMember.findMany` (members in `createdAt, playerId` order, public names through `toPlayerName`, as on the team page).
   - Switch off: no `roster` key, so the JSON is byte-identical to today.
   - Client `EntryTable` renders, under a team name, one secondary `.club`-style line: visually-hidden "{teams.members}: " followed by the names joined with ", ", as plain text. Existing key `teams.members`; no new i18n keys.

## Decisions taken
- Admin list **sorting** (Prisma `orderBy competitor.displayName`) stays raw for every kind, as it is for players today. Only search is widened there.
- Roster names on the entries line are plain text (the team page carries the profile links). The checklist may choose links instead.
- Member names are still not searchable (p34a Q2: search by member is profile scope).

## Switch
| Key | Default | Where read | Effect when on |
|---|---|---|---|
| `teams.accentInsensitiveNames` (`tournamentSettings.teamNamesIgnoreAccents`, group `event`, label "Tìm và xếp tên đội không phân biệt dấu") | `false` | `public-entries.query.ts`, `public-matches.query.ts`, `entries-query.service.ts`, `match-query.service.ts` | requirements 2–3 |
| `public.entries.showTeamRoster` (`publicSiteDisplaySettings.entriesShowTeamRoster`, group `display`, label "Hiện thành viên dưới tên đội ở danh sách đăng ký") | `false` | `public-entries.query.ts` | requirement 5 |

Both use the boolean editor. The public entries and matches fetches already carry the `settings` tag (`public-data.ts:60,78`; search fetches are uncached), so `settings.update` refreshes them. No `/site` change.

## UI pages (for the ui-consistency checklist)
- Public entries tab `/[locale]/events/[slug]/players/[subEventCode]` (TEAM sub-event): roster line and order.
- Public matches search `/[locale]/events/[slug]/matches?q=` (results only).
- Admin `/settings`: two boolean rows.
- Admin "Danh sách đăng ký" and results-list search: results only.

## Related code files
- **Modify:**
  - API: `apps/api/src/modules/public-competition/{public-entry-page.query.ts,public-entries.query.ts,public-matches.query.ts}`, `apps/api/src/modules/entries/entries-query.service.ts`, `apps/api/src/modules/matches/match-query.service.ts`.
  - Shared: `packages/shared/src/{tournament-settings.ts,public-site-display-settings.ts,public-competition-contract.ts}`.
  - Client: `apps/client/src/components/players/entry-table.tsx`, `apps/client/src/app/[locale]/events/[slug]/players/[subEventCode]/page.tsx`.
- **Create:** `apps/api/src/modules/teams/team-name-search.ts` · `apps/api/test/team-name-accent-order-and-search.e2e-spec.ts` · `apps/client/tests/unit/entry-table-team-roster.test.ts`.
- **Must not touch:**
  - `public-team-tie-guards.e2e-spec.ts` (its pins must stay green with the switch off) and `public-tie-detail.ts`;
  - `apps/client/src/i18n/*` and `side-players.tsx` (38a);
  - `app-setting-registry.ts` and `index.ts` (38c); no migration folder.

## Implementation steps
1. `ui-consistency:finding-patterns` (entries tab, `/settings`) → `ui-consistency-checklist-p38d.md`.
2. Write the F tests; confirm they are red on main.
3. Shared: the two settings and `PublicEntryItem`; rebuild shared.
4. API: helper, then the order parameter, then the four search sites (inject `AppSettingsService` where it is missing), then the roster batch.
5. Client: the roster line.
6. Checks, then `ui-consistency:verifying` (desktop + 390 px), then tester and code-reviewer.

## Tests
- **F** `team-name-accent-order-and-search.e2e-spec.ts`. Teams "Đà Nẵng", "An Giang", "Zeta", "Hà Nội" (nameEn "Ha Noi City"), "Bình Định", "đội hà nội 2":
  - **Off:** public order = today (`Đ…` after `Z`); "ha noi" finds nothing by team; admin entries/results search unchanged; entries JSON has no `roster` key.
  - **On:** order An Giang, Bình Định, Đà Nẵng, đội hà nội 2, Hà Nội, Zeta; "ha noi", "HÀ NỘI" and "noi city" (nameEn, en locale) find the tie in public, admin entries and admin results search; "da nang" finds Đà Nẵng; a member's name finds nothing; pagination totals stay correct.
  - **Roster on:** team items carry `roster` in member order with public names (a hidden-name profile shows its alias); singles/doubles items have no `roster`.
- **F** `entry-table-team-roster.test.ts`: the roster line renders under a team row only when `roster` is present; singles/doubles markup unchanged.
- **Regression:**
  - API: `public-team-tie-guards` (off pins), `public-team-events`, `public-player-names`, `entries*`, `admin-results*`/match list specs, `cache-tags-coverage`, `public-card-query-cost`;
  - shared unit; client unit + `i18n-keys`.

## Checks
```bash
cd /f/wtt && : "${PHASE_TEST_ENV:?lead sets the per-phase test env file}" && set -a && . "$PHASE_TEST_ENV" && set +a
pnpm db:print-target; case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/shared build && pnpm turbo run lint typecheck --filter @kamito/shared --filter @kamito/api --filter @kamito/client --filter @kamito/admin
pnpm --filter @kamito/api exec vitest run test/team-name-accent-order-and-search.e2e-spec.ts test/public-team-tie-guards.e2e-spec.ts test/public-team-events.e2e-spec.ts test/public-player-names.e2e-spec.ts test/cache-tags-coverage.e2e-spec.ts
pnpm --filter @kamito/client exec vitest run tests/unit
ls packages/db/prisma/migrations | wc -l   # unchanged (33 entries incl. migration_lock.toml)
```

## Success criteria
- Switch off: every existing pin passes; the entries payload is unchanged; no new query on any search.
- Switch on: Vietnamese accent-insensitive order and search, proven in public, admin entries and admin results; the roster line appears only with its own switch.
- No migration folder added.

## Risks
| Risk | L×I | Mitigation |
|---|---|---|
| The function is not used as an index, so search scans | L×L | event/sub-event scoped joins; team counts are small; see the evidence above |
| The `teamId IN (…)` list grows on a broad query | L×L | bounded by the teams of one event |
| Roster line widens a narrow phone row | M×L | secondary line wraps; check at 390 px |

## Rollback
Revert the branch commit; stored AppSetting rows are ignored by old code. No schema change.

## Unresolved questions
- Should the admin entries list also **sort** accent-insensitively? Default: no; players are not sorted that way either.

## Result (2026-12-05)
- **Implemented, not merged.** Branch `w8/p38d` (worktree `F:/wtt-wt/p38d`, base ce62637), in `w8/p38-int`. Not pushed. No migration.
- **Checks:** lint/typecheck pass. New e2e 7/7 after review fixes. Regression API 94 + 16 pass. Client unit 392 pass (roster 3). Playwright team-events 14 pass (incl. roster test, desktop + mobile).
- **Review:** code-reviewer 8.5/10. Fixed: M1 (regex `/^\d+$/`; numeric and `#N` searches no longer hit the team scan), M2 on public paths (one `getMany` per page), L3 tests (page boundary, zero-member team, numeric search). Open: admin search paths keep one settings read per search (accepted); L1 screen-reader verbosity of the row header; L2 team scan runs with no TEAM event.
- **Switches (default off):** `teams.accentInsensitiveNames`, `public.entries.showTeamRoster`. Off means identical where clauses and no `roster` key.
- **Known:** "a confirmed rubber revalidates the open tie and team pages" also fails locally on main (environment chain: worker, client port). Green in the phase-38 gate run.
- **Open (merge decision):** the roster line is hand-written plain text, while `PlayerNames` also renders member names. Either let `PlayerNames` take a separator and a no-link option, or keep the line by hand and narrow `PlayerNames`' comment.
