# W4 regression gate (main 2bcfaf0, code 6e328dc)

Saved by the lead from the tester's hand-back; the tester's harness forbids report files.

- HEAD moved to 0af10bd mid-run (docs only).
- No source edits, no commits, `.env` untouched.
- Logs: `test-results/gate-w4-261202/`.
- Gate DB `localhost:5433/kamito_tt_w1p26g_test`, Redis db 12.

**Verdict: GREEN after one env-only rerun (receipt specs). No product bug.**

| Check | Result |
|---|---|
| lint + typecheck `--force` | 18/18 |
| build `--force` | 9/9 (admin chunk-size warning, as in W1–W3) |
| unit: shared · competition · ranking · ui-tokens | 271 · 243 · 36 · 10 |
| unit: worker · client · admin | 128 · 366 · 213 |
| unit: root scripts | 43 pass + 1 declared skip |
| API e2e | 194 files, 1181/1181, 888 s |
| admin browser full (`NODE_ENV=test`) | 193/193, 673 s |
| client Playwright prod, workers=1, desktop + mobile | 217 pass / 6 fail / 33 declared skip. The 6 fails are receipt specs (F1). The receipt file rerun with local storage passed 26/26 |
| admin full-flow desktop + mobile | pass (`cleanupError` null, `envUnchanged` true) |
| `kamito_tt_phase12_test` migrate deploy | 3 W4 migrations applied, at head (29) |
| rollback rehearsal (`kamito_tt_w1p26r_test`) | PASS |
| Lighthouse `/account` | skipped: the runner has no auth (W8 gap) |

## Findings

### F1: receipt specs need private receipt storage
- **Cause:** the local gate env has `STORAGE_DRIVER=s3` and no `S3_INCOMING_BUCKET`. `hasPrivateStorage()` is therefore false, so receipts are off (fail closed, by design) and the upload form is absent.
- **Rerun:** `STORAGE_DRIVER=local UPLOAD_LOCAL_DIR=<run dir>` gives 26/26.
- **CI is unaffected:** its client e2e job sets `STORAGE_DRIVER: local`.
- **Test side:** the `:121` test hangs 90 s on `setInputFiles` instead of failing fast. A guard would push the spec and the world file over 200 lines → W8.

### F2: admin full-flow runner refused a lowercase drive path
- **Cause:** started as `/f/wtt/...`, Node reports `f:\wtt` while vitest reports `F:\wtt`. `full-ui-contract.ts:36` compared with a case-sensitive `startsWith`.
- **Lead fix:** case-insensitive compare on win32 (test harness only), verified by re-running from the Git Bash path.
- **Also:** the runner needs `REAL_TEST_DB_LEASE=full-ui`; its usage line documents it.

### F3: CSP `script-src` eval reports
- 150 reports during the client run, caused by zod v4 JIT (`jitless` not set). The item is already on the W8 list.
- The 4 `img-src` reports came from `example.test` URLs the tests inject.

**Flakes:** none. The W3 patterns did not recur.

## Rollback rehearsal
1. Started at head (29 migrations).
2. Applied the documented rollback SQL from `docs/registration-payments.md` in order P26a → P25a → P23a. Exit code 0.
3. `migrate diff` from the DB to the schema at `f035df1^` came out **empty**. As a control, the same diff against HEAD was non-empty.
4. Deleted the 3 `_prisma_migrations` rows and ran `migrate deploy`: exactly the 3 migrations were re-applied, and the diff to HEAD came out empty.
5. The DB was kept.

## Open
- **Gate env:** give the receipt specs `S3_INCOMING_BUCKET` (≠ `S3_BUCKET`, existence on the test MinIO unconfirmed) or the local driver. → W8, with the fail-fast guard.
- **Lighthouse `/account` auth:** W8, already listed.
- **`pg` `client.query()` DeprecationWarning** in the API e2e log: not new, not compared with 9fd09d4.
