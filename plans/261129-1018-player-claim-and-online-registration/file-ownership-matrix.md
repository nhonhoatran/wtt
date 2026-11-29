# File ownership matrix (one owner per path per wave)

`→` = ownership hand-off at the wave boundary (stub created in W0, filled in W1). A path not listed is owned by nobody in this plan: do not edit it; ask the lead.

## Wave 0
| Path | P01 | P02 | P03 |
|---|---|---|---|
| `packages/db/prisma/schema/online-registration.prisma` (new) | ✔ | | |
| `packages/db/prisma/schema/{players-and-entries,tournament-event,public-auth,audit-log}.prisma` | ✔ | | |
| `packages/db/prisma/migrations/*_add_player_claims_and_registrations/`, `*_add_account_link_constraints/` (new) | ✔ | | |
| `packages/db/src/domain/account-link-locks.ts` (new), `packages/db/src/index.ts` | ✔ | | |
| `apps/api/src/common/audit/audit.service.ts`, `apps/api/test/audit-service.e2e-spec.ts` | ✔ | | |
| `apps/api/test/support/online-registration-fixtures.ts`, `apps/api/test/account-link-constraints.e2e-spec.ts` (new) | ✔ | | |
| `packages/shared/src/{public-account-contract,public-account-views,online-registration-admin-contract,registration-window,account-notice-job}.ts` + tests (new) | | ✔ | |
| `packages/shared/src/{public-auth-settings,public-event-contract,index}.ts` | | ✔ | |
| `apps/api/src/modules/public-auth/public-auth-rate-limiter.service.ts` (+ `.test.ts`) | | ✔ | |
| `apps/api/src/modules/account-notices/**` (new) | | ✔ | |
| `apps/api/src/modules/public-account/common/**` (new) | | ✔ | |
| `apps/client/src/lib/public-account/account-action-types.ts` (new) | | ✔ | |
| `apps/client/src/i18n/{vi,en}.json` | | | ✔ |
| `apps/admin/src/i18n/vi.ts`, `apps/admin/src/api/write-warnings.ts` | | | ✔ |
| `apps/admin/src/resources/audit-logs/{audit-log-labels.ts,audit-log-list.tsx}` | | | ✔ |
| `apps/admin/src/pages/dashboard/{recent-activity-card.tsx,dashboard-types.ts,dashboard-page.tsx}` | | | ✔ |
| `apps/admin/src/{app.tsx,layout/menu-groups.ts}`, `pages/event-hub/event-hub-page.tsx`, `resources/events/event-form-sections.tsx` | | | ✔ |
| `apps/admin/src/resources/player-claims/{player-claim-list.tsx,player-claim-labels.ts}` (stub/new) | | | ✔ → P12 |
| `apps/admin/src/pages/event-hub/{online-registrations-tab.tsx,online-registration-labels.ts}` (stub/new) | | | ✔ → P13 |
| `apps/admin/src/pages/dashboard/online-requests-card.tsx`, `resources/events/event-registration-window-field.tsx` (stubs) | | | ✔ → P13 |
| `apps/api/src/app.module.ts`, `apps/api/src/modules/public-auth/public-auth.module.ts` | | | ✔ |
| `apps/api/src/modules/revalidation/route-tag-coverage.ts` | | | ✔ |
| `apps/api/test/support/public-account-kit.ts` (new) | | | ✔ |
| `apps/api/src/modules/public-account/claims/public-claims.module.ts` (shell) | | | ✔ → P04 |
| `apps/api/src/modules/public-account/registrations/public-registrations.module.ts` (shell) | | | ✔ → P05 |
| `apps/api/src/modules/online-registration-admin/claims/admin-player-claims.module.ts` (shell) | | | ✔ → P06 |
| `apps/api/src/modules/online-registration-admin/registrations/admin-registrations.module.ts` (shell) | | | ✔ → P07 |

