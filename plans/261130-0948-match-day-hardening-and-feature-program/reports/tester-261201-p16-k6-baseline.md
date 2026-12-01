# k6 match-day churn: baseline (HEAD 193f037, no phase code)

- Run: 202612010240-baseline; DB target localhost:5433/kamito_tt_w1p16_test; 200 reader VUs; commit 193f037
- Machine: 8 logical CPUs, 12 GB RAM, win32. Other containers (under30ss-*, ai-gateway-*) were also running, so absolute numbers are indicative only.
- Duration: 318 s

| endpoint | requests | p50 ms | p95 ms | p99 ms | max ms |
|---|---|---|---|---|---|
| site_overview | 1750 | 2801 | 10633 | 12101 | 13055 |
| site_matches_live | 1773 | 3072 | 10558 | 11797 | 13324 |
| site_info_session | 1753 | 3596 | 15776 | 16714 | 17456 |
| site_bracket | 1766 | 3231 | 10850 | 13662 | 14592 |
| site_match_detail | 1773 | 2953 | 10581 | 12564 | 13632 |
| api_schedule | 1204 | 73 | 365 | 732 | 1117 |
| api_matches | 1204 | 53 | 265 | 547 | 944 |
| api_bracket | 1204 | 39 | 161 | 405 | 858 |
| churn_save | 60 | 85 | 445 | 850 | 1150 |
| churn_confirm | 58 | 96 | 225 | 278 | 288 |

- 429: 0; 5xx: 0; DB_BUSY_RETRY: 0; churn conflicts (409): 0
- Churn writes ok: 60 saves, 58 confirms
- Site page renders: 8815; upstream public API calls from the client: 15276; per page render: 1.733

Note: the runner process that produced this run held an older upstream-count matcher in memory (it printed 0); the figure above is recomputed from the same api.log and k6-summary.json with the final matcher. Read-only seed state: readers hit a cold shared cache at start.
