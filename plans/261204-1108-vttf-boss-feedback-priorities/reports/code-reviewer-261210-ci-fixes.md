# CI fixes review - 2026-12-10

Final local review: approved, 9.5/10, with no critical or blocking finding. Reviewed the API fixture and NATIONAL mobile hero changes against main `ed743f1f2401f47f4c3291021faec8cd921e2711` for failed CI run [48362898708](https://github.com/nhonhoatran/wtt/actions/runs/48362898708).

- API fixture: `vi.setSystemTime` runs before fixture creation at 11:00 in the event timezone. The installed Vitest implementation changes Date/Temporal only when fake timers are not otherwise enabled, leaving server and network timers live. The other-day case is April 30, distinct from the fixed May 1 date. The final cleanup restores real time in `finally`. The final related API suite passed 17/17 across three specs.
- Initial CSS candidate: rejected as a fix for the observed CI failure. Reserving a 40 px badge row does not address metadata wrapping. The debugger's actual Linux replay reproduces content top 388 -> 372 before the candidate, then 406 -> 389 with the candidate. Metadata changes from 36 px to 18 px, while the badge row and footer each gain 1 px. Evidence: [Linux replay JSON](../../../test-results/priority-ci-font-261210/replay-linux-results.json).
- Final CSS: `line-height: 1.5` on `.hero` and `flex-direction: column` on `.meta`, scoped to NATIONAL screen widths below 768 px. Numeric inherited line height stabilizes tier/type and statistic labels; metadata keeps date and place on separate rows. Existing explicit heading, summary and statistic-value line heights continue to apply. Content can grow without a fixed height or clipping. The rejected minimum-row rule is absent from the final diff.
- Related account forecast test: reviewed the LIVE queue branch. Its predecessor already clamps `liveEnd` to now independently of the session-running clamp, so it does not demonstrate the all-SCHEDULED midnight failure. No duplicate defect is asserted.

The replacement passed the debugger's actual Linux replay at 390 px and 412 px: content top 405.5 -> 405.5, delta 0, with long labels fitting and no clipped element. This reviewer read the resulting JSON directly.

## Final verification addendum

Independently read the retained logs and JSON attachments from [run04](../../../test-results/ci-fixes-261210/run04/summary.json) and [run05-tail](../../../test-results/ci-fixes-261210/run05-tail/summary.json). Both runs retained identical start/end hashes matching the reviewed sources: API `188de795d60b9cea51af272f41028d4a1dbe34130627b28744bed24b1c557886`, CSS `5c0dd224ef45647d7299b455a6d46fe64ef283d6f4997329998b8769530692ab`.

- API/client typecheck and lint exited 0. Production API/worker/client build passed all eight uncached tasks. Related API tests passed 17/17 and theme/PWA unit tests passed 40/40.
- Production theme browser suite passed 37 cases, with one intentional duplicate mobile Lighthouse skip and no failures or retries. All 16 native font attachments showed delta 0, no overflow, and the expected unloaded-to-loaded font transition. The reviewer inspected Vietnamese and English 390 px long-label screenshots; the hero remained readable.
- All eight supplementary fallback diagnostics passed. The six current-CSS cases had delta 0 across native, absent-Arial and DejaVu fallback modes on both projects. The two recorded pre-fix cases retained a 4 px shift. This diagnostic supplements the separate actual Linux replay that reproduced the exact 16 px CI failure.
- NATIONAL accessibility passed four cases covering 72 route/locale/viewport audits with zero axe violations. Four live-score axe attachments also had zero violations.
- NATIONAL bracket print attachments covered eight A4/A3 PDFs; all 14 names in each attachment fit without clipping. Offline print tests passed 9/9.
- Nine Lighthouse reports scored performance 95-99 and accessibility/SEO 100. Maximum CLS was `0.0005922764780297`.

Run04 stopped at the supplementary diagnostic because its temporary config loaded as CommonJS. Run05-tail corrected the runner module context and completed the remaining diagnostics, accessibility and print checks with exit 0, using the same reviewed source hashes. This was a harness issue; no product source changed between the runs.

The two fixes are approved for commit and push. CI on the resulting commit remains the integration gate; staging and physical-device acceptance are outside this local review.

`git diff --check` and the repository invisible-character guard passed during review. No API route, auth policy, dependency or schema changes are in scope. Adversarial subprocess review was skipped under the skill's two-file, under-30-line scope gate; boundary checks were performed directly.
