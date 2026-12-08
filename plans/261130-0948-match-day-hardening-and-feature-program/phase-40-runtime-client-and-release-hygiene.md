# Phase 40 — Runtime, client, and release hygiene (Group AG)

**Status: split into 40a–40e (2026-12-05). 40a, 40b, 40d: merged into main (27edbef). 40c: merged into main (9be245e, 2026-12-06). 40e: done on w8/p40e 4a903ba, reviewed (7.5, fixed), merged into v34/int (7c12fec); not yet on main.** · **Schema migration: none** · **Depends on:** relevant behavior phases 35–39 before broad gates.

Do not cook this file; cook the sub-phases (planner notes: [report](reports/planner-261205-p40-split.md)).

## Sub-phases (split 2026-12-05 on main 6e69bd3)
| # | Sub-phase | Req | Switch | Effort | Start |
|---|---|---|---|---|---|
| 40a | [API error-report throttling and queue dashboard bounds](phase-40a-api-error-reporting-and-queue-dashboard-bounds.md) | 1, 2; verifies 3, 13, 14 | none | ~1 d | now |
| 40b | [Content and audit list query services](phase-40b-content-and-audit-list-query-services.md) | 7b, 15 | none | ~1 d | now |
| 40c | [Public-profile predicate and player-results query](phase-40c-public-profile-predicate-and-player-results-query.md) | 7c, 7d | none | ~1.5 d | after VTTF 02a merges |
| 40d | [Client loaders, boundaries, sitemap cache, test stability](phase-40d-client-loaders-boundaries-sitemap-and-test-stability.md) | 5, 6, 7a, 8 (contract only), 9 | none | ~1.5 d | now |
| 40e | [Invisible-character guard, load coverage, standalone start, docs](phase-40e-invisible-character-guard-load-coverage-and-docs.md) | 4, 10, 11, 12 + docs for 40a–40d | none | ~1.5 d | code now; docs after 40a–40d |

- **Already resolved on main (no work):** req 3 (no source imports `pg`; no pin), req 13 (worker readiness + parallel bounded shutdown), req 14 (imports/media 503 + revert, tested). Req 6 tag literals already use helpers. Evidence in 40a/40d.
- **Parallelism:** file-disjoint; worktrees `F:/wtt-wt/p40x`, branches `w8/p40x`. Max 3 at once: 40a + 40b + 40d first, then 40e (code part) and 40c (after 02a).
- **V2 overlap:** 40c shares `public-player.serializer.ts` and `public-player-profile.query.ts` with VTTF 02a → 02a first. 40a's `http-exception.filter.ts` is a conditional 02c file → 40a lands before V2-C. 40e does not edit `docs/architecture-data-and-media.md` (V2 gate). No other shared file.
- **Landing:** 40a → 40b → 40d → 40c → 40e (docs last), then the phase-40 gate; all before VTTF V4.
- **Owner decisions, out of scope:** req 8 visible qualifying-stage copy (options in 40d); no retention item in this phase.

Original cook line (superseded): `/ck:cook --auto F:/wtt/plans/261130-0948-match-day-hardening-and-feature-program/phase-40-runtime-client-and-release-hygiene.md`

## Scope and code ownership

Close remaining runtime, client-loader, observability, benchmark, and documentation debt. Verify current code before editing; several candidates may already be resolved.

- **Runtime/errors:** `apps/api/src/common/filters/http-exception.filter.ts`; Bull-board Redis readiness path and queue connection helper; worker health/readiness and bounded shutdown (`apps/worker/src/main.ts`, worker health server); root `package.json`/lockfile for a reproducible direct `pg` pin if runtime code imports `pg` directly.
- **Client:** `apps/client/src/lib/public-data.ts`, `lib/sitemap.ts`, `app/sitemap*/route.ts`; locale route loaders; `error.tsx`, `not-found.tsx`; ranking stage label (`src/i18n/ranking-stage-label.ts`); `apps/client/tests/e2e/error-tracking.spec.ts`.
- **API read paths:** sitemap query and response cache; content/audit list controllers and query services; public-player-results/profile queries and supporting indexes/EXPLAIN fixtures; shared public-profile predicate/select helpers.
- **Tests/perf/docs:** `tests/performance/` k6 and Lighthouse fixtures; CI source scan for bidi/invisible codepoints; `docs/architecture-data-and-media.md`, deployment/project/roadmap links, event-hub admin documentation; related `.github/workflows/` only for the scan.
- **Must not touch:** storage policy decisions (39); undocumented product copy/retention decisions.

