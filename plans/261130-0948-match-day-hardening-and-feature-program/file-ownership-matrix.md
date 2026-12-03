# File ownership matrix — W1-W7 (one owner per path per group)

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

# W4 — registration (groups K → O)

Groups run in order K → L → M → N → O. One owner per path per group. Paths below are under `apps/api/src/modules/` (API), `apps/worker/src/` (worker), `apps/client/src/` (client), `apps/admin/src/` (admin) unless written in full; `(+test)` = the sibling `.test.ts`. The client dictionaries have one owner per group: P24a (M) → P25b (N) → P26b (O).

## Group K (runs alone: schema + shared contracts)
| Owner | Paths |
|---|---|
| P23a | `packages/db/prisma/schema/{online-registration,tournament-event}.prisma` + migration; `packages/shared/src/{registration-payment,vietqr-payload,payment-settings}(+test).ts`, `app-setting-registry.ts`, `app-setting-definition.ts`, `public-account-views.ts`, `public-account-contract.ts`, `online-registration-admin-contract.ts`, `index.ts`, `media/{media-contract,storage-env}.ts`, `object-storage/s3-object-storage(+test).ts`; API `public-account/common/visitor-errors.ts`, `public-account/registrations/{registration-context.service,public-registration-view}.ts`, `online-registration-admin/registrations/admin-registration-view.ts`; `apps/client/tests/unit/registration-form-state.test.ts`; `apps/api/test/registration-payment-foundation.e2e-spec.ts`, `apps/api/test/support/registration-payment-fixtures.ts` |

## Group L
| Owner | Paths |
|---|---|
| P23b | API `public-account/registrations/{registration-submit.service,public-registration-view,registration-cancel.service,registration-query.service,public-registrations.module}.ts` + new `{registration-payment-code,registration-payment-context.service,registration-payment-view(+test),registration-receipt.service,receipt-image-sniff(+test),public-registration-receipts.controller}.ts`; `apps/api/test/public-account-registration-{payments,receipts}.e2e-spec.ts` |
| P23c | API `online-registration-admin/registrations/{registration-approval.service,registration-rejection.service,admin-registration-view,registrations-query.service,admin-registrations.module}.ts` + new `{registration-payment.service,admin-registration-payments.controller,registration-receipt-response}.ts`; `sub-events/{sub-event-dtos,sub-events.service}.ts` + new `sub-event-fee-guard.ts`; `events/event-dtos.ts`; `revalidation/route-tag-coverage.ts`; `apps/api/test/admin-registration-payments.e2e-spec.ts` |
| P23d | worker `public-mail-worker.ts`, `media-worker.ts`, `public-mail/{account-notice-processor,account-notice-templates,account-notice-redrive}.ts` + new `public-mail/{registration-payment-expiry(+test),account-notice-expiry.test}.ts`, `processors/payment-receipt-retention(+test).ts` |

## Group M
| Owner | Paths |
|---|---|
| P24a | client `components/account/{my-registrations-section.tsx,account-status-tone.ts,registration-form.tsx,account.module.css}` + new `{cancel-registration-form,registration-payment-panel,payment-qr,receipt-upload-form}.tsx`; `app/[locale]/account/page.tsx`; `lib/public-account/{registration-actions,account-action-types}.ts` + new `{receipt-actions,receipt-downscale}.ts`; `lib/public-auth/public-auth-api.ts`; `i18n/{vi,en}.json`; `apps/client/package.json`, `pnpm-lock.yaml`; conditional `components/common/copy-button.tsx`; `apps/client/tests/unit/{payment-status-tone,receipt-downscale}.test.ts`, `apps/client/tests/e2e/registration-payment.spec.ts`, `apps/client/tests/e2e/support/registration-payment-world.ts` |
| P24b | admin `pages/event-hub/{online-registration-table,online-registration-approve-modal,online-registrations-tab,sub-event-edit-modal,sub-event-columns,bulk-sub-event-modal}.tsx`, `pages/event-hub/{online-registration-labels,sub-event-labels}.ts` + new `pages/event-hub/{online-registration-columns,registration-payment-cell,registration-payment-actions,registration-payment-summary,registration-receipt-preview,registration-code-search}.tsx`, `use-registration-payment.ts`; `resources/events/{event-registration-window-field.tsx,event-form-values.ts,event-labels.ts}`; `resources/audit-logs/audit-log-labels.ts`; conditional `components/list-filter-bar.tsx`; `apps/admin/test/registration-payment-labels.test.mjs`, `apps/admin/test/browser/registration-payment-inbox.browser.mjs` |
| P25a | `packages/db/prisma/schema/online-registration.prisma` + migration; shared new `registration-partner-contract(+test).ts`, `public-account-contract.ts`, `public-account-views.ts`, `online-registration-admin-contract.ts`, `index.ts`; API `public-account/registrations/{registration-submit.service,public-registration-view,registration-cancel.service}.ts`, `online-registration-admin/registrations/{registration-approval.service,registration-rejection.service,admin-registration-view,admin-registrations.controller,admin-registrations.module}.ts` + new `{registration-partner-review.service,registration-partner-decision}.ts`, `online-registration-admin/claims/{player-claim-candidates,player-claims-query.service}.ts`; worker `public-mail/registration-payment-expiry(+test).ts`; `apps/api/test/registration-proposed-partner.e2e-spec.ts` |

