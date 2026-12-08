# Phase 08 lane E report (2026-12-08)

Branch v8/08e from 8fa2cf2. No migration.

## Item 1: refuseTapsAfterFinish default true
- officials-settings.ts: default true, description says Tắt = vẫn ghi điểm.
- Tests: officials-settings.test.ts (default true); live-point-finished-lock e2e sets the switch off explicitly in the "off" case.
- Docs: huong-dan-trong-tai-bam-diem.md, match-results.md, project-changelog.md, live-scoring-contract.ts comment.
- No other spec assumed taps after finish (match-finish-and-duration, schedule-forecast e2e pass; browser fake keeps its own flag).

## Item 2: 360x640 overflow
- (Corrected in fix round: the alert slot stays 88px; an earlier claim of 56px was wrong, that rule never applied.)
- Cause: 678px = 88px reserved alert slot + .side min-height 40dvh + 12px gaps.
- Fix in umpire-scoring.module.css, `@media (max-height: 700px)` only: gaps/padding 8px, .side min-height 0, points clamp(3.5rem,16vw,9rem), "+" hint hidden on disabled columns, empty slot collapses while the result banner shows (`spare` prop on umpire-alert-slot.tsx), banner buttons min 48px (were 40).
- Result at 360x640: scrollHeight 640 in normal, offline held alert, finished block, decided banner; columns 250px (39%) normally, ~150px beside banner; all buttons >= 48px; column position unchanged between normal/offline/finished. 390x844 keeps 40% columns (media not applied).
- New browser spec umpire-phone-fit.browser.mjs. umpire-point-scoring column assertion at 360 relaxed from 40% to 37% (now 39%).
- ui-consistency skill not available in worktree: followed ui-consistency-checklist-p04c-2.md, updated its target line.

## Tests
- shared 424 pass; admin unit 359 pass; API live-point* 34 pass + match-finish/schedule-forecast 32 pass (test DB _test, migrate deploy ok).
- Browser umpire-*.browser.mjs + score-drawer-hardening*: 78 pass, 0 fail.
- admin typecheck + lint clean; shared typecheck clean (no lint script). Full vite build not run (typecheck only).

## Notes
- Decided banner appearance does shrink columns (scoring is closed then); first-load alert appearance does not shift.
- 1440 not re-screenshotted; CSS change is gated by max-height 700px so 1440x900 is unaffected, short desktop windows (<700px tall) get the compact layout.

## Fix round (review 7.5)
- M1: dead 56px alertSlot rule deleted, 88px kept; CSS comment, report and checklist corrected.
- M2: on a short screen while the result banner shows, the slot collapses and messages (problem/notice/block) render in `UmpireAlertOverlay`, absolutely positioned inside `.sides` over the closed columns: no flow height, so no regrow, no scroll, "Hoàn tác" does not move. `useShortScreen` (matchMedia, same 700px breakpoint) decides. Collapse selector is `.alertSlot.alertSlotSpare` (the earlier `:empty` form had the same source-order trap). Side colours selector now `button:first/last-of-type` since the overlay is a third child of `.sides`. New case in umpire-phone-fit: decided + Chốt kết quả refused 422 -> scrollHeight 640, Hoàn tác position equal. The antd alert close glyph (12px) is excluded from the 48px check (existing antd control; flag for owner).
- M3: desk confirm text and organiser guide §5 now say unsent phone points are not recorded after finish; the guide Lưu ý explains the lock and quotes the phone message. Phone message verified clear: "Trận đã được báo kết thúc, không ghi thêm điểm. Đã bỏ N điểm chưa gửi." (live-point-flush-plan.ts). Holding the queue instead of dropping is left as owner call.
- L1: matchday-runbook.md section on stored false row. L2: e2e default case deletes the row. L3: comment in live-point.service.ts. L4: browser fake defaults lock on; finish-lock "off" spec sets false. L5: checklist 39%.
- Results: admin unit 359 pass; admin vite build ok; typecheck + lint clean; API live-point* 34 pass; browser umpire-* + score-drawer-hardening* 78 pass, 0 fail (p39 _test DB).

## Follow-up: hold taps + close target (2026-12-08, branch v8/08e2 from v8/int dd499ec)

