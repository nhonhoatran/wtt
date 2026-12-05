# UI verify — P38b admin (roster dialog, entries toolbar, content count column)

Worktree `F:/wtt-wt/p38b`, branch `w8/p38b`, HEAD `847ffa4`, diff `ce62637..HEAD -- apps/admin/src`.
Checklist: `plans/261130-0948-match-day-hardening-and-feature-program/ui-consistency-checklist-p38b.md` (hand-written, no finding-patterns run; its reference lines were rechecked below).
Bound: admin event-hub (`apps/admin/src/pages/event-hub`) plus the admin pages the checklist itself cites; searches over `apps/admin/src`.
Checker: a separate agent, not the author. Calibration with a planted difference is the dispatcher's job and was not part of this brief.

## What differs

```
apps/admin/src/pages/event-hub/team-roster-rows.tsx against roster dialog rows
  captain link, refused write   if the "Bỏ đội trưởng" / "Đặt làm đội trưởng" write fails, focus is not returned.
                                The button is disabled while saving, so focus has already dropped out of it, and
                                after the error toast nothing puts it back. `change()` clears the pending focus in
                                `.catch`, but `useTeamRoster.run()` catches every error and always resolves, so that
                                `.catch` never runs. The pending key stays set until the next captain click.
                                The success path does what rule 2 / the focus comment say. The remove button has the
                                same focus loss already (see below).

apps/admin/src/pages/event-hub/team-rename-form.tsx against inline cancel buttons
  "Hủy"                         now `disabled={saving}`. The other 3 written "Hủy" buttons in admin
                                (add-entry-feedback.tsx:50, reopen-preview-modal.tsx:72,
                                new-profile-review-modal.tsx:87) are never disabled. Three is a count, not a
                                convention (level: count only). The disable has a reason (Esc is also swallowed
                                while saving, so a save that is in progress finishes first). Report only. No fix needed.
```

Nothing else differs. Checked and found matching:
- Rule 2: "Bỏ đội trưởng" is `Button type="link" size="small"` beside the `Tag`, labelled `Bỏ đội trưởng: {name}`, hidden when read-only, disabled while saving.
- Rule 3: the toast goes through the same `run()` → `message.success`.
- Rule 4: the full line is `Typography.Text type="secondary"` with a full stop.
- Rules 6 and 7: the column title and the toolbar map.
- Rule 8: no new literal values, classes or theme entries. The new code has no `className` and no style values.
- Copy: "Bỏ X" / "Đã bỏ X" is how the project names undoing a state ("Bỏ công bố" ×4, "Bỏ hủy", "Bỏ điểm danh", "Đã bỏ công bố"). The aria-label shape `{verb}: {name}` is the same on all three row actions.
- The DOUBLES toolbar "Thêm cặp" is the same word as the doubles submit button (add-entry-form.tsx:97). TEAM already did this ("Thêm đội" on the toolbar and in add-team-entry-form.tsx:73).

## Corrections to the checklist

- **Rule 4 count.** The family has 3 "Đã đủ {n} X." lines, not 2. The one it misses is `settings-editors/nav-items-setting-editor.tsx:62` ("Đã đủ {maxItems} mục."). All 3 are `Typography.Text type="secondary"` with a full stop, so the page still matches. The cited lines `registration-questions-field.tsx:101` and `social-links-setting-editor.tsx:43` are correct.
- **Rule 5 reference.** It points at the wrong place. `entries-tab.tsx` has no focus handling at all (no `focus`, `useRef` or `autoFocus`). The precedents are:
  - for the focused, non-tabbable text: `results/tie-rubber-score-panel.tsx:99` (`Typography.Text ref tabIndex={-1}`);
  - for `role="status"` on a secondary text: `event-hub/registration-code-search.tsx:101`;
  - for moving focus after an add: `team-member-add-row.tsx:27` and `add-entry-form.tsx:30`, both with `setTimeout(() => ref.focus())`.

  The page's pattern matches the first two. None of the 3 full lines in the family has `role`/`tabIndex`; rule 5 records that as agreed, so it is not a deviation.
- **Rule 1 reference.** `entries-tab.tsx:100` is correct (`Escape` + `!defaultPrevented`). The page deliberately uses a different mechanism, `stopPropagation()`, because the Modal does not check `defaultPrevented`. The rule already says so. Precedents for stopping keydown in a row: `results/results-match-columns.tsx:41`, `results/match-start-button.tsx:35`.

## True, but not this task's

- The hint under the content table still says "Bấm số VĐV/cặp để xem…" (`sub-events-tab.tsx:84`), while the column above it now reads "Số VĐV/cặp/đội" when the event has a team. That is two names for one thing on one page. The checklist ("Not changed") keeps the hint as it is. The same paragraph has a literal `marginTop: 12`, which was already there.
- `entries-toolbar.tsx:9` doc comment still says the label is "Thêm VĐV" or "Thêm đội". The file is owned by VTTF 02a and the comment is not visible to the user.
- The remove (✕) button in the roster rows also loses focus when its row goes away or its write fails. That was there before this phase.
- In the audit log, clearing the captain shows up under `team.captain.set` "Đổi đội trưởng" (`audit-log-labels.ts:60`). That is acceptable wording and was already there.
- When the team is full and a member is removed, the add row comes back with `autoFocus` and takes focus. That was there before this phase.