## Group N
| Owner | Paths |
|---|---|
| P25b | client `components/account/{registration-form,my-registrations-section,new-profile-request-form}.tsx`, `registration-form-state.ts` + new `{new-profile-fields,new-partner-fields}.tsx`; `lib/public-account/{account-form-fields,account-action-types}.ts`; `i18n/{vi,en}.json`; `apps/client/tests/unit/registration-form-state.test.ts`, `apps/client/tests/e2e/registration-proposed-partner.spec.ts`; admin `pages/event-hub/{online-registration-approve-modal.tsx,online-registration-labels.ts}` + new `registration-partner-review.tsx`, `resources/player-claims/new-profile-review-modal.tsx` + new `new-profile-form-fields.tsx`; `apps/admin/test/browser/registration-partner-review.browser.mjs` |
| P26a | `packages/db/prisma/schema/{tournament-event,online-registration}.prisma` + migration; shared new `registration-questions(+test).ts`, `public-account-contract.ts`, `public-account-views.ts`, `online-registration-admin-contract.ts`, `index.ts`; API `events/{event-dtos,event-write-data}.ts`, `public-account/registrations/{registration-context.service,registration-submit.service,public-registration-view}.ts` + new `registration-answers(+test).ts`, `online-registration-admin/registrations/admin-registration-view.ts`, `exports/{admin-exports.controller,exports.module}.ts` + new `registrations-export.service.ts`; `apps/api/test/registration-questions.e2e-spec.ts` |

## Group O (runs alone)
| Owner | Paths |
|---|---|
| P26b | admin `resources/events/{event-form-sections.tsx,event-form-values.ts,event-labels.ts}` + new `registration-questions-field.tsx`, `pages/event-hub/{online-registration-approve-modal,online-registration-table}.tsx`, `apps/admin/test/browser/registration-questions.browser.mjs`; client `components/account/{registration-form,my-registrations-section}.tsx`, `registration-form-state.ts` + new `registration-question-fields.tsx`, `lib/public-account/account-form-fields.ts`, `i18n/{vi,en}.json`, `apps/client/tests/unit/registration-form-state.test.ts`, `apps/client/tests/e2e/registration-questions.spec.ts` |

## W4 hand-offs
- `packages/db/**`, `packages/shared/**`: P23a (K) → P25a (M) → P26a (N).
- `public-registration-view.ts`: P23a (K) → P23b (L) → P25a (M) → P26a (N). `admin-registration-view.ts`: P23a → P23c → P25a → P26a. `registration-context.service.ts`: P23a → P26a. `registration-submit.service.ts`: P23b → P25a → P26a. `registration-cancel.service.ts`: P23b → P25a.
- `registration-approval.service.ts`, `registration-rejection.service.ts`, `admin-registrations.module.ts`: P23c (L) → P25a (M). `events/event-dtos.ts`: P23c (L) → P26a (N). `registration-payment-expiry(+test).ts`: P23d (L) → P25a (M).
- Client `registration-form.tsx`, `my-registrations-section.tsx`, dictionaries: P24a (M) → P25b (N) → P26b (O); `registration-form-state.test.ts`: P23a (K) → P25b → P26b. Admin `online-registration-approve-modal.tsx`, `online-registration-labels.ts`: P24b (M) → P25b (N) → P26b (O); `online-registration-table.tsx`: P24b → P26b.
- Read-only imports: `test/support/registration-payment-fixtures.ts` (P23b, P23c, P25a), `media/media-upload-stream.ts` (P23b), `exports/xlsx-stream.ts` (P26a), `resources/player-claims/new-profile-candidates.tsx` (P25b), `api/api-url.ts` (P24b, P26b).

