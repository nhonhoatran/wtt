# Phase 09 — Docs update (Wave 2)

**File ownership:** `docs/auth-and-rbac.md`, `docs/public-site.md`, `docs/system-architecture.md`, `docs/deployment-guide.md`, `docs/code-standards.md`, `docs/project-changelog.md`, `docs/development-roadmap.md`
Runs in parallel with P08 (no shared files). Delegate to `docs-manager`.

## Context Links
- Merged code of P01–P07; contracts C1–C8 in phase files 01, 03, 06, 07
- `.claude/rules/documentation-management.md`; existing docs are written in **Vietnamese**, keep that

## Overview
Priority P2. Status: in progress (docs agent, 2026-11-28). Changelog entry exists but its "Kiểm chứng" section is still empty at sync time; migration list in changelog omits `20261128140000_public_auth_expiry_indexes`. Documents the public-account feature without changing the admin sections' meaning.

## Consumes
C1 route table, C3 mail flow, C4 settings, env table from P02, proxy/robots behaviour from P06, decisions in [plan.md](plan.md).

## Key Insights
- `auth-and-rbac.md` describes admin posture; add a **new** section "Tài khoản người xem (public)" and only append to tables (settings list, known limits). Do not rewrite admin text.
- `code-standards.md` has the constants-in-code table and queue list: add `public-mail`, `PUBLIC_AUTH_PAGE_POST_LIMIT`, mail job attempts/backoff with reasons.

## Requirements
| Doc | Content |
|---|---|
| `auth-and-rbac.md` | New section: separate instance (secret, cookie prefix, tables), 9 routes + guards (`@Public` + `SsrInternalGuard` + `PublicSessionGuard`), session 30 d absolute, password 8–128, enumeration rules, rate-limit buckets + fail-open/closed, no per-account lockout, cookie isolation tests; 5 new settings rows; known limits (unverified accounts not purged, no CAPTCHA yet, no account deletion) |
| `public-site.md` | Pages + flows, header link logic, noindex/robots/sitemap rules, fragment token, server actions only |
| `system-architecture.md` | Data-flow diagram (browser → server action → API → queue → worker → SMTP), new tables, new queue |
| `deployment-guide.md` | Env per service (`PUBLIC_AUTH_SECRET`, `SMTP_*`, `MAIL_FROM`, worker `PUBLIC_SITE_URL`), Mailpit dev, SPF/DKIM/DMARC checklist, post-deploy check (sign up test address, mail received), migration `add_public_auth`, pre-launch: BTC publishes content page slug `chinh-sach-bao-mat` (vi+en) — sign-up links to it; `PublicUser.privacyAcceptedAt` documented in auth-and-rbac |
| `code-standards.md` | Queue list, constants table rows, rule "public user data never via `publicGet()`" |
| `project-changelog.md` | Entry: feature, breaking env additions (api/worker refuse boot without them) |
| `development-roadmap.md` | Public-account MVP milestone + follow-ups (CAPTCHA, retention sweep, player linking, registration) |

## Architecture
Docs only. Mermaid diagrams follow `mermaidjs-v11` rules.

## Related Code Files
Modify: the 7 docs above. Create/Delete: none.

## Implementation Steps
1. Read current docs sections to place additions.
2. Write sections per table, citing file paths (`apps/api/src/modules/public-auth/*`, `apps/worker/src/public-mail/*`, `apps/client/src/lib/public-auth/*`).
3. Cross-link between docs; verify anchors.
4. After P08 gate, add test evidence (commands + pass counts) to changelog.

## Todo List
- [x] auth-and-rbac new section + settings rows
- [x] public-site, system-architecture
- [x] deployment-guide env + SMTP checklist
- [x] code-standards queue/constants
- [ ] changelog + roadmap (evidence after P08): entries written 2026-11-28; test evidence section still open. Checked at sync: `docs/project-changelog.md` "Kiểm chứng" still says no evidence yet. Open; docs agent to add it, then tick.
- [ ] Post-review: add migration `20261128140000_public_auth_expiry_indexes` and I4 sweep to changelog/system docs. Open.

## Success Criteria
- [ ] Every env var, route, setting and queue introduced by P01–P08 appears in exactly the doc that owns that topic; links resolve; admin sections unchanged in meaning. Not verified in this sync (docs agent in progress).

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Docs drift from code (written before P08 finishes) | M×L | Step 4 after gate; contracts were fixed in W0 |

## Security Considerations
No real secrets or hostnames in docs; placeholders only.

## Next Steps
Plan completion. Rollback: revert docs commit.
