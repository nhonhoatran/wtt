# Phase 02 — Env, infra, dependencies (Wave 0)

**File ownership:** `apps/api/src/common/config/env-schema.ts`, `apps/worker/src/worker-env.ts`, `apps/worker/src/worker-env.test.ts`, `apps/worker/src/media-worker.test.ts` (base env only), `apps/worker/package.json`, `pnpm-lock.yaml`, `.env.example`, `docker-compose.yml`, `docker-compose.dev.yml`, `.github/workflows/ci.yml`, `scripts/admin-full-flow-contract.mjs`, `scripts/admin-full-flow.test.mjs`

## Context Links
- [researcher §1, §6](../reports/researcher-261128-1309-public-auth-better-auth.md) (secret, Mailpit snippet)
- `docs/code-standards.md` §Cấu hình và biến môi trường, §Thư viện mới
- `docs/deployment-guide.md` §Biến môi trường theo service (doc text is P09's, not here)

## Overview
Priority P1. Status: done 2026-11-28, verified locally (not committed). Docker criteria partly verified: Mailpit answered on 127.0.0.1:8025 during the full run; `docker compose config` not run. Adds every env var, the Mailpit dev/CI service and the nodemailer dependency, so Wave 1 phases never touch shared config files.

## Key Insights
- `PUBLIC_AUTH_SECRET` must differ from `AUTH_SECRET`: it signs cookies and verification JWTs; sharing lets tokens cross instances.
- API already has `PUBLIC_SITE_URL`; worker does not (needed to build mail links).
- `media-worker.test.ts` and `scripts/admin-full-flow-contract.mjs` build full env objects; new required vars break them unless updated here.
- Only the worker talks SMTP. API gets no SMTP vars (creds stay in one service).

## Requirements
Env contract (consumed by 04, 05, 08):
| Var | Service | Rule |
|---|---|---|
| `PUBLIC_AUTH_SECRET` | api | `secretString`; added to the distinct-secrets set (5 values) |
| `PUBLIC_SITE_URL` | worker (new), api/client (exist) | `z.string().url()` |
| `SMTP_HOST` | worker | `requiredString` |
| `SMTP_PORT` | worker | positive int |
| `SMTP_SECURE` | worker | `'true'|'false'`, default `false` → boolean |
| `SMTP_USER`, `SMTP_PASSWORD` | worker | optional; both or neither (superRefine) |
| `MAIL_FROM` | worker | `requiredString` (e.g. `Kamito <no-reply@example.vn>`) |
| `PUBLIC_MAIL_WORKER_CONCURRENCY` | worker | positive int, default 2 |
| `MAILPIT_API_URL` | tests only (worker test, Playwright) | read in test code, not in schemas |

## Architecture
- Dev: Mailpit in `docker-compose.dev.yml` (`127.0.0.1:${DEV_SMTP_PORT:-1025}` SMTP, `127.0.0.1:${DEV_MAILPIT_UI_PORT:-8025}` UI/API), `MP_SMTP_AUTH_ACCEPT_ANY=1`, `MP_SMTP_AUTH_ALLOW_INSECURE=1`, pinned tag.
- CI `build-test`: Mailpit service (`1025`, `8025`) + env `PUBLIC_AUTH_SECRET`, `SMTP_HOST=localhost`, `SMTP_PORT=1025`, `MAIL_FROM`, `MAILPIT_API_URL=http://localhost:8025`.
- Prod compose: api gets `PUBLIC_AUTH_SECRET: ${PUBLIC_AUTH_SECRET:?PUBLIC_AUTH_SECRET}`; worker gets `PUBLIC_SITE_URL`, `SMTP_*`, `MAIL_FROM` (`:?` for required, plain `${VAR:-}` for optional).

## Related Code Files
- Modify: all files in ownership line. Create/Delete: none.

## Implementation Steps
1. Check library: `pnpm view nodemailer version license repository --json` and `pnpm view @types/nodemailer version`. Pin exact versions (repo pins exact). Record license in commit body.
2. `pnpm --filter @kamito/worker add nodemailer@<x>` and `-D @types/nodemailer@<y>`.
3. Pick Mailpit tag: latest stable `axllent/mailpit:v1.x.y` (check Docker Hub/GitHub releases); pin it in dev compose and CI.
4. API `env-schema.ts`: add `PUBLIC_AUTH_SECRET: secretString`; extend distinct set and message.
5. Worker `worker-env.ts`: add vars above with superRefine for user/password pair.
6. `worker-env.test.ts`: required SMTP vars missing → error names var; user without password rejected; `SMTP_SECURE` parsing. Update `media-worker.test.ts` base env with the new required vars.
7. `.env.example`: placeholders (`PUBLIC_AUTH_SECRET=replace-with-32-plus-random-bytes-public-auth`, `SMTP_HOST=127.0.0.1`, `SMTP_PORT=1025`, `MAIL_FROM=...`, `MAILPIT_API_URL=http://127.0.0.1:8025`, `DEV_SMTP_PORT`, `DEV_MAILPIT_UI_PORT`).
8. `docker-compose.yml`, `docker-compose.dev.yml`, `ci.yml` per Architecture.
9. `scripts/admin-full-flow-contract.mjs`: add `PUBLIC_AUTH_SECRET` to the random-secret loop; add SMTP placeholders pointing at `localhost:1025` (worker sends nothing there in that flow). Update `admin-full-flow.test.mjs` distinct-secret check to 5.

## Todo List
- [x] Library check + install (lockfile updated)
- [x] API + worker env schemas, worker env tests
- [x] `.env.example`, compose (prod + dev), CI
- [x] admin-full-flow env contract + test

## Success Criteria
- [x] `pnpm --filter @kamito/worker test` passes (68/68) and `pnpm --filter @kamito/api typecheck` passes (typecheck 18/18).
- [x] `node --test "scripts/**/*.test.mjs"` passes (18 pass, 1 skip by design on win32).
- [~] Mailpit up: infra on 127.0.0.1:8025 confirmed during full run. Explicit `curl .../api/v1/info` → 200 not recorded; open.
- [ ] `docker compose config` (prod file, dummy env) not run. Open.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Local `.env` lacks new required vars → api/worker refuse to boot after pull | H×M | `.env.example` updated; P09 changelog calls it out; boot error names the var |
| Mailpit port collides with local services | L×L | Configurable `DEV_*` ports, bound to 127.0.0.1 |
| nodemailer license/maintenance unacceptable | L×M | Step 1 check; fallback: none needed (no other SMTP lib) — escalate |

## Security Considerations
- Secrets ≥32 chars, placeholder values rejected by `secretString`. No real SMTP creds in any tracked file. Mailpit bound to loopback only.

## Next Steps
Unblocks 04 and 05. Rollback: revert commit (also remove new vars from deploy env).