## W4 coordination
- Shared `_test` DB: never two API e2e suites, a worker DB suite or a client Playwright run at once. P25a applies its migration before P24a's Playwright run in M; P26a before P25b's in N.
- `@kamito/shared` builds: K (P23a), M (P25a only), N (P26a only); never two at once. P24a/P24b only read shared.
- Client receipt e2e needs private storage for the API web server (`STORAGE_DRIVER=local`, temp `UPLOAD_LOCAL_DIR`, printed first); never edit `test.env`.
- Docs: no W4 phase edits `docs/**`; a docs-manager pass runs after each group.

# W5 — formats (groups P → T)

Groups run in order P → Q → R → S → T, at most 3 at once (Q). One owner per path per group. Paths below are under `packages/competition-engine/src/` (engine), `apps/api/src/modules/` (API), `apps/admin/src/pages/event-hub/` (admin), `apps/client/src/` (client) unless written in full; `(+test)` = the sibling test file. Client dictionaries: P27a (P) → P27e (T).

## Group P (runs alone: schema + contracts + compile-through)
| Owner | Paths |
|---|---|
| P27a | `packages/db/prisma/schema/{draws-and-matches,tournament-event}.prisma` + migration `<ts>_add_knockout_formats`; engine `types.ts`, `round-codes.ts(+test)`, `reopen-impact.ts` (type only), `index.ts`, new `bracket-regions.ts(+test)`; `packages/shared/src/{public-bracket-contract,public-competition-contract,tournament-settings,index}.ts` + new `knockout-round-codes.ts`; API `draws/{draw-source-json,draw-persistence.service}.ts`, `match-results/reopen-impact-loader.ts`, `public-competition/{public-bracket.serializer(+test),public-groups.query}.ts`; admin `draw-labels.ts`, `draw-types.ts`, `apps/admin/test/draw-labels.test.mjs`; client `i18n/{render-bracket-labels.ts,vi.json,en.json}`, `apps/client/tests/unit/render-bracket-labels.test.ts`, `apps/client/tests/offline/bracket-print.test.ts` |

## Group Q (engine only, no DB)
| Owner | Paths |
|---|---|
| P27b | engine `group-to-knockout-placement.ts(+test)`, `bye-allocation.ts(+test)`, `draw-preview.ts(+test)` + new `group-place-search.ts(+test)`, `group-placement-golden.test.ts`, `group-placement-properties.test.ts` |
| P28a | engine new `best-placed-ranking.ts(+test)`, `best-placed-assignment.ts(+test)`; `index.ts` |
| P29a | engine `derive-matches.ts(+test)`, `reopen-impact.ts(+test)`; `packages/ranking-engine/src/{stage-reached.ts,stage-reached.test.ts}` (Q2 B: + `stage-code-rows.ts`, `points-for-entry.ts`, `rule-and-points.test.ts`) |

## Group R
| Owner | Paths |
|---|---|
| P27c | API `draws/{draw-dtos,draw-params.service,draw-planner,draw-generation.service,draw-view}.ts` + new `draws/{draw-format-rules(+test),draw-main-from-groups-params}.ts`; `sub-events/{sub-event-dtos,sub-event-rules-lock,sub-events.service,sub-event-items}.ts`; `apps/api/test/draw-formats.e2e-spec.ts` |
| P29c | API `scheduling/{auto-schedule-types,auto-schedule-data,auto-schedule-dependencies}.ts` + new `scheduling/auto-schedule-third-place.test.ts`; `public-competition/public-bracket.serializer(+test).ts` |

## Group S
| Owner | Paths |
|---|---|
| P28b | API `groups/group-standings.service.ts` + new `groups/{best-placed-loader,best-placed-sync}.ts`; `draws/{group-qualifier.service,groups-placed-guard,draw-read.service}.ts` + new `draws/best-placed-fill.ts`; `match-results/{match-amend.service,reopen-impact-loader}.ts`; `public-competition/public-groups.query.ts`; `apps/api/test/best-placed-qualifiers.e2e-spec.ts` (Q5 B: + `draws/{admin-draws.controller,draw-dtos}.ts`, `revalidation/route-tag-coverage.ts`) |
| P29b | API `match-results/{bracket-advance,match-result.service,reopen-apply}.ts`, `draws/knockout-walkover.ts`; `apps/api/test/third-place-match.e2e-spec.ts`, `apps/api/test/support/third-place-fixtures.ts` |

