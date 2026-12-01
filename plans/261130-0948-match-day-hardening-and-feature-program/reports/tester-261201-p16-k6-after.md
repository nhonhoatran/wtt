# k6 match-day churn: after (phase 16 code)

- Run: 202612010253-after; DB target localhost:5433/kamito_tt_w1p16_test; 200 reader VUs; commit 193f037+phase16 edits
- Machine: 8 logical CPUs, 12 GB RAM, win32. Other containers (under30ss-*, ai-gateway-*) were also running, so absolute numbers are indicative only.
- Duration: 304 s

| endpoint | requests | p50 ms | p95 ms | p99 ms | max ms |
|---|---|---|---|---|---|
| site_overview | 2738 | 1847 | 3067 | 3552 | 3999 |
| site_matches_live | 2641 | 2090 | 3489 | 3967 | 4452 |
| site_info_session | 2704 | 2405 | 3997 | 4938 | 6387 |
| site_bracket | 2634 | 2276 | 3820 | 4404 | 5637 |
| site_match_detail | 2725 | 2013 | 3279 | 3840 | 4841 |
| api_schedule | 1335 | 56 | 89 | 124 | 387 |
| api_matches | 1335 | 39 | 71 | 90 | 168 |
| api_bracket | 1335 | 30 | 55 | 79 | 119 |
| churn_save | 60 | 70 | 196 | 384 | 636 |
| churn_confirm | 58 | 81 | 184 | 226 | 242 |

- 429: 0; 5xx: 0; DB_BUSY_RETRY: 0; churn conflicts (409): 0
- Churn writes ok: 60 saves, 58 confirms
- Site page renders: 13442; upstream public API calls from the client: 1810; per page render: 0.135

## Baseline vs after (p50 / p95 / p99 ms), same machine, back-to-back, 200 reader VUs

| endpoint | baseline | after |
|---|---|---|
| site_overview | 2801 / 10633 / 12101 | 1847 / 3067 / 3552 |
| site_matches_live | 3072 / 10558 / 11797 | 2090 / 3489 / 3967 |
| site_info_session | 3596 / 15776 / 16714 | 2405 / 3997 / 4938 |
| site_bracket | 3231 / 10850 / 13662 | 2276 / 3820 / 4404 |
| site_match_detail | 2953 / 10581 / 12564 | 2013 / 3279 / 3840 |
| api_schedule | 73 / 365 / 732 | 56 / 89 / 124 |
| api_matches | 53 / 265 / 547 | 39 / 71 / 90 |
| api_bracket | 39 / 161 / 405 | 30 / 55 / 79 |
| churn_save | 85 / 445 / 850 | 70 / 196 / 384 |
| churn_confirm | 96 / 225 / 278 | 81 / 184 / 226 |

Upstream public API calls per site page render: baseline 1.733 (15276 / 8815), after 0.135 (1810 / 13442). 5xx 0 in both. Site renders in the same wall time: 8815 vs 13442 (less queuing).
Note: the api.log used for counting was read after the API stopped; the first runner version read it before flush and printed 0.
