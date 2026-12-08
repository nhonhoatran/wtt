# Code review: phase 08 lane E (lock on by default, umpire page 360x640)

Range `main..v8/08e` (8fa2cf2..a2905ac), worktree `F:/wtt-wt/v8-08e`. Spec: phase-08 items 2 and 3. Dev report: `fullstack-developer-261208-p08e.md`.

**Score: 7.5/10. Verdict: READY WITH FIXES.** The setting flip is clean and complete. The CSS fix meets the spec's "no scroll" states. M1 (a dead CSS rule and a wrong claim in the report) and M2 (a slot that collapses, then regrows) should be fixed before merge. Both are small.

## Scope
- 14 files, +169/-17. Shared setting + test, API e2e, umpire CSS/alert slot/page, two browser specs, docs (umpire guide, match-results, changelog, checklist).
- Probes: scratch Playwright tests (no repo edits) that read the computed styles and the button positions at 360x640, 640x360, 740x360, 1280x650, 1280x720 and 412x700. They also covered the decided state with a failed "Chốt kết quả" and the official state.

## Checks run
- Admin unit: 359 pass. Admin `vite build`: ok.
- API e2e `test/live-point*` (`kamito_tt_w1p39_test`, checked with db:print-target): 6 files, 34 pass.
- Admin browser `umpire-*.browser.mjs` (5 files): 54 pass, 0 fail.

## Setting flip (item 2): what assumed `false`
- Grepped API, admin, worker, client e2e, browser specs, seeds and docs. Only `live-point-finished-lock.e2e-spec.ts` sent taps after a finish. It now sets the switch off explicitly. No seed writes the key. `match-finish-and-duration` and `schedule-forecast` never send points.
- Stored rows: `AppSettingsService.get` -> `resolveAppSetting(def, row?.value)`. An absent row gives `true`. A stored `false` stays `false`, so the owner decision does not take effect on any DB where someone saved the switch while it defaulted to off. Settings reset deletes the row, so it now gives `true`. `listEditable` shows `isDefault: !row`. This is correct. See L1 for the deploy note.
- Phone UX with the lock on: the block becomes `finished`. The columns and "Sửa tỷ số ván" are disabled. "Hoàn tác" stays enabled (`canUndo` is not gated on the block). "Hủy kết thúc" shows in the finish bar (it is hidden only on `stopped`). The block text matches the guide. The phone's own "Kết thúc trận" is disabled while taps are queued (`idle`), so the umpire cannot drop their own unsent taps.

## High
None.

## Medium

**M1. The `max-height:700px` alert-slot rule never applies (source order). The report's "88 -> 56px" claim is false.**
`umpire-scoring.module.css:174-176` sets `.alertSlot { min-height: 56px }` inside the media block. The base `.alertSlot { min-height: 88px }` comes later at `:203-205`, with the same specificity. A media query adds no specificity, so the later rule wins. Probe at 360x640: `getComputedStyle(slot).minHeight = "88px"`, slot height 88, columns 250px (39%). The page still fits only because the other compactions are enough.
Do not "fix" it by moving the rule. The "finished" block alert measures 62px at 360 wide, and a closable resync notice ("Tỷ số vừa được thay đổi ... Đã bỏ N điểm chưa gửi.") wraps to about 3 lines. A 56px slot would then grow and move the toolbar, which is the shift the slot exists to prevent.
Fix: delete the dead 56px rule (`:174-176`). Correct the CSS header comment (":139 a smaller reserved alert slot"), the dev report and the changelog wording if they mention it. Keep 88px.

**M2. The `spare` collapse makes the slot regrow under an active "Hoàn tác" and adds a scroll when a message appears while the banner shows.**
`umpire-alert-slot.tsx:24` plus `.alertSlotSpare:empty { min-height: 0 }` (`css:179-181`). The comment says "scoring is closed then, so nothing below moves under a thumb". But in the decided state "Hoàn tác" is still active (`umpire-scoring-page.tsx:131`, `canUndo = open && lastSeq > 0`). Messages can still appear there: `actions.problem` when "Chốt kết quả" fails (version conflict after a desk edit, network, 422), and `live.notice`.
Probe at 360x640, decided state, confirm answered 422:

| Measure | Before | After |
|---|---|---|
| Slot height | 0 | 88 |
| `scrollHeight` | 640 | 703 |
| "Hoàn tác" top | 472 | 447 (moves up 25px) |
| Columns | 151px | 126px |

That adds a vertical scroll and moves the thumb row.
Fix (pick one):
- (a) When `spare` and a message is present, render the alert as an overlay. For example, `position:absolute` over the disabled columns, or antd `message`/`notification`. The flow height then stays 0.
- (b) Keep the slot collapsed but give the banner the problem text, so the banner's own `description` shows it. One element changes height, above the columns, and the toolbar does not move relative to the bottom.

Add the case "decided + confirm fails" to `umpire-phone-fit.browser.mjs`.

