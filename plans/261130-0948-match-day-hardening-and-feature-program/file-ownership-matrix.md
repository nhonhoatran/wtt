# File ownership matrix — W1-W3 (one owner per path per group)

Source of truth for exact paths: each phase's "Related Code Files". A path not listed for a phase is not editable by it; ask the lead. Groups run in order A → F, so a path may change owner between groups (hand-offs below). Paths are relative to `f:\wtt`.

## Group A
| Owner | Paths |
|---|---|
| P01 | `docs/**` (incl. 4 new split files), `README.md` docs table |
| P02 | `apps/api/src/modules/{sub-events,match-formats,group-scoring-rules}/*` listed in phase, `apps/api/src/common/crud/rule-catalog-lock.ts`, `apps/api/test/match-rule-lock.e2e-spec.ts`, `apps/admin/src/pages/event-hub/{sub-event-edit-modal,sub-event-format-fields,sub-events-tab}.tsx` + `sub-event-labels.ts`, `apps/admin/src/resources/{match-formats/match-format-form.tsx,group-scoring-rules/{group-scoring-rule-form,tiebreaker-list-field}.tsx}`, `apps/admin/src/components/{sortable-list-field,rules-locked-alert}.tsx`, `apps/admin/test/sub-event-labels.test.mjs` |
| P03 | `packages/db/src/prisma-client-factory.ts`, `packages/shared/src/{index,db-pool-env,db-pool-env.test}.ts`, `apps/api/src/common/config/env-schema.ts`, `apps/api/src/modules/prisma/prisma.service.ts`, `apps/api/src/common/filters/**`, `apps/api/src/modules/settings/app-settings.service.ts`, `apps/api/src/modules/public-events/public-site.query.ts`, `apps/worker/src/{main,worker-env,worker-env.test,import-worker,media-worker,public-mail-worker,publishing-worker,ranking-worker}.ts`, `.env.example`, `docker-compose.yml`, `apps/api/test/{db-pool-and-error-mapping,app-settings-get-many}.e2e-spec.ts` |

## Group B
| Owner | Paths |
|---|---|
| P04 | `apps/admin/src/api/{http-client,api-problem,use-api-mutation,relogin-request}.ts`, `apps/admin/src/{app.tsx,layout/admin-layout.tsx,layout/offline-banner.tsx}`, `apps/admin/src/components/{re-login-modal,step-up-modal}.tsx`, `apps/admin/src/providers/auth-provider.ts`, `apps/admin/src/pages/login-page.tsx`, `apps/admin/src/resources/player-claims/player-claim-decision-modal.tsx` (pilot), `apps/api/src/modules/auth/{auth-guards,background-request,background-request.test}.ts`, `packages/shared/src/public-api.ts`, tests listed in phase |
| P05 | `packages/competition-engine/src/round-codes{,.test}.ts`, `apps/api/src/modules/{matches/match-result-view.ts,scheduling/match-sheets.service.ts,dashboard/dashboard-pending-matches.service.ts}`, admin `pages/event-hub/{draw-labels.ts,use-round-options.ts,session-grid-cell,unscheduled-panel,match-sheets-print-page,admin-bracket-view,round-format-select}.tsx`, `pages/results/{match-types.ts,results-match-columns.tsx,match-drawer-header.tsx}`, `pages/dashboard/{dashboard-types.ts,pending-matches-table.tsx}`, client `src/i18n/{render-bracket-labels.ts,vi.json,en.json}`, `apps/client/package.json`, `pnpm-lock.yaml`, tests listed in phase |
| P06 | `apps/api/src/modules/queue/{producer-queue,bull-board-mount}.ts`, the 8 producers (`imports/import-queue.ts`, `media/media-queue.ts`, `revalidation/revalidation-enqueue.service.ts`, `ranking-jobs/ranking-enqueue.service.ts`, `content/publishing-enqueue.service.ts`, `public-auth/public-mail-enqueue.service.ts`, `account-notices/account-notice-enqueue.service.ts`), `health/readiness-checks.service.ts`, `packages/shared/src/ranking-job-options{,.test}.ts`, `apps/worker/src/{processors/ranking-recompute-processor.ts,ranking-worker.ts}`, `apps/api/test/support/ranking-test-kit.ts`, ranking/queue e2e specs listed in phase |