## Group T
| Owner | Paths |
|---|---|
| P27d | admin `{draw-labels,draw-summary-text,draw-types,use-draw-preview,sub-event-labels}.ts`, `{draw-params-step,draw-wizard,group-tables-view,group-card,sub-event-edit-modal,sub-event-columns}.tsx` + new `{best-placed-card,group-standings-columns}.tsx`; conditional `apps/admin/src/pages/results/{match-action-bar,match-drawer-body}.tsx` (P1), `apps/admin/src/pages/ranking/ranking-stage-labels.ts` (Q2 B), `apps/admin/src/resources/audit-logs/audit-log-labels.ts` (Q5 B); `apps/admin/test/{draw-labels,sub-event-labels}.test.mjs`, new `apps/admin/test/browser/knockout-formats.browser.mjs` (+ fixture/html) |
| P27e | client `components/groups/group-standings.tsx` + new `components/groups/{best-placed-standings,standings-row-cells}.tsx`; `app/[locale]/events/[slug]/groups/[subEventCode]/page.tsx`; `components/bracket/{bracket-board,bracket-round-column,bracket-round-chips,bracket-print-sheets}.tsx` + new `components/bracket/bracket-third-place.module.css`; `lib/bracket-derivations.ts`; `i18n/{vi,en}.json` (Q2 B: + `i18n/ranking-stage-label.ts`); `apps/client/tests/unit/bracket-derivations.test.ts`, `apps/client/tests/offline/bracket-print.test.ts`, new `apps/client/tests/e2e/knockout-formats.spec.ts`, `apps/client/tests/e2e/support/knockout-formats-world.ts` |

## W5 hand-offs
- Engine `reopen-impact.ts`: P27a (type) → P29a (logic). Engine `index.ts`: P27a → P28a. `public-bracket.serializer(+test).ts`: P27a → P29c. `public-groups.query.ts`, `reopen-impact-loader.ts`: P27a → P28b.
- Admin `draw-labels.ts`, `draw-types.ts`: P27a → P27d. Client `i18n/{vi,en}.json` and `bracket-print.test.ts`: P27a → P27e.
- Read-only imports: `bracket-regions.ts` (P27b, P28a); `apps/api/test/support/{draw-fixtures,draw-play-helpers,match-flow-helpers,group-test-helpers,ranking-worker-kit}.ts` (P27c, P28b, P29b); `scheduling/auto-schedule-engine.ts` (P29c); `manual-tiebreak-modal.tsx` (P27d, pattern only).

## W5 coordination
- Shared `_test` DB: P27a applies the migration first (P runs alone). In R only P27c runs DB suites; in S, P28b and P29b take turns (never two API e2e suites at once); in T only P27e runs Playwright against the real API.
- Builds: `@kamito/db` and `@kamito/shared` only in P; `@kamito/competition-engine` in Q by each engine phase after its tests (never two `build` steps at once); `@kamito/ranking-engine` by P29a.
- The single W5 migration deploys after the W5 gate, outside match hours (CHECK/FK/index take short locks on Draw and Match).
- Docs: no W5 phase edits `docs/**`; a docs-manager pass runs after each group.

# W6 — officials (groups U → W)

Groups run in order U → V → W, at most 3 at once (W). One owner per path per group. Paths below are under `apps/api/src/modules/` (API), `apps/admin/src/` (admin), `apps/client/src/` (client) unless written in full; `(+test)` = the sibling test file. P30f exists only if Q5 = A or C.

## Group U (runs alone: schema + roles + contracts + compile-through)
| Owner | Paths |
|---|---|
| P30a | `packages/db/prisma/schema/{auth,sessions,draws-and-matches,tournament-event}.prisma` + migration `<ts>_add_match_officials`; `packages/shared/src/{user-role,permissions,permissions.test,public-event-contract,index}.ts` + new `officials-contract(+test).ts`; `apps/api/src/common/audit/request-context.ts`; API `auth/auth-guards.ts`, `events/{event-dtos,event-view}.ts` (+ `event-write-data.ts` if needed), `public-events/public-event-detail.query.ts` + new `officials/{effective-umpire,match-viewer}.ts`; new `apps/api/test/officials-roles.e2e-spec.ts`, `apps/api/test/support/officials-fixtures.ts`; admin `layout/menu-groups.ts`, `pages/results/match-types.ts`, `pages/event-hub/schedule-types.ts`, `resources/events/event-labels.ts` + new `pages/results/use-official-options.ts`; `apps/client/tests/offline/bracket-print.test.ts`, `apps/client/tests/unit/{json-ld,page-metadata}.test.ts` |

