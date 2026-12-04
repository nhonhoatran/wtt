# Review P37b: draw errors, lock order, withdrawal, placement timing

Commit `6102dc9` on `w8/p37b` (F:/wtt-wt/p37b). Review only.

Ran on `kamito_tt_w1p37b_test`: contention spec, filter, best-placed-fill and draw-format-rules tests 3 times in a row: 5 files, 50 tests, all passed each time (~31 s). Timing spec: 2/2 passed in 56 s. Engine `group-places-layout.test.ts` passed.

## Critical
None.

## Important

**I1. A second CANNOT_PLACE throw site lost its group name (regression).** `packages/competition-engine/src/group-to-knockout-placement.ts:93` throws `CANNOT_PLACE` "No free slot opposite the winner of group ${group}" with no `details`. The old regex `/group ([A-Z0-9, ]+)/` read "A" from this text, so the 422 said "(bảng A)". Now `placementFailureToHttp` gets `details.groups` undefined and drops both the name and the `groups` key. This path is fed by groups (`planOrRefuse` → `placementFailureToHttp`). Fix:
`throw new DrawParamsError('CANNOT_PLACE', \`No free slot opposite the winner of group ${group}\`, { groups: [group], advancePerGroup, bestPlacedCount });`
The other CANNOT_PLACE sites (`bye-allocation.ts:42`, `knockout-generator.ts:68`, `derive-matches.ts:123-132`) never named a group, so nothing is lost there. No other code needs details now.

**I2. The contention spec does not prove two of the report's claims.** I checked the claims against the code and they are true, but the spec does not demonstrate them:
- `draw-placement-reopen-contention.e2e-spec.ts:57` runs the NOWAIT probe before the waiter starts (`:61`). So `:102` ("reopen never got past the SubEvent lock") says nothing about the waiter. The probe also hits the GROUP `Draw` row, which placement never locks (it locks `Group` rows only), so it always succeeds.
- `:103` uses a no-op waiter, so "then succeeds once placement commits" is not tested there.
- `:111` and `:124` check that the run took ≥450 ms, which always holds because the holder sleeps 500 ms itself. `sleep(100)` at `:108` and `:121` does not guarantee which side locks first; if the holder is slow, the test silently runs the reverse direction. It still passes, so this is not flaky, but it proves less than claimed.

Fix, deterministic and without sleeps:
- Start the waiter.
- Poll `pg_stat_activity` until its backend shows `wait_event_type = 'Lock'` and the query contains `"SubEvent"`. This proves it is blocked at the first lock and holds nothing.
- Probe there if you still want a probe. Alternatively, assert that the 55P03 message or context names `SubEvent`. The 80-character slice at `:66` may cut this off.
- For the success after commit, reuse the `acquired`/`release` handshake. Record the holder's commit time and the waiter's lock-acquired time, and assert acquired ≥ commit.
- Delete `:103`.

The deadlock part is sound. A real cycle would make Postgres abort one transaction with 40P01, and `Promise.all` would reject.

**I3. Docs still list both items as open W8 limits.**
- `docs/draws-and-groups.md:400` (deadlock) and `:401` (`DrawParamsError` English only) are still under "Giới hạn đã biết". Replace them with the verified trace and the spec path. Also, `:400` says placement locks "nhánh bảng"; it locks only the `Group` rows.
- `docs/draws-and-groups.md:405`: the whitelist list lacks `slots`, `candidates`, `dirtySubEvents` and `preview`.
- `docs/development-roadmap.md:149-150` still lists both items as open W8 work.
- `docs/code-standards.md:499` should mention `details`.
- Main currently has uncommitted edits to the roadmap and changelog, so sync these when landing.

**I4. The timing spec runs in every CI job.** CI's `pnpm test` includes `test/**/*.e2e-spec.ts`. The spec costs about 56 s (144 group results posted over HTTP) to produce evidence only. Its `TIMING` lines did not appear in my default-reporter run, so CI would not even show the numbers.
- Make it opt-in, e.g. `describe.runIf(process.env.API_TIMING === '1')`.
- Put the command, and the reporter flag that shows console output, in the phase notes.

The thresholds (15 s / 5 s) are loose enough not to flake. The cost and the hidden output are the problems.

