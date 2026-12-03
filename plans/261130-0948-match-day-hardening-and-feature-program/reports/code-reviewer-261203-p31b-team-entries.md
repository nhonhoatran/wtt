# Code review: P31b team entries, roster and sub-event guards (worktree F:/wtt-wt/p31b, branch w7/p31b, uncommitted, rebased on 830bb17)

## Verdict
Approve after fixes. Nothing is critical. Fix I1–I4 before the merge. I5 and I6 are hand-offs to 32b plus a small guard in 31b. I7 is a one-line switch to `team.update`.
- Checks: api typecheck and lint are clean, worker typecheck is clean, worker tests pass (128/128 with the phase env).
- The 18 e2e specs pass on `kamito_tt_w1p31b_test`, Redis 12 (179/179). They cover the 3 phase specs, the 11 regression specs, and the 34a specs public-team-events, public-team-tie-guards, cache-tags-coverage and team-schema.

## Critical
None.

## Important

**I1: A withdrawn team can never be re-confirmed.**
- Where: `entries.service.ts:74-77`. `PATCH /admin/entries/:id {status:'CONFIRMED'}` calls `loadPlayers(competitorPlayerIds(...))`, which gives `[]` for a team, and then `assess()`.
- `assess` calls `checkEntryEligibility`. For TEAM it returns a non-overridable `PLAYER_COUNT` ("Nội dung đồng đội đăng ký theo đội"), so the request always gets 422 `ENTRY_INELIGIBLE`, even with an ADMIN override.
- Repro: create a team entry, PATCH `{status:'WITHDRAWN'}`, then PATCH `{status:'CONFIRMED'}` → 422.
- Fix: in `update`, branch on `subEvent.discipline.competitorKind === 'TEAM'` and skip `assess`. Check capacity only (see I2) and re-check `TEAM_MEMBER_TAKEN` for each current member against the other teams of the sub-event. Add the case to `team-entries.e2e-spec.ts`.

**I2: `maxEntries` is ignored for team entries (implementer Q4).**
- Where: `team-entry.service.ts:53-68`. Singles and doubles get an overridable `CAPACITY` issue from `assess`. Teams skip it, so the cap that BTC types on the sub-event form has no effect.
- Fix: after `lockSubEvent`, if `subEvent.maxEntries !== null && confirmedEntryCount(tx, subEventId) >= maxEntries`, refuse with the same code and copy as entries (`ENTRY_INELIGIBLE` with a `CAPACITY` issue). Optionally accept an ADMIN `overrideReason` in `createTeamEntryBody` later. The sub-event lock already serialises this check.

**I3: Merging two members of the same team who are both in one tie's line-up puts one player in two slots.**
- Where: `player-merge-preview.ts` (`sameTeam` lets the merge through) and `player-merge.service.ts` `moveTeamRows` (`teamTieLineup.updateMany` → target).
- The line-up PK is `(matchId, side, slot)`, so nothing stops it. The target then holds A and B, or both D1 and D2, and a started tie's record rewrites who played.
- Repro: team T with members s and t; `seedLineup(match, side, {A: s, B: t})`; merge s into t → 200, and both slots now name t.
- Fix: in `analyseMerge`, add a conflict when `teamTieLineup` has rows for both ids with the same `(matchId, side)`. Two people who played in one tie are not duplicates. Use `SAME_SUB_EVENT` or a new `SAME_TIE_LINEUP` with the message "Cả hai hồ sơ đều có trong đội hình một trận đồng đội". Add an e2e case.
- Merge of members of different teams in one sub-event: correctly refused (`SAME_SUB_EVENT`), but not tested. Add a test.

**I4: A discipline's `competitorKind` can still be changed while sub-events use it.**
- Where: `discipline-dtos.ts:15`, `updateDisciplineBody = partial()`. `DisciplinesService` has no guard.
- A PATCH of SINGLES → TEAM turns live singles sub-events (with entries and draws) into TEAM sub-events with no `teamFormat`. A PATCH of TEAM → SINGLES strands team entries.
- This bypasses every rule in `sub-event-team-rules.ts`. It was a gap before for SINGLES↔DOUBLES, and TEAM makes it serious.
- Fix: in `DisciplinesService`, override update (or the catalog hook) to refuse a `competitorKind` change when `subEvent.count({disciplineId}) > 0`. Use 409 `DISCIPLINE_IN_USE` with field `competitorKind` and the message "Đã có nội dung dùng môn này, không đổi loại đơn/đôi/đồng đội được".