## Wave 1
| Owner | Paths |
|---|---|
| P04 | `apps/api/src/modules/public-account/claims/**` (incl. `new-profile-claims.service.ts`), `apps/api/test/public-account-claims.e2e-spec.ts` |
| P05 | `apps/api/src/modules/public-account/registrations/**`, `apps/api/test/public-account-registrations.e2e-spec.ts` |
| P06 | `apps/api/src/modules/online-registration-admin/claims/**`, `apps/api/src/modules/players/{players.service.ts,players.module.ts,player-creation.service.ts}`, `apps/api/test/{admin-player-claims,admin-new-profile-claims}.e2e-spec.ts` |
| P07 | `apps/api/src/modules/online-registration-admin/registrations/**`, `apps/api/src/modules/entries/{entries.service.ts,entry-creation.service.ts,entries.module.ts}`, `apps/api/test/{admin-registrations,admin-registrations-concurrency}.e2e-spec.ts` |
| P08 | `apps/api/src/modules/events/{event-dtos,event-write-data,event-view,event-registration-window,event-registration-window.test}.ts`, `apps/api/src/modules/events/events.service.ts` (2 call sites, net-zero), `apps/api/src/modules/public-events/public-event-detail.query.ts`, `apps/api/src/modules/players/{player-merge.service,player-merge-preview,player-merge-account-links}.ts`, `apps/api/test/{event-registration-window,player-merge-account-links}.e2e-spec.ts` |
| P09 | `apps/worker/src/public-mail/account-notice-{processor,templates}.ts` (+ tests), `apps/worker/src/public-mail-worker.ts` |
| P10 | `apps/client/src/lib/public-account/**` except `account-action-types.ts` (incl. `requestNewProfileAction` in `claim-actions.ts`), `apps/client/src/lib/public-auth/{public-auth-api,auth-action-runner,auth-actions}.ts`, `apps/client/src/proxy.ts`, `apps/client/tests/unit/{safe-next-path,account-error-copy,proxy-account-paths,account-actions-fields}.test.ts` |
| P11 | `apps/client/src/components/account/**` (incl. `new-profile-request-form.tsx`, `claim-list-item.tsx`, `new-profile-form-state.ts`), `apps/client/src/components/events/event-registration-cta.tsx` (+ css), `apps/client/src/components/auth/sign-in-form.tsx`, `apps/client/tests/unit/{account-status-tone,registration-form-state,new-profile-form-state,event-registration-cta-state}.test.ts` |
| P12 | `apps/admin/src/resources/player-claims/**` (incl. `new-profile-review-modal.tsx`, `new-profile-candidates.tsx`, `new-profile-form-values.ts`), `apps/admin/test/player-claim-labels.test.mjs`, `apps/admin/test/browser/player-claims.*` |
| P13 | `apps/admin/src/pages/event-hub/{online-registrations-tab,online-registration-table,online-registration-approve-modal,online-registration-labels,use-online-registrations}.ts(x)`, `apps/admin/src/pages/dashboard/online-requests-card.tsx`, `apps/admin/src/resources/events/{event-registration-window-field.tsx,event-form-values.ts,event-labels.ts}`, `apps/admin/test/{online-registration-labels,registration-window-values}.test.mjs`, `apps/admin/test/browser/online-registrations.*` |

## Wave 2
| Owner | Paths |
|---|---|
| P14 | `apps/api/test/{permission-coverage,public-auth-isolation,public-account-isolation,online-registration-cross-flow}.e2e-spec.ts`; late API fixes only when lead assigns |
| P15 | `apps/client/src/app/[locale]/{account/page.tsx,account/register/[eventSlug]/page.tsx,sign-in/page.tsx,events/[slug]/page.tsx}`, `apps/client/tests/e2e/{online-registration,accessibility}.spec.ts`, `apps/client/tests/e2e/support/online-registration-world.ts`, late copy fixes in `apps/client/src/i18n/{vi,en}.json` and P03's admin copy files |
| P16 | `docs/**` |

## Never touched by this plan
`apps/api/src/modules/auth/**`, `packages/db/prisma/schema/auth.prisma`, `apps/api/src/modules/public-auth/public-auth.controller.ts` (stays 9 routes), `packages/shared/src/permissions.ts`, `apps/api/src/modules/revalidation/cache-tags.ts`, `apps/api/src/modules/entries/entry-eligibility.service.ts`, `apps/client/src/components/layout/{site-header,registration-button}.tsx`, `apps/admin/src/pages/event-hub/entries-tab.tsx`, `apps/api/src/modules/sessions/**` (P08 imports `session-time.ts`), `apps/admin/src/pages/event-hub/{session-form-modal.tsx,schedule-types.ts}` and `apps/admin/src/pages/results/match-when-text.ts` (P13 imports/copies their pattern), `apps/api/src/modules/players/{admin-players.controller,player-dtos,player-views,player-birth}.ts` (P06 imports), `apps/worker/src/import/**`.

## Test matrix (owner phase → what proves it)
| Concern | Unit | API e2e (real DB/Redis) | Browser / journey |
|---|---|---|---|
| Schema CHECKs, partial uniques, user lock | — | P01 `account-link-constraints` | — |
| Contracts (zod: lookup, claim, new-profile birthDate, window wall clock, notes) | P02 shared tests | — | — |
| Lookup visibility, claim + new-profile create, caps, dedupe, no PII in audit | P02 `visitor-errors` | P04 | P15 |
| Registration submit/cancel incl. owned private player | — | P05 | P15 |
| Claim approve/reject/revoke; new-profile review, candidates, link, create-player (private Player, single create path) | — | P06 (2 specs) + `players.e2e` regression | P12 fixture, P15 smoke |
| Registration approval via add-entry path | — | P07 | P13 fixture, P15 |
| Window wall clock ⇄ UTC (event tz, tz change, same-day edit), merge links (NULL playerId ignored) | P08 `event-registration-window.test` | P08 (2 specs) | P13 fixture (`timezoneId`), P15 |
| Notice mails (both claim kinds, no DOB/name) | P09 | — | P15 Mailpit |
| Server actions, `next`, proxy | P10 | — | P15 |
| Client components (forms, status, CTA) | P11 | — | P15 + a11y |
| Admin helpers (labels, new-profile form values, window values under 2 `TZ`s) | P12, P13 | — | P12, P13 fixtures |
| Guard counts (9 / 8), isolation, cross-flow incl. newcomer + link ‖ merge | — | P14 | — |
