---
title: "Match-day hardening and feature program"
description: "Harden match-day writes and score entry, add match-day visibility, registration payment, format extensions, umpires and team events from the 2026-11-30 audit."
status: in-progress
progress: "291/334 phase checkboxes closed across 75 files; CI 48498637257 on 6ec619ac passed 5/6 jobs, desktop admin-browser 428/429; focus candidate 8e9add55 has final review APPROVED 9.5/10, red 2/2 then focused green 4/4, admin lint/typecheck/build PASS; full browser and next release HEAD CI plus external gates pending"
priority: P1
effort: "W1-W2 ~20d (done); W3 ~15d (done); W4 ~17d (done); W5 ~15.5d agent work, ~9d critical path (done); W6 ~7.5d agent work, ~4.5d critical path; W7 ~14.5d agent work, ~8.5d critical path; full program ~80d (estimate)"
branch: main
tags: [refactor, bugfix, feature, backend, frontend, infra, parallel]
blockedBy: []
blocks: [261204-1108-vttf-boss-feedback-priorities]
created: 2026-11-30
---

# Match-day hardening and feature program

Inputs (approved by the user 2026-11-30, "chốt làm hết"): [backend audit](../reports/code-reviewer-261130-0924-backend-refactor-audit.md) (B-F1..F14) · [frontend audit](../reports/ux-audit-261130-0924-frontend-and-match-day-flows.md) (F01..F20) · gap table in [roadmap](../../docs/development-roadmap.md#hướng-mở-rộng-sau-phạm-vi-hiện-tại). Ownership: [matrix](file-ownership-matrix.md).
Related, not blocking: [platform](../261111-1512-kamito-table-tennis-tournament-platform/plan.md) (external gates), [redesign](../261125-0951-figma-ui-redesign-admin-client/plan.md) (C11 review), [debt closure](../261127-debt-closure/plan.md) (E/F gates).

## Approach
- Rolling waves. Phase files are detailed against the current code before each wave starts; W8 was detailed on 2026-12-03.
- Out of scope: multi-organizer platform, clubs and fund ledger, friendly matches, chat, multi-sport, Flutter app, bank webhook reconciliation. External gates (staging deploy, SMTP provider, organizer answers) stay with their owners.

## Execution rules
- Max 3 implementation agents at once (12 GB RAM, Windows). One owner per file per group; ask the lead before touching an unlisted file.
- Never edit shared env files (`.env`, `test-results/**/test.env`). Integration tests use a confirmed DB whose name ends in `_test` and an owned Redis prefix; print the target first.
- Each phase: tests that fail before and pass after, `lint` + `typecheck` for touched packages, then `tester` + `code-reviewer`. User-visible changes run ui-consistency (finding-patterns → implementing → verifying).
- Files stay under 200 lines, kebab-case; no mocks standing in for real integration paths.

## Phases (W1 hardening, W2 ops)
| # | Phase | Group | Status |
|---|---|---|---|
| 01 | [Split near-cap docs](phase-01-split-near-cap-docs.md) | A | completed (1f69de4) |
| 02 | [Lock match rules once a draw exists](phase-02-lock-match-rules-once-draw-exists.md) | A | completed (fce65bb) |
| 03 | [DB pool, timeouts and error mapping](phase-03-db-pool-timeouts-and-error-mapping.md) | A | completed (d53e579) |
| 04 | [Admin request and mutation foundation](phase-04-admin-request-and-mutation-foundation.md) | B | completed (f306186) |
| 05 | [Shared round-code labels](phase-05-shared-round-code-labels.md) | B | completed (47f8aa9) |
| 06 | [Queue producers and ranking dedupe](phase-06-queue-producers-and-ranking-dedupe.md) | B | completed (25aac7f) |
| 07 | [Committed write runner](phase-07-committed-write-runner.md) | C | completed (1c2ee2d) |
| 08 | [Batched auto-schedule apply](phase-08-batched-auto-schedule-apply.md) | C | completed (239bfa7) |
| 09 | [Live game totals on public pages](phase-09-live-game-totals-on-public-pages.md) | C | completed (1e49206) |
| 10 | [Results list refresh and server order](phase-10-results-list-refresh-and-server-order.md) | D | completed (7691364) |
| 11 | [Score drawer hardening](phase-11-score-drawer-hardening.md) | D | completed (1a538fb); 10/12 focus follow-up with P22: focused 4/4, full browser/candidate CI pending |
| 12 | [Observability and failed-job alerting](phase-12-observability-and-failed-job-alerting.md) | D | completed (405bb52) |
| 13 | [Backup and restore with local drill](phase-13-backup-and-restore-with-local-drill.md) | E | completed (6e8eb5c) |
| 14 | [Client Playwright job in CI](phase-14-client-playwright-job-in-ci.md) | E | completed (66bd539) |
| 15 | [W1-W2 regression gate](phase-15-w1-w2-regression-gate.md) | F | completed (1a538fb) |

Groups run in order A → F; phases inside a group run in parallel. P07 needs P03; P10/P11 need P04; P12 needs P03.

## W1–W2 result (gate on 1a538fb, 2026-11-30)
- GREEN, 0 failed, 0 flaky. Full report: [gate](reports/tester-261130-w1-w2-regression-gate.md). Groups: [A](reports/tester-261130-group-a-gate.md) · [B](reports/tester-261130-group-b-gate.md) (red, fixed 4d876a6) · [C](reports/tester-261130-group-c-gate.md)
- Lint/typecheck 18/18 · build 9/9 · unit 8 commands pass · API 1015/1015 · admin browser 111/111 · root `pnpm test` 13/13 · compose config rc 0 (syntax only)
- Client Playwright prod 154 pass / 22 skip / 0 fail · admin full-flow desktop + mobile pass · Lighthouse match 97/100/100, event 99/100/100
- Not run: GitHub CI, staging, base-checkout proof that new specs fail on 206ec6b, server-hook error-tracking test

## Phases (W3 match-day visibility, detailed 2026-12-01 on 9d8ed42; validated Session 2)
| # | Phase | Group | Status |
|---|---|---|---|
| 16 | [Cache tags, single-flight, k6 load test](phase-16-cache-tags-single-flight-and-k6-load-test.md) | G | completed (a9395a4) |
| 17 | [HQ table board, busy-player warning](phase-17-hq-table-board-and-busy-player-warning.md) | H | completed (2d93744) |
| 18 | [Public auto-refresh, venue board, rate limits](phase-18-public-auto-refresh-venue-board-and-rate-limits.md) | H | completed (c6ca751) |
| 19 | [Player next match and follow](phase-19-player-next-match-and-follow.md) | I | completed (946941a) |
| 20 | [Account my matches, schedule notices](phase-20-account-my-matches-and-schedule-notices.md) | J | completed (85012dc) |
| 21 | [Player-in-event console, QR check-in](phase-21-player-in-event-console-and-qr-check-in.md) (**migration**) | H | completed (4b062e5) |
| 22 | [Phone score entry, conflict panel](phase-22-phone-score-entry-and-conflict-panel.md) | I | completed (ac8c08c); 10/12 shared-grid focus follow-up: red 2/2 then focused green 4/4, full browser/candidate CI pending |

Groups G → H → I → J. G runs alone (quiet machine for k6). P18/P19/P20 each own the client dictionaries in their group, so they sit in separate groups. P19 needs P16 + P18; P20 needs P19; P22 needs P17. UI rules: [W3 checklist](ui-consistency-checklist-w3.md). Ownership: [matrix § W3](file-ownership-matrix.md#w3--match-day-visibility-groups-g--j). Planner notes: [report](reports/planner-261201-w3-detailing.md).

## W3 result (gate on 81f3a04 + test fixes 1bb37f4..370bd38, 2026-12-01)
- GREEN after test-only fixes. Full report: [gate](reports/tester-261201-w3-regression-gate.md).
- Checks: lint/typecheck 18/18 · build 9/9 · unit client 339, admin 195, worker 109, shared 173, competition 243, ranking 36, ui-tokens 10 · API 1064/1064 · admin browser 165/165 · client Playwright prod 181 pass / 27 declared skip / 0 fail · admin full-flow desktop + mobile pass · root `pnpm test` 13/13
- k6 (200 VUs): 0 5xx/429/DB_BUSY. Upstream calls per render 0.129 (W2 baseline 1.733).
- Lighthouse: match 95/100/100 · ONGOING event 99/100/100. Board and fixture player profiles are `noindex` by design, so they are excluded from the SEO threshold.
- First-run failures were test-side: `NODE_ENV=test` makes antd dialog ids collide; a P22 phone filter sheet the full-flow helper did not open; a draft-write race; the BullMQ completed-count race in the ranking seed.
- Gaps: k6 has no board/auto-refresh/profile traffic. The Lighthouse runner has no `/account` auth. Both moved to W8.

## Phases (W4 registration, detailed 2026-12-01 on 9fd09d4; validated Session 3)
| # | Phase | Group | Status |
|---|---|---|---|
| 23a | [Payment schema, contracts, VietQR](phase-23a-payment-schema-contracts-and-vietqr.md) (**migration**) | K | completed (f035df1) |
| 23b | [Visitor payment API, receipt upload](phase-23b-visitor-payment-api-and-receipt-upload.md) | L | completed (252953d) |
| 23c | [Organizer payment API, fee settings](phase-23c-organizer-payment-api-and-fee-settings.md) | L | completed (255acec) |
| 23d | [Expiry sweep, notices, receipt retention](phase-23d-payment-expiry-sweep-notices-and-receipt-retention.md) | L | completed (268cd8e) |
| 24a | [Account payment card, QR, receipt upload](phase-24a-account-payment-card-qr-and-receipt-upload.md) | M | completed (ba55221) |
| 24b | [Admin payment inbox, fee settings](phase-24b-admin-payment-inbox-and-fee-settings.md) | M | completed (f4f9b9e) |
| 25a | [Doubles partner without profile: API](phase-25a-proposed-doubles-partner-backend.md) (**migration**) | M | completed (ac05528) |
| 25b | [Doubles partner without profile: UI](phase-25b-proposed-doubles-partner-ui.md) | N | completed (ca0ab15) |
| 26a | [Registration questions: API, export](phase-26a-registration-questions-backend.md) (**migration**) | N | completed (61bae2c) |
| 26b | [Registration questions: UI](phase-26b-registration-questions-ui.md) | O | completed (6e328dc) |

Groups K → L → M → N → O, at most 3 at once (L, M). 23a runs alone: schema + shared contracts every later phase compiles against. The outline's 23–26 are split by owner (schema/contracts, visitor API, organizer API, worker; client vs admin; API then UI); numbering kept, W5 starts at 27. Client dictionaries: one owner per group (24a, 25b, 26b). All phases follow Validation Session 3. Three additive migrations deploy together, outside match hours. UI rules: [W4 checklist](ui-consistency-checklist-w4.md). Ownership: [matrix § W4](file-ownership-matrix.md#w4--registration-groups-k--o). Planner notes: [report](reports/planner-261201-w4-detailing.md).

## W4 result (gate on 2bcfaf0, code 6e328dc, 2026-12-02)
- **GREEN, no product bug.** Full report: [gate](reports/tester-261202-w4-regression-gate.md).
- **Checks:**
  - lint/typecheck 18/18 · build 9/9
  - unit: shared 271, competition 243, ranking 36, ui-tokens 10, worker 128, client 366, admin 213, root scripts 43
  - API 1181/1181 · admin browser 193/193
  - client Playwright prod 217 pass + 33 declared skip; the 6 receipt specs re-ran with local private storage, 26/26
  - admin full-flow desktop + mobile pass
- **Rollback rehearsal** of the 3 W4 migrations, using the SQL in `docs/registration-payments.md` on `kamito_tt_w1p26r_test`: the schema diff to pre-W4 came out empty, and a redeploy brought the DB back to head.
- **Fixes alongside the gate (test-side only):**
  - 90f657e: the partner-review spec waits for antd's loading icon to leave.
  - The full-flow artifact check compares paths case-insensitively on Windows, after the runner refused to start from a Git Bash `/f/wtt` path.
- **Known limit #13 (accepted in P25b):** a typed partner who later registers the same pair from their own account on a fee sub-event can pay twice; BTC refunds one.

## Phases (W5 formats, detailed 2026-12-02 on 6b95b4d; validated Session 4)
| # | Phase | Group | Status |
|---|---|---|---|
| 27a | [Knockout format schema, contracts](phase-27a-knockout-format-schema-and-contracts.md) (**migration**) | P | completed (6b141bf) |
| 27b | [Engine: placement of places 1–4, best slots](phase-27b-group-place-knockout-placement-engine.md) | Q | completed (1105e7d) |
| 28a | [Engine: best-placed ranking, slot assignment](phase-28a-best-placed-ranking-and-slot-assignment-engine.md) | Q | completed (655f7e8) |
| 29a | [Engine: 3P structure, reopen cascade, ranking stage](phase-29a-third-place-structure-reopen-cascade-and-ranking-engine.md) | Q | completed (9d4e612) |
| 27c | [API: format preview/generation, 3P switch](phase-27c-format-draw-generation-and-preview-api.md) | R | completed (64c106c) |
| 29c | [API: 3P in auto-schedule and public bracket](phase-29c-third-place-auto-schedule-and-public-bracket-api.md) | R | completed (d77c5ae) |
| 28b | [API: best-placed standings, placement, guards](phase-28b-best-placed-standings-placement-and-guards-api.md) | S | completed (c917632) |
| 29b | [API: 3P advance, walkovers, reopen](phase-29b-third-place-match-advance-walkover-and-reopen-api.md) | S | completed (e604a0f) |
| 27d | [Admin: format fields, 3P switch, best card](phase-27d-admin-format-settings-best-placed-card-and-third-place.md) | T | completed (6c76b62) |
| 27e | [Public: best-placed table, 3P in bracket](phase-27e-public-best-placed-table-and-third-place-bracket.md) | T | completed (0289ca3) |

Groups P → Q → R → S → T, at most 3 at once (Q). 27a runs alone (one additive migration + every shared type + compile-through). The outline's 27–29 are split by owner (engine, API generation, API runtime, admin, client); numbering kept, W6 starts at 30; the two UI phases carry all three features. Validation Session 4 chose every recommended option, so the phases' default branches stand. UI rules: [W5 checklist](ui-consistency-checklist-w5.md). Ownership: [matrix § W5](file-ownership-matrix.md#w5--formats-groups-p--t). Planner notes: [report](reports/planner-261202-w5-detailing.md).

## W5 result (gate on 566d769, code 6b141bf..0289ca3, 2026-12-02)
- **GREEN, no product bug.** Full report: [gate](reports/tester-261202-w5-regression-gate.md).
- **Checks:**
  - lint/typecheck 18/18 · build 9/9
  - unit: shared 271, competition 352, ranking 43, ui-tokens 10, worker 128, admin 225, client 371
  - API 1244/1244 · `test:print` 9/9 (broken since W3, fixed in P27e)
  - admin browser 202/202
  - client Playwright prod 225 pass / 0 fail / 33 declared skip (local private storage)
  - admin full-flow desktop + mobile pass
- **Rollback rehearsal** of the W5 migration on `kamito_tt_w1p27r_test`, using the SQL in `docs/architecture-data-and-media.md`: the diff to pre-W5 came out empty, and a redeploy brought the DB back to head.
- **Engine placement timing at size 128:** 26 groups × 3 + 25 best, median 81 ms, max 182 ms. The API round trip was not measured.
- **Fixes along the way:**
  - large knockouts (129+ entries) used to fail at generation (P27a);
  - the best-placed ranking now follows Q4 exactly, incl. games won per match (f87bb97);
  - an audit label for released schedule slots (7fb5a7c);
  - the full-flow cleanup seed compares drive-letter paths case-insensitively (test harness).
- **Known limits:**
  - M=1 shapes where a same-group first-round meeting is unavoidable get a FIRST_ROUND_REMATCH warning (shapes pinned in the engine test);
  - 2 groups × 3 places: both winners play round 1 (Q6);
  - withdrawn entries earn no ranking points (existing rule);
  - others in the W8 row.

## Phases (W6 officials, detailed 2026-12-02 on dc4ce15; validated Session 5)
| # | Phase | Group | Status |
|---|---|---|---|
| 30a | [Officials schema, roles, scope, contracts](phase-30a-officials-schema-roles-and-contracts.md) (**migration**) | U | completed (296828f) |
| 30b | [API: officials lookup, assignment, match views](phase-30b-officials-api-assignment-and-match-views.md) | V | completed (9e64590) |
| 30c | [API: umpire write scope, chief referee, amend tracking](phase-30c-umpire-write-scope-chief-referee-rights-and-amend-tracking.md) | V | completed (be52076) |
| 30d | [Admin: accounts, "Bàn" assignment, sheets](phase-30d-admin-officials-accounts-table-assignment-and-sheets.md) | W | completed (e96788c) |
| 30e | [Admin: umpire score entry, match umpire field](phase-30e-admin-umpire-score-entry-and-match-umpire-field.md) | W | completed (21814a5) |
| 30f | [Public: chief referee in event facts](phase-30f-public-chief-referee-in-event-facts.md) (Q5 A/C only) | W | completed (1fe17e9) |

Groups U → V → W, at most 3 at once (W). 30a runs alone: one additive migration (2 `UserRole` values, umpire on session tables and matches, `amendedAt/amendedById`, `Event.chiefRefereeName`) + shared roles/scope/contracts + compile-through. The outline's 30 is split by owner (schema, API read, API write, admin hub, admin results, client); W7 starts at 31. Defaults follow the planner's recommended answers (Q1–Q7); each phase lists what changes under the alternatives. Absorbs W8 items P22 M4/M10. UI rules: [W6 checklist](ui-consistency-checklist-w6.md). Ownership: [matrix § W6](file-ownership-matrix.md#w6--officials-groups-u--w). Planner notes: [report](reports/planner-261202-w6-detailing.md).

## W6 result (gate on a5866ca + test fixes 464cd60, 2026-12-03)
- **GREEN after test-side fixes; no product bug.**
- **Checks:**
  - lint/typecheck 18/18 · build 9/9
  - root turbo test 13/13 in parallel after the fixes (API 1287)
  - admin browser 238/238 · client Playwright prod 227 pass / 0 fail / 33 declared skip · `test:print` 9/9
  - admin full-flow desktop + mobile pass
- **Rollback rehearsal** of 20261203090000_add_match_officials on `kamito_tt_w1p30r_test`: PASS. The migration comment's step 0 is over-broad (it deletes the sessions of every inactive user); docs/architecture-data-and-media.md carries the scoped version (not rehearsed).
- **Test-side fixes (464cd60):**
  - the best-placed timing guard is now 1 s per assignment;
  - the chief-referee spec picks sibling feeders (MATCH_NOT_READY on 4 of 8 runs before);
  - full-flow step 8 computes the expected date at assertion time.
- **W8 follow-ups:**
  - dashboard pending-matches is not scoped for umpires;
  - no umpire column in exports;
  - no umpire suggestions;
  - full-flow still uses a stale `world.today` in later snapshots across midnight.

## Phases (W7 team events, detailed 2026-12-03 on 464cd60; validated Session 6)
| # | Phase | Group | Status |
|---|---|---|---|
| 31a | [Team schema, kinds, tie formats, contracts](phase-31a-team-schema-kinds-formats-and-contracts.md) (**migration**) | X | completed (dfc7aa1) |
| 31b | [API: team entries, roster, sub-event guards](phase-31b-team-entries-roster-and-sub-event-guards-api.md) | Y | completed (56a1c1e) |
| 32a | [Engine: team group standings](phase-32a-team-standings-engine.md) | Y | completed (54ba3d4) |
| 34a | [Public API: team sides, tie detail, team page](phase-34a-public-team-sides-tie-detail-and-team-page-api.md) | Y | completed (a26b465) |
| 32b | [API: line-ups, rubbers, tie decision, standings, sheets](phase-32b-tie-lineups-rubbers-and-decision-api.md) | Z | completed (de2fd32) |
| 33a | [Admin: kind, team format, team entries, roster](phase-33a-admin-team-kind-format-entries-and-roster.md) | Z | completed (e144604) |
| 34b | [Public: team names, tie page, team page](phase-34b-public-team-names-tie-page-and-team-page.md) | Z | completed (14ca4e9) |
| 33b | [Admin: tie drawer, rubbers, standings, sheets](phase-33b-admin-tie-drawer-rubbers-standings-and-sheets.md) | AA | completed (b99dd4b) |

Groups X → Y → Z → AA, at most 3 at once (Y, Z). 31a runs alone: one additive migration (TEAM enum values, `Team`/`TeamMember`/`TeamTieLineup`/`TeamRubber`, `Competitor.teamId`, `SubEvent.teamFormat`, standings rubbers) + presets, tie score, contracts, compile-through. A tie is an ordinary `Match` (rubbers won in `games1/games2`); rubbers are `TeamRubber` rows, so draws, schedule, umpires, reopen and brackets are reused. Outline 31–34 split by owner; numbering kept, W8 starts at 35. Defaults = the planner's recommended answers (Q1–Q8); each phase lists what changes under the alternatives. UI rules: [W7 checklist](ui-consistency-checklist-w7.md). Ownership: [matrix § W7](file-ownership-matrix.md#w7--team-events-groups-x--aa). Planner notes: [report](reports/planner-261203-w7-detailing.md).


## W7 result (gate on 4004e40 + gate commit 1fe8613, docs e603973, 2026-12-04)
- **GREEN; no product bug.** One spec bug fixed (wrong admin match-detail URL in the new tie-revalidation spec).
- **Checks:**
  - lint/typecheck 18/18 · build 9/9 (`--force`)
  - root turbo test: API 1361/1361 (one load flake, rerun green), shared 320, ranking 43, competition 366, client 380, worker 128, admin 243, ui-tokens 10; root scripts 43 + 1 declared skip
  - admin browser 271/271 · admin full-flow desktop + mobile pass
  - client Playwright prod 239 pass / 0 fail / 33 declared skip (8 mobile tests hit the login limiter's 429 on the first run; rerun 14/14)
  - new spec "a confirmed rubber revalidates the open tie and team pages" 14/14
- **Rollback rehearsal** of 20261203100000_add_team_events on `kamito_tt_w1p07r_test` (`scripts/rehearse-w7-rollback.mjs`, one transaction, rolled back): PASS; script, docs and migration comment carry the same 29 statements. Transaction-only: the preflight refuses TEAM rows, so the data path (step 0 over real TEAM rows) was covered by the 31a review, not by this gate.
- **Follow-ups (W8 phase 40):** the tie spec fast-forwards past the 30 s TTL, so it proves "fresh within one poll", not the revalidation path alone; test DBs need a higher `auth.login.ipMaxAttempts` (or paced sign-ins) for dense e2e runs; `best-placed-qualifiers` and `admin-registrations-concurrency` flake on the 5 s test timeout under load.
- Report: [tester-261204-w7-regression-gate](reports/tester-261204-w7-regression-gate.md).

## W8 phases (detailed 2026-12-03; execution started 2026-12-04)
| # | Phase | Group | Status |
|---|---|---|---|
| 35a | [Admin match-day correctness](phase-35a-admin-match-day-correctness.md) | AB | landed on main (c4c5106, c0801c8); W8 gate green (2646eaa) |
| 35b | [Admin shared helpers and list cleanup](phase-35b-admin-shared-helpers.md) | AB | landed on main (3ef3f2b); W8 gate green (2646eaa); API LIKE-escaping (req 5) not done |
| 36a | [Committed-write tails: content and media](phase-36a-committed-write-tails-content-and-media.md) | AC | landed on main (fe5b366, be693e8); W8 gate green (2646eaa) |
| 36b | [Committed-write tails: entries and competition](phase-36b-committed-write-tails-entries-and-competition.md) | AC | landed on main (38db6d6; test fix 362c9dd); W8 gate green (2646eaa) |
| 36c | [Committed-write tails: ranking and scheduling](phase-36c-committed-write-tails-ranking-scheduling.md) | AC | landed on main (16043b7, a2f1af8); W8 gate green (2646eaa) |
| 37a | [Team scoring and tie lifecycle](phase-37a-team-scoring-and-tie-lifecycle.md) | AD | landed on main (5098f1f, c5530ef); W8 gate green (2646eaa); 0/0 = 0 owner veto open |
| 37b | [Draw errors, withdrawals and placement](phase-37b-draw-errors-withdrawals-and-placement.md) | AD | landed on main (6a05cbb, d5613c9); W8 gate green (2646eaa) |
| 38 | [Team and officials follow-ups](phase-38-team-and-officials-follow-ups.md) | AE | split into 38a–38d; merged into main (ef9ff45, 2026-12-05) |
| 39 | [Storage privacy and data lifecycle](phase-39-storage-privacy-and-data-lifecycle.md) | AF | landed on main (58bdf67, bd44c61); W8 gate green (2646eaa); free-registration/NEW_PROFILE purge shipped OFF in VTTF phase 07; paid-pending policy remains open |
| 40 | [Runtime, client and release hygiene](phase-40-runtime-client-and-release-hygiene.md) | AG | split into 40a–40e; 40a, 40b, 40d merged into main (27edbef; gate on w8/p40-int 0e39f45, 2026-12-05); 40c merged into main (9be245e, 2026-12-06; [combined gate](../261204-1108-vttf-boss-feedback-priorities/reports/tester-261206-v2b-regression-gate.md)); 40e merged main `e7870f5` with V3/V4, gate GREEN; req 3, 13, 14 already resolved; main post-merge gate GREEN on 23d631c ([report](../261204-1108-vttf-boss-feedback-priorities/reports/tester-261206-main-postmerge-gate.md)) |

Groups AB (admin) and AC (post-commit tail migration) are independent. AD follows the relevant W5/W7 evidence; AE depends on recorded W7 results; AF has explicit storage and retention policy gates; AG closes the release checks after behavior changes. Phase 36 tails are partitioned by service family; share the runner conventions, but avoid concurrent edits to runner wiring. Read the [W8 detailing report](reports/planner-261203-w8-detailing.md) before starting.

## W8 result (gate on 2646eaa, picks af3e7ed..2646eaa, 2026-12-04)
- **GREEN on 2646eaa.** Picks: 14 own commits, `cherry-pick -x`, not pushed. Integration fix 362c9dd (timing spec on `CommittedWriteRunner` after p36b). Pre-existing CSP fix 2646eaa: `img-src` allows `blob:` (receipt downscale failed under `CSP_MODE=enforce`; W7 ran report-only).
- Full report: [gate](../261204-1108-vttf-boss-feedback-priorities/reports/tester-261204-w8-regression-gate.md).
- **Checks:**
  - lint/typecheck 18/18 · build 9/9 (run on 3ef3f2b; client-only diff after)
  - root turbo test 13/13 (3ef3f2b): API 1414 (2 declared skip, timing opt-in) · shared 337 · ranking 43 · competition 386 · client 383 (on 2646eaa) · worker 137 · admin 273 · ui-tokens 10 · `node --test scripts` 46 (1 declared skip)
  - admin browser 285/285 (2646eaa) · admin full-flow desktop + mobile pass
  - client Playwright prod, CSP enforce: 247 pass / 0 fail / 27 declared skip (2646eaa)
  - migrations 32, unchanged, no new migration folder
  - timing (opt-in): placement 483 ms median, assignBestPlaced 0.2 ms; no threshold
  - drift script exit 0, drift 0, but **0 groups checked**
- **Flakes:** admin browser red twice on 3ef3f2b (`ERR_NO_BUFFER_SPACE`, 5 s locator timeout), each green in isolation; full run green on 2646eaa.
- **Gaps:** drift check is vacuous on the gate DB; production drift dry run before deploy is an owner action; layers 1, 2, 5, 6, 7 not rerun on 2646eaa; API LIKE-escaping (35b req 5) not done.
- **Updated 2026-12-09:** 38 and all 40 lanes are now on main (38 `ef9ff45`, 40e `e7870f5`). Program remains in-progress for explicitly deferred follow-ups and staging/production acceptance; local tests do not close those gates.

## Later waves (outline, detailed before start)
| Wave | Phases |
|---|---|
| W3 match-day visibility | detailed above (phases 16–22) |
| W4 registration | detailed above (phases 23a–26b) |
| W5 formats | done (phases 27a–29c; result above) |
| W6 officials | done (result above) (phases 30a–30f) |
| W7 team events | detailed above (phases 31a–34b) |
| W8 cleanup | 35a–37b, 39 landed, gate green on 2646eaa (result above); 38 merged (ef9ff45); 40a, 40b, 40d merged (27edbef); 40c merged (9be245e); 40e merged main `e7870f5`, V3/V4 gate GREEN |

## Owner actions (the plan is not done until W3–W8 ship)
1. Main release `6ec619ac` includes the forecast/font follow-ups `6384f46a`/`a92000d9` and reviewed checksum false-positive fix. [CI 48498637257](https://github.com/nhonhoatran/wtt/actions/runs/48498637257) passed `build-test`, `client-e2e`, `secret-scan`, Docker and mobile full-flow. Desktop full-flow itself passed, but its admin browser step failed one operator-amend case (428/429). P11/P22's 80 ms opening focus race was reproduced on unchanged source at 390/1440 px; candidate `8e9add55` has new regression red 2/2 on baseline then original/new cases green 4/4, plus admin lint/typecheck/build exit 0. Final source review is approved 9.5/10 with no blocker; full admin browser validation is running and its receipt plus CI on the next release HEAD remain required. Historical forecast/font CI failures remain unchanged. [Current PM mapping](../261204-1108-vttf-boss-feedback-priorities/reports/pm-261210-ci-follow-up.md).
2. Full actionlint 1.7.7 with ShellCheck passed after workflow fixes (`abaec8ac`); fresh command/timestamp/exit retained in `test-results/priority-ci-desktop-261209/actionlint-final.log`. P14 actionlint item is closed; the historical skip-count acceptance remains explicit in its phase.
3. Choose the DSN provider (sentry.io or GlitchTip); re-verify P12 reviewer I1–I4 before setting it.
4. Backup: off-site copy, encryption, schedule and RPO (P13).
5. Production Postgres pooler, `max_connections`, replica count; size `API_DB_POOL_MAX` (P03).
6. Local test secrets printed in transcripts (localhost only): the test-DB password (W1-W2 and W3 gates) and the test env PUBLIC_ACCOUNT_INBOX_KEY (W4, a lead setup trace); rotate if desired.
7. Payments (W4), before the first paid event: scan a real VietQR with 3 bank apps (amount, content code), check the BIN list against the current SBV/NAPAS list, set a private `S3_INCOMING_BUCKET` in production (receipts are refused without it).
8. W4 deploy: apply the 3 W4 migrations together outside match hours (their CHECKs take a short ACCESS EXCLUSIVE lock); the rollback SQL in `docs/registration-payments.md` was rehearsed on a test DB (P26a → P25a → P23a). Front proxy body limit at least 1 MiB for receipt uploads. Optionally give the local test containers `restart: unless-stopped` (WSL idle shutdown took them down twice in W4).
9. W5 deploy: apply the one W5 migration outside match hours; code rollback is safe only before any sub-event uses a 3P match or best-placed slots (old code reads `3P` as a last round). Before deploying, run the pre-flight query `SELECT count(*) FROM "Draw" WHERE "advancePerGroup" NOT BETWEEN 1 AND 4` (must be 0), and set `lock_timeout` for the migration session. The rollback SQL is in `docs/architecture-data-and-media.md` "Migration W5" and was rehearsed on a test DB. Auto-schedule previews made before deploy get 409 `AUTO_SCHEDULE_STALE` once (fingerprint v3); BTC re-runs the preview.
10. W6 deploy: apply the one W6 migration outside match hours with `lock_timeout` (FKs + index on Match/EventSessionTable take short locks). Before any code rollback run step 0 of the rollback SQL in 30a (UMPIRE/CHIEF_REFEREE users → locked RESULTS_OPERATOR, sessions revoked): old code cannot read the new role values. Create umpire accounts within 24 h of handing out temp passwords (TTL).
11. W7 deploy: apply the one W7 migration outside match hours with `lock_timeout` (CHECK swap on Competitor scans it; new FKs on Match/Player). Code rollback is safe only before any "Đồng đội" discipline exists (old code cannot read TEAM); otherwise run step 0 of the rollback SQL in 31a first. Production has no MT/WT/XT disciplines (seed is dev-only): BTC creates them and a group rule "Đồng đội (ITTF)" in the admin.

## Validation Log

### Session 1 — 2026-11-30 (red team skipped at the user's request)
User answers (4 questions):
1. Execution: run groups continuously, stop only on a failure that cannot be fixed or a decision that needs the user (cook `--auto`).
2. Git: commit straight to `main`, one conventional commit per phase, no push. P14's CI job is proven by a local CI-equivalent run until the owner pushes.
3. UI: checklist packages (a) extractions + small exports, (b) round-label copy, (c) results-area token/alert/row-button proposals all approved — conditional steps in P02/P04/P05/P10/P11 are now required.
4. DB: production pooler/replicas unknown → safe env-tunable defaults (pool 10/process, connect wait 5 s, lock_timeout 10 s).

Confirmed defaults: rule lock without draw snapshot; "Bắt đầu" primary + first saved game auto-starts (confirm from SCHEDULED kept for walkover/paper); background refetches do not extend the admin idle session; error tracking off unless a DSN is set.

Lead decisions (technical, recorded in each phase marker): P08 fingerprint hashes plan-relevant fields only (score saves no longer make apply STALE); P07 may inject a failure into `MatchQueryService.detail` (DB/Redis stay real); P06 `skipIfClean` opt-in; P03 `statement_timeout` after the W3 k6 run; P05 parser in competition-engine; P12 internal uptime monitor; P13 7 local dumps, off-site/encryption as owner tasks. Left for W8: worker-side revalidate producers, withdrawal-walkover stored totals, remaining 60 s polls that keep sessions alive.

Open for later waves: W4 pay-then-approve vs approve-then-pay; W7 team match formats; production DSN provider; organizer answers on third-place match and team events.

### Session 2 — 2026-12-01 (W3, red team skipped)
User answers (7 questions, all recommended options): HQ board = hub tab "Bàn", opens by default while ONGOING (P17) · TV board public + cached, one grid, "Sau N trận" (P18) · rate limits: no code, match-day runbook raises `public.rateLimit.maxRequests` ~3000 (P18) · follow without login in localStorage, chips on `/players` + `/account` (P19) · schedule-change notice per-browser, no migration/email (P20) · check-in per event at the desk by name, sheet QR opens the match, no scanner (P21) · quick score mode on phones only (P22).
Lead decisions: W3 checklist extractions approved (200-line rule); refresh period = matchday TTL; empty "Trận kế tiếp" shown; no auto-refresh on `/account`; single-flight per process (replicas unknown); k6 200 VUs. Execution/git rules from Session 1 carry over.

### Session 3 — 2026-12-01 (W4, red team skipped)
User answers:
- Before detailing (4 questions): pay first, then approve, with a refund flag on reject · fee per sub-event (a pair pays once; 0 = free, today's flow) · unpaid auto-cancel after a per-event deadline (default 48 h) · manual "Đã nhận tiền", optional private receipt, no bank webhook.
- After detailing (7 questions, all recommended options):
  - a receipt sent before the deadline stops the auto-cancel (P23d);
  - no reopen after an auto-cancel (P23c);
  - a visitor may cancel after paying, refund derived (P23b);
  - doubles partner typed by the registrant with consent, BTC links or creates at approval (P25);
  - 5 question types, max 10, one set per event, answers to BTC + Excel + the registrant only (P26);
  - W4 UI extractions and checklist defaults accepted (Q1–Q3, P7 `<dl>`, P8).
Lead decisions:
- transfer code `KMT` + 6 unambiguous characters;
- confirm allowed while PENDING until the sweep runs;
- fee shown in the registration form only (not on public event pages);
- no mail on payment confirm;
- QR via `lean-qr` (fallback `qrcode-generator`), payload built in code;
- receipt hint copy for Q1 A in P24a;
- migrations deploy together after the W4 gate, outside match hours;
- from reviews: only `private/payment-receipts/` goes to the private bucket, imports unchanged (P23a I1); the expiry sweep stops once the event has ended, receipts keep the 30-day bound for every status, the expiry mail adds "Nếu bạn đã chuyển khoản, hãy liên hệ ban tổ chức." (P23d I1); payment filters AND with status and mirror the derived states, unconfirm also undoes a mistaken confirm on REFUND_NEEDED rows, a sub-event with paid registrations cannot be deleted, waivers = "Đã nhận tiền" (P23c review); on fee sub-events a PENDING row naming a player the caller owns blocks a second submit (a pair pays once), and receipts/transfer details stop at `paymentDueAt` (BTC confirm stays lenient until the sweep) (P23b review I1, M1).
Execution/git rules from Session 1 carry over.

### Session 4 — 2026-12-02 (W5, red team skipped)
User answers (8 questions, all recommended options; details in the [planner report](reports/planner-261202-w5-detailing.md)):
- Q1: a "Có trận tranh hạng Ba" switch in each sub-event, under "Có vòng loại", off by default; it can be changed until a main (knockout) draw exists.
- Q2: both semifinal losers keep SF ranking points; the 3P match only decides 3rd/4th on the bracket.
- Q3: best-placed = the next place after those who advance (best runners-up with 1 per group, thirds with 2, fourths with 3); BTC types the count, max groups − 1.
- Q4: groups of different sizes compare per match played: points per match, game ratio, point ratio, games won per match, then lots.
- Q5: a tie at the qualifying cut is broken by an automatic lot from the draw's stored seed, marked "bốc thăm".
- Q6: 1st and 4th of a group in one half, 2nd and 3rd in the other; different quarters when possible; never a first-match meeting within a group; one recorded swap if a best-placed entry would meet its own group first.
- Q7: new UI files allowed: admin best-placed card and shared standings columns; client best-placed table, shared row cells, separate CSS module for the 3P match.
- Q8: UI defaults accepted ("Tranh hạng Ba"; "Nhất đến hạng 3 (3)" / "Nhất đến hạng 4 (4)"; same "Đi tiếp" tag; best card under the group cards; 3P match under the final; no extra lines on SF cells, champion card or event overview; the drawer's "winner moves on" line only when the match feeds a later one).
Lead decisions:
- the planner's departures from the W5 checklist are accepted:
  - the API returns the 3P match as `section.thirdPlace`, out of the client's round list, so the champion and next-match logic stay as they are;
  - the best-placed count is capped at groups − 1;
  - the switch locks once a main draw exists;
  - best-placed is the generic next place.
- the technical defaults in the planner report are taken: the groups P–T; 3P numbered just before the final and scheduled before it; best-placed `qualified` stored with the group standings; every group of the draw frozen once a best-placed slot is seated; spare slots become BYE; nobody is 3rd when both semifinal losers withdrew; exports keep the raw code `3P`; no new settings.

### Session 5 — 2026-12-02 (W6, lead-chosen under the user's --auto instruction, red team skipped)
The user said "oke cook --auto hết không cần hỏi lại a" after W5. The lead took the recommended option of every planner question (details in [planner report](reports/planner-261202-w6-detailing.md)):
- Q1 A: two new account roles, UMPIRE ("Trọng tài") and CHIEF_REFEREE ("Tổng trọng tài"), plus the `officials` permission resource. This departs on purpose from the permissions.ts "no new roles" note, because the rights really differ.
- Q2 A: an umpire works only on matches assigned to them: start, undo a start, save games, confirm a normal result or a retirement. No walkover, disqualification, amend, reopen or check-in. Enforced by the API inside the locked write.
- Q3 A: a chief referee has operator rights, plus reopen without forcing, plus assigning umpires. ADMIN also assigns, and a forced reopen stays ADMIN-only (shared `canForceReopen`).
- Q4 A: umpires are assigned per table and session (on the session×table join). A per-match override is available in the drawer. The umpire is frozen on the match at confirm and locked afterwards. One umpire cannot be on two tables in the same session (refused).
- Q5 A: the public site shows only the chief referee, as a free-text event field in the event facts. Umpire names stay in the admin and on printed sheets.
- Q6 A: keep "Chốt … bởi X" and add "Sửa … bởi Y" from new `amendedAt`/`amendedById` columns. `officialById` stays untouched, because a null value marks a system walkover.
- Q7 A: the UI checklist W6 defaults and new files are accepted, with the planner's departures: the chief referee is a role plus a free-text event field (no account picker), the chief referee assigns, bulk assignment is stored per table and session, and a double booking is refused.
Lead decisions: groups U → V → W; each phase gets its own `_test` DB and Redis index; the W8 items P22 M4 and M10 are handled in W6.

### Session 6 — 2026-12-03 (W7, lead-chosen under the user's --auto instruction, red team skipped)
The lead took the recommended option A of every question in the [planner report](reports/planner-261203-w7-detailing.md):
- Q1 A: four presets per sub-event (5 singles A-X/B-Y/C-Z/A-Y/B-X; 4 singles + 1 doubles; Olympic doubles-first; singles–doubles–singles). Each rubber uses the sub-event's match format. The tie stops at a majority; the rest show "Không thi đấu".
- Q2 A: BTC adds teams and members from player profiles. Team size comes from the preset; gender/age rules apply per member, with an override reason. One team per player per sub-event; captain optional. A member who has played cannot be removed. No online registration or Excel import for team sub-events; the fee is per team.
- Q3 A: the desk or the tie's umpire enters each line-up in the drawer. A letter locks once its first rubber starts; the free doubles pair is named just before the doubles rubber.
- Q4 A: rubbers are confirmed in order. The tie becomes official by itself when decided and the winner advances. A whole-team walkover only before any rubber starts. Corrections go through reopen.
- Q5 A: ITTF standings order (tie points; among tied teams: points between them, rubbers, games, points). No qualifying and no best-placed in team events v1.
- Q6 A: no ranking points for team events.
- Q7 A: team names everywhere; tie page with rubbers and line-ups once started; team page; the entries tab lists teams; no rubber pages; profiles don't list team rubbers yet.
- Q8 A: the UI checklist's new files and copy are accepted, with the planner's departures (no rubber match number/page/drawer route; derived NOT_PLAYED; rosters in the tie detail; the drawer stays on the tie after a rubber confirm; teams/[teamSlug]; roster limits from the preset).
Lead decisions: the planner's technical defaults are taken; groups X → Y → Z → AA, each phase with its own `_test` DB and Redis index.

### Session 7 — 2026-12-04 (W8 execution, lead-chosen under the user's --auto instruction; owner to confirm)
Lead decisions taken while running W8 (all reversible before landing; nothing W8 is on main yet):
- P37a: a 0/0 ratio counts as 0 in the RUBBER/GAME/POINT tiebreaks and in best-placed, for individual and team events. It can change who qualifies in COUNT_PLAYED_ONLY groups with walkovers (proven on a 3-entry fixture). A read-only drift script (`scripts/check-group-standings-drift.mjs`) must run on real data before the W8 deploy.
- P39: the orphan-receipt sweep waits 7 days before deleting the folder of a registration that no longer exists, and deletes nothing in a run where more than 20 folders, or more than half, have no row. Private imports ship behind `S3_IMPORTS_PRIVATE` (off); the move has only been rehearsed on local storage.
- P36c: auto-schedule DB write conflicts now answer 409 CONCURRENT_UPDATE_RETRY (stale previews still AUTO_SCHEDULE_STALE); P35a keeps the preview on retry.
- P36a: new audit action `media.complete.revert`.
Open for the owner:
1. After a reopen, the best-placed refill seats the next-ranked entry in a withdrawn group winner's place (conflicts with "no lucky loser"); kept as is, documented as a known limit (P37b).
2. Retention duration and time origin for never-decided PENDING registrations and NEW_PROFILE partner/claimant data (P39 purge deferred until chosen).
3. Confirm or veto 0/0 = 0 (above).
4. Are the production/staging buckets versioned, and fronted by a CDN or custom domain (P39 runbook)?
5. Should a team group sub-event pick the "Đồng đội (ITTF)" rule automatically? Today it falls back to the individual default (no rubber ratio) unless BTC chooses it (P37a).