## Requirements

1. Throttle reporting for PostgreSQL statement timeout (`57014`/`DB_BUSY_RETRY`) and receipt-upload `503`/client-abort classes without flooding telemetry. Preserve response codes, `Retry-After`, and warn/error logs. Add clock-controlled throttle tests.
2. Bound Bull-board startup when Redis is unavailable: finite readiness wait, deterministic unavailable response, and no unhandled reconnect storm; normal queue operation remains unchanged.
3. Pin `pg` only if source imports it or generated deployment runtime requires it; pin as a direct dependency and prove clean install/lock resolution. Do not pin transitives speculatively.
4. Resolve or accurately document the `next start` warning under `output: standalone`; validate the actual production startup command.
5. Move browser-DSN conditional skip into the browser-only test so server hook coverage still runs without a browser DSN.
6. Complete F20 only where duplication is verified: one reusable now/next loader/component, shared tag helpers in public loaders, and minimal bilingual client boundary copy. Compare bundle output before/after if claiming dictionary savings.
7. Address backend audit follow-ups: (a) cache/tag or page sitemap data so each sitemap chunk does not reload/sanitize the full match/event corpus; keep URL and freshness semantics; (b) move direct Prisma content/audit list/get reads behind query services using a same-snapshot pagination/count query; (c) centralize the public-profile predicate/name select and test all public entry points; (d) reshape player match-history query to resolve indexed entry IDs first, then compare plans and counts on a representative fixture. Avoid production-sized performance claims without production-like evidence.
8. Fix the P05 qualifying ranking-stage label numbering mismatch between ranking labels and match cards; define the stage key/ordinal contract once and assert QF-k, ordinary qualifying rounds, groups, and final labels.
9. Stabilize the known board 429-recovery test without weakening the rate-limit assertion; refresh expected time across midnight in admin full-flow.
10. Add a source guard for bidi/invisible characters and remove confirmed U+FEFF in admin content labels. The guard scans tracked source, has explicit allowlist only for documented generated/fixture data, and reports file plus code point.
11. Expand k6 traffic only for board/auto-refresh/profile/account paths supported by the harness. Add authenticated Lighthouse `/account` and indexable player fixtures only if the runner can safely create and clean them.
12. Repair stale migration inventory, tab wording, missing report links; add an event-hub admin doc only if it removes repeated operational instructions.
13. Address worker audit F12: expose meaningful readiness (Redis status and queue progress/failure signals), and stop workers in parallel under a deadline shorter than container shutdown. Verify the deployment health endpoint distinguishes ready/unready.
14. Verify queue failure paths in 36a: imports/media return bounded `503 QUEUE_UNAVAILABLE` and revert the status when enqueue fails. Keep Bull-board's Redis-down-at-boot wait bounded separately; fail-fast producers do not bound dashboard routes.
15. For backend audit F10, move direct Prisma content/audit list/get reads behind query services and use a same-snapshot page/count query. Preserve filters, sorting, permissions, and response shape.

## Validation

- Focused API/worker/client tests, full typecheck/lint/build; package and standalone start commands.
- Sitemap cache/large-corpus and keyset paging tests; query-service pagination/count snapshot test; public-profile privacy matrix; EXPLAIN/query-count evidence for player results. These tests must prove bounded reads and privacy behavior, not merely helper output.
- Run error-throttle tests with deterministic time; Bull-board test with Redis delayed/down and normal startup.
- Prove imports/media return `503 QUEUE_UNAVAILABLE` and restore source state; prove dashboard requests fail within the configured bound when Redis has been down since boot.
- Run client E2E's affected board recovery and team tie specs; prove no skip accidentally hides server-side tests.
- Run invisible-character guard on repository and confirm zero unreviewed hits.
- Verify every fixed documentation link; check migration list against `packages/db/prisma/migrations/`.
- Performance runs must record environment and workload; compare against an explicit baseline, do not claim throughput change from fixture-only tests.

## Risks

Rate-limit tests are timing-sensitive; avoid adding retries that conceal 429 behavior. The k6/Lighthouse harness may lack auth/setup support; report the actual boundary rather than fabricating coverage.

## Exit criteria

Runtime remains bounded under dependency outages; client loader changes preserve output and tags; guard/docs checks are green; performance evidence and any unsupported harness gaps are recorded.
