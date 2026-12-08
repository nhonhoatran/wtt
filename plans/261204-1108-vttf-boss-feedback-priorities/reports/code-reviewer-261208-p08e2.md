# Code review: P08e follow-up (hold taps after finish, 48px alert close)

Range dd499ec..fb134a5 (1 commit) on v8/08e2. 16 files, +394/-49. Admin only, API untouched.
Previous review: code-reviewer-261208-p08e.md.

## Verdict

Score **8/10**. **READY after M1 and M2** (both small). The queue logic is sound. In every path I traced, held taps are not lost, not duplicated and not reordered. The gaps are one layout state (the most likely held case) and four test assertions that can never fail.

## What was checked

- Unit tests: admin 368/368 pass.
- Browser suites: umpire-*.browser.mjs + score-drawer-hardening: 90/91 in one run of all 6 files. The failure was "an umpire who is unassigned mid-match" at 390, at 5.1 s (the default expect timeout) while the machine was busy. That 403 stop path is not touched by this change, and the test passes 2/2 when run again alone. Treated as a timing failure, not a regression.
- Scratch probes (Playwright, fake API, 360x640 and 390x844), in the scratchpad only:
  - decided + held layout
  - poll rate while held
  - Hoàn tác while decided + held
  - reload while held
  - release from the desk without duplicate keys
  - alert height with and without the 48px close rule

Probe results:

| Probe | 360x640 | 390x844 |
|---|---|---|
| held, undecided | 640/640 (fits) | 844/844 (fits) |
| decided, not held (baseline) | 640/640 | 951/844 (already on main) |
| **decided + held** | **703/640** | **1019/844** |
| 17 s held: GET / POST | 2 / 0 | 2 / 0 |
| reload while held | 1 POST (409), lastSeq 0, still held | same |
| alert with closable notice | 84px with rule = 84px without | - |

## Findings

### M1 (Medium): decided + held scrolls 63px at 360x640
- Where: `umpire-scoring-page.tsx:115` (banner) and `:140` (held row), `.heldRow` in `umpire-scoring.module.css:250-253`.
- What happens: held taps that win the match on the phone show the green "Trận đã đủ ván thắng" banner and the held row together. Page height is 703 on a 640 screen. "Đang giữ … trên máy" and the bottom of the held buttons are below the fold (`decided-held-360.png`). At 390 the page is 68px taller than the decided state already on main.
- Why it matters: this is probably the most common way a phone ends up holding taps. The umpire scores the deciding point while the network is down, players leave, and the desk presses "Kết thúc trận" before the taps land. The suite title promises "fits 360x640 in every state". The dev note marks this case as untested.
- Fix (pick one):
  - (a) While held, hide the decided banner. Its only active button ("Chốt kết quả") is disabled anyway while anything is pending, and the held row explains the state.
  - (b) Show only "Mở màn nhập tỷ số" in the banner while held.
  - Either way, add a phone-fit case: 22 offline taps, finish, back online, `expectFits`.

### M2 (Medium, tests): four "alert gone" checks can never fail
- Where: `umpire-finish-lock.browser.mjs:60,70,82,95`.
- What happens: they use `/Còn d+ điểm chưa gửi/`. That is a literal `d`, not `\d`, so the locator never matches anything and `toHaveCount(0)` always passes.
- Effect: the release, desk-release, discard and undo tests do not check that the held alert goes away. The undo test (line 95) has nothing else proving "the last one releases the alert".
- Fix: change it to `/Còn \d+ điểm chưa gửi/`. This was confirmed by reading the bytes of the file (`cat -A`).

### L1 (Low): turning the lock setting off does not release held taps
- Where: `use-live-point-queue.ts:56`.
- What happens: release happens only when `!next.finishedAt`. If BTC turns off `liveScoring.refuseTapsAfterFinish` while taps are held, `tapBlock` stops returning `finished` (`live-point-view.ts:86`). The +1 buttons work again, but each new tap joins the held queue and is not sent (`enqueue` skips flush while held), even though the server would now accept everything.
- Fix: release when `!next.finishedAt || !next.lockedAfterFinish`.

### L2 (Low): only UNDO rows left in the queue stay held, and are counted as "điểm"
- Where: `live-point-view.ts:117`, `umpire-scoring-page.tsx:86`.
- What happens: take a real-server queue of `[UNDO (of a saved tap), POINT]`. The server rolls back the whole batch. After one Hoàn tác, the queue is `[UNDO]`. That UNDO is still held, but the server accepts UNDO while finished (`live-point.service.ts:85-88`).
- The screen then says "Còn 1 điểm chưa gửi" / "Bỏ 1 điểm" for something that is not a point. A second Hoàn tác says "Trận đang bị khóa nên chưa hoàn tác được…", which is not true for the server.
- `count = points || held` also counts taps already cancelled by a queued UNDO: `[p, u(p)]` reads "Còn 1 điểm".
- Fix: when nothing left in the queue is POINT or SET, release it and flush. Compute N from `undoHeld`-style net counting.
- The fake cannot show this: its `post()` applies the UNDO before it returns MATCH_FINISHED (see L3).

