# P26a code review: registration questions backend

Saved by the lead from the reviewer's hand-back (reviewer harness forbids report files).

**Verdict: approve-with-fixes.**

## Important
- I1: isSafeText lets lone surrogates (jsonb insert → 500, P2007) and U+FFFE/U+FFFF (written raw into the xlsx; System.Xml rejects the part, Excel offers repair) through. Fix: reject ill-formed UTF-16 and add ￾￿; optionally strip in export cell().

## Minor
- M1: phone length checked on raw input (valid +84 numbers with spaces get too_long); NFD text counts longer. Check normalized phone ≤ 15; NFC before length checks.
- M2: toQuestions all-or-nothing; one drifted stored item hides every question. Parse per item, warn with event id.
- M3: client ids kept verbatim; a reused removed id mixes old answers under a new header. Keep only stored ids (or with answers), else fresh id / 422.
- M4: admin/core modules now import from public-account (event-write-data, registrations-export.service, admin-registration-view). Move toQuestions/toAnswers to shared registration-questions.ts; assignQuestionIds to events.
- M5: answer error codes not in the shared contract; Zod messages leak under answers.* keys. Export codes; map Zod issues.
- M6: no audit on the PII export (optional). One audit row per download, counts only.
- M7: VĐV column omits the typed partner; sub-events sorted by code asc (MS-10 before MS-2) unlike the admin list.
- M8: snapshot keeps only the Vietnamese label; en registrants see vi labels.
- M9: e2e :81 does not test omitted vs null; tests 3-8 depend on 1 and 5; no I1 cases.
- M10: CHECKs take ACCESS EXCLUSIVE and scan once; optional lock_timeout / deploy off-peak.

## Verified
Migration additive, diff empty, checksum match, CHECKs validated; questions write rules; JSON-aware diff; answers per type; privacy (audit answerCount only, logs, mails, public selects, partner-owner []); export structure, no formula evaluation (t=str), cursor paging, filename; HEAD red run 8/8 fail. Ran shared 250/250, API unit 20/20, e2e 8/8, regression 20 files 149/149, typechecks, eslint. DB left clean.

## P26b notes
Admin mocks need answers (default []); a 422 can name a question the stale form lacks → refetch context; send question ids back unchanged; map answer error codes.