**I5: Race between the tie-row cleanup and match writes; it can delete line-ups of a tie that has just started.**
- Where: `team-tie-rows-cleanup.ts:25-33` and `team-roster.service.ts:75`.
- Roster writes hold the SubEvent and Entry locks. Match and rubber writes lock only the `Match` row (`match-lock.ts:19`), so nothing serialises them against each other.
- Sequence: the cleanup's `findMany` sees no started rubber. 32b starts rubber 1 and commits. The cleanup's `deleteMany` then removes line-up rows of a tie that is now LIVE.
- The reverse can also happen: a 32b line-up save validates membership while a removal deletes the member, which leaves a line-up row for a non-member.
- Fix (31b): in `clearUnstartedTieRows`, first lock the candidate ties: `SELECT id FROM "Match" WHERE id IN (...) ORDER BY id FOR UPDATE`. Then run the started check per tie under that lock. Move the `TEAM_MEMBER_HAS_PLAYED` count after these locks too.
  - Lock order stays sub-event → entry → match. 32b must never take a sub-event or entry lock while it holds a match lock.
- Fix (32b): the line-up save reads the team's members with `FOR SHARE` (TeamMember rows) under its match lock, so a concurrent removal waits.

**I6: The replace-entry cleanup is scoped to every tie of the old entry, not to the matches being rewritten.**
- Where: `draw-replace-entry.ts:39`. `clearUnstartedTieRows(tx, oldEntryId, {refuseStarted:true})` checks and clears every tie of the old team in any draw.
- Today a team's ties all sit in one draw, so the replaced position's draw holds all of them. But a started tie elsewhere refuses the replacement, and unstarted line-ups elsewhere are wiped.
- `TEAM_TIE_STARTED` is a new code. It is reachable only when a rubber is not SCHEDULED while the match is SCHEDULED (a forced reset that keeps rubbers).
- Fix: add a `matchIds` option and pass `matches.map(m => m.id)`. For a started rubber, throw the existing `POSITION_ALREADY_PLAYED` with the same message, instead of the new code (the admin already handles that code). Then drop `TEAM_TIE_STARTED`.

**I7: Cache tags. The rename must use `team.update`; roster and captain stay on `entry.update`.**
- `team-entry.service.ts:17,91,105-108` and `route-tag-coverage.ts` map the rename to `entry.update`. That leaves `schedule-<slug>`, `match-<slug>-<no>` and `results-strip` stale (34a I2).
- Exact change:
  1. `team-entry.service.ts` `update()`: replace `this.withRefresh(..., TEAM_REFRESH_MUTATION, subEventId)` with `this.revalidation.enqueue(async () => CACHE_TAGS['team.update'](await loadTeamTagContext(this.prisma, entryId)))` and merge the warnings as `withRefresh` does. Import `loadTeamTagContext` from `../revalidation/public-tag-context.js`.
  2. `route-tag-coverage.ts`: `'PATCH /admin/entries/:entryId/team': tags('team.update')`.
  3. Roster add/remove and captain: keep `entry.update` with `playerIds`, which is what main's own comment at `cache-tags.ts:185` says. Captain and members appear only on the team page, tagged `event-<slug>` (in `entryChangeTags`) and `schedule-<slug>`.
     - Removal refuses on a started tie, and the cleanup only touches unstarted ties, whose line-ups are not public (34a I1), so no tie detail changes.
     - Switching them to `team.update` would also drop the profile slugs (`playerSlugs: []`) and purge every tie of the team with no gain.
     - This departs from the lead's "roster and captain switch to team.update" note. Lead, please confirm.
  4. Delete `TEAM_REFRESH_MUTATION` and simplify the `withRefresh` signature to `'entry.create'` only, or inline it.
  5. Re-run `cache-tags-coverage.e2e-spec.ts` and add an assertion that the rename enqueues `schedule-<slug>` and `match-<slug>-<no>`.

