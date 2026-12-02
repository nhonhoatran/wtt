# P27d UI consistency check: admin W5 formats

Saved by the lead from the verifier's hand-back. Rendered with the mocked fixture at 1440 and 390, 9 states, with no overflow and no page errors.

**Must-fix: none.** Every checklist line (A–D) and the Session 4 decisions are met.

## Nits and lead decisions
1. The lot tag "bốc thăm" is lowercase, while the other 24 admin tags are sentence case. → **"Bốc thăm"** (lead).
2. The place words are written twice (`draw-summary-text.ts` and `draw-labels.ts`). → one source.
3. A UI-side `DEFAULT_ADVANCE = 2` literal. → drop it.
4. A double blank line in `reopen-preview-modal.tsx`. → tidy.
5. The switch extra text does not change when locked. → switch it when locked (lead): "Đã khóa vì nội dung đã có nhánh chính."

## Matched
- **Wizard:** radio options 3 and 4; the best-placed field with its label, extra, min/max, refusal Alert and summary lines; the 3P hint as a warning Alert.
- **Sub-event switch:** placement after "Có vòng loại"; lock behaviour; the list note.
- **Best-placed card:** shared columns; Card/Table setup; spacing 16px under the grid; not-final and empty states; the lot note and the different-sizes note.
- **Bracket:** "Tranh hạng Ba" as a column after "Chung kết", with "Thua #n" sources.
- **Copy:** the drawer copy (P1), the reopen loser wording, and the warning toast pattern.

## Not P27d's
- After a refusal, the wizard summary falls back to the defaults preview (`use-draw-preview.ts`).
- The bracket headers sit at different heights.

## Not evaluated
- Theme colours: the fixture has no theme.
- Drawer, reopen and toast: read from code only.
- The provisional card with rows.
- `/settings` rendering.
