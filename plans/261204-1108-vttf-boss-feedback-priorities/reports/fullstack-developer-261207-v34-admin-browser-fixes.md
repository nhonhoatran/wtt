# v34/int admin browser fixes (261207)

Result: 6 affected files 63/63 green; full `pnpm test:admin-browser` 357 pass / 0 fail, exit=0 (log: test-results/gate-v34-261207/browser/01b-admin-browser-rerun.log). Admin lint, typecheck, unit tests (338) pass.

1. Score drawer, 2 primary buttons (APP): match stream-link field (04a) had a small primary "Lưu". Now a default-type button "Lưu link". Commit 1226591.
2. Tie drawer, "Lưu" resolves to 2 (APP + TEST): same stream-link button, fixed by the rename above (tie "Lưu" stays unique, field kept in tie drawer). tie-score-entry textbox count 0 narrowed to score inputs (`input[aria-label^="Ván"]`), as the header link box is legitimate. Commit 1226591.
3. Umpire point spec (APP + TEST):
   - Offline: routed requests are fulfilled by Playwright and ignore context.setOffline; fake now aborts when `server.s.offline` (helper `setNetwork`). Test fix 64b1b11.
   - '11–0' exact text: list item now holds a sr-only "Ván 1: " span; test reads the list name "Các ván đã xong". 64b1b11.
   - 'Mất mạng…' strict-mode: text is mirrored in a sr-only live region; test targets the visible `p`. 64b1b11.
   - 360px deciding banner: success Alert with two large buttons in `action` squeezed message to width 0 (real bug). Buttons moved to `description`. Commit 8143014.
   - Mass 30s goto/reload timeouts: vite dev dependency re-optimisation on first run of new page deps (cold cache), not an app fault; gone on rerun.
