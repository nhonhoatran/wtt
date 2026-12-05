# Phase 38 (38a–38d): Team Privacy, Kind-Change Races, UMPIRE Scope, Accent-Insensitive Names

**Date**: 2026-12-05 11:30
**Severity**: High
**Component**: Match-day program phase 38: public team privacy and links (38a), kind-change locks and roster dialog (38b), UMPIRE pending scope and exports (38c), accent-insensitive team names and entries roster line (38d)
**Status**: Ongoing. Gate green on w8/p38-int; owner review before merge to main is pending

## What Happened

Phase 38 was split into four sub-phases (38a–38d) and run on `w8/p38-int`. 38a covered public team privacy, links, and the 422 copy. 38b added row locks for kind changes plus roster dialog UX. 38c scoped UMPIRE pending and added `exports.umpireColumn`. 38d added accent-insensitive team name matching and an entries roster line, with the feature switch defaulting off. The gate on `w8/p38-int` is green after one fix.

## The Brutal Truth

Three of the bugs were ours from the first draft, not from the spec. A tie-status filter could render "LIVE 0–0" on a match that had not started, and we only caught it while reading the SQL. The 38b ranking check ran outside the lock it was supposed to protect, which makes the lock decorative. The 38d regex had a typo (`/^d+$/` where `\d+` was intended), and nothing in the tests exercised it. The gate fix itself was a classic: batching the settings reads hid a mock. This is tedious, not hard, and it cost a full gate cycle.

## Technical Details

- 38a: Prisma 7.10 has no `relationJoins`. A nested relation filter on tie status runs as a separate statement, so the match row and the filter can disagree under load. Symptom: `LIVE 0–0`.
- 38a: the 422 own-copy change first overreached and returned `ENTRY_INELIGIBLE` for cases that were not ineligible. Narrowed to an explicit allowlist.
- 38b: kind-change path now takes `FOR UPDATE` on the team row and `FOR KEY SHARE` on dependents, and re-runs the checks inside the transaction. The ranking-list check was moved inside the lock.
- 38d: `/^d+$/` typo fixed. Duplicate setting reads in the entries path collapsed into one `settings.getMany`.
- Gate failure after that change: a spec mocked `settings.get` per key. With `getMany`, the page requested 2 settings in one call and the mock returned stale full pages. Symptom: spec red on the page-count assertion.
- Revalidation Playwright test: green in the gate. A negative control (worker pointed at the wrong client URL) also fails as intended, so the test really depends on worker-to-client revalidation. An earlier local red came from the local env chain, not the code.
- CI `client-e2e` cause: unconfirmed. No CI log access from this session.

## What We Tried

- Read the Prisma-generated SQL for the tie-status filter, then replaced the nested filter with an explicit query.
- Added the in-transaction re-check for kind changes and moved the ranking check under the lock.
- Rewrote the affected spec mock to match `getMany`, then reran the gate.
- Ran the revalidation negative control to confirm the test is not a false green.

## Root Cause Analysis

1. The tie-status bug came from assuming Prisma would emit a join. It does not on this version, so the filter ran in a separate statement.
2. The lock bug came from checking state before taking the lock instead of after.
3. The gate red came from a spec that encoded the call count of the old code, not the behaviour. Batching changed the call shape and the mock stayed on the old shape.

## Lessons Learned

- Read the generated SQL before trusting a relation filter on a Prisma upgrade.
- A row lock only protects a check that runs after the lock is acquired. Put the check inside the transaction.
- Batching a read changes the mock contract. Update the specs in the same commit, and prefer asserting on returned values over call counts.
- Negative controls are cheap. Use one for every browser test that claims to cover cross-service behaviour.

## Next Steps

- Owner: review 38a–38d on `w8/p38-int` before merge to main.
- Owner: check whether any `AppSetting` rows were left behind on the gate DB. This check has not been run.
- Owner: decide what to do with the login-limit row on the gate DB (carried over from V1).
- Owner: capture a log for the mobile full-flow admin-shim exit flake. It is still intermittent.
- Owner or CI maintainer: pull the CI `client-e2e` log to confirm its cause.

**Open questions**: Does the CI `client-e2e` failure share a cause with the local env-chain red? Who signs off the `ENTRY_INELIGIBLE` allowlist for 38a?
