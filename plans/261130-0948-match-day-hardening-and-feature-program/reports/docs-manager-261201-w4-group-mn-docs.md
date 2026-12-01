# Docs report: W4 groups M and N (P24a, P24b, P25a, P26a)

Date: 2026-12-01 · Code checked: `main` at `3672029` · Hand-off: `reports/docs-handoff-261201-w4.md` (sections P24a, P24b, P25a, P26a) · Previous pass: `reports/docs-manager-261201-w4-group-kl-docs.md`
Nothing committed. Only `docs/**` changed, plus this report. No tests run. `validate-docs.cjs` and repomix not run. A temporary link checker was written in the scratchpad and deleted.

## Files changed (line counts)

| File | Before | After | Change |
|---|---|---|---|
| `docs/registration-payments.md` | 332 | 381 | Header and sources; Contents; QR line; migration list (three W4 migrations); rollback SQL for P26a and P25a (run in reverse before P23a); proxy and client upload notes; new "Giao diện người xem (P24a)" and "Giao diện admin (P24b)"; limits #1 and #9; Liên quan |
| `docs/online-registration.md` | 316 | 412 | Header; Contents; `Registration` and `Event` rows for partner and questions; SQL CHECK note; submit steps 6–7; approve partner rules; new "Đối tác đôi tự nhập (P25a)"; new "Câu hỏi đăng ký và xuất Excel (P26a)" (questions, answers, export, audit); new "Ký tự an toàn (safe text)"; visitor and admin route rows; error codes; privacy bullets; limits #1, #2, #8, new #11 and #12; Liên quan |
| `docs/public-site.md` | 621 | 658 | New "Thanh toán đăng ký (W4, P24a)" under Tài khoản người xem: state table, `<dl>` and copy, QR, receipt form, cancel dialogs, fee line on the registration form |
| `docs/architecture-data-and-media.md` | 214 | 216 | Migration items 28 (P25a) and 29 (P26a), with the `ACCESS EXCLUSIVE` note; schema-file line |
| `docs/auth-and-rbac.md` | 567 | 580 | Audit list: `registration.export`; approve needs `players.create` for `partner.create`; new "Đối tác tự nhập, câu hỏi và xuất Excel (W4, P25a, P26a)" table: partner-review, approve, export |
| `docs/cache-revalidation.md` | 260 | 260 | `player.create` row: approve enqueues it only when it creates a profile |
| `docs/deployment-guide.md` | 775 | 777 | W4 migration table: rows for P25a and P26a; "three migrations on main"; deploy order including client and admin |
| `docs/project-changelog.md` | 481 | 506 | New top entry for W4 groups M and N (P26a) |
| `docs/development-roadmap.md` | 169 | 169 | W4 blockquote (K, L, M and P26a done; P25b and P26b pending); payment status row |
| `docs/code-standards.md` | 678 | 679 | Database list: CHECKs of P25a and P26a. Not in the hand-off list; added because the list would otherwise be stale |