## Minor
- **M1** `team-roster.service.ts:45`: `loadPlayers` reports a bad player under the field `playerIds`, but the body field is `playerId` (Q5). Map it: catch `VALIDATION_FAILED` and re-key it to `playerId`, or add a `field` parameter to `loadPlayers`. Otherwise 33a's form shows the error nowhere.
- **M2** `import-template.service.ts:100`: the import template still lists TEAM sub-event codes, labelled "đơn, chỉ nhập VĐV 1". This is a silent PLAYER fallback, against the success criterion. Filter out `competitorKind: 'TEAM'` in the template query.
- **M3** Clearing line-ups does not bump `Match.version`. An open drawer keeps a stale line-up with a valid `expectedVersion`. Add `match.updateMany({ where: { id: { in: tieIds } }, data: { version: { increment: 1 } } })` in the cleanup.
- **M4** Withdrawal and the cleanup also delete line-ups of an OFFICIAL tie that was decided by a whole-team walkover with no rubber played. Harmless, since nothing was played and nothing is public, but the comment should say so.
- **M5** A `teamFormat` change before a draw can leave rosters above the new preset's `maxPlayers`. Refuse it with `TEAM_FULL` when a roster exceeds the new max, or warn.
- **M6** Bulk sub-event create with mixed TEAM and non-TEAM disciplines always fails: it gets `TEAM_FORMAT_REQUIRED` or `TEAM_FORMAT_NOT_ALLOWED`. That is acceptable, but 33a should not offer TEAM disciplines in the bulk modal, or should split them.
- **M7** `team-slug.ts:9`: `excludeTeamId` is unused (YAGNI). The `'doi'` fallback base makes `startsWith: 'doi'` scan every "Đội …" slug; use `team` or `doi-<n>` as the fallback.
- **M8** `import-row-revalidation.ts:32`: `const dataOf =(row` lost its space.
- **M9** `TEAM_MEMBER_TAKEN` also counts WITHDRAWN team entries. This is consistent with "one team per player per sub-event" (remove the member first), but worth a line in the 33a copy.
- **M10** The override reason lives only in the audit log (`team.member.add`.reason). `TeamMember` has no column, so 33a cannot show an "override" badge. That is acceptable for v1.
- **M11** Test gaps:
  - merge of two members of different teams (refused);
  - I1 re-confirm;
  - I2 capacity;
  - I3 line-up merge;
  - captain set racing a removal (serialised by locks; no test).

## Verified
- **Authorization:** all 5 routes have `@RequirePermission('tournaments','update')`. RESULTS_OPERATOR → 403 (tested). Permission coverage passes. An override reason from a non-ADMIN → 403 `OVERRIDE_FORBIDDEN`, the same as entries.
- **Audit:**
  - create → `entry.create` (with teamId and slug);
  - rename → `team.update` with before/after, and a no-op writes nothing;
  - add → `team.member.add` (reason + issues);
  - remove → `team.member.remove` (wasCaptain);
  - captain → `team.captain.set`;
  - all inside the transaction.
- **Concurrency:**
  - The same player into two teams: both adds lock the same SubEvent row first, so the second sees the first membership → `TEAM_MEMBER_TAKEN`.
  - Concurrent adds at max − 1: one 201 and one 409 (tested).
  - Captain set vs removal: the same sub-event and entry locks, and `lockTeamEntry` re-reads `captainPlayerId` after the lock, so neither leaves a dangling captain. Removal also clears the captain, and the FK is SetNull.
  - Slug clash: same sub-event → serialised by the lock. Cross sub-event → P2002 on `Team_slug_key`, then the whole transaction retries (3 attempts).
  - Merge vs roster: merge locks the affected sub-events (now including team ones) → players FOR UPDATE, then retries if the set changed. A roster add takes SubEvent → players FOR SHARE (`loadPlayers`). The order is consistent, and a concurrent add yields `MERGE_RETRY` or `PLAYER_MERGED`.
- **`clearUnstartedTieRows`** never touches a tie with a non-SCHEDULED rubber (`teamRubbers: none STARTED`). It deletes only the given side's (or member's) rows. Rubbers go only when the tie has no line-up row left. It is a no-op for singles and doubles (no line-up rows). Race: see I5.
- **Merge:**
  - memberships move, and a team holding both keeps one row;
  - captaincy is re-pointed;
  - `refreshCompetitorNames` never renames team competitors;
  - the preview counts `teams`;
  - two different teams in one sub-event → `SAME_SUB_EVENT`.
- **Sub-event guards:**
  - required / not allowed / ranking / qualifying on create, bulk and update (the values after the PATCH);
  - best-placed is refused in draw params;
  - `teamFormat` is in `SUB_EVENT_RULE_FIELDS` and is omitted when locked;
  - seed suggestion returns UNAVAILABLE.
- **Refusals:**
  - `USE_TEAM_ENTRY` in `createInTx`, which also covers registration approval;
  - the registration context hides TEAM sub-events, and submit refuses;
  - the import worker and the API revalidation refuse TEAM rows with the same copy.
- **Views:**
  - `EntryView.team`, and `players` = the roster;
  - `toEntryBrief` gives `team` + the roster;
  - event-player overview, search and check-in include members;
  - the export writes team name, club and members;
  - no PII beyond birth year.
