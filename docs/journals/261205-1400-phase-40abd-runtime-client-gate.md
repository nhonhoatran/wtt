# Phase 40a, 40b, 40d: Dashboard Readiness, Snapshot Lists, Client Loaders Gate

**Date**: 2026-12-05 14:00
**Severity**: High
**Component**: Match-day program phase 40a (queue dashboard readiness, error-report throttle), 40b (content and audit list query services), 40d (client now-and-next loader, boundary copy, sitemap cache)
**Status**: Ongoing. Gated green on w8/p40-int at 0e39f45; owner review before merge to main is pending

## What Happened

Phase 40 was split into 40a–40e. This entry covers 40a, 40b and 40d, integrated on `w8/p40-int`. The gate passed on 0e39f45. Two docs-only commits (7b79442, 52cca4f) sit after it. 40e is not started and inherits the leftovers below.

## The Brutal Truth

40b shipped a false claim. The commit said "same-snapshot count", but Prisma's array `$transaction` runs at READ COMMITTED, so the page and the total can disagree. Review found it with a probe, not our tests. Our tie-order e2e also passed on main, so it proved nothing about the `id` tiebreak. 40a had the same shape: readiness reported "ready" forever once Redis had connected once. Review caught both. We should have caught them before writing "done".

## Technical Details

- 40a H1: after a Redis drop following boot, `queue.waitUntilReady()` resolved in 0 ms because BullMQ latches the `initializing` promise. The dashboard answered 500 `INTERNAL_ERROR` plus an unthrottled `error` log on every poll. Fixed by checking the live client (`queue.getBackend().client.status === 'ready'`). Now 503 `QUEUES_UNAVAILABLE` in under 3 s (`bull-board-redis-dropped` e2e).
- 40a: error-report throttle, once per minute per key, with a `suppressed` count.
- 40b: all 8 list transactions pass `isolationLevel: RepeatableRead`. The snapshot e2e inserts `pg_sleep(1)` between page and count; without the option it fails with `expected 5 to be 4`.
- 40d: the bundle total dropped 103 KB, but that is a sum over chunks. The gate measured −8.6% against a non-clean baseline, so the per-page dictionary saving is unverified.
- 40d sitemap: up to 30 s lag under the match-day TTL, accepted by the owner. Official match confirm/amend/reopen does not hit a listed tag.
- Gate: lint, typecheck and build 9/9. API 1521 pass, 2 fail: the login-limit pair, caused by `auth.login.ipMaxAttempts=500` on the gate DB. Both pass on a clean DB, 14/14. Full-flow desktop and mobile green, step 8 dates correct.

## What We Tried

- Latched promise replaced by the live client status. The fallback (client missing → first-connection readiness) fails open by design.
- RepeatableRead passed per call. `prismaListQuery` has the same gap and was left for 40e to keep scope.
- Reversed tie-fixture insert order, so the e2e fails on main.

## Root Cause Analysis

1. We treated a library promise as a live health signal.
2. We wrote "same snapshot" without checking the isolation level.
3. Fixtures were inserted in id order, so heap order matched the expected order by accident.

## Lessons Learned

- A readiness check that resolves once is not a health check.
- Read the isolation level before claiming snapshot consistency.
- A test that passes on main is not a regression test. Run new specs against main once.
- Fixed-port e2e specs collide under parallel workers. The server-hook test now skips on mobile.

## Next Steps

- Owner: review 40a, 40b and 40d on `w8/p40-int` before merge to main.
- Owner: run the read-only AppSetting leftover check on the gate DB. Not done; no `psql` on this host.
- 40e: move `prismaListQuery` to RepeatableRead. Decide on the 5 s batch timeout, since slow lists now return P2028 "DB busy". Document that `suppressed` counts can carry over from an earlier outage. Investigate the `Stream isn't writeable` teardown log.
- Gap: the browser-DSN error-tracking path was not exercised on the gate.

**Open question**: should the sitemap accept the 30 s lag for official results, or should `events` join `matchResultTags`? Owner decision. Review recommends keeping the TTL.

**Status:** Gated. Awaiting owner review before merge to main.
**Summary:** 40a, 40b and 40d pass the gate on 0e39f45 after review fixes. Two review findings were real bugs (dashboard readiness after boot, snapshot isolation), now fixed and tested. The only red is the known login-limit gate-DB row. Merge waits on owner review.
