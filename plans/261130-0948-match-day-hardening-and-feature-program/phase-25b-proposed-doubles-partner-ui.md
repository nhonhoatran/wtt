# Phase 25b — Doubles partner without a profile: form, account line, admin review (Group N)

<!-- Updated: Validation Session 3 (2026-12-01) - user: Q4 A; Q7 A (new-profile field extractions in both apps) - conditional steps below are required -->

**Status: completed (ca0ab15)** · **Schema migration: no** (columns from P25a)

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-25b-proposed-doubles-partner-ui.md`
Blocked by: P25a (M), P24a, P24b (M; same UI files). Parallel with: P26a (backend only). Sole owner of the client app, the client dictionaries and `apps/admin/**` in N.

## Related Code Files
- **Create:** client `apps/client/src/components/account/{new-profile-fields.tsx (extracted, Q7), new-partner-fields.tsx}`, `apps/client/tests/e2e/registration-proposed-partner.spec.ts`; admin `apps/admin/src/resources/player-claims/new-profile-form-fields.tsx` (extracted, Q7), `apps/admin/src/pages/event-hub/registration-partner-review.tsx`, `apps/admin/test/browser/registration-partner-review.browser.mjs`
- **Modify:**
  - client: `components/account/{registration-form.tsx, registration-form-state.ts, new-profile-request-form.tsx (uses the extracted fields), my-registrations-section.tsx (players line)}`, `lib/public-account/{account-form-fields.ts (partner fields), account-action-types.ts (doc comment)}`, `i18n/{vi,en}.json`, `tests/unit/registration-form-state.test.ts`;
  - admin: `pages/event-hub/{online-registration-approve-modal.tsx, online-registration-labels.ts (flag + copy)}`, `resources/player-claims/new-profile-review-modal.tsx (uses the extracted fields)`.
- **Delete:** none
- **Must not touch:** `apps/api/**`, `packages/**`, `apps/worker/**` (P26a owns them in N), `docs/**`.

## Context Links
- UI checklist W4 §(D) lines 70–73, its Q1 extractions (user Q7), copy row D.
- Client today: doubles partner search `registration-form.tsx:72-85`; submit gate `:56,86`; new-profile fields `new-profile-request-form.tsx:53-66`, validity `new-profile-form-state.ts:17`; disclosure classes `account.module.css:39-42`; consent tick `sign-up-form.tsx:30-31`; raw allow-list `account-form-fields.ts:20-28` (posted arrays never trusted).
- Admin today: review modal two-column layout `new-profile-review-modal.tsx:74-96` (width 900 `:16`), candidates `new-profile-candidates.tsx:18-62` (link button `:51-57`), duplicate warning before create `:66-67`.
- Contract from P25a (copied):
```ts
createRegistrationBody += partner?: { fullName (2..120), gender 'MALE'|'FEMALE', birthDate 'YYYY-MM-DD', club?, consent: true }  // with exactly 1 playerId
PublicRegistrationView += proposedPartner: { name: string; club: string | null } | null
AdminRegistrationRow += proposedPartner: { fullName: string; club: string | null; birthYear: number | null } | null
GET /admin/registrations/:id/partner-review → { data: { registrationId, proposed: { fullName, gender, birthDate, club }, candidates: AdminPlayerCandidate[] } }
POST /admin/registrations/:id/approve body += partner?: { playerId } | { create: { fullName, gender, birthDate, club? } }
409 PARTNER_DECISION_REQUIRED · flag PROPOSED_PARTNER
```

## Overview
Priority P2. Effort M (~1.5 d). Client: in a doubles registration, "Đồng đội chưa có hồ sơ? Gửi thông tin đồng đội" opens the four person fields plus a consent tick; the card then lists the partner as "{name} (chờ BTC tạo hồ sơ)". Admin: the approve modal of such a registration widens to the review layout: proposal + candidates (link) or the create fields (create), then approves in one call.

## Key Insights
- Reuse, not copies: the four person fields are extracted once per app (client `new-profile-fields.tsx`, admin `new-profile-form-fields.tsx`) and used by both forms (Q7 = checklist Q1; **if declined**, the disclosure/modal write them inline and the 200-line limit forces splitting the form file anyway).
- A picked partner and the disclosure exclude each other; the disclosure opens by itself when the partner search finds nobody (§D:70).
- Field names are prefixed (`partnerFullName`, …) so `registrationRaw` can tell them from the registrant's own fields; the allow-list builds `partner` only when the disclosure is open and `partnerConsent === 'on'`.
- Admin link uses `NewProfileCandidates` as is ("Liên kết hồ sơ này"); create asks "Đã kiểm tra trùng?" first when candidates exist (§D:73).

## Requirements
- Client disclosure (§D:70-71): `<details className={styles.disclosure}>` + `<summary className={styles.summary}>` "Đồng đội chưa có hồ sơ? Gửi thông tin đồng đội"; fields = extracted four fields with `partner` prefix; gender preset and locked for MEN/WOMEN sub-events; consent "Tôi xác nhận đồng đội đồng ý để BTC dùng thông tin này tạo hồ sơ." (`styles.consent` + `styles.checkbox`); validity via `isNewProfileValid` joins the submit gate.
- Card line (§D:72): players line prints `{name} (chờ BTC tạo hồ sơ)` for `proposedPartner`.
- Admin (§D:73): when `row.proposedPartner`, the modal width is 900 and shows `RegistrationPartnerReview`: `Row gutter={[token.margin, token.margin]}`, create fields `Col md={10}`, `NewProfileCandidates` `Col md={14}`; link → approve with `{ partner: { playerId } }`; "Tạo hồ sơ mới" → approve with `{ partner: { create } }`; the note and override reason fields stay as today. Flag label `PROPOSED_PARTNER` "Đồng đội chưa có hồ sơ" (orange like the other flags); block title "Đồng đội đề xuất".
- Copy (vi + en) through the dictionaries; admin copy inline as the project writes it.
Non-functional: files < 200 (registration form gets the fields from their own file); no new dependency.

## Implementation Steps
1. Client extraction + `new-partner-fields.tsx`; form disclosure + gate; raw allow-list; card line; dictionaries; unit test.
2. Admin extraction + `registration-partner-review.tsx`; modal wiring; labels.
3. Client e2e (real API) + admin browser (routes mocked); ui-consistency verifying at 390 / 1440.

## Tests (F = must fail on HEAD)
- Client unit: **F** gate needs the four fields + consent when the disclosure is open; a picked partner disables it.
- Client e2e: **F** doubles registration with a typed partner → card "(chờ BTC tạo hồ sơ)"; **F** the posted body has no `playerIds[1]` and no gender/birth echo on the page; axe clean at 390.
- Admin browser: **F** modal widens and lists candidates; **F** link sends `partner.playerId`; **F** create sends `partner.create` after the duplicate confirm; **F** 409 `PARTNER_DECISION_REQUIRED` text shows in the modal.
- Regression: `online-registration.spec.ts`, `registration-payment.spec.ts`, `new-profile` claim flows (client + admin browser), admin unit suite.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm db:print-target
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/client typecheck && pnpm --filter @kamito/client lint && pnpm --filter @kamito/client test
pnpm --filter @kamito/client exec playwright test tests/e2e/registration-proposed-partner.spec.ts tests/e2e/online-registration.spec.ts tests/e2e/registration-payment.spec.ts
pnpm --filter @kamito/admin typecheck && pnpm --filter @kamito/admin lint && pnpm --filter @kamito/admin test
node --test --test-concurrency=1 apps/admin/test/browser/registration-partner-review.browser.mjs
```
Not while P26a runs API e2e on the shared `_test` DB.

## Todo List
- [x] F tests red on HEAD · [x] client extraction + disclosure · [x] card line + copy · [x] admin extraction + review block · [x] e2e + browser + ui verifying

## Success Criteria
- A newcomer pair registers online without BTC turning on a public profile first; BTC links or creates the partner inside the approval.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Form passes 200 lines | M×L | Fields in their own files (Q7) |
| Registrant confuses the disclosure with the search | M×L | Auto-open on an empty search; one excludes the other |

## Security Considerations
- Partner personal data is posted only with consent; the page never renders the typed gender/birth back; the admin review is ADMIN-only.

## Next Steps
- P26b edits the same form/card/modal next (O). Docs after N: `public-site.md`, `online-registration.md`.

## Unresolved questions
- None for the user. Validation Session 3: Q4 A, Q7 A.
