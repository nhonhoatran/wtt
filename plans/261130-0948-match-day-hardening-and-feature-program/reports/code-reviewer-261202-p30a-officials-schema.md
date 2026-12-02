# P30a code review: officials schema, roles, contracts

Saved by the lead from the reviewer's hand-back. Worktree F:\wtt-wt\p30a, base 67dd56e.

**Verdict: approve with fixes.** No Critical findings.
- **No privilege escalation:** only ADMIN has `users.*`; the role DTO is `z.enum`; self role change is refused; the last-admin check is intact; roles are read from the DB on every request.
- **Matrix:** matches Session 5.
- **Migration and rollback:** both verified, the rollback inside a sentinel transaction.

## Important
**I1: until 30c, an UMPIRE can write to any match.**
- Probe: start, un-start and check-in pass the guard; confirm reaches the service.
- Lead decision (fail-safe): 30a removes `matches.update`/`matches.confirm` from UMPIRE, and 30c adds them back together with the per-match scope and the check-in refusal.

## Minor
1. **`chiefRefereeName` is not safe text:** NUL gives a 500 and U+202E is accepted. Fix in 30a: NFC, trim, max length, `isSafeText`. (`presentedBy` → W8.)
2. **Request-context role untested** until 30b's `canEnter` F test. → 30b.
3. **`umpireMatchWhere` returns a top-level OR.** Add a doc comment: combine with AND.
4. **Duplicate OR branches** in `effectiveUmpires`: dedupe.
5. **A frozen umpire after reopen** reports as a per-match choice. → 30c decides.
6. **e2e reset only at the end of each test:** move it to `afterEach`.
7. **`bracket-print.test.ts` is exactly 200 lines.**
8. **No unit test for `homeKind`** with the new roles.
9. **Cached pages may lack `chiefRefereeName`:** render it with a truthiness check. → 30f.

## Verified (probes)
- **UMPIRE reads:** events, imports, entry export, dashboard and event player search (same player data as RESULTS_OPERATOR).
- **UMPIRE is refused (403):** players, audit, settings, users, rankings, registrations export, reopen.
- **Hard-coded role checks:** all intended.
- **Effective umpire:** official → match column; otherwise the override, then the current session's table; moved matches follow; at most 2 queries.
- **Unique index:** NULLs are distinct.
- **Foreign keys:** SET NULL.
- **Checks:**
  - shared 280;
  - API typecheck and lint;
  - e2e 70/70 on `kamito_tt_w1p30a_test`;
  - admin 225;
  - client 371 and print 9;
  - worker typecheck.