## Not evaluated

- **Nothing was rendered.** These need a browser:
  - whether the captain row (number, name, code, Tag, link, ✕) wraps cleanly at the 640px modal width;
  - whether a focus ring shows on the full line and on the captain and rename links after focus is moved to them in code;
  - target size of the small link buttons.
- **Screen reader.** Not checked: whether `role="status"` on a newly mounted element is announced. Moving focus to it should make it read, but this was not tested.
- **Esc inside the Modal.** Not checked whether `stopPropagation()` on the inner Flex stops the Modal from closing. That depends on rc-dialog 9.6.0 (antd 5.29.3) closing from a React `onKeyDown` on its wrapper. I know that from rc-dialog, but `node_modules` was blocked for this checker. No admin test covers Esc in the roster dialog. The same applies to `isComposing` (IME) handling.
- **Contrast.** Not checked. No new colour pairs: every new element uses antd defaults (`type="link"`, `type="secondary"`) already on this dialog.

## Cost

- Pages and regions compared: 3 (roster dialog, entries toolbar, content table count column).
- Project files opened or excerpted: about 18. Searches: about 12. Both are estimates.
- Checker count: 1.

## Re-check — be1a964 (diff 847ffa4..be1a964)

Same checker. Read: the diff, `team-roster-rows.tsx`, `use-team-roster.ts`, the corrected checklist, and `apps/admin/test/browser/team-roster.browser.mjs` (Esc case :93-114, refused-captain case :187-209, full-line case :147-158). I read the specs but did not run them, and I did not run tsc.

### Earlier differences

- **Captain links lose focus when the write fails: resolved.**
  - `run()` now resolves `true` or `false` and still never rejects.
  - `change(own, next, write)` sets the pending focus to `next`. If the write is refused, it switches the pending focus back to `own` and forces a re-render, so the effect focuses the clicked button once it is enabled again. Whether `setSaving(false)` and the re-render land in one render or two, the button ends up focused.
  - The new `else if (!button && !saving)` clears a pending key whose button no longer exists (a row dropped as stale), so no key is left behind.
  - Other callers are unaffected. `run()` has three callers: `removeMember` (passed as `onRemove`, typed `=> void`, so the result is ignored), `setCaptain` and `clearCaptain`, both used only in the rows. No other file calls the hook's `run`.
  - Browser case :187 checks both the set and the clear path for "enabled again and focused".
  - Its "no stale focus" step (focus the rename link, hover a captain button, rename link still focused) is a weak test: a hover need not re-render the rows. The code makes the point anyway, because the pending key is cleared as soon as the clicked button is focused.
- **"Hủy" disabled while saving: left as it is.** It has a reason (see above) and three other buttons are only a count, not a convention. No change requested.

### Checklist corrections: applied

Rule 4 now cites all three "Đã đủ" lines. Rule 5 now cites `tie-rubber-score-panel.tsx:99`, `registration-code-search.tsx:101`, `team-member-add-row.tsx:27` and `add-entry-form.tsx:30`. All four match what I found.

### "Esc inside the Modal not checked": now covered, and a correction to my first report

The browser case "Esc while renaming drops only the draft…" (`team-roster.browser.mjs:93`) has been there since `847ffa4`. I missed it because I searched only `*.test.tsx`. It runs the real antd Modal in a browser and covers all four points:
- **draft dropped:** the input is gone, and reopening shows the saved "Hà Nội A";
- **dialog stays open:** `toBeVisible`, checked after Esc in the name input and again after Esc in the CLB input;
- **focus on the link:** `toBeFocused`, checked twice;
- **second Esc closes:** `link.press('Escape')` → `toBeHidden`, with no writes and no errors.

Still not covered: the IME (`isComposing`) path, and Esc pressed during a save.

The full line is also covered by a browser case (:147-158): it has `role="status"`, gets focus when an add fills the team, and does not get focus when the dialog opens already full. `sub-event-count-title.browser.mjs` covers the count column title.

### Whole set — admin pages of phase 38

38b is the only admin UI in the phase; 38c changed no admin screens. I compared three regions together against the checklist:
1. the "Thành viên · {team}" roster dialog;
2. the add button in the "Danh sách đăng ký" toolbar;
3. the count column of the "Nội dung" table.

- **3 compared, 3 match.** None differ and none are parked.
- **Across the three, one name for one thing holds:**
  - the unit words come from the same maps (`ENTRY_UNIT_LABELS`, `ADD_ENTRY_LABELS` beside it);
  - "đội" is used everywhere a team is meant;
  - the toolbar label and the panel title "Thêm {unit} vào {code}" agree for all three kinds.
- **Cross-page exception:** the hint under the content table still says "VĐV/cặp" while the column can read "VĐV/cặp/đội". It stays under *True, but not this task's*, because the checklist keeps the hint unchanged.

### Still not evaluated after the re-check

Nothing was rendered by me, so these remain unchecked: row wrapping at the 640px dialog width, focus-ring visibility, target size, and whether a screen reader announces the full line beyond what `toBeFocused` / `role` show.

### Cost of the re-check

- 4 files read, 5 searches.
- Running total: 3 regions compared, about 22 files and about 17 searches (estimates), 1 checker.