**M3. With the lock on by default, a desk "Kết thúc trận" during play now drops the umpire's unsent taps. The desk is not told.**
`live-point-flush-plan.ts:70` resyncs on `MATCH_FINISHED` and drops the whole queue ("Đã bỏ N điểm chưa gửi"). With the old default (off) those taps were accepted. With the new default, a desk mis-click, or a desk finish while the phone is offline, loses points that were played before the finish. The desk confirm (`match-finish-button.tsx:33-35`) and the organiser guide (`docs/huong-dan-ban-to-chuc-lich-va-truc-tiep.md` §5, "Lưu ý") only say "Bàn sẽ hiện là trống". This is the owner's decision, but the people pressing the button should know.
Fix:
- Add one line to the organiser guide §5, for example: "Khi đang bật khóa (mặc định), điện thoại trọng tài sẽ không ghi thêm điểm cho tới khi bấm Hủy kết thúc; các điểm chưa gửi kịp sẽ bị bỏ."
- Extend the desk Popconfirm description the same way.
- Optional, better: on `MATCH_FINISHED` the phone keeps (holds) the queue instead of dropping it, and resends after "Hủy kết thúc". This is a bigger change, so a follow-up is fine.

## Low

**L1. Stored `false` row.** If any deployed DB has the key saved as `false` (someone toggled it after phase 07), the new default does not apply there. Add a deploy/runbook line: "check `SELECT value FROM "AppSetting" WHERE key='liveScoring.refuseTapsAfterFinish'`; delete the row (Settings → Đặt lại) to follow the new default."

**L2. The e2e never exercises the absent-row default.** `live-point-finished-lock.e2e-spec.ts:43-44`: the "setting on (default)" case upserts `true`. Use `kit.prisma.appSetting.deleteMany({ where: { key: KEY } })` there, so the test proves the default (DB absent row -> 409). The shared unit test only checks `defaultValue`.

**L3. Stale comment.** `apps/api/src/modules/live-scoring/live-point.service.ts:87` says "Opt-in (setting)". It is now on by default. Use "Setting (on by default)".

**L4. The browser fake defaults to the old behaviour.** `umpire-point-support.mjs:13` has `lockAfterFinish: false`, so every umpire browser spec except the lock/fit ones runs with the non-default setting. Flipping it is optional. If it stays, add a comment ("mirrors setting off; production default is on").

**L5. The checklist and report numbers differ.** The checklist says columns shrink to "about 37%" at 360x640. They are 250px = 39%. The 37% test floor (236.8px) is fine, with 13px headroom. Wording only.

**L6. Short desktop windows and landscape phones.**
- `max-height:700px` also hits laptop browsers (1280x650 viewport). Probe: compact gaps, 260px columns, no scroll. That is harmless and arguably better.
- Landscape 640x360 / 740x360 still scrolls (606/608 vs 360). This was already the case before (60vh landscape rule), is out of spec, and is not a regression. The landscape rule still wins over the media block (later in the file).
- `.side:disabled .plus { display:none }` only applies on short screens, so the "+" hint behaves differently on 390x844. Cosmetic.

## 40% -> 37% relaxation
It is justified. The spec now requires no scroll at 360x640, and with the 88px slot (which M1 shows is still in force) the columns measure 39%. The assertion does not hide a regression: 390x844 still asserts 40% in both specs, and the new fit spec asserts that the columns are the tallest buttons and at least 96px beside the banner. If a later change makes M1's rule effective, the columns would rise to about 44%, but only by risking the shift described above.

## Tap targets / CSS (ui-consistency checklist p04c-2)
- No raw hex. Layout values only, in the one module. Toolbar 56px, finish bar 56px, banner buttons now 48px (were 40px, an improvement). Columns 250 / 151 (banner) / 183 (official). The digits keep a fixed clamp per viewport, so 9 -> 10 does not shift.
- "Status line fixed height, no layout shift": holds in every state the spec lists (column position identical in normal, offline held and finished). It fails only in the M2 path.
- Copy is unchanged and in Vietnamese. Thumb zone: the toolbar stays at the bottom.

## Docs and boss guide
- The guide line (`huong-dan-trong-tai-bam-diem.md:148`) is plain Vietnamese ("cài đặt mặc định; BTC có thể tắt"). There are no AI or tool names and no dev jargon.
- `match-results.md` and the changelog are in sync. The setting description changed and reads well.
- Missing: the organiser guide line (M3).
- Old history entries (roadmap :14, plan.md :48/:75, journal) still say "(tắt)". These are historical, so that is fine. plan.md :75 "bật hay giữ tắt" can be marked as decided.

## Positive
- The flip is minimal: one default, one description, and tests and docs updated together.
- The "off" e2e now pins the setting explicitly.
- The new fit spec checks the states that matter, the 48px rule and column dominance. The phone keeps "Hoàn tác" and "Hủy kết thúc" usable while locked.

## Recommended actions
1. M1: delete the dead 56px rule and fix the comment/report claim.
2. M2: overlay (or banner-embed) the message while `spare`, and add the browser case.
3. M3: one line in the organiser guide §5 and the desk Popconfirm.
4. L2/L3 quick test and comment edits. L1 runbook line.

## Unresolved questions
- Has any deployed DB saved this key (L1)? Only the lead/owner can check prod.
- Should the phone hold taps on `MATCH_FINISHED` instead of dropping them (M3 option)? This is an owner call.
