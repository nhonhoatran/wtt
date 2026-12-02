# P30d + P30e UI consistency check (admin, W6)

Saved by the lead from the verifier's hand-back. Both phases rendered at 1440 and 390 (24 scratch screenshot tests). Shots are in the scratchpad `p30de-shots/out/`.

## P30d
- **Must-fix:** the modal Select has no visible label. Every Form.Item in the other 19 admin modals has one. → `label="Trọng tài"`.
- **Nits:**
  - `extra` is wrapped in Typography → pass plain text.
  - `session.umpire.set` sits in the `match.*` block → move it.
  - Help text "Hiện ở trang giải công khai." → "Hiện trên trang công khai.".
- **Matched:**
  - role colours and descriptions;
  - field placement and limits;
  - board card line and button (hidden without `officials.update`);
  - modal pattern;
  - locked fallback;
  - sheet line;
  - audit wording;
  - check-in hidden for UMPIRE.

## P30e
- **Must-fix:**
  1. The umpire name sits at the end of the info line. → put it in `place`, after table and time.
  2. The umpire's empty text claims "no matches assigned" while a filter is active, and the default status filter is "Chưa chốt". → show it only with no filters and status "all".
- **Nits:**
  - The abandon modal title is fixed ("Không đến / Bỏ cuộc") while an umpire gets only "Bỏ cuộc giữa trận".
  - A blocked reopen for CHIEF_REFEREE still shows the reason field with nothing to submit.
  - Missing spaces.
  - The filter has `showSearch` (fine).
  - Hooks are exported from `match-umpire-field.tsx` (file naming; code review).
- **Matched:**
  - drawer field placement and behaviour;
  - the umpire filter (placeholder, width, phone chip; hidden for UMPIRE);
  - foreign-match alert and read-only state;
  - abandon types;
  - force reopen ADMIN-only;
  - the "Sửa lúc … bởi …" line;
  - start button hidden.

## Lead decisions
- **Q1:** both pickers show a role suffix, e.g. "Lan · Trọng tài", because names can repeat.
- **Q2:** the per-match drawer Select keeps only its `aria-label`, as checklist (C) accepts.
- **Not P30:** the `EventSession` entity label and session action labels are missing (P30d adds the entity label per its code review M5). The raw message on a lost session matches the reference modal.
