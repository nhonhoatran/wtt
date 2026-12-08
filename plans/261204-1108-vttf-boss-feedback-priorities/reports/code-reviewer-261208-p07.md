# Code review: phase 07 tail fixes (2026-12-08)

Range `main..v7/07-tail` (db43521..e88bdc9), worktree `F:/wtt-wt/v7-07`. Spec: `phase-07-tail-fixes-umpire-lock-live-lows-and-retention-purge.md`. Lead decision applied: M1 lock behind `liveScoring.refuseTapsAfterFinish` (default false); L1 live `finishedAt` always.

**Score: 8.5/10.** No High findings. Setting-off path is byte-for-byte today's behaviour on the server and on the phone apart from the approved L1 fix. Purge is conservative and correct. Two Mediums, both in 07.4: the dry-run count is capped at 200, and narrowing to `feeVnd = 0` departs from the spec and needs sign-off.

## Tests re-run by reviewer (DB `localhost:5433/kamito_tt_w1p39_test`, verified `_test`)
- API e2e: `live-point-finished-lock`, `session-lifecycle`, `live-point-guards` → 19/19.
- Worker: `pending-registration-retention`, `account-notice-redrive` → 5/5.
- Admin node: `live-point-flush-plan`, `live-point-view` → 29/29.
- Browser: not run (per instructions). `umpire-finish-lock.browser.mjs` was checked only by reading it.

## High
None.

## Medium

**M1. Dry run reports at most 200 per type, not the real backlog.** `apps/worker/src/public-mail/pending-registration-retention.ts:700-706`. `eligible = findMany(... take: 200).length`. The runbook (`docs/deployment-env-reference.md` step 2) tells the owner to read "số đăng ký, số hồ sơ" from the dry run before switching to "Bật". With a backlog above 200 the owner sees 200 and decides on a false number.
Fix: in `dry-run`, run `prisma.registration.count({ where: registrationWhere })` and `prisma.playerClaim.count({ where: claimWhere })` for `eligible`, and keep `take: SAMPLE_MAX` for `sampleIds`. Keep `apply` bounded as is. Add one assert to the test (eligible ≥ fixture count stays valid).

**M2. 07.4 eligibility is narrower than spec F7 (`feeVnd: 0`).** Same file, line 694. The developer's reason is sound. `cleanupExpiredReceipts` nulls `receiptKey/receiptUploadedAt` 30 days after the event ends. The purge's minimum is 30 days and its default is 365, so every fee row it could see has already lost its receipt evidence. A bank transfer with no upload is also a money trail. The result is that stale fee registrations keep the partner's gender and birth date indefinitely, so phase 39 gate 3 is only partly closed. The setting text and the runbook state the exclusion honestly.
Action: the lead or owner should accept this explicitly; it is already the dev report's open question 1. If fee rows must be covered later, the signal can come from the existing `registration.receipt.upload` audit row: `NOT EXISTS` such an audit row, plus `paymentDueAt < endDate`. That rule still cannot see a bank transfer with no upload, so it needs owner sign-off. No code change now.

## Low

**L1. Within a batch, the lock uses the pre-batch `finishedAt`.** `apps/api/src/modules/live-scoring/live-point.service.ts:86`. With the setting on, a match that was decided before the batch carries the deciding stamp. A batch `[UNDO of the deciding tap, POINT]` passes the `decided(games)` check, because `games` is updated inside the loop. It then hits `lock && m.finishedAt`, which is stale; `applyProgressGames` would have cleared it. The whole batch, UNDO included, comes back as 409 MATCH_FINISHED, and the phone drops its queue.
The current phone cannot build this batch: `foldView` reports `decided`/`uncertain` until the UNDO is answered. It is reachable from a stale second tab, an old bundle, or a hand-made client.
Fix (one line): lock only a manual finish, i.e. a stamp on a match that was undecided before the batch. `const manualFinish = lock && m.finishedAt !== null && !decided(finishedGames(m.games, format), format).decided;` before the loop, then `if (manualFinish) throw matchFinished(initial);`. Add an e2e case for it.

**L2. The worker test runs `apply` against the shared `_test` DB.** `pending-registration-retention.test.ts:599-635`. It closes any free PENDING registration of an event that ended more than 365 days ago, and any NEW_PROFILE claim older than 365 days, that belongs to other suites or other agents. It also writes audit rows for them. The dev report already saw cross-agent interference (receipt retention). The risk is low, because fixtures elsewhere use recent dates. Note it in the test header, or give `purgeStalePending` an optional `onlyIds` that only tests pass.

**L3. One extra `AppSetting` read per point batch and per GET live.** `live-point.service.ts:68,87`. This is by design: there is no process cache across replicas. It is one indexed PK lookup outside the transaction and adds no lock. Acceptable; noted for match-day latency budgeting only.

**L4. 07.1 crash safety.** `session-lifecycle.e2e-spec.ts:439-455`. The restore runs in `finally` and comes first, which is correct. If the process is killed mid-test, the bystander admins stay inactive. This was already accepted in the spec's risk table. Restoring before re-sign-in is in the right order.

**L5. The browser spec covers 360 and 390 only.** The spec asked for 360/390/1440; 1440 is covered by the existing `score-drawer-hardening` run. The new spec and the edited fake have not run yet. That is the lead's gate before merge.