## Minor
- M1. `draw-placement-timing.e2e-spec.ts:68`: the regex `/^s*(BEGIN|COMMIT)/` should be `/^\s*(BEGIN|COMMIT)/`. It works today only because `s*` matches zero characters. The statement count also includes reads after commit (revalidation tag context); say so next to the "502 statements" figure.
- M2. `group-places-layout.test.ts`: the last assertion builds `named` from the details it is testing (circular). Also, the only failure reached has empty `groups`, so the engine path that fills named groups has no test. Once I1 is done, add an engine test for the `advancePerGroup === 2` path, or keep the API test with a constructed error as the only coverage and say so.
- M3. Contract sync: `ApiErrorBody` has no copy in shared, admin or client. Admin `apps/admin/src/api/http-client.ts:80,136` keeps only `fields`, `dependants`, `issues` and `preview`, so `groups`, `slots`, `candidates`, `pendingGroups` and `currentVersion` never reach admin code. This is consistent with "no consumer yet". If the UI should react to these keys, it needs an http-client change first. Earlier drift: `ApiErrorBody` lacks `dirtySubEvents`, which is in `DETAIL_KEYS`.
- M4. `docs/code-standards.md` (DETAIL_KEYS line) says "Lỗi 409 có thể kèm khóa chi tiết". `CANNOT_PLACE_GROUPS` is a 422 and now carries `groups`. Reword to "409/422".
- M5. `engineToHttp` (`draw-errors.ts:26`) drops `details` for every other code. This is fine while only CANNOT_PLACE carries details (YAGNI). Revisit when a second code gets them.

## Answers to the focus questions
1. **Error contract:** stable and backward compatible: the third argument defaults to `{}`, the localized sentence is unchanged, and `groups` is kept in full while the message names the first 4. `slots` and `candidates` are integers. No other API exception carries a `slots` or `candidates` key (grepped), so adding them to the whitelist leaks nothing. The one gap is I1.
2. **Lock order:** "SubEvent first on every path" holds for placement, refill and best-placed assign (all inside `GroupQualifierService.place`: `loadDrawLocked(MAIN)` → `lockSubEvent`, then `lockGroups`). It also holds for reopen (`loadMatchLockedAcrossDraws` → `loadDrawLocked` for each draw), MAIN withdraw (`draw-post-publish.service.ts:51`), group withdraw (caller `loadDrawLocked`, then `lockGroups`) and group result writes (`lockForWrite` → `loadDrawLocked`). The spec uses real transactions, a bounded `lock_timeout` and both directions, but has the proof gaps in I2.
3. **Timing:** deterministic enough not to flake. Make it opt-in anyway (I4).
4. **Refill after a reopen seats the next-ranked entry in place of the withdrawn winner.** This follows the documented rules literally:
   - `draws-and-groups.md:165`: a withdrawn entry gets `qualified = false` and its place passes to the next entry.
   - `:345`: reopening a group match removes all of that group's seats from MAIN.

   It conflicts with the intent of three other rules:
   - `:148` and `:451`: no lucky loser; the walkover stays in MAIN.
   - `:344`: a best-placed holder who withdrew from MAIN keeps the slot. This is also broken after a reopen: `best-placed-loader.ts:76` exempts a withdrawn entry only while it is seated, and the reopen has just cleared that seat.

   The opponent's automatic walkover is also reset without a block (`reopen-impact.ts:81` treats it as auto-completed). So a reopen in that group quietly acts as a replacement mechanism.

   This is not a 37b blocker: req 4 forbids a policy change. Add it to "Giới hạn đã biết", mark the assertion at `contention.e2e-spec.ts:181` as a record of current behaviour rather than a confirmed rule, and ask the product owner.

## Positive
- The error change is small and backward compatible. Its tests fail before the fix (the implementer confirmed this by stashing the filter change).
- The end-to-end `fillBestPlaced` → `toErrorBody` test covers the real path, `candidates: 0` included.
- The racing-endpoints test checks the consistency of the bracket, not just status codes.

## Unresolved questions
- Product decision on replacing a withdrawn winner after a reopen (point 4 above).
- Should the admin UI start reading `groups`, `slots` and `candidates`? This needs an http-client change (M3).

**Status:** DONE_WITH_CONCERNS
**Verdict:** land after fixes. I1 and I4 are small code changes; I2 tightens the spec; I3 updates docs. No change to product lock or placement code is needed.

## Lead follow-up (fix round)

Rebased w8/p37b onto main (no conflicts), then fixed on top.
- I1: `group-to-knockout-placement.ts` passes `{ groups: [group], advancePerGroup, bestPlacedCount }`. The throw is unreachable for valid shapes (probe: 2-26 groups, all best counts, 60 seeds), so no engine test can reach it; API test with a constructed error covers `groups`. M2: circular assertion replaced (groups empty, message names the best-placed slots).
- I2: new `test/support/lock-overlap.ts`; waiter seen blocked on a SubEvent lock statement via pg_stat_activity, 55P03 while holder holds, success only after release (acquired >= released); sleeps, NOWAIT probe and the 450 ms checks removed. Ran 3x: 4/4 each.
- I3/M4: docs updated (draws-and-groups limits and detail keys, roadmap, code-standards incl. 409/422 and `details`).
- I4/M1: timing spec behind `API_TIMING=1`, regex fixed (skipped by default).
- Known limit (refill after reopen seats next-ranked entry) labelled as current behaviour in the spec, docs and phase notes; admin http-client key drop noted.
- Checks: engine 35 files/367 tests; API tsc and eslint clean; draw/group/reopen/best-placed/filters specs 21 passed + 1 skipped (timing) = 129 tests passed, 2 skipped; invisible-char scan clean; touched files <200 lines.
