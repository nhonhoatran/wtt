# W8 regression gate — 2026-12-04

Main HEAD 3ef3f2b (base af3e7ed; 15 commits after base = 14 picks + 362c9dd). Tree unchanged start→end, no fixes committed, no product edits. Verdict on 3ef3f2b: **NOT GREEN** (BLOCKED). **Verdict on 2646eaa (rerun, see section below): layers 3 and 4 GREEN**; layers 1, 2, 5, 6, 7 were green on 3ef3f2b and not rerun on 2646eaa (fix touched client only). Layers 1, 2, 5, 6, 7 green; layer 3 red after rerun (two different flake-class failures, each green in isolation); layer 4 red with 6 deterministic receipt-upload failures (product suspect, stopped per spec).

## Envs
- Gate DB `kamito_tt_w1p07g_test` (localhost:5433, Redis 9), 32 migrations, env sourced from `test-results/261130-w1-p07g/test.env`. `pnpm db:print-target` confirmed. `NODE_ENV=test` for admin browser. No `.env` present; `S3_IMPORTS_PRIVATE` not set.
- Full-flow DB `kamito_tt_phase12_test` (runner hard-codes it): `prisma migrate status` = 32 found, up to date (no deploy needed).
- Login limiter: `auth.login.ipMaxAttempts` on gate DB, old = no row (code default 5), new = 500 (range 3–1000). Full-flow DB not changed (ran at default 5, passed).
- Client Playwright: `STORAGE_DRIVER=local CSP_MODE=enforce E2E_NEXT_MODE=start E2E_API_MODE=dist E2E_WORKER_MODE=dist CI=1 PUBLIC_REVALIDATE_SECONDS=60 MATCHDAY_REVALIDATE_SECONDS=30 CLIENT_INTERNAL_URL=http://localhost:3001 pnpm --filter @kamito/client test:e2e --workers=1 --retries=0`.
- Logs: `test-results/gate-w8-261204/` (numbered per step; `06b`, `10b`, `06c`, `06d` are reruns/isolation).

## Results
| # | Item | Result |
|---|---|---|
| 1 | lint + typecheck `--force` | 18/18 green |
| 1 | build `--force` | 9/9 green (admin chunk-size warning as W7) |
| 2 | root turbo test | 13/13 tasks green. API 1414 pass, 2 skipped (1 file: `draw-placement-timing`, opt-in `runIf(API_TIMING=1)`, declared); shared 337 (W7 320); ranking 43 (43); competition 386 (366); client 382 (380); worker 137 (128); admin 273 (243); ui-tokens 10 (10). All ≥ W7. |
| 2 | `node --test "scripts/**/*.test.mjs"` | 46 tests: 45 pass, 1 declared skip (W7 43+1). |
| 2 | W8 focused specs | All 11 API W8 spec files discovered by vitest (235 files = 234 pass + 1 skip). Engine, shared, worker, client-unit, scripts, admin browser files covered by their package globs (not individually listed in logs). |
| 3 | `NODE_ENV=test pnpm test:admin-browser` | **RED**. Run 1: 285 tests, 284 pass, 1 fail. Run 2 (rerun): 285, 284 pass, 1 fail (different test). See Flakes. |
| 3 | admin full-flow desktop | pass, exit 0, owned fixtures cleaned |
| 3 | admin full-flow mobile (`--skip-build`) | pass, exit 0, owned fixtures cleaned |
| 4 | client Playwright prod, desktop+mobile | **RED**. 241 pass, 6 fail, 27 declared-type skips (error-tracking env-gated, plus viewport/project skips in 4 more spec files). Run once; isolated rerun of `registration-payment.spec.ts`: 20 pass, same 6 fail. |
| 5 | `prisma migrate status` gate DB | 32 migrations, up to date. `git diff --stat af3e7ed HEAD -- packages/db/prisma/migrations` empty. |
| 6 | `API_TIMING=1 vitest run test/draw-placement-timing.e2e-spec.ts` | 2/2 pass. TIMING placement: 483 ms median (502 statements, 96 entries / 24 groups). assignBestPlaced: 0.2 ms median (slots 8, groups 24). No threshold. |
| 7 | `check-group-standings-drift.mjs` (read-only) | exit 0. Drift 0, errors 0, **groups checked 0** (see Gaps). |