## Group V (API)
| Owner | Paths |
|---|---|
| P30b | `apps/api/src/app.module.ts`; API new `officials/{officials.module,admin-officials.controller,officials.service,umpire-assignment.service}.ts`; `matches/{admin-matches.controller,match-query.service,match-result-view}.ts` + new `matches/match-people(+test).ts`; `sessions/{sessions.service,session-view}.ts` + new `sessions/replace-session-tables.ts`; `scheduling/{scheduling.service,match-sheets.service}.ts`; `apps/api/test/permission-coverage.e2e-spec.ts`, new `apps/api/test/officials-assignment.e2e-spec.ts` |
| P30c | API `match-results/{admin-match-results.controller,match-result.service,match-progress.service,match-amend.service,match-reopen.service,reopen-apply,match-result-errors}.ts` + new `match-results/match-write-scope(+test).ts`; `event-players/admin-event-players.controller.ts`; new `apps/api/test/{umpire-score-entry,chief-referee-rights}.e2e-spec.ts` |

## Group W (UI)
| Owner | Paths |
|---|---|
| P30d | admin `layout/menu-groups.ts`; `resources/users/{user-labels.ts,user-list.tsx,user-create.tsx}`; `resources/events/{event-form-sections.tsx,event-form-values.ts}`; `resources/audit-logs/audit-log-labels.ts`; `pages/event-hub/{table-board-card.tsx,table-board-tab.tsx,table-board-model.ts,match-sheets-print-page.tsx,event-hub-actions.tsx}` + new `pages/event-hub/table-umpire-modal.tsx`; `apps/admin/test/table-board-model.test.mjs`, new `apps/admin/test/browser/officials-assignment.browser.mjs` |
| P30e | admin `pages/results/{match-drawer-header.tsx,match-when-text.ts,match-drawer-body.tsx,match-official-result.tsx,match-conflict-text.ts,match-abandon-modal.tsx,reopen-preview-modal.tsx,match-start-button.tsx,results-workspace.tsx,results-filters.tsx,results-filters-phone.tsx,use-results-list.ts}` + new `pages/results/match-umpire-field.tsx`; `apps/admin/test/match-conflict-text.test.mjs`, new `apps/admin/test/browser/umpire-score-entry.browser.mjs` |
| P30f | client `components/events/event-quick-info.tsx`, `i18n/{vi,en}.json`; `apps/client/tests/e2e/event-pages.spec.ts` (Q5 C: + `components/matches/match-meta-row.tsx`) |

## W6 hand-offs
- Admin `layout/menu-groups.ts`: P30a (U, `ROLE_LABELS` + `homeKind`) → P30d (W, `ROLE_COLORS`).
- Read-only imports: `officials/{effective-umpire,match-viewer}.ts` and `test/support/officials-fixtures.ts` (P30b, P30c); `pages/results/{match-types,use-official-options}.ts` (P30d, P30e); `pages/event-hub/schedule-types.ts` (P30d); `apps/admin/test/browser/{request-foundation-support,phone-score-entry-support}.mjs` (P30d, P30e); `match-results/match-write-runner.ts` (P30c, unchanged: the viewer comes from the request context).
- Q5 C only: `PublicMatchDetail.umpire` joins P30a's shared files; the public match serializer + cache tag join P30b (owner checks the file names before starting).

## W6 coordination
- Shared `_test` DB: P30a applies the migration first (U runs alone). In V, P30b and P30c take turns on API e2e unless the lead gives each its own `_test` DB (`PHASE_TEST_ENV`). In W only P30f runs Playwright against the real API; P30d/P30e browser specs mock routes (run in turns if they share the harness port).
- Builds: `@kamito/db` and `@kamito/shared` only in U.
- The single W6 migration deploys after the W6 gate, outside match hours (plan owner action 10).
- Docs: no W6 phase edits `docs/**`; a docs-manager pass runs after each group (`auth-and-rbac.md`, `match-results.md`, `scheduling.md`, `matchday-runbook.md`, `public-site.md:164`, `architecture-data-and-media.md` migration list + rollback SQL, `development-roadmap.md:159,164`).

