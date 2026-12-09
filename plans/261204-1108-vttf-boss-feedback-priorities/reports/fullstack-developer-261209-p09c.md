# Phase 09c implementation report (2026-12-09)

Status: DONE. Branch v9/09c from main 1fb0ede. Decisions D1-D8 = recommended options.

- Shared: sport-terminology.ts (SPORTS, sportTerms, fillSportTerms, fillSportTermsDeep) + 5 unit tests; one export line in index.ts.
- DB: enum Sport + Event.sport; migration 20261209130100_add_event_sport (2 statements, rollback in comment). Rehearsed on kamito_tt_w1p37b_test: apply, rollback, reapply; existing event kept TABLE_TENNIS; prisma migrate diff = no difference.
- API: DTO sport (enum, optional), admin view, PublicEventDetail.sport, PublicMatchDetail.event.sport. Invalid sport = 422 (repo validation status, not 400). Key-set assertions in public-events spec and public-api-kit extended.
- Client: getDictionary(locale, sport?) with memo; loadEventPage and match page pass sport; 16 keys x 2 locales tokenised in place.
- Docs: architecture list, code-standards bullet, migration runbook, changelog.

Tests: shared vitest 433 (58 files) pass; api e2e event-sport, public-events, public-matches, public-live-game-totals 27 pass; client unit 84 files / 492 tests pass (4 Redis files need REDIS_URL from test.env, pass with it); typecheck api/client/shared, lint (9 tasks), client build pass.
