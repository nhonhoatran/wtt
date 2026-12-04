# Code review — P01d group size cap 20 (commit f601894, branch v1/p01d)

Score: 8.5/10 · Verdict: approve, with I1 fixed in-phase or tracked before V1 lands.

## Verified
- Every path refuses a largest group > 20. `groupSize` > 20 is refused by the DTO. With `groupSize` ≤ 20, `ceil(n / ceil(n/s))` ≤ s ≤ 20. An explicit `groupCount` is caught by `assertGroupFormat`, which uses the resolved count and runs before the engine in `draw-params.service.ts:87-95`, so preview and generate both get Vietnamese `GROUP_TOO_LARGE`. The engine has two last guards: `previewDraw` and `groupSizes`, which `allocateGroups` calls in `draw-planner`. Swaps keep group sizes, and nothing else writes `GroupMember`.
- Boundaries checked: 20/1 passes, 21/1 is refused, 40/2 passes, 41/2 is refused. `splitEvenly` puts the bigger groups first, so `sizes[0]` is the largest (`bracket-size.ts:31-33`). The new check sits before the early return for small groups. A group cannot be both too small and too large, because sizes differ by at most 1.
- Stored settings stay valid: the old range was 3..16, the new one is 3..20, and the default stays 4. The settings page reads min/max from the registry (`settings-field.tsx:36,84`).
- The new tests fail on base 3ef3f2b: `groupSizes(21,1)` returned `[21]`; setting max 16 rejected 20; the admin import of `MAX_GROUP_SIZE` was missing; the e2e test got 200 on base.
- Test runs: engine 389/389, shared 339/339, admin 274/274; API unit + draws/draw-formats e2e 42/42 (DB w1p34b).
- No unrelated changes and nothing deleted. Every touched source file is under 200 lines (the e2e spec was 334 lines before this commit). The docs line is accurate.
- InputNumber max (antd 5.29.3 / rc-input-number `triggerValueUpdate`): typed 21 shows out-of-range styling and fires no onChange, so the form keeps its last valid value. On blur or Enter it is clamped silently to 20. There is no field error. This matches the checklist.

## Important
- **I1 Redraw dead-end when a draft's group count now makes a group > 20.**
  - Where: `apps/admin/src/pages/event-hub/draw-panel.tsx:46-48` and `apps/admin/src/pages/event-hub/draw-wizard.tsx` (params form gated by `current === 'params' && defaults && …`).
  - What happens: "Bốc lại" seeds the first preview with the draft's `groupCount`. Examples: a draft of 40 entries in 2 groups gets one more confirmed entry, or a draft from before deploy already has a group of 21+. The first call then returns 422 `GROUP_TOO_LARGE`. `defaults.data` stays undefined, so the params form never renders and only the red Alert shows. The spec's mitigation ("BTC raises group count") cannot be reached from the wizard. The only way out is deleting the draft, which needs `tournaments:delete`.
  - Background: other refusals already dead-end the wizard this way, but this commit adds a new and realistic trigger.
  - Fix options:
    - (a) In `use-draw-preview`, when the seeded call fails and a seed was given, retry with `{ kind }`; or render the form from the seed values so the user can edit.
    - (b) In `draw-panel`, leave out `groupCount` when `ceil(confirmedEntries / groupCount) > MAX_GROUP_SIZE`.

## Nits
- N1 `ui-consistency-checklist-p01d.md`: every box is still unticked. Step 9 (verify desktop and mobile) has no evidence. Tick the boxes or note that it is deferred.
- N2 `apps/api/test/draws.e2e-spec.ts:274-284`: the DTO max is only exercised on preview. Generate shares `paramFields`, so this is low risk; one `generate(..., { groupSize: 21 })` assertion would pin it.
- N3 Engine refusal uses `INVALID_PARAMS`, while the API uses `GROUP_TOO_LARGE`. This follows the spec (no new engine code). The English engine text only shows if the API check is ever bypassed.

## Unresolved
- Should I1 be fixed in P01d or tracked with the other wizard dead-end (P27c finding)?

**Status:** DONE_WITH_CONCERNS
**Summary:** The cap is correct on every API and engine path, with no off-by-one, Vietnamese text reaching the wizard, and settings still valid. The new tests are meaningful and pass. One wizard redraw dead-end (I1).
**Concerns/Blockers:** I1 (the mitigation in the spec cannot be reached from the wizard for an oversized draft).
