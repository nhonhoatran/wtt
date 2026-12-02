# W4 docs pass: P25b and P26b (main 2bcfaf0)

Saved by the lead from the docs-manager's hand-back. Only `docs/**` was edited, and the claims were checked by reading the code on main. No tests were run. The link/anchor check over the 7 files found no new problems.

| File | Lines | What changed |
|---|---|---|
| docs/online-registration.md | 412 → 463 | New "Giao diện đối tác và quyết định (P25b)" and "Giao diện câu hỏi và xuất Excel (P26b)"; NFC and answer-error bullets; privacy line adds the Excel file; limits #1/#12 updated, #13 (double pay) added |
| docs/registration-payments.md | 381 → 384 | Header status; typed-partner pay-once rule and its gap; limit #13; audit label `registration.export` |
| docs/public-site.md | 658 → 676 | New "Đối tác tự nhập và câu hỏi đăng ký (W4, P25b, P26b)" section |
| docs/architecture-data-and-media.md | 216 → 228 | New "Câu hỏi đăng ký và đáp án" section: NFC before trim and why, exports |
| docs/auth-and-rbac.md | 580 → 580 | Audit label; W4 admin table notes. The lead also removed a pre-existing duplicate "## Giới hạn đã biết" heading |
| docs/project-changelog.md | 506 → 533 | New "2026-12-02 — W4 nhóm N và O" entry; states the gate is not yet green |
| docs/development-roadmap.md | 169 → 170 | 2026-12-02 status: all 10 W4 phases on main, gate running |

## Corrections to the hand-off
- The YES_NO type label is "Có / Không".
- The editor sits under the "Đặt thời gian đăng ký trực tuyến" switch, after "Hạn chuyển khoản".
- `labelEn` comes back if the old vi text is typed again.
- The audit label exists now, so the older "chưa có nhãn" notes were corrected.
- Limit #13 (double pay) is confirmed from `assertRoom` in registration-submit.service.ts.

## Not verified
- UI behaviour was read from source only, not run.
- #13 was not reproduced with real requests.
- The NFC rationale was not tested with a real IME.

## Left open
- **Broken link (pre-existing):** `plans/261125-0951-figma-ui-redesign-admin-client/reports/tester-261125-client-figma-regression.md`, linked from 4 docs.
- **Stale header:** the line "Cập nhật: 2026-11-29" in online-registration.md, a historical stamp.
- **Limit #13** (a typed partner who later registers the same pair from their own account on a fee sub-event can pay twice; BTC refunds one) is accepted as a known limit in P25b. Blocking it in the API is a product option for a later wave.
