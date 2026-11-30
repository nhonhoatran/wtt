# P13 backup/restore drill (2026-11-30)

Env: Postgres 17.11 container `wtt-debt-261127-postgres-1` (127.0.0.1:5433), via `wsl.exe -e docker exec` (no local pg tools). Source DB `kamito_tt_w1p13_test` only; fixture rows inserted first (AppSetting 1, User 2, Player 1, AuditLog 1).

## Backup
```
DB target: localhost:5433/kamito_tt_w1p13_test (user: kamito, password hidden)
backup ok: ...\backup-drill\kamito_tt_w1p13_test-20261130-084157.dump (164594 bytes, sha256 3f4e7d204afa..., 25 migrations, 1426 ms)
```
sha256 in manifest == `sha256sum` of file on disk (stream through wsl pipe not corrupted); `pg_restore --list` accepted it.

## Restore --drill into kamito_tt_w1p13_restore_drill_test
Target line: `localhost:5433/kamito_tt_w1p13_restore_drill_test`, typed confirm via `--confirm-target`. Result `verify ok (4293 ms)`.
- `_prisma_migrations`: 25 restored / 25 expected, all finished, none rolled back, names equal.
- Counts (expected == actual, 16 tables): AppSetting 1, User 2, AuditLog 1, Player 1, Event/SubEvent/Entry/Draw/Match/Game/GroupStanding/RankingSnapshot/MediaAsset/PublicUser/PlayerClaim/Registration 0.
- `drill database kamito_tt_w1p13_restore_drill_test dropped`; `pg_database` lookup afterwards lists only `kamito_tt_w1p13_test` (drill DB gone).

## Retention
Second backup with `--keep 1` removed the first dump (+ manifest); directory holds exactly one `.dump` + `.dump.json`.

## Not covered
Non-zero counts for the 12 empty tables (fixture minimal); `.env`/test.env untouched; no other DB touched.
