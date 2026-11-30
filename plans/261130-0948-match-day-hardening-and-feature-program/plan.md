---
title: "Match-day hardening and feature program"
description: "Harden match-day writes and score entry, add match-day visibility, registration payment, format extensions, umpires and team events from the 2026-11-30 audit."
status: in-progress
priority: P1
effort: "W1-W2 ~20d; full program ~80d (estimate)"
branch: main
tags: [refactor, bugfix, feature, backend, frontend, infra, parallel]
blockedBy: []
blocks: []
created: 2026-11-30
---

# Match-day hardening and feature program

Inputs (approved by the user 2026-11-30, "chốt làm hết"): [backend audit](../reports/code-reviewer-261130-0924-backend-refactor-audit.md) (B-F1..F14) · [frontend audit](../reports/ux-audit-261130-0924-frontend-and-match-day-flows.md) (F01..F20) · gap table in [roadmap](../../docs/development-roadmap.md#hướng-mở-rộng-sau-phạm-vi-hiện-tại). Ownership: [matrix](file-ownership-matrix.md).
Related, not blocking: [platform](../261111-1512-kamito-table-tennis-tournament-platform/plan.md) (external gates), [redesign](../261125-0951-figma-ui-redesign-admin-client/plan.md) (C11 review), [debt closure](../261127-debt-closure/plan.md) (E/F gates).

## Approach
- Rolling waves. W1-W2 phases are detailed now. W3-W8 phases are outlines; a `planner` details each wave against the code as it stands before the wave starts, with its own short validation.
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
| 10 | [Results list refresh and server order](phase-10-results-list-refresh-and-server-order.md) | D | pending |
| 11 | [Score drawer hardening](phase-11-score-drawer-hardening.md) | D | pending |
| 12 | [Observability and failed-job alerting](phase-12-observability-and-failed-job-alerting.md) | D | pending |
| 13 | [Backup and restore with local drill](phase-13-backup-and-restore-with-local-drill.md) | E | pending |
| 14 | [Client Playwright job in CI](phase-14-client-playwright-job-in-ci.md) | E | pending |
| 15 | [W1-W2 regression gate](phase-15-w1-w2-regression-gate.md) | F | pending |

Groups run in order A → F; phases inside a group run in parallel. P07 needs P03; P10/P11 need P04; P12 needs P03.

## Later waves (outline, detailed before start)
| Wave | Phases |
|---|---|
| W3 match-day visibility | 16 cache tags + single-flight + k6 (B-F3, F20 tags; add `resultsStrip` to match.start/unStart/saveProgress tags — P09 review M1; measure P09's +3 format lookups per card query) · 17 HQ table board + busy-player warning (F04) · 18 public auto-refresh + venue TV board + match-day rate limits (F05) · 19 player next match + follow (F07) · 20 account my-matches + schedule notices (F08) · 21 player-in-event console + QR check-in (F12) · 22 phone score entry + conflict panel (F02, F11) |
| W4 registration | 23 payment backend (fees, VietQR, private receipts, confirm, expiry sweep, refund flag) · 24 payment UI (account + admin inbox) · 25 doubles pairing for new players · 26 dynamic registration form |
| W5 formats | 27 advance 3-4 per group · 28 best-placed thirds · 29 optional third-place match |
| W6 officials | 30 umpire + chief-referee roles with match assignment |
| W7 team events | 31 domain + schema · 32 ties engine + API · 33 admin UI · 34 public pages |
| W8 cleanup | 35 admin F14 rest, F16-F19; auto-schedule modal treats CONCURRENT_UPDATE_RETRY as a generic 409 (P08 re-review); snapshot loader statement count (P08); pg<9 pin (P07 M7); bull-board wait when Redis down at boot (P06); client ranking-stage qualifying numbering (P05 m2); withdrawal-walkover stored totals (P09); backend B-F7, B-F10..F13, remaining post-commit tails; client F20 |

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