- **Singles and doubles regressions:** entries, sub-events, draws, draw-formats, merge, event players, registrations, imports (API + worker), ranking-merge are all green. Every new branch is gated on `team`/TEAM.
- **File sizes:** all files are under 200 lines. The largest are `sub-events.service.ts` (188) and `team-entries.e2e-spec.ts` (174).
- **Copy:** Vietnamese messages are clear and consistent with the entries copy (USE_TEAM_ENTRY, TEAM_FULL, TEAM_MEMBER_TAKEN, HAS_PLAYED, sub-event rules, import).
- **English visitor message:** correct by policy. `visitor-errors.ts` states that visitor endpoints send fixed generic English copy, and the client localises by `code`.

## Answers to the implementer's 6 unresolved questions
1. **English visitor message.** Keep it. It follows the `visitor-errors.ts` policy: generic English, localised by code on the client. Follow-up for the 31a owner (packages): add `TEAM_REGISTRATION_UNSUPPORTED` to `PublicAccountErrorCode` and `ERRORS` (422) and use `visitorError` here. Until then the client shows its generic fallback, which is fine because the context already hides TEAM sub-events, so only a crafted request reaches this path.
2. **Error codes.**
   - Add `TEAM_MEMBER_NOT_FOUND` (404) to `TEAM_ERROR_CODES`. It is reachable, since a stale roster in the 33a UI can remove twice, and the client should refresh on it.
   - Do not add `TEAM_ENTRY_CONFLICT`. It cannot be reached through the API (every team is created with exactly one entry, and no other path creates a TEAM competitor), so throw a plain `Error` (500 invariant breach) or `InternalServerErrorException`.
   - Drop `TEAM_TIE_STARTED` in favour of `POSITION_ALREADY_PLAYED` (I6).
   - Also `NOT_A_TEAM_ENTRY` now doubles for "a sub-event is not TEAM" on create. This is fine, and it is in the contract.
3. **32b and rubbers.** Yes. 32b must create any missing rubber rows at every line-up save (`createMany({ skipDuplicates: true })` on `(matchId, number)`), not only at the first save. It must also never store games on a SCHEDULED rubber, because the cleanup deletes SCHEDULED rubbers. Put both in 32b's phase notes, together with the I5 locking rule.
4. **maxEntries.** Apply it (I2). It is the sub-event's capacity, and per entry means per team.
5. **Field `playerIds`.** Re-key it to `playerId` (M1).
6. **Fixed slug on rename.** Correct: public team URLs stay stable and 34b links keep working. If wanted later, an explicit "đổi đường dẫn" action could come in W8 or later. Do not regenerate on rename.

## Unresolved
- I7.3: the lead's follow-up said roster and captain switch to `team.update`. This review recommends keeping `entry.update` for them (main's own comment, and profile slugs are kept). The lead must decide.
- Should roster writes be refused on a WITHDRAWN team entry? Not required by the spec, and left as is.
- I5 needs a matching commitment in 32b (match lock first, then a member read with FOR SHARE; never a sub-event lock while holding a match lock).

**Status:** DONE_WITH_CONCERNS
**Summary:** 31b is sound. Locks, auth, audit, guards and singles/doubles regressions hold, and 179/179 e2e tests (phase, regression and 34a specs) plus worker 128/128 pass on the phase DB. There are seven Important fixes: a withdrawn team cannot be restored; maxEntries is ignored; a merge can put one player in two line-up slots; a discipline's kind can still be flipped while in use; the cleanup races match writes; replace-entry cleans every tie of the old team, not only the matches it rewrites; the rename uses the wrong cache tags.
**Concerns/Blockers:** I5 and the Q3 answer need 32b to commit to them. I7.3 differs from the lead's follow-up note and needs a lead decision.

## Lead follow-up (fix round)
- **Fixed I1–I7 and the minors** (240/240 API e2e incl. 34a specs, worker 128, shared 320 on kamito_tt_w1p31b_test).
  - I7 lead decision: rename uses team.update; roster and captain stay on entry.update.
- **Contract for 32b:**
  - Lock order is sub-event → entry → match.
  - A line-up save takes the match lock, then reads members FOR SHARE. Never take a sub-event or entry lock while holding a match lock.
  - Create missing rubbers at every line-up save; never store games on a SCHEDULED rubber.
  - A cleanup bumps Match.version; treat that as a reason to reload.
  - Clear line-ups and rubbers when a result is reset or a side changes.
- **W8:**
  - I4 race: a sub-event insert vs a discipline kind change (the catalog takes a NO KEY UPDATE lock).
  - I6 replace-entry scoping across draws has no direct test.
  - Add TEAM_REGISTRATION_UNSUPPORTED to PublicAccountErrorCode.
