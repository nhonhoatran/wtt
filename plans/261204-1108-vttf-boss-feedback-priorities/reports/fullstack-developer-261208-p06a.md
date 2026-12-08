# Phase 06a report: club / unit ranking table (2026-12-08)

Branch v6/06a (from main db43521). Feature off by default (RankingList.unitTableEnabled=false); off = current behavior, except additive `hasUnitTable:false` on PublicRankingListInfo.

## Done
- Migration `20261208130100_add_ranking_unit_table` (add-only): enum UnitAggregation, 4 RankingList cols, table RankingSnapshotUnitRow, CHECK unitTopN 1..50, immutability trigger reusing ranking_snapshot_row_guard(), rollback SQL in comment. Applied on _test DB.
- Engine: `unit-table.ts` (types + attributeLedgerUnit), `unit-snapshot-builder.ts`; reuses competitionRank.
- Shared: `ranking-unit-table.ts` constants; public contract types (+ `hasUnitTable`).
- Worker: `load-unit-contributions.ts`; buildSnapshot/replaceDraftSnapshot write unit rows in same tx; job result adds `unitRows`, `unitUnattributed`; worker logs unattributed count.
- API: list DTO/service (TOP_N needs N, checked on merged value), `GET /admin/ranking-snapshots/:id/unit-rows` (rankings.read), `_count.unitRows`, publish audit `unitRows`, unit usage guard `snapshotUnitRows` (409 IN_USE), `GET /public/rankings/:code/units`.
- Admin: list form fields, snapshot preview "Đơn vị" tab (no Tabs when no unit rows).
- Client: `/[locale]/rankings/[listCode]/units`, view switch on both pages (only when hasUnitTable), i18n vi/en under `rankings` only, CSS `.unitCode`/`.notCounted`.

## Tests run (env: w1-p36c test.env, DB kamito_tt_w1p36c_test)
- ranking-engine: 57 pass (new: 5 attribution, 9 builder). shared build+test pass.
- API e2e new: ranking-unit-table (11), public-unit-rankings (7) pass.
- API regression pass (10 files, 64 tests): public-rankings, public-ranking-payload, ranking-admin-snapshots, ranking-admin-lists-rules, ranking-snapshot-immutability, ranking-triggers, ranking-flow, ranking-performance, units, cache-tags-coverage.
- worker 160 pass, admin node tests 338 pass, client unit 451 pass (incl. i18n-keys parity).
- Root lint pass; typecheck pass (all pkgs); build pass: db/engine/shared, api, worker, admin, client (next build).
- Playwright seed + cleanup seed run once manually: OK.
- NOT run (lead): `node --test --test-concurrency=1 apps/admin/test/browser/ranking-unit-table.browser.mjs` (+ ranking-board-page-reset, ranking-date-context), client `playwright test tests/e2e/rankings-unit-table.spec.ts rankings-and-players.spec.ts accessibility.spec.ts`. Specs typecheck/lint/`node --check` only; selectors unverified in a browser.

## Deviations / notes
- Public units endpoint returns 200 with `data: null` for disabled/inactive/unknown list (same as existing `rankings/:code`), client page turns null into Next 404. Plan said "404".
- `public-rankings.e2e-spec.ts`: only LIST_KEYS got `hasUnitTable`.
- `ranking-test-kit.ts` (shared test support): buildSnapshot type adds `unitRows`/`unitUnattributed`; `deleteSnapshotsOfLists` also disables triggers on RankingSnapshotUnitRow (needed or cleanup of published unit rows fails).
- `prisma format` realigned columns of RankingSnapshot model in rankings.prisma (cosmetic); other schema files reverted.
- Admin `_count.unitRows` typed optional so older mocks still work.
- Playwright spec uses own world file (E2E_UNIT_TABLE_FILE, set in spec) with its own seed/cleanup, not public-world; `api-world-runner.ts` union extended.
- Per-lead decisions applied: same-unit doubles pair counts both players; unattributed only in job result + log; no default N; unit table not on overview/home; no RankingList.method.
- Not done: docs (docs-manager after merge); sitemap unchanged.

## Ops notes
- Before switching a list on: run 02a backfill + "Điền đơn vị" so entries/players have units; otherwise table near-empty (job result `unitUnattributed` shows left-out rows).
- Config applies from the next draft only; published periods keep their (or no) unit rows. Turning flag off hides the public view immediately (tag rankingList.write).
- Rollback: revert code first, then SQL block at end of the migration file.

## Open questions
- Doubles same-unit pair counted twice (per-player rule): BTC to confirm.
- Default N for TOP_N (none set).
- Show unattributed count in admin preview (needs a column).