## Fixes
- None. No test-only fix needed; no product change; no commits. Tree `3ef3f2b` before and after (only lead's pre-existing plan edits in `git status`).

## Failures
**Layer 3 (admin browser), run 1:** `tie-score-entry.browser.mjs:132` "a team group card titles the name column…". Error: `page.goto: net::ERR_NO_BUFFER_SPACE` on local `127.0.0.1` navigation. Socket buffer exhaustion, environmental; not an assertion.

**Layer 3, run 2 (rerun):** `registration-questions.browser.mjs:11` "the editor lists, adds, reorders and removes questions…". `expect(getByText('Câu hỏi đăng ký')).toBeVisible()` timed out at 5 s. Label is in `apps/admin/src/resources/events/event-registration-window-field.tsx:74`, not touched by W8. Timing under load suspected.

Isolated reruns (single file, same env): `registration-questions` 4/4 pass (`06c`), `tie-score-entry` 8/8 pass (`06d`).

**Layer 4 (client Playwright), 6 failures, identical on full run and isolated rerun** (desktop and mobile):
- `registration-payment.spec.ts:93` "receipt: a small image is sent and recorded…"
- `:106` "receipt: a 4000x3000 noise photo is downscaled…"
- `:121` "receipt: sending after BTC already confirmed shows the not-awaiting copy"

Symptom: after upload, card never shows "Đã gửi ảnh lúc"; alert `Không gửi được ảnh này. Hãy chọn ảnh khác.` (`vi.json` key `RECEIPT_INVALID`). The receipt POST never leaves the browser (trace `1-trace.network` has no receipt request).

Trace console error (trace `1-trace.trace`): `Loading the image 'blob:http://localhost:3001/…' violates the following Content Security Policy directive: "img-src 'self' data: https:". The action has been blocked.`

Suspected chain:
- `apps/client/src/lib/public-account/receipt-downscale.ts` `decodeImage()` loads the picked file via `<img src=blob:…>`.
- `apps/client/src/lib/content-security-policy.ts:34` `img-src` has no `blob:`.
- Under `CSP_MODE=enforce` the decode fails, `downscaleReceipt` returns null, and the form shows the alert.

Default mode is `report-only` (opt-in enforce), so the defect shows only under enforce (the gate's P14 override).

Owner routing: receipt upload client path (`ba55221`, not W8) and CSP config (`5830c9c`, not W8). W8 `58bdf67` (P39) changed the spec/helper files but no client src for this path.

## Flakes
1. Admin browser: `tie-score-entry` ERR_NO_BUFFER_SPACE (run 1), then `registration-questions` toBeVisible timeout (run 2). Each isolated green. A red full rerun counts as failure, so layer 3 stays RED until a clean full pass.
2. None in layer 2 (no flake reruns needed), layer 4 receipt failures are deterministic, not flaky.

## Gaps (not counted as passed)
- Layer 3 has no clean full pass; isolated greens do not count.
- Drift check ran against a gate DB with 0 groups, so it proves exit path and read-only operation, not drift freedom. A populated DB (e.g. full-flow or seeded world) is needed for a real drift count.
- Client skip list not verified spec-by-spec beyond error-tracking env gating (27 skips across 6 files).
- Client Playwright fixture cleanup (worlds/registrations left by the run) not verified; no cleanup counter in this layer.
- W8 focused specs not individually confirmed in logs (default reporter hides passing file names); confirmed via vitest discovery for API only.
- Layer 4 was not re-run end-to-end after the receipt failure; the suite result is 241/6/27 on one run.

## Unresolved questions (answered on 2646eaa)
1. Why W7 passed and W8 failed the receipt tests: lead diagnosis: W7 ran client Playwright in report-only CSP (content-security-policy spec skipped in the W7 log), so the pre-existing `blob:` decode in `receipt-downscale.ts` was never blocked. W8 ran `enforce` as CI does, and the blob decode was blocked. Fixed on main by 2646eaa (`img-src 'self' data: blob: https:`, unit test, deployment-guide note). Verified by the rerun below.
2. Is CSP enforce a production target? Ops decision per `docs/deployment-guide.md` (enforce is opt-in; staging acceptance pending). CI runs enforce, so enforce is the tested config. Owner decides when to flip production.
3. Layer 3 rerun question: resolved. Full admin browser pass on 2646eaa, 285/285 on the first run. Earlier reds were on 3ef3f2b (ERR_NO_BUFFER_SPACE, then a 5 s locator timeout), each green in isolation, likely load from parallel dev work per lead.
4. Owner of the receipt blob/CSP fix: resolved by lead, 2646eaa.

## Rerun on 2646eaa

Tree: main HEAD 2646eaa (`fix(client): allow blob: images in the CSP so receipt downscale works under enforce`). Same envs: gate DB `kamito_tt_w1p07g_test`, `auth.login.ipMaxAttempts` still 500 (read-back verified, not changed in this rerun; old value 5 = code default, new 500 set on 3ef3f2b run). No commits, no env edits. HEAD unchanged at end. Ports 3000/3001/3421/3422 free after runs.

| # | Item | Result |
|---|---|---|
| a | `pnpm turbo run lint typecheck build --filter=@kamito/client --force` | 6/6 tasks green (`r2-01`) |
| a | client unit tests (`pnpm --filter @kamito/client test`) | 64 files, 383/383 pass (was 382; +1 new blob CSP test) (`r2-02`) |
| b | client Playwright prod, desktop+mobile, `CSP_MODE=enforce`, `--workers=1`, `--retries=0` | **GREEN**. 247 pass, 0 fail, 0 flaky, 27 skipped. Skips in the same 6 files as before (error-tracking env-gated; viewport/project skips elsewhere). Single run, no rerun needed. (`r2-10`) |
| c | `NODE_ENV=test pnpm test:admin-browser` (full) | **GREEN**. 285 tests, 285 pass, 0 fail, 0 skipped. Single run, no rerun needed. (`r2-06`) |

The 6 receipt tests in `registration-payment.spec.ts` that failed on 3ef3f2b pass on 2646eaa within the full layer 4 run.

Remaining gap: layers 1 (full root), 2 (root `pnpm test`, scripts), 5 (migrate status), 6 (API timing), 7 (drift) ran on 3ef3f2b and were not rerun on 2646eaa. The fix changes client code only, so these are unaffected by the diff, but a strict tree-level gate would rerun root `pnpm test` on 2646eaa. Owner decision.

Gate for W8 at 2646eaa: layers 3 and 4 green; the rest green on 3ef3f2b with a client-only change since.