## Focus checks (verified, no finding)
- **Setting off = no change.** Server guard is `lock && m.finishedAt`. `lockedAfterFinish` is omitted when off. Phone `tapBlock` needs `state.lockedAfterFinish && state.finishedAt`. `canEdit` changes only when the block is `finished`. POINT/SET/UNDO handling is unchanged. The e2e "setting off" case confirms taps are accepted after finish.
- **Answer after an undo of the deciding tap.** `applyProgressGames` returns `finishedAtChange(...)` and `m = { ...m, ...change }`. The e2e asserts `finishedAt: null` after the undo and a stamp after the decide. A manual finish at 1-1 survives an UNDO of a game-ending tap, because gamesBefore is not decided, so the stamp is not cleared.
- **Finish vs tap race.** `MatchFinishService.write` and `apply()` both start with `loadMatchLocked`, which locks the match row (FOR UPDATE), so the order is deterministic. The setting read is outside the transaction and takes no lock. Finish does not touch `version` (non-key update), so there is no new conflict with the FOR KEY SHARE taken by the point-log FK inserts and no new deadlock path.
- **409 MATCH_FINISHED on the phone.** Not transient and not a STOP code, so `resync` adopts the 409 `state` (force), drops the queue with a count in the notice, and resets failures. The phone does not get stuck. Dropping queued taps is the intended F5 behaviour.
- **N3.** `planAfterError` trims only a SET whose clientKey was in the failed request and whose gameNo equals `issues[0].game` when the server gives one. Otherwise it resyncs. The `bad` index is taken over the current (possibly pruned) queue, so the prefix assumption is gone. `issueGameOf` is type-guarded.
- **N5.** Only 404 with `MATCH_NOT_FOUND` stops (verified `match-result-errors.ts:4`). Any other 404 is transient: `retryDelayMs` gives exponential back-off capped at 15 s and honours Retry-After. The refresh path passes `error.code`.
- **N2.** The wake beat (`visibilitychange` when visible) and the `storage` beat for the same key are both removed on cleanup. They cannot ping-pong: a non-owner's beat never writes while the owner is fresh, and `storage` does not fire in the writing tab.
- **Purge correctness.**
  - The UPDATE repeats the full predicate plus `id IN candidates` (compare-and-set). Admin decision paths take row locks (`lockRegistrationForUpdate`, `lockedClaim`) and re-check PENDING, so they serialize against the purge.
  - SQL CHECKs are satisfied: `Registration_partner_shape_check` (non-PENDING ⇒ gender/birth NULL), `Registration_cancel_reason_check` (NULL allowed), `PlayerClaim_new_profile_state_check` (REJECTED ⇒ playerId, gender and birth all NULL).
  - `notifiedAt = now`, so the redrive sends nothing; the test proves it.
  - Audit is SYSTEM/`system` with status-only before/after, the same shape as `registration.expire`.
  - Mode `off` runs one `appSetting` query and nothing else. `dry-run` writes nothing.
  - `upsertJobScheduler` uses a fixed id (idempotent across restarts). Each type is capped at 200 per 6 h.
  - Logs contain ids and counts only.
- **Files < 200 lines.** Largest: `use-live-point-queue.ts` 190, `live-point.service.ts` 157, `live-point-view.ts` 157, `public-mail-worker.ts` 100.
- **Docs.** The umpire guide line is plain Vietnamese with no AI/tool names or dev jargon. `match-results.md` documents the error table row, the `finishedAt`/`lockedAfterFinish` state fields and the 04c-1 L5 line. The runbook states off by default, dry run first, irreversibility, and how to stop. The changelog is appended at the top. The phase 39 note was added.

## UI consistency verifying pass (07.2 phone finished block, by code reading)
| Checklist item | Result |
|---|---|
| Reuse `UmpireAlertSlot`, no new component/CSS | Pass: `BLOCK_TEXT.finished` goes through the existing branch as `Alert type="warning" showIcon`. No CSS diff. |
| Copy: Vietnamese, same nouns as the bar, ends with a period | Pass: 'Trận đã được báo kết thúc. Bấm "Hủy kết thúc" nếu còn đấu tiếp.' |
| +1 disabled, "Sửa tỷ số ván" disabled, "Hoàn tác" enabled | Pass: `disabled={live.block !== null}`. `canEdit` includes `live.block !== 'finished'`. `canUndo` relies on `open`, which does not include `finished`. |
| No layout shift | Pass by construction: the alert slot is reserved and the bar row is unchanged. The browser spec asserts the +1 bounding box does not move (not yet run). |
| Touch targets ≥ 48 px, no 360 overflow | Unchanged components. The spec asserts `scrollWidth <= innerWidth` (not yet run). |
| a11y visible text | Pass: alert text is visible. Disabled buttons use native `disabled`. |
| 360/390/1440 | 360 and 390 are in the new spec. For 1440, the desk drawer is untouched and covered by the existing spec. |

Precedence note: a closable `notice` (for example the MATCH_FINISHED resync text) temporarily replaces the block text in the slot. That is the existing behaviour and both messages mean the same thing.

## Recommended actions
1. M1: real counts in dry run (small change plus one test assert). Do this before the owner's first dry run.
2. M2: lead or owner records acceptance of the fee-row exclusion in the phase 39 notes.
3. L1: precompute `manualFinish` before the loop and add an e2e case for UNDO+POINT on a decided match with the setting on.
4. Run `umpire-finish-lock`, `umpire-point-scoring` and `score-drawer-hardening` browser specs in the gate.

## Unresolved questions
- Should the dry run also report the oldest candidate date, so the owner can see the time origin effect? This is optional.
- Retention days and origin are still the owner's decision; 365 days is a placeholder.
