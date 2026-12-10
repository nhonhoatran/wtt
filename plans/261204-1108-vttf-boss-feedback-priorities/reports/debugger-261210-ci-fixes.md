# CI fixes diagnosis - 2026-12-10

Run: [48362898708](https://github.com/nhonhoatran/wtt/actions/runs/48362898708).
Merge SHA: `ed743f1f2401f47f4c3291021faec8cd921e2711`.
Debugger changed no product source, used no database or shared application ports.

## Exact failures

- API: `apps/api/test/schedule-forecast.e2e-spec.ts:116`, expected timestamp 1796836968401 to be at least 1796838109197.
- Client: `site-theme-font-stability.spec.ts:38`, `vi NATIONAL 390px overview stays in place when its font loads`, both desktop and mobile. Actual content movement 16px, required at most 0.5px.
- Client report: 322 passed, 2 failed, 52 skipped, 0 flaky. 14 font cases were not run after the serial failures.
- Docker, secret-scan and admin desktop/mobile jobs passed.

Anonymous log download returned 403, and anonymous per-step URLs returned 404. API failure was read from the public job annotation. The client ZIP was retrieved from [nightly.link](https://nightly.link/nhonhoatran/wtt/actions/runs/48362898708/client-e2e-report.zip), artifact 16315031479, 41018650 bytes.

Extracted client artifact: `test-results/priority-ci-desktop-261209/client-artifact`.

## API root cause: fixture creates a window crossing the local calendar day

CI ran at 00:22-00:41 in Asia/Ho_Chi_Minh. The fixture assigned today's session date but constructed its start with `now-120min`, or `now-180min` in the final case. The loader correctly reconstructs the stored wall-clock time on session.date: yesterday's 22:xx becomes today's 22:xx, still in the future.

A session stores a calendar date and wall-clock times in the event timezone. The API rejects end<=start; overnight sessions are outside that contract. The fix belongs in the fixture's controlled clock, not a product change to the forecast rule. Root owns the fixed daytime Date and its API validation.

## Linux font reproduction and geometry

Reconstructed the hydrated CI DOM plus 4 CSS and 14 WOFF2 assets from the retained trace, removed scripts, and replayed them offline. Runtime: Debian 12, node 24.15.0 image, Chromium 156.0.8078.129, Playwright core 1.64.1.

CDP identified the actual fallback as `DejaVuSans-Bold` and the loaded font as `BeVietnamPro-SemiBold`. Windows used its Arial fallback and did not reproduce the 390px failure. Linux reproduced the exact CI content top 388px to 372px.

| CSS |390px fallback to loaded|412px fallback to loaded|
|---|---|---|
| Merge baseline |388 to 372, delta -16|368 to 372, delta +4|
| Badge row min40 only |406 to 389, delta -17|386 to 389, delta +3|
| NATIONAL mobile hero line-height 1.5 and metadata column, without min40 |405.5 to 405.5, delta 0|405.5 to 405.5, delta 0|

The 16px baseline displacement came from three measurements:

- Metadata flex row wrapped date and venue: height 36 to 18px, losing 18px.
- Badge grid height 54 to 55px, gaining 1px.
- Stats/footer height 62 to 63px, gaining 1px.

The successful candidate fixes both independent causes: metadata gets stable separate rows, and inherited unitless line-height pins badge/stat line boxes. Candidate heights stayed 58px for badges, 46px for metadata and 65.5px for footer at both widths. Long Vietnamese title and tier labels after font loading fit both viewports without clipping. No fixed height, font-face change, overflow hiding or weaker assertion was used.

## Artifacts and limits

- `test-results/priority-ci-font-261210/replay-linux-results.json`: full before/after child geometry, platform font identities and long-label checks.
- Same directory: `replay.cjs`, `prepare-replay.cjs`, `page.html`, `map.json`, retained CSS/fonts.
- `test-results/priority-ci-desktop-261209/ci-linux-font-bold.ttf`: real DejaVu Sans Bold copied for the reviewer.

This is a Linux offline reconstruction, not a new full CI, API, live SSR, accessibility or all-locale run. Chromium 156 is the locally installed diagnostic browser, not a claim about the CI browser version. Root and reviewer received the proven candidate; root applied the scoped CSS, and tester owns validation of the actual rebuilt app.

Owned diagnostic container `wtt-font-replay-261210` was stopped and auto-removed. No shared service was stopped.
