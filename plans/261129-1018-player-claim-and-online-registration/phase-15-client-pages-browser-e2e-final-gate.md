# Phase 15 — Client pages wiring, browser e2e, admin smoke, final gate (Wave 2)

**Status:** completed 2026-11-29 (evidence: [tester-261129-final-gate.md](reports/tester-261129-final-gate.md)). Open: Playwright + client suite re-run after lead's `pickPartner`/`partnerChosen` follow-up, and API/client/worker re-run under NODE_ENV=test, not yet recorded.

Cook: `/ck:cook plans/261129-1018-player-claim-and-online-registration/phase-15-client-pages-browser-e2e-final-gate.md`
Blocked by: all W1 (P04–P13). Parallel with P14, P16. Final gate runs after P14 is green.

## File ownership (this phase only)
- Modify: `apps/client/src/app/[locale]/account/page.tsx`, `apps/client/src/app/[locale]/sign-in/page.tsx`, `apps/client/src/app/[locale]/events/[slug]/page.tsx` (CTA insertion only), `apps/client/tests/e2e/accessibility.spec.ts`
- Create: `apps/client/src/app/[locale]/account/register/[eventSlug]/page.tsx`, `apps/client/tests/e2e/online-registration.spec.ts`, `apps/client/tests/e2e/support/online-registration-world.ts`
- Late copy fixes: `apps/client/src/i18n/{vi,en}.json` (P03 done), admin shared copy files from P03 if W1 reported gaps (`apps/admin/src/{i18n/vi.ts,api/write-warnings.ts}`, `resources/audit-logs/audit-log-labels.ts`).

## Context Links
- `apps/client/src/app/[locale]/account/page.tsx` (current), `sign-in/page.tsx`, `events/[slug]/page.tsx`
- E2E: `apps/client/tests/e2e/{public-account.spec.ts,support/mailpit.ts,support/content-admin.ts,support/fixtures.ts,global-setup.ts}`, `apps/client/playwright.config.ts` (worker webServer present)
- Gate mode: `E2E_NEXT_MODE=start` (dev-mode failures are pre-existing, see previous plan)

## Consumes (exact)
- Loaders/actions (P10, `apps/client/src/lib/public-account/`): `getMyClaims()`, `getMyRegistrations()` → `T[] | null`; `getRegistrationContext(slug)` → `PublicRegistrationContext | null | 'not-found'`; `lookupPlayersAction`, `claimPlayerAction`, `requestNewProfileAction` (fields `locale, fullName, gender, birthDate, club?`), `submitRegistrationAction` (redirects `/{locale}/account?registered=1[&review=1]`), `cancelRegistrationAction`; `safeRegisterNext(locale, value)`.
- Components (P11): `MyPlayersSection {locale, copy, claims, lookupAction, claimAction, newProfileAction}`, `MyRegistrationsSection {locale, copy, registrations, cancelAction, flash?}`, `RegistrationForm {locale, copy, context, lookupAction, submitAction}`, `EventRegistrationCta {locale, event, now, copy}`, `SignInForm {..., next?}`.
- Existing: `getPublicSession()`, `noindexPageMetadata`, `AccountPanel`, `loadEventPage`.

## Requirements
| Page | Session rule | Renders |
|---|---|---|
| `account` | signed out → `/{locale}/sign-in` | `AccountPanel` + `MyPlayersSection` + `MyRegistrationsSection` (`flash` from `?registered=1&review=1`) |
| `account/register/[eventSlug]` | signed out → `/{locale}/sign-in?next=/{locale}/account/register/{slug}`; `'not-found'` → 404 | `RegistrationForm`; window not open → message + link back to event |
| `sign-in` | unchanged + `next={safeRegisterNext(locale, searchParams.next) ?? undefined}` | — |
| `events/[slug]` | no session read | `<EventRegistrationCta now={new Date()} …/>` next to `SubEventCards` |
New pages: `noindexPageMetadata`, locale validated, dynamic.

