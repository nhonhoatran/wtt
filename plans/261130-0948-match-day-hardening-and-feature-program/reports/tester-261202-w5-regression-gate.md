# W5 regression gate (main 566d769; W5 code 6b141bf..0289ca3 + 7fb5a7c)

Saved by the lead from the tester's hand-back.
- No source edits, no commits, `.env` untouched.
- Logs: `test-results/gate-w5-261202/`.
- Gate DB `kamito_tt_w1p27g_test` (Redis db 12), 30 migrations, up to date.

**Verdict: GREEN, no product bug.**

| Check | Result |
|---|---|
| lint + typecheck `--force` | 18/18 |
| build `--force` | 9/9 (admin chunk-size warning, as before) |
| unit: shared · competition · ranking · ui-tokens | 271 · 352 · 43 · 10 |
| unit: worker · admin · client | 128 · 225 · 371 |
| root turbo test (incl. API vitest, 205 files) | 13/13 tasks; API 1244/1244; root scripts 43 + 1 declared skip |
| client `test:print` (fixed in P27e) | 9/9 |
| admin browser full (`NODE_ENV=test`) | 202/202 |
| client Playwright prod, workers=1, desktop + mobile, `STORAGE_DRIVER=local` | 225 pass, 0 fail, 33 declared skip |
| admin full-flow desktop + mobile (uppercase path) | pass; cleanup ok; env unchanged |
| rollback rehearsal (`kamito_tt_w1p27r_test`) | PASS |

## Rollback rehearsal
- **Pre-flight queries:** all 0.
- **Rollback:** the documented SQL (`docs/architecture-data-and-media.md` "Migration W5") plus the enum swap ran OK.
- **Diff to the pre-W5 schema (9550079):** empty. As a control, the diff to head showed the full W5 delta.
- **Redeploy:** after deleting the migration row, `migrate deploy` re-applied only W5, and the diff to head was empty.

## Timing (engine level, 20 seeds, size 128)
| Shape | Median | Max |
|---|---|---|
| 26 groups × 3 places + 25 best | 81 ms | 182 ms |
| 26 × 3 + 0 best | 1 ms | — |
| 26 × 2 + 25 best | 0.4 ms | — |

The API round trip and `assignBestPlaced` were not measured.

## F1 (test harness)
- **Symptom:** the full-flow cleanup seed refused a lowercase drive path (`full-ui-cleanup.seed.ts:79-81`). The realpath comparison was case-sensitive, so the flows passed but cleanup failed.
- **Fix:** the lead made the comparison case-insensitive on win32, the same as the earlier runner fix.
- **Leftovers:** the two failed-cleanup runs left fixtures on `kamito_tt_phase12_test`, scoped to their run tags `desktop-0104eecd…` and `mobile-6d6bf3bc…`. Kept; they are on a `_test` DB.

## Counts vs W4
- Admin browser: 193 → 202.
- Client Playwright: 217 pass / 6 env fails → 225 / 0.