### L3 (Low, tests): the fake API is not all-or-nothing
- Where: `umpire-point-support.mjs:33-50`.
- What happens: items before the refused one stay in `s.log`/`s.keys`, but the real `apply` rolls back the whole batch (`live-point.service.ts:57`). Held-tap tests mixing UNDO and POINT therefore pass for the wrong reason.
- Fix: snapshot `log` and `keys` at the start of `post()` and restore them on any error return.

### L4 (Low): the discard confirmation is small and not marked as dangerous
- Where: `umpire-held-alert.tsx:33`.
- The "Bỏ N điểm" confirm button inside the Popconfirm is a 24px antd small button without `okButtonProps={{ danger: true, size: 'large' }}`. This follows the existing finish-bar Popconfirm, but it is a destructive action on a phone.

### L5 (Low): text and comments
- The `.heldRow` CSS comment is garbled ("(the gaps between rows disappear with it) (which collapses meanwhile)").
- The phone-fit comment says "held alert over the columns", but the held row is in the page flow.
- The leave-guard text ("sẽ gửi khi bạn mở lại trang này") is not true while taps are held. Optional: show different text when `live.held > 0`.

### Info (not caused by this change)
- 390x844 with the decided banner already scrolls 107px on main. The phone-fit suite measures only 360.
- Finish and unfinish do not change `version` or `lastSeq`, so `isOlder` cannot order them. A slow read from before the finish can release once, and the next POST gets 409 and holds again. That is one extra request, not a loop. The opposite case (a stale "finished" read after release) is suppressed while sending.

## Focus points checked and OK

- **Lost or duplicated taps**
  - The queue stays in the same storage. `sentKeys` is cleared only after a refusal that rolled back the whole batch; earlier committed keys come back in the 409 `recentKeys` and are pruned by `adopt`.
  - Reload: the queue loads again, one 409, held again, no new rows (probe).
  - Two tabs: unchanged `navigator.locks` owner, so only one body mounts. A tab that takes over behaves like a reload.
- **Order on release**
  - `adopt` → `resume` → `flush`. A second release is blocked by `inFlight`, which is set before the first await.
  - Batches go out in queue order, and the probe found no duplicate keys after the desk released.
- **Desk save in between**: the items keep their `expectedSeq`, so `POINT_SEQ_CONFLICT` → resync → "Đã bỏ N điểm chưa gửi" (browser test and server rule).
- **Polling while held**: the 8 s idle read continues. Wake and online events only read. No POST while held (probe: 2 GET / 0 POST in 17 s). There is no tight loop because release needs `finishedAt` null.
- **Undo while held**
  - It only removes taps on the phone. When `undoHeld` finds nothing to take back, it shows a notice.
  - Decided + held: undo works and the banner goes away (probe).
- **Cancelling the finish**
  - The "Hủy kết thúc và gửi" button follows the same rule as the "Hủy kết thúc" button (`canFinish`), and the server checks the DELETE again.
  - `run()` never throws, so `.then(reload)` is safe. A failed DELETE leaves the taps held and shows a toast.
- **Discard**: asks first ("Giữ lại" keeps the taps), clears storage, and reads the server again.
- **Layout**
  - The held row is 144px on short screens. Undecided held fits 360 and 390 with the column position unchanged (dev test and probe).
  - The 48x48 close target does not change the alert height (84 = 84). There is a keyboard focus ring.
- **Files under 200 lines**: `use-live-point-queue.ts` is 199 (split into `use-live-point-wake.ts`). The guides use plain wording for the boss: no AI or tool names, no code identifiers.
- **Dead branch**: `resyncNotice` MATCH_FINISHED is no longer reached; keeping it is fine.

## Recommended actions
1. M1: hide or trim the decided banner while held, and add a 360x640 decided + held fit test.
2. M2: change `d+` to `\d+` at the four lines.
3. L1 and L2 (small changes in the hook), L3 (make the fake all-or-nothing), L4 and L5 optional.

## Unresolved questions
- M1: should "Trận đã đủ ván thắng" show at all while the deciding points exist only on the phone? This is the owner's call. Hiding it seems clearer, and the held row already says what is going on.
