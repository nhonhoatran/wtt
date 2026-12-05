# Planner — phase 40 split (2026-12-05, main 6e69bd3)

## Result
| # | File | Req | Switch | Migration | Start |
|---|---|---|---|---|---|
| 40a | phase-40a-api-error-reporting-and-queue-dashboard-bounds.md | 1, 2 (+ verifies 3, 13, 14; W7 spec-timeout follow-up) | none | no | now |
| 40b | phase-40b-content-and-audit-list-query-services.md | 7b = 15 | none | no | now |
| 40c | phase-40c-public-profile-predicate-and-player-results-query.md | 7c, 7d | none | no | after VTTF 02a merges |
| 40d | phase-40d-client-loaders-boundaries-sitemap-and-test-stability.md | 5, 6, 7a, 8 (contract only), 9 (+ W7 tie-spec TTL) | none | no | now |
| 40e | phase-40e-invisible-character-guard-load-coverage-and-docs.md | 4, 10, 11, 12 + docs of 40a–40d | none | no | code now, docs last |

All five are file-disjoint. Max 3 agents: 40a + 40b + 40d → 40e (code) + 40c (after 02a) → 40e docs. Landing a → b → d → c → e, then one phase-40 gate, before VTTF V4.

## Requirement check (main 6e69bd3)
| Req | State | Evidence / gap |
|---|---|---|
| 1 throttle | partly | only `QUEUES_UNAVAILABLE` throttled, `Date.now` hard-wired (`http-exception.filter.ts:65-76`); `DB_BUSY_RETRY` never reported; receipt 503s and client aborts (→ 500) reported every time |
| 2 bull-board | open | queues from `createProducerQueue` (`bull-board-mount.ts:45-54`); handlers wait on client `ready` unbounded; default handler returns raw message; per-reconnect `warn` (`producer-queue.ts:22`) |
| 3 pg pin | **resolved** | no tracked source imports `pg` (only `spikes/`); runtime via `@prisma/adapter-pg` (`packages/db/src/prisma-client-factory.ts:1`) |
| 4 next start | open (docs + validation) | `output: 'standalone'` (`next.config.ts:5`), image runs `server.js` (`client.Dockerfile:20`), `start` = `next start` |
| 5 DSN skip | open | describe-level skip `error-tracking.spec.ts:34` also hides server-hook test `:59` |
| 6 F20 | partly | tags done (`public-data.ts:43-162`); loader/component twins and `getDictionary` in `error.tsx`/`not-found.tsx` open (only client importers) |
| 7a sitemap | open | `getSitemap` `tags: [], policy: 'none'` (`public-data.ts:93`), each chunk reloads corpus |
| 7b / 15 F10 | open | admin content 5 lists `Promise.all` (`admin-content.controller.ts:38,71,96,125,150`); audit list already `$transaction` but in controller; public articles/videos `Promise.all` |
| 7c F11 | open | predicate in 5 places + 3 select shapes |
| 7d F13 | open | relation-OR where (`public-player-results-where.ts:4-22`); needed indexes exist (`draws-and-matches.prisma:181-182`, `Entry(competitorId)`, `Competitor.playerId` unique, `Pair` indexes) |
| 8 stage label | open, copy needs owner | `QF-3` → ranking "Lượt 3", match card "Lượt 1" (`ranking-stage-label.ts:9-11` vs `render-bracket-labels.ts:18`) |
| 9 tests | open | 429 test waits ≤100 s real time; full-flow step 8 uses seed `world.today` |
| 10 bidi guard | open | BOM `content-labels.ts:1`; no guard |
| 11 k6/Lighthouse | partly | no board/profile in k6; no account login; Lighthouse URL-only |
| 12 docs | open | "18 migration" in `deployment-guide.md`/`development-roadmap.md`; 4 broken links to a missing figma report; inventory in `architecture-data-and-media.md` is current (32/32) |
| 13 worker F12 | **resolved** | `worker-health-server.ts:13-67`, `worker-shutdown.ts:14-38`, deadline 20 s < `stop_grace_period` 30 s, compose `wget` fails on 503 |
| 14 queue 503 | **resolved** | `queue-producers-redis-down-revert.e2e-spec.ts:47-82`, `media-import-committed-tails.e2e-spec.ts:124-177` |

## Scout findings that differ from the phase-40 text
- Req 15 duplicates 7b (both F10): one sub-phase.
- Bull-board with Redis down since boot **hangs**, not fails: the queue client waits for `ready` with no bound; fail-fast producer options do not help (matches the req 14 note).
- `player-lookup-visibility.ts` is a different, broader rule; not merged into the profile predicate.
- Ranking `QF-k` cannot map to a forward round number: lists span events with different section sizes. Any visible fix is a copy choice.
- `getDictionary` is imported by exactly two client files, so the boundary change can shrink client JS; 40d must measure before claiming.

## Switch reasoning
No switch anywhere: telemetry/log volume (40a), same-response refactors (40b, 40c with equality tests), identical HTML/copy (40d), tooling/docs (40e). The only timing change is the sitemap cache, bounded by the match-day TTL plus tag revalidation, crawler-facing only.

## Overlap with VTTF V2
- 40c ↔ 02a: `public-player.serializer.ts`, `public-player-profile.query.ts` → 02a first, 40c rebases.
- 40a ↔ 02c: `http-exception.filter.ts` only if 02c needs it (not expected; `fields` already passed) → 40a lands before V2-C.
- 40e avoids `docs/architecture-data-and-media.md` (V2 gate writes "Migration V2"); changelog/roadmap edits are append-only.
- 40d avoids `i18n/{vi,en}.json`, player page/components, group standings (02a/02d).

## Files written
- New: phase-40a…40e (5 files), this report.
- Edited: phase-40-runtime-client-and-release-hygiene.md (status, sub-phase table, parallelism, overlap, landing); plan.md (row 40, W8 cleanup row).

## Unresolved questions
1. Owner: req 8 visible copy for qualifying ranking stages: (A) "Vòng loại" without number, (B) new ranking-only copy counting back from the decider, (C) change match cards. Default: keep current.
2. Owner/ops: accept sitemap freshness bounded by the match-day TTL? Default: yes; revert is one line.
3. Ops: report `DB_BUSY_RETRY` once a minute (today never)? Default: yes (40a).
4. VTTF owner item #1 (login-limit tests on the gate DB) stays outside phase 40.
