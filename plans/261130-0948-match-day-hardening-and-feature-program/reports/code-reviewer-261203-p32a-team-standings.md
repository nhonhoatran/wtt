# P32a code review: team group standings engine
Saved by the lead. **Verdict: APPROVE** (no Critical or Important findings). All 4 implementer deviations are sound.

## Verified
- Individual scoring is a line-for-line move (golden tests unchanged).
- Head-to-head is recomputed among the tied subset (ITTF 3.7.5.4).
- Rubber aggregation, zero-rubber walkover ties and NOT_PLAYED exclusion are correct.
- Checks: 366 engine tests, typecheck, build, API typecheck, invisible-character scan.

## Notes
- **W8:**
  - `compareRatio` treats 0/0 as equal to 3/0, and a single zero denominator as largest. This is pre-existing; under COUNT_PLAYED_ONLY with tie walkovers, a team with 0/0 can outrank one that won everything.
  - A tie walkover under COUNT_PLAYED_ONLY counts no rubbers. Recommend AWARD_REMAINING_TO_WINNER for team rules (the seed uses it).
- **For 32b:**
  - The loader passes only OFFICIAL rubbers numbered 1..n.
  - A DISQUALIFIED rubber maps to RETIRED for scoring.