## Group C
| Owner | Paths |
|---|---|
| P07 | `apps/api/src/common/write/**`, `apps/api/src/common/crud/{catalog-crud,catalog-row-lock}.ts`, `apps/api/src/modules/match-results/match-write-runner.ts`, `apps/api/src/app.module.ts`, `apps/api/test/committed-write-runner.e2e-spec.ts` |
| P08 | `apps/api/src/modules/scheduling/{auto-schedule.service,auto-schedule-apply}.ts`, `apps/api/src/common/audit/audit.service.ts`, `apps/api/test/{auto-schedule-apply-batch,audit-service}.e2e-spec.ts` |
| P09 | `apps/api/src/modules/public-competition/{public-live-games,public-live-games.test,public-match.serializer,public-bracket.query,public-bracket.serializer}.ts`, `packages/shared/src/{public-competition-contract,public-bracket-contract}.ts` (comments), `apps/client/src/lib/match-display.ts`, `apps/client/tests/unit/match-display.test.ts`, `apps/client/src/components/{matches/{match-scoreboard,match-table,match-sidebar},layout/results-strip-item}.tsx`, `apps/api/test/public-live-game-totals.e2e-spec.ts` |

## Group D
| Owner | Paths |
|---|---|
| P10 | `apps/admin/src/pages/results/{use-results-list,results-workspace,match-slot-order,match-navigation,results-filters,results-list-order}.*`, `apps/admin/src/pages/event-hub/{use-session-grid-matches.ts,session-grid.tsx}`, `apps/api/src/modules/matches/match-query.service.ts`, tests listed in phase |
| P11 | `apps/admin/src/pages/results/{use-match-actions,match-drawer-body,match-score-drawer,match-action-bar,match-abandon-modal,amend-scores-modal,score-draft,game-score-inputs,results-match-columns,match-types}.*` + 6 new results files, conditional `{match-versus-panel,match-winner-box,match-problem-alert}.tsx`, `apps/admin/src/components/confirm-action-button.tsx`, `apps/api/src/modules/match-results/{match-progress.service,match-snapshot,match-result.service}.ts`, tests listed in phase |
| P12 | `packages/shared/src/{index,error-tracking,error-tracking.test,worker-heartbeat}.ts`; API `src/main.ts`, `src/common/{filters/http-exception.filter.ts,config/env-schema.ts,error-tracking/**}`, `src/modules/health/**`, `test/{health,job-health,error-tracking}.e2e-spec.ts`; worker `src/{main,worker-env,worker-health-server}*`, the 6 `*-worker.ts` start files, new worker activity/heartbeat/shutdown/error-tracking files; client `src/app/[locale]/{layout,error}.tsx`, `src/lib/{server-env,content-security-policy}.ts`, `src/lib/error-tracking/**`, `src/instrumentation.ts`, `src/components/layout/error-tracking-init.tsx`, `next.config.ts`, CSP + error-tracking tests; admin `src/{main.tsx,runtime-config.ts,error-tracking.ts}`, `src/pages/dashboard/{dashboard-page,online-requests-card,failed-jobs-card,count-row}.tsx`, `job-queue-labels.ts`, `src/layout/menu-groups.ts`, `test/admin-entrypoint.test.mjs`; all four `package.json`, `pnpm-lock.yaml`, `docker/admin-entrypoint.sh`, `docker-compose.yml`, `.env.example` |

## Group E / F
| Owner | Paths |
|---|---|
| P13 | `scripts/{db-dump-tools,db-backup,db-restore}.mjs` + tests, root `package.json`, `.gitignore` |
| P14 | `.github/workflows/ci.yml` (one appended job) |
| P15 | reports and run logs only; fixes go back to the owning phase |