# W7 — team events (groups X → AA)

Groups run in order X → Y → Z → AA, at most 3 at once (Y, Z). One owner per path per group. Paths below are under `apps/api/src/modules/` (API), `apps/admin/src/` (admin), `apps/client/src/` (client) unless written in full; `(+test)` = the sibling test file.

## Group X (runs alone: schema + shared + compile-through)
| Owner | Paths |
|---|---|
| P31a | `packages/db/prisma/schema/{players-and-entries,tournament-catalog,tournament-event,groups-and-standings,draws-and-matches}.prisma` + new `teams.prisma` + migration `<ts>_add_team_events`; `packages/db/src/domain/competitors.ts`; `packages/db/prisma/seed/seed-config-defaults.ts`; `packages/shared/src/{tiebreak-criteria,entry-eligibility(+test),public-bracket-contract,public-competition-contract,public-event-contract,public-account-views,index}.ts` + new `team-tie-formats(+test).ts`, `team-tie-score(+test).ts`, `team-contract(+test).ts`; compile-through API `public-competition/{public-bracket.serializer,public-groups.query}.ts`, worker `ranking/load-sub-event-results.ts`; client `tests/offline/bracket-print.test.ts` + client unit fixtures building `PublicSide`; new `apps/api/test/support/team-fixtures.ts`, `apps/api/test/team-schema.e2e-spec.ts` |

## Group Y
| Owner | Paths |
|---|---|
| P31b | `apps/api/src/app.module.ts`; new API `teams/{teams.module,admin-teams.controller,team-entry.service,team-roster.service,team-view,team-slug}.ts`; API `entries/{entry-creation.service,entry-view,entries-query.service,entry-eligibility.service}.ts`; `matches/match-view.ts`; `sub-events/{sub-event-dtos,sub-events.service,sub-event-rules-lock,sub-event-items}.ts` + new `sub-events/sub-event-team-rules.ts`; `draws/{draw-params.service,draw-seed-suggestion.service}.ts`; `players/{player-merge.service,player-merge-preview}.ts`; `event-players/{event-player-overview.query,event-player-search.query}.ts`; `public-account/registrations/{registration-submit.service,registration-context.service}.ts`; `imports/import-row-revalidation.ts`; `apps/worker/src/import/entry-row-mapper.ts`; `exports/entries-export.service.ts`; `apps/api/test/permission-coverage.e2e-spec.ts`; new `apps/api/test/{team-entries,team-sub-event-guards}.e2e-spec.ts` |
| P32a | `packages/competition-engine/src/{group-match-scoring,tiebreak-resolvers,group-standings-calculator,index}.ts` + their tests; new `team-tie-contribution(+test).ts`, `group-standings-team.test.ts` |
| P34a | API `public-competition/{public-bracket.query,public-bracket.serializer,public-match.serializer,public-matches.query,public-groups.query,public-entries.query,public-live-games,public-results-strip.query,public-competition.controller}.ts` + new `public-tie-detail.ts`, `public-team-page.query.ts`; `public-events/public-event-detail.query.ts`; `revalidation/{cache-tags,route-tag-coverage,public-tag-context}.ts`; `apps/api/test/cache-tags-coverage.e2e-spec.ts`, new `apps/api/test/public-team-events.e2e-spec.ts` |

