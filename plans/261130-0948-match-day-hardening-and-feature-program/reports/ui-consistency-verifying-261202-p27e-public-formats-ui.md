# P27e UI consistency check: public W5 formats

Saved by the lead from the verifier's hand-back. Rendered on `kamito_tt_w1p27e_test` at 1440 and 390, with print. Worlds: a 4-slot draw with 3P, a 16-slot draw with 3P, and a 32-slot draw with 3P split into print sheets. Shots and metrics are in the scratchpad (`p27e-shots/`).

## Must-fix
1. **Stray connector:** on the last split print sheet the final gets a 12px connector stub pointing at nothing (also on screen when a section has a 3P but no champion).
   - Lead decision: put the 3P `<li>` after the champion.
   - Use `.round:has(~ .round)` (as the code review also found).
2. **Best-placed table at 390px:** the extra "Bảng" column pushes ĐIỂM out of view.
   - Lead decision: on phones the group letter goes inside the name cell; the column stays on wide screens.

## Decided
3. **Distance from the final:** the 3P sits 740px below the final at 16 slots and 1540px at 32.
   - Lead decision: directly under the final card.
4. **Extra gap on phones:** 32px above the 3P. Reset it.
5. **Chip summary:** it counted the 3P ("Vòng 2/3").
   - Lead decision: count real rounds only; the 3P chip shows no n/total.
6. **Reading order:** fixed by (1).
7. **Note order:** align with the admin card. The provisional note goes above the table.
8. **Missing JSX spaces:** fix.

## Matched
- **Groups page:**
  - card, head and h3;
  - shared row cells;
  - qualified mark and legend;
  - provisional, mixed-size and by-lot notes;
  - captions (13 of 13);
  - copy in vi and en.
- **Bracket:**
  - the 3P in the final's column, with its own h3 and no connectors;
  - the phone chip with `aria-current`;
  - next-round cards;
  - the champion unchanged;
  - print sheets keep the 3P with the final.

## Not evaluated
- The 3P match page.
- A multi-section draw with a 3P.
- A keyboard walk.
- Contrast.
- Real paper.
- The phone bracket in English.
