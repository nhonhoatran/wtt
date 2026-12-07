# V3 + V4 + 40e integration gate (v34/int)

Branch v34/int = main f8b13d7 + w8/p40e + v3/03a–03c + v4/04a, 04c-1, 04b, 04c-2. Logs: `F:/wtt/test-results/gate-v34-261207/`.
Gate run on ce97d7e→fada986; admin browser rerun on d72df4d after fixes.

## Result: GREEN

| Layer | Result |
|---|---|
| migrate deploy (p07g, public-account `_test`) | 5 new migrations applied, up to date |
| lint / typecheck / build (forced) | exit 0 |
| root test (forced, all packages incl. API e2e) | 13/13 tasks |
| admin browser, first run | 334/357 (23 red) |
| admin browser, rerun after fixes | 357/357, exit 0 |
| admin full-flow desktop / mobile | exit 0 / exit 0 |
| client Playwright (prod build, CSP enforce) | 270 passed |

## Fixes made for the 23 reds (report fullstack-developer-261207-v34-admin-browser-fixes.md)
- 1226591: 04a stream-link "Lưu" was primary in shared drawer header → secondary "Lưu link" (one primary per bar; tie drawer "Lưu" unique again).
- 8143014: umpire "decided" banner collapsed at 360px → buttons moved under the message.
- 64b1b11: umpire spec (never run before) — offline mock aborts routed requests, reads game list and visible status line.

## Other items in this batch
- 48365d9: optional PLAYER_IDENTITY_* pass-through in docker-compose (api + worker) and .env.example.
- f819d63: 04c-2 N1 (tap lost during first send after reload) fixed + re-reviewed READY.
- DETAIL_KEYS merge conflict resolved keeping `state` and `playerCode`.

## Known / accepted
- 04c-2 Lows N2, N3, N5 and planAfterError prefix note (wrong notice only, no tap loss).
- Cold Vite cache may time out first umpire spec run (warm runs fine).
- Live poll budget in-memory per instance.
- No Vietnamese umpire/organizer guide yet.

## Unresolved questions
- Owner OK to merge v34/int into main and push?
- Write umpire/organizer guide now or later?