### 1. Held taps after 409 MATCH_FINISHED (M3 resolved: hold, not drop)
- `live-point-flush-plan.ts`: new outcome `hold` for code MATCH_FINISHED (carries the 409 state). Other codes unchanged (SCORE_INVALID trim, conflict resync, stop codes). `resyncNotice` MATCH_FINISHED text kept but no longer reached.
- `use-live-point-queue.ts`: `held` flag. On hold: queue stays in the same persisted storage, sending paused (flush returns while held), held keys removed from `sentKeys` (server refused the whole batch, so undo of a held tap is a local removal), server state adopted. Release: any adopted state with `finishedAt` null (poll, cancel finish here/desk/other device) clears the flag and sends in order via the normal path, so seq/409 rules still apply (a desk save in between drops the taps with the existing "Đã bỏ N điểm chưa gửi" notice). Idle poll and wake-up keep reading while held. `discardHeld()` clears the queue and re-reads. After a reload the queue restores, the first send gets 409 again and holds again.
- Undo while held: `undoHeld` (live-point-view.ts) removes the newest still-counted tap with any tap/undo pairs after it; if only UNDO rows for server taps remain it says "Bấm Hủy kết thúc trước".
- UI: `umpire-held-alert.tsx` "Trận đã được báo kết thúc. Còn N điểm chưa gửi." + "Hủy kết thúc và gửi" (only when the existing Hủy kết thúc rule allows: LIVE, canEnter, match.canEnter, not stopped; runs the same finish DELETE then reloads, release sends) + "Bỏ N điểm" (Popconfirm, then discard). It takes the row of the finish button while held (the button would duplicate the first action). On a short phone that row is min 144px (= finish button + reserved slot, slot collapses via the existing spare class) so columns/toolbar do not move; status line reads "Đang giữ N điểm trên máy, chưa gửi". N = held point taps (all rows if none are points).
- Deviation from "overlay under banner": a first overlay version hid both scores at 360x640 (screenshot), and collapsing the slot grew the columns. In-flow row replaces it; 360x640 fits with no scroll and no shift (asserted).
- New use-live-point-wake.ts holds the start/poll/wake effect (use-live-point-queue.ts stays at 199 lines).
- Text updated: desk confirm (`match-finish-button.tsx`), organiser guide §5, umpire guide §6 (plain wording, no jargon).

### 2. Alert close (x) target
- `umpire-scoring.module.css`: `.ant-alert-close-icon` inside the slot and overlay is 48x48 (16px glyph, negative margins keep the alert height), 3px focus ring via :focus-visible. umpire-phone-fit now checks every button height AND close-button width (exclusion removed).

### Tests
- admin unit: live-point-flush-plan/view updated + new (hold outcome, undoHeld, heldText, held status text).
- Browser (umpire-finish-lock, 360 + 390): held keeps taps and does not resend (also after reload); Hủy kết thúc và gửi sends in order after DELETE; desk cancel releases by itself; Bỏ N điểm asks first (Giữ lại keeps, confirm drops, server untouched); Hoàn tác removes held taps one by one and the last clears the alert; desk save while held drops and says so. umpire-phone-fit: close target >=48x48 + keyboard focus ring, held state fits 360x640 with column position unchanged.
- API untouched, e2e live-point* not re-run.
- Results: admin unit 368 pass; typecheck + lint clean; vite build ok; browser umpire-*.browser.mjs + score-drawer-hardening* 91 pass, 0 fail. (A first mixed run had one transient score-drawer-hardening failure; it passed on rerun and in the full run.) No DB needed (admin only).
- Known edge: held taps that complete the match locally (banner "đủ ván thắng" at the same time as the held row) can make the page a little taller than 640 on 360x640; not covered by a test.

### Fix round (review 8/10, code-reviewer-261208-p08e2.md)
- M1: while taps are held the green "đủ ván thắng" banner is hidden (only "Kết quả đã được chốt" stays); the held row is the only message. New phone-fit cases "held taps that win the match" at 360 (scrollHeight <= 640, column position unchanged) and 390 (fits 844).
- M2: four `\d+` regexes fixed in umpire-finish-lock (the undo case now really proves the alert goes away).
- L1: held taps are also released when the server reports `lockedAfterFinish` false (new browser case).
- L2: `heldCount` (live-point-view.ts) counts only taps not cancelled by a queued undo; when nothing real is left (only undos of server-saved taps) the queue is released and sent. N in the alert/leave text uses it. Undo-while-held notice reworded ("Không còn điểm đang giữ nào để hoàn tác."). Unit tests added.
- L3: browser fake `post()` is all-or-nothing per batch (snapshot/restore of log and keys on any refusal).
- L4: discard confirm is a large (48px) danger button; cancel also 48px.
- L5: .heldRow comment, phone-fit comment fixed; leave-page text while held says the points are held on the phone, not sent, and the umpire chooses send or discard on return.
- Results: admin unit 369 pass; typecheck + lint clean; vite build ok; umpire-*.browser.mjs + score-drawer-hardening* 95 pass, 0 fail (no timing reruns needed). use-live-point-queue.ts 199 lines.
