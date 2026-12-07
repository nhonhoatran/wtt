# Phase 40e report (code part + docs part)

Branch `w8/p40e` from main `f8b13d7`. No schema migration, no push, no merge. Plan: `plans/261130-0948-match-day-hardening-and-feature-program/phase-40e-invisible-character-guard-load-coverage-and-docs.md`.

## Done
| Req | Result |
|---|---|
| 1 guard script + test | `scripts/check-invisible-characters.mjs` (+ `.test.mjs`, 5 tests). `git ls-files -z`, skips `plans/**` and binary extensions, reports `path:line:col U+XXXX`, exit 1 on hit, 2 on internal failure, `ALLOWLIST` empty. Run before the fix: exactly 1 hit (BOM in content-labels.ts). |
| 2 BOM + script + CI | BOM removed (3 bytes, nothing else). Root `check:invisible`; CI step after `pnpm install --frozen-lockfile` in the main job (the one that runs `pnpm lint`). `pnpm check:invisible` = 0 hits. |
| 3 k6 board + player profile | Seed adds `playerSlugs` (public fixture players) to `world.json` and asserts non-empty. k6 `PAGES` gains `board`, `player_profile`; `ENDPOINTS`/trends follow automatically. Runner test asserts the k6 source wiring. Account pages not added (boundary). |
| 4 Lighthouse | Documented in `docs/deployment-e2e-testing.md` (pass seeded player URL; `/account` is a recorded boundary: runner takes plain URLs, no auth input). |
| 5 standalone start | Validated manually (no Docker on this host): built client, copied `.next/static` + `public` into `.next/standalone/apps/client/` as the Dockerfile does, ran `node server.js` (port 3497) against the built API (port 3498, test DB `kamito_tt_w1p36c_test`). `/vi` 200, `/vi/events` 200, `_next/static` chunk 200. Without a running API with matching `SSR_SECRET`, `/vi` is 500/403 (documented). Servers stopped, ports free. Docker image itself not built. `next start` warning documented as expected for local/Playwright. |
| 6 stale docs | Migration count: item 11 in deployment-guide and roadmap line 106 no longer state a fixed number (repo now has 38 migrations; points to inventory). Header line keeps the dated "18" labelled as of then. 5 dead links to `tester-261125-client-figma-regression.md` (file never existed in git) replaced by plain text "(file không còn trong repo)" in deployment-e2e-testing, development-roadmap, project-changelog, public-site-figma-redesign, journals/261125-client-final-gates. Event-hub tab "Lịch & kết quả" -> "Lịch thi đấu" in scheduling.md, system-architecture.md (2 places). Link check: 0 broken (only `ctx` in a code sample). No new event-hub doc (no repeated steps). |
| 7 docs 40a-40d | 40a/40b/40d docs were already on main (52cca4f); 40c predicate in architecture-competition-and-public.md. Added: code-standards (`suppressed` carry-over, bull-board teardown line, one-predicate profile rule + entry-id results + "fixture only" EXPLAIN note), deployment-guide (standalone start, `check:invisible`, browser-DSN spec gap), deployment-e2e-testing (k6/Lighthouse), changelog + roadmap entries, changelog bundle-claim caveat (103 KB is vs p38 build, not clean baseline, not per page, not gzip). "chờ merge" markers for 40a/40b/40d changed to merged. 5 s list transaction timeout was already documented (code-standards ~line 337). Every doc < 800 lines (max 699). `docs/architecture-data-and-media.md` untouched. |

## Not done / recorded
- k6 load run: Docker and k6 absent on this host; no numbers produced, no comparison with p16 baseline. Script wiring covered by unit test; seed type-checked via the api typecheck.
- Carried: `prismaListQuery` RepeatableRead: needs `apps/api/src/common/crud/prisma-list-query.ts` (must-not-touch per spec) -> follow-up. Code-standards row already states READ COMMITTED.
- Carried (not actionable here): browser-DSN path (documented gap), AppSetting leftover SELECT (no psql), 40c matrix L3 photo + HTTP for claim/roster (api test files outside ownership; recorded in changelog), bull-board teardown noise (documented, code unchanged), per-page dictionary bundle (claim caveated, not measured).
- Phase 38 "chờ merge" markers (auth-and-rbac 673, roadmap 170) left: phase 38 is outside 40e scope; main log says merged, owner should refresh.

## Browser specs touching changed things (lead to run)
- Admin browser: content labels (BOM removal, `apps/admin/test/**/*.browser.mjs` content specs).
- Client Playwright / full-flow: no client or API source changed. Load seed is `matchday-load.seed.ts` (only run by the load runner).

## Gate
See final section below.

### Gate result
`pnpm turbo run lint typecheck test --filter '...[main]'` (test env `_test` DB, migrations deployed): 11/11 tasks successful (5 cached). API 267 files passed / 1 skipped, 1624 tests passed / 2 skipped. `node --test` guard + load runner tests: 12/12 pass. `pnpm check:invisible`: 0 hits. Docs link check: 0 broken (`ctx` is a code sample). No browser specs run.

### Unresolved
- k6 run not possible here (no Docker/k6). Docker image build not verified.
