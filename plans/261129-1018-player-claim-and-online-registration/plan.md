---
title: "Player claim + online tournament registration"
description: "Visitors claim Player profiles or request a new one (BTC-verified) and register online per sub-event; BTC approval creates Player/Entry through the existing create paths."
status: implemented
priority: P2
effort: 66.5h
branch: main
tags: [public-account, registration, entries, merge, worker, mail, admin, parallel]
created: 2026-11-29
---

# Player claim + online registration

Scope: claim (1 user → many players, 1 player → ≤1 user), self-declared new profile, per-event window, submit/cancel, BTC approve/reject (+mail), merge interplay. Out: payment, waitlist, partner consent, claim self-cancel. Inputs: [scout](../reports/scout-261129-1018-player-claim-and-registration.md) · [consent](../261127-debt-closure/btc-consent-decisions.md) · [ownership + test matrix](file-ownership-matrix.md).

## Data flow
- Visitor → Next server action → `/api/v1/public/account/*` (8 routes) → `PlayerClaim` (CLAIM_EXISTING | NEW_PROFILE, `playerId` NULL until a NEW_PROFILE is approved) / `Registration` (PENDING, flags = codes only).
- ADMIN → `/admin/player-claims/*` and `/admin/registrations/*`. NEW_PROFILE approve = link existing or `PlayerCreationService.createInTx` (private, noindex) + APPROVED link in one tx. Registration approve = `EntryCreationService.createInTx` in one tx. After commit: id-only job on `public-mail`; worker mails the decision and sets `notifiedAt`.
- Lock order: SubEvent → Player (share) → PlayerClaim/Registration row. Approval refuses non-DRAFT draws.

## Decisions (2026-11-29, user unless noted)
- Self-declared new profile: fullName, gender, full birthDate, club optional; ≤5 pending per user; proposed values visible to submitter + ADMIN only; gender/DOB erased at decision.
- Window entered/shown in `Event.timezone` (wall clock → UTC). Lookup: public names only, already-public players, no gender/birth year. Merge: claims re-pointed; only PENDING registrations re-pointed.

## Phases
| # | Phase | Wave | Status |
|---|---|---|---|
| 01 | [DB schema, migrations, audit actor](phase-01-db-schema-migrations-and-audit-actor.md) | 0 | completed |
| 02 | [Shared contracts + API contract infra](phase-02-shared-contracts-and-api-contract-infra.md) | 0 | completed |
| 03 | [Copy + wiring stubs](phase-03-copy-and-wiring-stubs.md) | 0 | completed |
| 04 | [API visitor claims + lookup](phase-04-api-visitor-claims-and-player-lookup.md) | 1 | completed |
| 05 | [API visitor registrations](phase-05-api-visitor-registrations.md) | 1 | completed |
| 06 | [API admin claims + new-profile](phase-06-api-admin-player-claims.md) | 1 | completed |
| 07 | [API admin registration approval](phase-07-api-admin-registration-approval.md) | 1 | completed |
| 08 | [API event window, payload, merge links](phase-08-api-event-window-merge-links-public-payload.md) | 1 | completed |
| 09 | [Worker notice mails](phase-09-worker-account-notice-mail.md) | 1 | completed |
| 10 | [Client server layer](phase-10-client-account-server-layer.md) | 1 | completed |
| 11 | [Client UI components](phase-11-client-account-ui-components.md) | 1 | completed (12 UI checklist items unticked) |
| 12 | [Admin UI claims](phase-12-admin-ui-player-claims.md) | 1 | completed (12 UI checklist items unticked) |
| 13 | [Admin UI registrations + window](phase-13-admin-ui-online-registrations-and-window.md) | 1 | completed (11 UI checklist items unticked) |
| 14 | [API integration specs](phase-14-api-integration-specs.md) | 2 | completed (API 902/902 re-run under NODE_ENV=test) |
| 15 | [Client pages, browser e2e, final gate](phase-15-client-pages-browser-e2e-final-gate.md) | 2 | completed (online-registration e2e 14/14 after pickPartner edit) |
| 16 | [Docs](phase-16-docs-update.md) | 2 | partial (changelog gate line + post-review sync open) |

## Evidence (final gate, 2026-11-29; [tester report](reports/tester-261129-final-gate.md))
- Green: typecheck 14/14, lint 9/9, root `pnpm test` (api 902/902 in 148 files, client 286, worker 93, shared 151, competition-engine 230, ranking-engine 36, ui-tokens 10, admin node 126, scripts 18 + 1 skip), client + admin builds, admin browser 47/47, Playwright `E2E_NEXT_MODE=start` 148 pass / 22 skip / 0 fail (online-registration 14/14, accessibility 8/8, public-account 10/10), protected auth diff empty.
- Re-run 2026-11-29 after pickPartner/partnerChosen keys, NODE_ENV=test: API 902/902, client 286, worker 93, admin browser 47/47, client build, Playwright online-registration 14/14.
- Env: admin browser ranking 8 failures = `NODE_ENV=production` artefact (deterministic when exported; [debugger report](reports/debugger-261129-admin-browser-suite.md) "transient" verdict superseded). Gate ran with NODE_ENV unset; lead reports `test.env` restored to `NODE_ENV=test` (not re-verified here).
- Not done: manual GUI smoke (no GUI session). Covered by Playwright journeys + admin fixtures only.

## Post-review fixes ([code review](reports/code-review-261129-claims-registrations-backend.md), "Fixes applied")
- I1 fixed: `Registration.entryId` non-unique (migration `20261129120000_registration_entry_non_unique`); re-register approve e2e added. I2 fixed: visitor `needsReview` ignores partner-only flags. I3 fixed: worker 15-min `account-notice-redrive`.
- M1 policy: second registrant's pending request stored as hidden `DUPLICATE_PENDING`; admin label added (debugger). M2, M3, M4, M5, N3 fixed.
- Accepted, document in P16: M6 (`LIKE` lookup; pg_trgm past ~50k players), N1 (proposed DOB in `player.create` audit), N2 (merge leaves decided registrations on source), N4 (admin routes skip UUID pipe).

## Next actions (owner: main agent; plan not closed until 1–3 done)
1. ~~Re-runs~~ done 2026-11-29 (see evidence).
2. ~~P16 docs sync~~ done (changelog gate line, three migrations, redrive, DUPLICATE_PENDING, non-unique entryId).
3. P11–P13 unticked UI checklist: tick with evidence or mark N/A with reason. DoD: no unexplained unticked items.
4. Manual GUI smoke of claim + register on dev server. DoD: checklist signed by user.

## Unresolved questions
1. Two unrelated newcomers cannot pair online (partner must be public or owned by the registrant). Accept as known limit?
2. Decided NEW_PROFILE rows keep `proposedFullName`/`proposedClub` indefinitely. Add purge (e.g. rejected > 180 days) to worker sweep?
3. Prod SMTP/SPF from previous plan still applies. Confirm before go-live.
4. Add CI job for client Playwright specs (none in CI yet)?
5. Partner squatting: mitigated by M1 policy, but an unclaimed player has no owner to cancel. Accept consent model ("anyone visible can be named; owner may cancel")?

Reports: [code review](reports/code-review-261129-claims-registrations-backend.md) · [debugger](reports/debugger-261129-admin-browser-suite.md) · [tester](reports/tester-261129-final-gate.md)