## Hand-offs between groups
- `apps/worker/src/ranking-worker.ts`: P03 (A) → P06 (B) → P12 (D). Worker `main.ts`, `worker-env.ts`, start files, `env-schema.ts`, `http-exception.filter.ts`, `.env.example`, `docker-compose.yml`, `packages/shared/src/index.ts`: P03 (A) → P12 (D).
- `readiness-checks.service.ts`: P06 (B) → P12 (D). `apps/api/src/app.module.ts`: P07 (C) → P12 (D) if needed.
- `results-match-columns.tsx`, `match-types.ts`: P05 (B) → P11 (D). `pnpm-lock.yaml`: P05 (B) → P12 (D); no other phase adds dependencies.
- `catalog-crud.ts`: read by P02 (A), owned by P07 (C); P07 keeps `include: this.config.include` on the in-tx `existing` read (P02 depends on `_count`).

## Coordination
- Group B: P04 and P06 both rebuild `@kamito/shared`; run those builds one after the other.
- One shared `_test` DB: never run two API e2e suites at once; `catalogs.e2e-spec.ts` flips default formats while running. P14's local run must not overlap P15 or API suites.
- Optional row-open button (proposal P3) spans P10 (`results-workspace.tsx`) and P11 (columns) through the contract `resultsColumns(tz, nextId, onOpen?)`.
- Docs: no phase edits `docs/**` except P01; a docs-manager pass runs after each group.

# W3 — match-day visibility (groups G → J)

Groups run in order G → H → I → J. One owner per path per group. The client dictionaries (`apps/client/src/i18n/{vi,en}.json`) are single files, so each group has at most one client-copy phase (P18 in H, P19 in I, P20 in J).

## Group G (runs alone: k6 needs a quiet machine and a stable tree)
| Owner | Paths |
|---|---|
| P16 | `apps/api/src/modules/revalidation/{cache-tags,cache-tag-contexts,match-lifecycle-tags.test,route-tag-coverage}.ts`, `apps/api/src/modules/scheduling/schedule-tag-context.ts`, `packages/shared/src/{public-cache-tags,public-cache-tags.test,public-cache-tag-sets,public-cache-tag-sets.test}.ts`, `apps/client/src/lib/{api-client,public-data,public-single-flight}.ts`, `apps/client/tests/unit/public-single-flight.test.ts`, `scripts/load/**`, root `package.json`, `apps/api/test/playwright/matchday-load{,.cleanup}.seed.ts`, `apps/api/test/{public-card-query-cost,matchday-tag-narrowing}.e2e-spec.ts`; conditional: `packages/shared/src/db-pool-env{,.test}.ts`, `apps/api/src/common/filters/**`, `.env.example`, `apps/api/test/db-pool-and-error-mapping.e2e-spec.ts` |

## Group H
| Owner | Paths |
|---|---|
| P17 | API `match-results/{busy-match-warnings,match-write-runner,match-result.service,match-progress.service}.ts`, `matches/match-result-view.ts`, `test/match-busy-warnings.e2e-spec.ts`; admin `pages/event-hub/{event-hub-page,table-board-tab,table-board-card,schedule-match-body,session-grid-cell,session-toolbar}.tsx`, `pages/event-hub/table-board-model.ts`, `pages/results/{match-types,match-when-text}.ts`, `pages/results/results-filters.tsx`, `api/write-warnings.ts`, `test/table-board-model.test.mjs`, `test/browser/table-board.browser.mjs`; conditional `pages/event-hub/group-tables-view.tsx` |
| P18 | client `components/common/auto-refresh.{tsx,module.css}`, `components/events/event-shell.tsx`, `app/[locale]/events/[slug]/board/page.tsx`, `app/[locale]/events/[slug]/matches/[matchNo]/page.tsx`, `components/schedule/{venue-board.tsx,venue-board.module.css,venue-board-model.ts}`, `app/[locale]/global.css`, `i18n/{vi,en}.json`, `tests/unit/{venue-board-model,auto-refresh-timing}.test.ts`, `tests/e2e/matchday-refresh-and-board.spec.ts`; conditional `proxy.ts`, `lib/public-rate-limit.ts`, `packages/shared/src/public-site-settings.ts`, `tests/e2e/rate-limit.spec.ts` |
| P21 | `packages/db/prisma/schema/{players-and-entries,tournament-event}.prisma` + new migration; API `modules/event-players/**`, `app.module.ts`, `revalidation/route-tag-coverage.ts`, `entries/{entry-errors,entries.service}.ts`, `test/admin-event-players.e2e-spec.ts`; admin `pages/event-hub/{event-hub-actions,draw-entry-action-modal,match-sheets-print-page,player-in-event-drawer,player-in-event-rows,player-check-in-tag,match-sheet-qr}.tsx`, `pages/event-hub/use-player-in-event.ts`, `resources/audit-logs/audit-log-labels.ts`, `test/browser/player-in-event-console.browser.mjs` |

