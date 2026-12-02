# P30b code review: officials lookup, umpire assignment, match views

Saved by the lead from the reviewer's hand-back. Worktree F:\wtt-wt\p30b.

**Verdict: APPROVE.** No Critical or Important findings.

## Verified (e2e and probes)
- **Access:**
  - ADMIN and CHIEF_REFEREE update assignments.
  - RESULTS_OPERATOR has list/read only and gets 403 on both PUTs.
  - UMPIRE gets 403 on the lookup and on both PUTs.
- **Path parameters:** a wrong event, session or table gives 404, via the composite key check.
- **Umpire scope:** ANDed on both list paths (paged and session grid), and on `filter[tableId]` (`nextOnTable`). An umpire cannot widen it with `filter[umpireId]`. Detail of a foreign match is readable with `canEnter=false`.
- **Races with 30c:** an override racing a confirm gets 409 and the frozen umpire is kept; a concurrent double booking gets 200 and 409.
- **Other:**
  - audit rows carry ids only;
  - cache tags `none`;
  - M10 is fixed (`officialBy`/`amendedBy` on the schedule response).
- **Checks:** API typecheck and lint clean; e2e 8 files / 46 tests and 4 files / 38 tests; scan clean.

## Minor (all applied in the fix round)
- **M1:** a NUL in `userId` gives a 500. Return 422 when the value is not a UUID.
- **M2:** `canEnter` should also require `matches.update`.
- **M3:** apply the lookup cap after the role order.
- **M4:** `umpireMatchWhere` is not filtered by event. Add an optional `eventId` (approved edit of a 30a file).
- **M5:** the list spec maps `umpireId` to a column that does not exist. Validate it outside the spec.
- **M6:** `setMatchUmpire` reads its audit "before" value without a lock, and accepts voided and BYE matches. Use `FOR UPDATE` and refuse those matches.
- **M7:** detail makes two user lookups. Merge them into one.

## Notes for 30d / 30e
- The table route can also return 409 `CONCURRENT_UPDATE_RETRY`.
- A locked user can still be assigned, so the Select needs a fallback label for that value.
