# Phase 30f — Public: chief referee in the event quick facts (Group W)

**Status: completed** (1fe17e9) · **Schema migration: no** (`Event.chiefRefereeName` from 30a) · **Only if Q5 = A or C** (Q5 = B: phase dropped)

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-30f-public-chief-referee-in-event-facts.md`
Blocked by: 30a (U; field in the API + contract). Runs in W with 30d, 30e (file-disjoint). Run ui-consistency (implementing → verifying) against `ui-consistency-checklist-w6.md` (I).

## Related Code Files
- **Create:** none
- **Modify:** `apps/client/src/components/events/event-quick-info.tsx`; `apps/client/src/i18n/{vi,en}.json`; `apps/client/tests/e2e/event-pages.spec.ts`
- **Delete:** none
- **Must not touch:** match page (`components/matches/match-meta-row.tsx`, Q5 C only — see Unresolved), event hero, CSS modules, `packages/**`, API, admin, `docs/**`.

## Context Links
- Checklist W6 (I): `EventQuickInfo` `<dl>` drops facts without a value (`event-quick-info.tsx:19-37`); name only, no link; copy keys in both dictionaries.
- `public-site.md:164` lists "Ban tổ chức, Tổng trọng tài, trọng tài trận — Ẩn"; docs-manager updates it after W (chief referee shown, umpires still hidden).
- Contract copied (30a): `PublicEventDetail.chiefRefereeName: string | null` (free text set in the admin event form "Tổng trọng tài", 30d; trimmed, '' → null).

## Overview
Priority P2. Effort ~0.5 d. When BTC names a chief referee, the public event page shows it in the quick facts; nothing otherwise.

## Key Insights
- Same pattern as the venue fact (rendered only when set). No new CSS: `.facts dt/dd` already style it.
- Event edits already revalidate the event page (existing `event.update` tags), so no cache work.

## Requirements
- After the venue fact: `{event.chiefRefereeName && <div><dt>{q.chiefReferee}</dt><dd>{event.chiefRefereeName}</dd></div>}`.
- Keys: `event.quickInfo.chiefReferee` vi "Tổng trọng tài", en "Referee".
- Plain text (React escapes); no link, no photo.

## Implementation Steps
1. Component + dictionaries.
2. E2E: set the field through the admin API in the spec's setup (as the spec already seeds events), assert the fact; clear it, assert absent.

## Tests (F = must fail on HEAD)
- **F** `event-pages.spec.ts`: event with chief referee → "Tổng trọng tài" + name in the quick facts (vi) and "Referee" (en); without → no such `dt`.
- `i18n-keys.test.ts` parity; client unit + offline print unchanged.

## Checks
```bash
cd /f/wtt && : "${PHASE_TEST_ENV:?lead sets the per-phase test env file}" && set -a && . "$PHASE_TEST_ENV" && set +a
pnpm db:print-target
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/client typecheck && pnpm --filter @kamito/client lint && pnpm --filter @kamito/client test
pnpm --filter @kamito/client exec playwright test tests/e2e/event-pages.spec.ts
```
Only Playwright run against the real API in W.

## Todo List
- [ ] F test red on HEAD · [x] fact + keys · [x] e2e green · [ ] ui verifying

## Success Criteria
- The public event page names the chief referee when BTC sets one, in both languages, and shows nothing otherwise.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Stale cached event page after the edit | L×L | Existing event update revalidation; e2e checks after save |

## Security Considerations
- Name only, typed by BTC for publication; no staff account data reaches the public API.

## Next Steps
- Docs: `public-site.md:164` row.

## Unresolved questions
- Q5 = C: also add `{ label: t.match.umpire, value: m.umpire?.name ?? null }` to `MatchMetaRow` after "Giờ thi đấu" (needs `PublicMatchDetail.umpire` in 30a and the public serializer + cache tag in 30b); keys `match.umpire` vi "Trọng tài" / en "Umpire".

## PM sync — 2026-12-09

PM backfill: implementation is on main; mapped to completed phase commit in plan.md and W6 GREEN result in `plan.md` (2026-12-03). Only checklist items with code/gate evidence are checked. Historical F-red claims without explicit retained proof, full UI-checklist sign-off and coverage-specific requirements remain open. Tests in these historical gates are not represented as a new run on today's changes.
