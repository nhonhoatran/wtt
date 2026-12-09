# Phase 09b ELO ranking method - implementation report (2026-12-09)

Status: DONE_WITH_CONCERNS. Branch v9/09b from main 1fb0ede. Decisions E1-E11 = recommended options.

## Done
- DB: enum RankingMethod, RankingList (method, eloK, eloInitialRating + CHECKs), RankingSnapshot (method, eloK, eloInitialRating). Migration 20261209130000_add_ranking_method_elo, add-only. Rollback rehearsed on p36c _test DB: BEGIN/ROLLBACK, COMMIT, redeploy, `migrate diff` = no drift.
- Engine: elo-rating.ts (expectedScore, isRatedResult, replayElo per event, E2/E3/E10), elo-snapshot-builder.ts (20 events newest first, competitionRank).
- Shared: ranking-method.ts, PublicRankingListInfo.method + elo.
- Worker: load-elo-matches.ts, processor ELO branch (no unit table), loadPreviousRanks(method), replaceDraftSnapshot(method).
- API: DTO + 422 (ELO_SINGLES_ONLY, unit table), public list info from snapshot, player ranks SQL, event points table skips ELO lists.
- Admin: ranking-list-method-fields.tsx, preview labels + ELO breakdown table.
- Client: rankingScoreLabels, EloBreakdownPanel, rule note, i18n rankings.elo.*.

## Tests
engine 89, shared 429, worker 164, admin unit 369, client vitest 486 (REDIS_URL set), api e2e: new 10 + 4, regression 12 files green (90 + fixes). typecheck + lint turbo green.
Not run (lead): admin browser ranking-elo-method.browser.mjs, client Playwright rankings-elo.spec.ts.

## Deviations / notes
- Extra files touched: public-content/public-home-rankings.ts (home must read snapshot method), public-unit-rankings.query.ts (same), player-hero.tsx + players/[slug]/page.tsx (thread rankings dictionary for hero label), apps/api/test/public-players.e2e-spec.ts (key list), ranking-elo.cleanup.seed.ts (new).
- ELO breakdown on the public wire keeps the existing shape (no matches/wins/ratingAfter) as planned; panel meta line therefore omits wins/matches; unused key `record` not added.
- Admin findPreviousSnapshot (ranking-snapshots module, not in file list) still compares with latest published period of any method for admin summary/publish diff. Worker previousRank is method-aware.