## Group Z
| Owner | Paths |
|---|---|
| P32b | API `match-results/{admin-match-results.controller,match-results.module,match-result.service,match-progress.service,match-amend.service,busy-match-warnings,match-tag-context}.ts` + new `match-results/{tie-lineup.service,tie-rubber.service,tie-guards,match-official-apply}.ts`; `matches/{match-result-view,match-query.service}.ts` + new `matches/tie-view(+test).ts`; `groups/{group-standings.service,group-view.service}.ts`; `scheduling/{match-duration,auto-schedule-data,schedule-conflict.service,match-sheets.service}.ts`; `apps/api/test/permission-coverage.e2e-spec.ts`; new `apps/api/test/{team-ties,team-tie-standings}.e2e-spec.ts` |
| P33a | admin `resources/disciplines/{discipline-form.tsx,discipline-list.tsx}`; `pages/ranking/{ranking-labels.ts,ranking-rules-toolbar.tsx,ranking-validity-card.tsx}`; `resources/ranking-lists/{ranking-list-form.tsx,ranking-list-list.tsx}`; `pages/event-hub/{sub-event-labels.ts,sub-event-format-fields.tsx,sub-event-edit-modal.tsx,bulk-sub-event-modal.tsx,sub-event-columns.tsx,entries-tab.tsx,entry-labels.ts,entry-columns.tsx,entry-table.tsx}` + new `pages/event-hub/{add-team-entry-form.tsx,team-roster-modal.tsx,team-roster-rows.tsx,use-team-roster.ts}`; `resources/audit-logs/audit-log-labels.ts`; `apps/admin/test/sub-event-labels.test.mjs`, new `apps/admin/test/team-entry-labels.test.mjs`, `apps/admin/test/browser/team-entries.browser.mjs` (+ fixture/html) |
| P34b | client `components/matches/{side-name.ts,match-scoreboard.tsx}` + new `components/matches/{tie-rubbers-table.tsx,tie-rubbers-table.module.css,tie-lineups.tsx}`; `components/players/{side-players.tsx,entry-table.tsx}`; `components/groups/standings-row-cells.tsx`; `components/events/sub-event-cards.tsx` + new `components/events/entry-count-label.ts`; new `components/teams/{team-roster-table.tsx,team-header.tsx}`; `app/[locale]/events/[slug]/{matches/[matchNo],players/[subEventCode],groups/[subEventCode]}/page.tsx` + new `app/[locale]/events/[slug]/teams/[teamSlug]/page.tsx`; `lib/public-data.ts`; `i18n/{vi,en}.json`; new `apps/client/tests/e2e/team-events.spec.ts`, `apps/client/tests/e2e/support/team-events-world.ts`, `apps/client/tests/unit/side-name.test.ts` |

## Group AA (runs alone)
| Owner | Paths |
|---|---|
| P33b | admin `pages/results/{match-types.ts,match-score-drawer.tsx,match-versus-panel.tsx,results-workspace.tsx}` + new `pages/results/{tie-drawer-body.tsx,tie-lineup-editor.tsx,tie-rubbers-table.tsx,tie-rubber-score-panel.tsx,use-tie-actions.ts}`; `pages/event-hub/{group-standings-columns.tsx,group-card.tsx,best-placed-card.tsx,match-sheets-print-page.tsx}` + new `pages/event-hub/tie-sheet-rubbers.tsx`; new `apps/admin/test/tie-rubber-labels.test.mjs`, `apps/admin/test/browser/tie-score-entry.browser.mjs` (+ support) |

## W7 hand-offs
- `public-competition/{public-bracket.serializer,public-groups.query}.ts`: P31a (X, compile-through) → P34a (Y).
- `apps/api/test/permission-coverage.e2e-spec.ts`: P31b (Y) → P32b (Z).
- `matches/match-view.ts` (P31b, Y) is read-only for P32b; `matches/{match-result-view,match-query.service}.ts` belong to P32b.
- Read-only imports: `apps/api/test/support/team-fixtures.ts` (P31b, P32b, P34a; P34b's world may copy its shapes); `pages/event-hub/sub-event-labels.ts` `ENTRY_NAME_TITLES` (P33b); `pages/results/{game-score-inputs,match-winner-box,score-draft,use-match-actions}` (P33b reuse, unchanged).

## W7 coordination
- Shared `_test` DB: P31a applies the migration (X alone). In Y, P31b and P34a run API e2e on separate `_test` DBs (`PHASE_TEST_ENV`) or in turns; P32a has no DB. In Z, P32b runs API e2e and P34b Playwright (real API) on separate `_test` DBs; P33a mocks routes. AA: browser specs only.
- Builds: `@kamito/db` and `@kamito/shared` only in X; `@kamito/competition-engine` only by P32a (Y), so P32b (Z) finds the engine built.
- The single W7 migration deploys after the W7 gate, outside match hours (plan owner action 11).
- Docs: no W7 phase edits `docs/**`; a docs-manager pass runs after each group (`architecture-players-and-imports.md` teams/rosters, `draws-and-groups.md` team standings, `match-results.md` ties/rubbers, `scheduling.md` tie duration, `matchday-runbook.md` line-ups + reopen, `public-site.md` team/tie pages, `online-registration.md` no team registration, `architecture-data-and-media.md` migration list + rollback SQL, `development-roadmap.md:172`).