All files are under 800 lines. `deployment-guide.md` is at 777. No new doc was created: `online-registration.md` is at 412, so the questions stay in it (the hand-off's split rule did not trigger).

## Corrections to the hand-off (checked against code)

1. **Known limit #1 is not fully resolved.** The hand-off says "resolved". The API is on `main` (P25a). The registrant form has no typed-partner input (`registration-form.tsx` only has the existing player lookup), and the admin approve modal does not send `partner`. The doc says "resolved at the API; UI P25b". Limit #12 says the UI is pending.
2. **Admin approve of a typed-partner row is blocked on `main`.** The approve modal sends no `partner`, so the API returns 409 `PARTNER_DECISION_REQUIRED`. The doc states this in the partner section, limit #1, and the changelog. The hand-off did not say it.
3. **`registration.export` has no admin audit label.** `audit-log-labels.ts` has labels for the 5 payment-related actions (receipt upload, confirm, unconfirm, refund, expire), but none for `registration.export`. The doc says so and does not claim one.
4. **Export has no admin button.** Grep finds no admin or client caller of `exports/registrations`. The doc says the route is API-only.
5. **Questions have no UI.** No client or admin code reads `registrationQuestions`. The doc says P26b is pending.
6. **Excel payment labels differ from the admin labels.** The export writes "Chờ thanh toán", "Chưa thanh toán" and "Miễn phí". The admin uses "Chờ chuyển khoản" and "Hết hạn". The doc records both sets.
7. **Admin partner list shows the birth year only.** The full birth date is in `partner-review`. The doc says so.
8. **Typed partner: pay once.** The hand-off line is correct. It holds through the caller's own player in `assertRoom`, not through the partner. Verified, no change.
9. **Partner review 404.** The hand-off did not say it. The code returns 404 for any row that is not `PENDING` with a typed partner. The doc states it.
10. **Approve with both `playerId` and `create`: 422.** The request schema is a union of two `strictObject`s, and `parseBody` maps failures to 422. This follows from the code, but no request was made, so it is not exercised.

## Hand-off items not verified

| Item | Reason | How the doc handles it |
|---|---|---|
| lean-qr is MIT and has zero dependencies | `node_modules` is blocked by a hook (`scout-block`), so the package metadata could not be read. The version pin `2.7.4` is verified in `apps/client/package.json` | Doc gives the pin only, no licence or dependency claim |
| QR scanned with three bank apps | Needs real bank apps and the owner | Owner checklist, unchanged (`registration-payments` Vận hành) |
| 12 BIN values against the current NAPAS list | No live NAPAS list was fetched | Owner checklist, unchanged |
| Lifecycle rules limited to `incoming/` | Bucket setting; no lifecycle config in the repo | Deployment rule, unchanged |
| Front proxy allows 1 MiB for the receipt route | No proxy config for `/api/v1/public/` in the repo; Traefik is not in the repo | Stated as a requirement, "not checked on staging" |
| Client sends the receipt with `Content-Length` | Code confirmed: `public-auth-api.ts` raw body, and `fetch` sets the length from the buffer. The path through the proxy is not | Stated as code fact; proxy path unverified |
| Questions migration takes CHECK locks | Confirmed from SQL: plain `CHECK`, no `NOT VALID`. Lock duration not measured | Doc gives the lock type and "run off-peak", not a duration |
| P25a migration locks | Its SQL adds columns and a CHECK; lock type is the same class. Not measured | Doc says "khóa ngắn trên `Registration`" |
| Rollback SQL works | Not run on a database. Reports say `_test` was migrated, not rolled back | Stated as not run (limit #9) |
| `prisma migrate resolve --rolled-back` per migration | Command recalled, not run | Stated as a step to run after the SQL |
| Partner review and approve replay on a real request | No API calls made; no tests run | Stated from code reading only |
| Claim card values in `<dl>` | Grep confirms `<dl>` in `claim-list-item.tsx`. Visual check not done | Stated as code fact |

## Not done, and why

- **`docs/codebase-summary.md`, repomix, `validate-docs.cjs`**: not run, per the work context. `codebase-summary.md` is still not refreshed (open question 1 from the previous pass).
- **Pre-existing broken link**: `../plans/261125-0951-figma-ui-redesign-admin-client/reports/tester-261125-client-figma-regression.md`. It appears in `public-site.md`, `deployment-guide.md`, `project-changelog.md` and `development-roadmap.md`, and is in HEAD. Left alone.
- **Lead decision on the 409**: whether to hide "Duyệt" for typed-partner rows until P25b, instead of letting the 409 surface. Not a docs change.

## Link check

A temporary script resolved every relative `.md` link and `#anchor` in the ten changed docs. Results: 608 links checked in the first run; 4 problems, all the pre-existing `plans/261125-...` link above. A second run on the two most-edited files gave 111 links, 0 problems. The script was tested with a bad anchor, which it flagged. It was deleted afterwards.

## Unresolved questions

1. Should "Duyệt" be hidden or disabled for typed-partner rows until P25b lands? Today it returns 409.
2. Should `registration.export` get an audit label in the admin (P26b or a small fix)?
3. Is the Excel export button in P26b's scope? If not, who owns it?
4. Should the Excel payment labels match the admin labels?
5. The lean-qr licence and zero-dependency claim need a check with `node_modules` access, or the lead's own check.

## Metrics

- Docs touched: 10 of 10 listed in the hand-off, plus `code-standards.md` (outside the list).
- Hand-off items: each claim in the four sections was checked against code on `main`. Items that could not be checked are listed in the table above (bank-app scan, BIN list, lean-qr licence, proxy, rollback runs).
- Links checked: 608 in the first run (4 pre-existing failures), 111 in a second run (0 failures).
- Max file length: 777 lines (`deployment-guide.md`), under the 800 limit.

**Status:** DONE_WITH_CONCERNS

**Summary:** Docs for P24a, P24b, P25a and P26a now match `main` at `3672029`. Ten docs are edited, all under 800 lines, with every new link and anchor resolving. Three gaps need the lead: the typed-partner approve returns 409 on `main` until P25b; the export has no admin button and no audit label; and known limit #1 is only resolved at the API.
