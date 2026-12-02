# P27d code review: admin format fields, 3P switch, best-placed card, 3P copy

Saved by the lead from the reviewer's hand-back. Worktree F:\wtt-wt\p27d (on main 59bbe36).

**Verdict: approve after I1.** The mocks match the real API shapes on main (checked by reading the source).
- Admin typecheck and lint clean.
- Unit 225/225.
- Browser 41/41 (knockout-formats, score-drawer-hardening, results-refresh).

## Important
**I1: "Bốc lại" on a GROUP draft resets the best-placed count (and the advance) to defaults.**
- The wizard never reads the draft's params, and the API treats a missing count as `body.bestPlacedCount ?? 0`.
- Lead decision: pass the draft's `advancePerGroup`, `bestPlacedCount` and `groupCount` into the wizard and the first preview body. Add a browser case.

## Minor
- **M1:** duplicated place wording, and the comment that justifies it is wrong. Export `bestPlacedPlaceWords` from `draw-labels`.
- **M2:** a 409 on the switch shows only the field error. Also show `message.error` and refetch the overview.
- **M3:** the 3P hint can come from an old preview while an error shows. Compute it only when `!previewError`.
- **M4:** the FIRST_ROUND_REMATCH label repeats "Đã xếp." after the success toast.
- **M5:** mock numbering and refusal text differ slightly from the API. Align them.
- **M6:** `draw-types.ts` is 198 lines; split out the best-placed types.
- **M7:** the "different sizes" note counts withdrawn members.

## Verified
- **Preview and generate:** the body and field limits (max = groups − 1).
- **Hint rule:** matches `assertThirdPlaceFits`.
- **Switch:** disabled while loading and when any MAIN exists; a GROUP-only sub-event stays editable; no false 409 when saving.
- **Best card:** matches `toAdminBestPlaced`. The withdrawn-name "—" fallback cannot be reached, because members are never deleted.
- **Warnings and wording:**
  - FIRST_ROUND_REMATCH is now shown, and so is PUBLIC_REFRESH_DELAYED, which was dropped before.
  - The reopen 'LOSER' wording is right.
  - The drawer copy is right for F, 3P and group matches.
- **Hygiene:** files under 200 lines; no invisible characters.