## Group I
| Owner | Paths |
|---|---|
| P19 | API `public-players/{public-player-matches,public-player-upcoming.query,public-player-results-where,public-player-results.query,public-players.controller,public-players.module}.ts`, `test/public-player-upcoming.e2e-spec.ts`; `packages/shared/src/public-ranking-contract.ts`; client `lib/{public-data,followed-players}.ts`, `app/[locale]/players/{page,[slug]/page}.tsx`, `components/players/{player-hero,player-upcoming-section,follow-player-button,followed-players-chips}.tsx`, `components/players/followed-players.module.css`, `i18n/{vi,en}.json`, `tests/unit/followed-players.test.ts`, `tests/e2e/player-next-match-and-follow.spec.ts`; conditional `components/events/sub-event-chips.module.css` |
| P22 | API `matches/{match-result-view,match-query.service}.ts`, `test/admin-match-official-by.e2e-spec.ts`; admin `pages/results/{game-score-inputs,game-score-phone-rows,match-drawer-body,match-score-drawer,amend-scores-modal,match-official-result,match-conflict-panel,results-filters,results-filters-phone,results-workspace}.tsx`, `pages/results/{match-types,game-quick-entry,use-drawer-back-guard}.ts`, `test/{game-quick-entry,match-conflict-text}.test.mjs`, `test/browser/phone-score-entry.browser.mjs` |

## Group J
| Owner | Paths |
|---|---|
| P20 | API `public-account/matches/**`, `public-account/claims/public-claim-view.ts`, `public-account/common/public-player-brief.ts`, `app.module.ts`, `test/public-account-matches.e2e-spec.ts`; `packages/shared/src/{public-account-contract,public-account-contract.test,public-account-views}.ts`; client `app/[locale]/account/page.tsx`, `lib/public-account/{account-loaders,seen-schedule}.ts`, `components/account/{my-matches-section,schedule-change-notes,my-registrations-section,claim-list-item}.tsx`, `components/account/account.module.css`, `i18n/{vi,en}.json`, `tests/unit/seen-schedule.test.ts`, `tests/e2e/account-my-matches.spec.ts`; conditional (answer B) `packages/db/prisma/schema/draws-and-matches.prisma` + migration, `scheduling/{scheduling.service,auto-schedule-apply,release-schedule-slots}.ts`, `sessions/sessions.service.ts` |

## W3 hand-offs
- `matches/match-result-view.ts`, `results/match-types.ts`, `results/results-filters.tsx`: P17 (H) → P22 (I).
- `route-tag-coverage.ts`: P16 (G) → P21 (H). `app.module.ts`: P21 (H) → P20 (J).
- `public-data.ts`: P16 (G) → P19 (I). `i18n/{vi,en}.json`: P18 (H) → P19 (I) → P20 (J).
- `packages/db/prisma/schema/**`: P21 (H) → P20 (J, answer B only).
- Read-only imports across phases:
  - `results/match-start-button.tsx`, `dashboard/pending-match-status.ts` (P17, P21);
  - `components/common/auto-refresh.tsx` (P19);
  - P19's `public-player-matches.ts` and `followed-players-chips.tsx` (P20).

## W3 coordination
- Shared `_test` DB: never two API e2e suites or a client Playwright run at once. P21 applies its migration before P17/P18 start DB-backed tests in H.
- `@kamito/shared` builds: in H only P18 (conditional) touches shared; P19 (I) and P20 (J) rebuild in their own groups.
- Docs: no W3 phase edits `docs/**`; a docs-manager pass runs after each group.
