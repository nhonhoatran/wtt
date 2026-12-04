# W8 planner report — cleanup detailing (2026-12-03)

W8 has been split into ten executable phases (35a–40) after reviewing the W8 outline, Phase 07 committed-write inventory, backend/frontend audits, and the W7 code-review follow-ups 31a–34b. The documents are deliberately scoped to verifiable changes and record policy gates separately from ordinary cleanup.

| Phase | Group | Scope | Main dependency |
|---|---|---|---|
| 35a | AB | Admin match-day correctness and remaining targeted F14 mutation migration | W7 P33b landed for combined admin regression |
| 35b | AB | Admin list/status/error/audit/time helpers, F16–F19 | 35a establishes migration pattern |
| 36a | AC | Content and media committed-write tails | Phase 07 runner |
| 36b | AC | Entries, events, groups, draws, players, sub-events, venue tables | 36a runner conventions |
| 36c | AC | Ranking, schedule, session tails; P08 distinctions/query count | 36a/36b runner conventions |
| 37a | AD | Team scoring, zero denominators, reopen/tie lifecycle | W7 landed; domain fixtures |
| 37b | AD | Structured draw errors, withdrawals, lock-order evidence, placement scale | Existing W5 engine/API contracts |
| 38 | AE | Team and officials review follow-ups | W7 gate recorded; normalized-name migration conditional |
| 39 | AF | Receipt objects, private imports, retention, upload timeout | Rehearsal/runbook; retention decision required |
| 40 | AG | Runtime, client F20, release gates, CI guard, docs/perf hygiene | Behavior phases complete for full regression |

## Codebase recheck: avoid duplicate work

- `DB_BUSY_RETRY` and 57014 response mapping already exist (`apps/api/src/common/filters/db-error-map.ts`); current `http-exception.filter.ts` logs the timeout but does not yet report it through the throttled telemetry path. Plan only the missing throttled report.
- Server-side `TEAM_REGISTRATION_UNSUPPORTED` already exists in the team registration service and `packages/shared/src/team-contract.ts`; verify the public-client error-code union/copy before adding anything.
- Team entries already sort by raw name and public tie searches include team name; the accent-insensitive normalized-name follow-up remains separate.
- Receipt-retention processing exists; it is DB-driven and does not yet delete orphaned object prefixes.
- `compareRatio` currently treats `0/0` equal to `3/0`; `AWARD_REMAINING_TO_WINNER` is the seeded team policy. Do not change global comparator semantics until all consumers and both scoring modes are tested.
- Withdrawal-walkover totals and whether start/save-progress should refresh the global results strip remain a separate domain/cache decision; the existing W3/P09 report records the trade-off.
- Phase 07 inventory explicitly lists the remaining post-commit services. Standalone settings/revalidation controllers have no transaction and are not candidates for the runner by default.
- W7 optional items marked “only if asked” remain excluded.

## Sequencing and ownership

1. Complete 35a–35b and 36a–36c in phase-sized changes. Do not have concurrent implementers edit shared runner wiring or the same admin helpers.
2. Run 37a and 37b separately; scoring policy tests precede implementation, and lock-order changes need a deterministic two-transaction reproducer.
3. Run independent items in 38 only when policy is already recorded. Keep normalized-name migration, withdrawn-team page, and umpire suggestions explicitly gated if policy/schema remains unresolved.
4. Run 39's receipt-prefix cleanup and timeout independently; no private-bucket switch before a tested move/runbook and no personal-data purge before a retention duration/time origin is recorded.
5. Finish 40 and execute the complete release hygiene gates after dependent code lands.

## Explicit unresolved policy gates

- **Registration retention:** no default duration is chosen. Closing never-decided PENDING registrations and erasing NEW_PROFILE partner/claimant fields is destructive; record duration and time origin before coding or leave this sub-item deferred.
- **Private import bucket:** write and rehearse a pending-object drain/move runbook before changing storage routing.
- **0/0 ratio semantics:** validate by criterion and walkover policy before changing behavior; protect best-placed ranking.
- **Withdrawn team page and automatic umpire suggestions:** preserve current behavior until a product/policy contract is recorded.
- **W7 un-start/started-slot correction and re-confirm reason:** preserve v1 unless evidence and an explicit contract justify a behavior change.

## Validation approach

Every phase owns focused tests and package checks. API write migrations use confirmed `_test` databases only and inject post-commit failures. Privacy and data-retention tests assert unaffected neighboring rows/objects. Full typecheck, lint, build, unit, admin browser/full-flow, client production E2E, link/invisible-character checks, and available performance gates belong to phase 40; the phase report must list environment gaps instead of counting skipped gates as passed.