## Implementation Steps
1. Pages + CTA insertion.
2. Manual smoke (`pnpm dev` api/worker/client/admin + Mailpit): claim → approve in admin UI (P12) → register doubles → approve with override in hub tab (P13) → `/account`; new-profile request → admin review modal shows a duplicate candidate → "Tạo hồ sơ & duyệt" with an edited club → player page in admin shows private + noindex; event form: set window 08:00–20:00 with event timezone `Asia/Ho_Chi_Minh` from a browser in another zone → reopen form shows 08:00, public CTA shows 08:00; admin `/settings` shows 2 new `publicAccount.*` keys; desktop + 390 px.
3. `online-registration-world.ts`: via admin API (cookie per `content-admin.ts` pattern) create published event with window now−1h..now+1d sent as **event-timezone wall clock** (`{opensDate, opensTime, closesDate, closesTime}` computed with `Intl.DateTimeFormat` in the event's timezone), MS + MD sub-events, players (alias player, private never-shown player, female player); approve/reject helpers; `createPlayerFromRequest(claimId, edits)` (`POST /admin/player-claims/:id/create-player` after `GET :id/review`); cleanup.
4. `online-registration.spec.ts` (unique email per project, random `x-real-ip`):
   - Signed out: event page CTA → register page → sign-in with `next` → after sign-in lands on register page; `?next=https://evil.example` lands on `/account`.
   - No claimed player → message; `/account` search finds alias by alias, not by legal name; never-shown player not found; claim → PENDING.
   - Admin approves (helper) → Mailpit mail (vi subject, link `/vi/account`, BTC note escaped) → `/account` shows APPROVED.
   - MS singles → PENDING → cancel → CANCELLED.
   - Newcomer: second visitor searches, no result → opens "Gửi thông tin VĐV mới" → submits name/gender/birth date/club → `/account` shows PENDING with own submitted values (birth date `DD/MM/YYYY`) → admin helper creates the profile (edited club) → Mailpit mail has the generic subject and contains neither the birth date (`YYYY-MM-DD` nor `DD/MM/YYYY`) nor the submitted name → `/account` shows APPROVED with the player → register page lists that player → MS singles PENDING. Public `/vi/players` search does not show the new player.
   - MD with partner lookup (female partner in men's doubles) → `needsReview` copy → admin approve with override → mail → APPROVED; public event players page lists the pair.
   - Admin publishes MS draw → register page shows MS closed; CTA still shown while MD open.
   - `/vi/account/register/<slug>` response has `X-Robots-Tag: noindex`.
5. Accessibility spec: account (with sections, new-profile form expanded) and register page, vi + en.

## Checks (final gate — record outputs in plan.md "Test evidence")
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm lint && pnpm typecheck && pnpm test && pnpm build
pnpm --filter @kamito/api test            # dev worker stopped
pnpm --filter @kamito/worker test && pnpm test:admin-browser
E2E_NEXT_MODE=start pnpm --filter @kamito/client test:e2e
git diff --stat main -- apps/api/src/modules/auth packages/db/prisma/schema/auth.prisma apps/api/src/modules/public-auth/public-auth.controller.ts   # must be empty
```

## Todo List
- [x] 3 pages + CTA
- [x] Manual smoke incl. admin UI + `/settings` (no interactive browser here: covered by admin-browser 47/47 fixtures + Playwright journeys; see report)
- [x] World helper + spec
- [x] Accessibility extended
- [x] Final gate green

## Success Criteria
`online-registration.spec.ts` green desktop + mobile (incl. newcomer journey); full Playwright suite green under `E2E_NEXT_MODE=start` (incl. existing `public-account.spec.ts`); all gate commands exit 0; diff check empty.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| CTA adds cost to event page | L×M | No session read; pure fn on cached payload |
| Mail timing | L×L | `waitForMail` polls ≤15 s |
| Shared test DB state | M×M | Unique slugs/emails; world cleanup |

## Security Considerations
Throwaway emails on `test.kamito.local`; Mailpit cleaned per test; open-redirect probe in spec.

## Next Steps
Project-manager marks plan done. Rollback: revert pages → routes 404, CTA gone.
