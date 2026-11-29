# Phase 16 — Docs update (Vietnamese) (Wave 2)

Cook: `/ck:cook plans/261129-1018-player-claim-and-online-registration/phase-16-docs-update.md`
Blocked by: P04–P13 merged. Parallel with P14, P15 (docs only). Changelog "Kiểm chứng" filled after the final gate.

## File ownership (this phase only)
`docs/{auth-and-rbac,public-site,draws-and-groups,system-architecture,deployment-guide,code-standards,project-changelog,development-roadmap,cache-revalidation}.md`. Optional new `docs/online-registration.md` (detail home, keeps `system-architecture.md` ≤ 800 lines).

## Context Links
- All phase files of this plan (source of truth for behaviour), `docs/auth-and-rbac.md:322-450` (public account section, :443 "no player link/registration in MVP" → replace), `docs/draws-and-groups.md:171-186` (lock order), `docs/development-roadmap.md:136-144`, `docs/cache-revalidation.md` (route coverage), `docs/code-standards.md:213-232` (partial unique index note)
- Consent: `plans/261127-debt-closure/btc-consent-decisions.md`

## Overview
Priority P2. Status: partial (docs written 2026-11-29; open: changelog "Kiểm chứng" gate line now that P15 is done; sync post-review changes: three migrations incl. 20261129120000, non-unique Registration.entryId, account-notice-redrive job, DUPLICATE_PENDING flag). Document the feature in Vietnamese, follow each doc's existing structure, cite source paths, mark what is verified vs not deployed.

## Requirements
- `system-architecture.md` is ~796 lines: add **at most 4 lines** (one bullet in "Tài khoản người xem" pointing to `online-registration.md`); trim elsewhere if needed. Never exceed 800.
- `online-registration.md` (new, <300 lines): data model (PlayerClaim incl. `kind` CLAIM_EXISTING|NEW_PROFILE, nullable `playerId`, `proposed*` + the two CHECKs, Registration, Event window), flows (claim → BTC verify outside app → approve; self-declared new profile → BTC review with duplicate candidates → link existing **or** create private Player via the players create path (`player.create` audit/tags) → approved link, reject keeps no Player; register → flags → approve via the add-entry path), new-profile data rules (full birth date required and why; proposed values visible only to the submitter and ADMIN; gender/DOB erased at decision; never in lookup/Redis/mail/logs), window entry in event timezone (wall clock → UTC via `zonedTimeToInstant`, wall clock kept on timezone change, same as sessions), visitor/admin route tables, error codes, notice mails (id-only job, BTC note escaping), merge rules, limits, privacy rules (lookup visibility, public-name-only search, no eligibility messages to visitors), known limits.
- `auth-and-rbac.md`: visitor routes under `/api/v1/public/account` (8, incl. `POST claims/new-profile`), `PUBLIC_USER` audit actor, new settings `publicAccount.lookup.userMaxRequests`, `publicAccount.write.userMaxRequests`, permissions reused (`players.update`; `players.create` for `create-player`; `tournaments.update`); replace the MVP "no player link" limit.
- `draws-and-groups.md`: lock table gets row "PlayerClaim / Registration (`lockPlayerClaimForUpdate`, `lockRegistrationForUpdate`) after Player" + note "`lockPublicUserForUpdate` only as first lock of visitor claim-create txs"; approval refuses non-DRAFT draws (`SUB_EVENT_DRAW_LOCKED`).
- `public-site.md`: account sections (incl. new-profile request form + own submitted values), register page, CTA rule, `next` whitelist, proxy coverage, header `registrationUrl` kept; lookup still shows only publicly-appearing players.
- `cache-revalidation.md`: new `ROUTE_TAG_RULES` rows (registration approve → `entry.create`; claim `create-player` → `player.create`; others `none` with reasons).
- `code-standards.md`: partial unique index names `PlayerClaim_*` + CHECKs `PlayerClaim_kind_shape_check`, `PlayerClaim_new_profile_state_check`, `Event_registration_window_check` (do not let `migrate dev` drop them); API Player inserts go through `PlayerCreationService.createInTx` (worker import `commit-entry-write.ts` remains separate); admin datetime inputs tied to an event use event-timezone wall clock + server conversion (sessions, registration window); visitor responses never carry eligibility messages.
- `deployment-guide.md`: two migrations (order), no new env, settings defaults, worker must run for notice mails.
- `project-changelog.md`: entry with scope, migrations, tests; "Kiểm chứng" from plan.md test evidence.
- `development-roadmap.md`: rows :142-144 status; payment still later.

## Implementation Steps
1. Read each target doc's current section; edit in place (no "enhanced" copies).
2. Write `online-registration.md`; add pointers.
3. `wc -l docs/system-architecture.md` ≤ 800; check relative links resolve (`grep -o '](\./[^)]*' ...`).

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
wc -l docs/system-architecture.md && pnpm lint
```

## Todo List
- [x] online-registration.md
- [x] 9 docs updated (plus project-changelog, online-registration)
- [x] system-architecture ≤ 800 lines (799); links valid (remaining broken link to plans/261125-0951 reports is pre-existing)

## Success Criteria
Every route, code, setting, migration and lock rule introduced by this plan is findable in docs; no doc claims deployment.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Docs drift from code | M×M | Cite file paths; written after W1 merged |

## Security Considerations
Do not paste secrets or real emails; examples use `test.kamito.local`.

## Next Steps
Done after changelog "Kiểm chứng" filled. Rollback: revert docs commit.
