# P26b UI consistency check: registration questions

Saved by the lead from the verifier's hand-back; the verifier's harness forbids report files.

**Scope**
- Compared against `ui-consistency-checklist-w4.md` §(E), §(B):54, copy rows E and "B, E", and the "Final copy" section.
- Compared against neighbouring pages.
- **Admin:** mocked spec 3/3; screenshots at 1440 and 390 px.
- **Client:** checked from code only. It was not rendered, because the client e2e needs the DB.

## Must-fix
1. **88px gap above "Câu hỏi đăng ký".**
   - **Cause:** the two empty 32px `ServerErrorSlot` items at the end of `RegistrationWindowField` (event-registration-window-field.tsx:75-76) now sit between the window field and the new item (event-form-sections.tsx:111-114).
   - **Fix:** keep the slots last in the card.
2. **A refused YES_NO answer shows no message.**
   - **Cause:** registration-question-fields.tsx:96-102 computes `error` but never renders it, and the form-level alert is hidden while `answerErrors` is set (registration-form.tsx:85).
   - **Case:** BTC makes a known yes/no question required while the form is open. Nothing shows on screen, and the label still says "(không bắt buộc)".
   - **Fix:** render the error under the tick with `aria-describedby`, and refresh on any answer refusal from the API.
3. **Audit label reuses another tab's name.**
   - "Xuất danh sách đăng ký" reuses "Danh sách đăng ký", the entries tab, which has 6 uses.
   - The sibling labels all say "… đăng ký trực tuyến" (audit-log-labels.ts:81-84).

## Nits
4. **Row border is hand-written.** The neighbours write it with tokens: `${token.lineWidth}px ${token.lineType} ${token.colorBorderSecondary}`.
5. **Row buttons:** remove needs `size="small"`, and ↑/↓/remove should be grouped in `<Flex gap={2}>` (nav-items-setting-editor.tsx:152-156).
6. **Question input has no placeholder.** Use `placeholder="Nội dung câu hỏi"`.
7. **Rows have no visible number,** yet the list error says "Câu hỏi {n}: …". Show `{n}.` as secondary text in each row.
8. **Remove is named differently from the arrows.** It says "Xóa câu hỏi {n}" while the arrows say "Đưa lên: {name}". Use the same name on all three (the spec at :39 must change too).
9. **Two wordings for one error.** "không chứa ký tự lạ" (:27) should become "ký tự không hợp lệ", the project's wording (shared `UNSAFE_TEXT_MESSAGE`).
10. **Modal label column gets squeezed by long answers.** Give the label a fixed width, e.g. `styles={{ label: { width: '40%' } }}`.
11. **Client card loses paragraph line breaks.** Add `white-space: pre-line` to the answer `dd`; the admin already uses `pre-wrap`.
12. **Options TextArea has no `maxLength`.** 18 of the 19 other TextAreas have one.
13. **`Descriptions items` instead of children.** Optional; keep as is.
14. **Answer errors are dropped when the partner is refused too.** `registration-actions.ts:44` returns `partnerInvalid` before answer errors are attached.

## Not P26b's
- All rows turn red when one row is invalid. The social-links editor behaves the same way.
- The list label points at no input id. The sortable list does the same.

## Matched
- **Admin:** placement, row layout, type Select, Switch, options TextArea, add/limit copy, answers `Descriptions`, and "Xuất Excel" (same as entries-toolbar).
- **Permissions:** both require `tournaments:update`.
- **Copy:** all E rows and the "B, E" row.
- **Client:** field types reuse AuthField, AccountSelectField and the consent tick; the optional suffix is shown; no new CSS.
- **Privacy:** answers go only to the registrant (`byMe`) and to BTC.

## Questions and the lead's answers
1. **Should the editor show only while the registration window switch is on?**
   - Yes. Questions do nothing while online registration is off, and "Hạn chuyển khoản" in the same card hides the same way.
   - The values are kept while hidden, because antd `preserve` defaults to true.
2. **How should fix 1 be done?**
   - Render the questions item inside the window field's enabled block (as children), before the error slots.
   - That fixes the gap and Q1 in one change.

## Re-check after the fix round
- **Fixed:** #1–#12 and #14.
  - The gap now measures 24px at 1440 and 390.
  - The switch hides the editor while it is off.
  - The card bottom is the same as HEAD.
  - The modal labels wrap over 2 lines, not one word per line.
- **Left as is:**
  - #13 (`items` prop), which was optional.
  - Every row turning red when one row is invalid: family behaviour.
- **New nits, both queued for the last round:**
  - (1) `event-create.tsx` still uses Refine's default error mapping, so API question errors on create do not reach the field.
  - (2) The "Câu hỏi {n}" list is not sorted by number.
