# @broke-agent/listening (Alex)

Turns news into the `news_scores` and `claim_clusters` rows that Precious's `decide()` reads (I6).

```
collectors ─▶ raw_items ─▶ tag, extract, score quality ─▶ embed ─▶ cluster ─▶ validity ─▶ news score
 Finnhub        dedupe        (inference tasks)                     48h window   6 factors    one row per gate
 SEC 8-K        ticker filter                                                    + hard rules  (65, 75, 85)
 Farcaster      MinHash origin
```

## Jobs

| Queue | When | Key | What |
| --- | --- | --- | --- |
| `news.collect` | every 10 minutes | `collect:{10-minute slot}` | Run each collector from its cursor, store new items, check triggers |
| `news.run` | 11:00 UTC on weekdays | `news:{date}` | Collect, then analyse every tradable stock, then queue `decisions.run` |
| `news.event` | on a trigger | `event:{companyId}:{triggerId}` | Analyse one stock, then queue `decisions.run` for it. At most 5 a stock a day |

The workers are wired in `packages/scheduler/src/listeningWorkers.ts`.

Triggers: a filing or tier-1 outlet less than 2 hours old, 3 or more independent origins in an hour, or a price move over 2%.

## Scoring

- **Clusters.** Same company, compatible claim type, same direction, within 48 hours of the first item and cosine similarity of at least 0.85 to the centroid. Clusters close after 48 hours with no new item.
- **Validity (0 to 100).** Source reputation 30%, corroboration 25%, primary source 20%, market confirmation 10%, content quality 10% and freshness 5%. Each factor is stored with its reason. Copies of one story (MinHash Jaccard 0.8 or more) count as one origin.
- **Hard rules.** A cluster with only social sources is capped at 60. A cluster a primary source contradicts is capped at 30, and its sources get a miss.
- **News score.** Each cluster that passes the gate weighs `W = min(0.6, confidence × relevance × validity/100 × recency)`, with a 24-hour half-life. `E = ΣW`, `S = ΣW·direction / E`, `D = 1 − |P − N| / (P + N)`.

## Reading results

`createNewsReadApi(db)` gives `getNewsForStock(companyId, runId?)` and `getCluster(id)`. The decision log uses them to show every cluster with its six factor reasons, including clusters below the gate.

## Command line

Run from the repo root with `POSTGRES_URL` or `PGLITE_DIR` set.

```powershell
yarn workspace @broke-agent/scheduler cli collect
```

```powershell
yarn workspace @broke-agent/scheduler cli analyse nvda
```

```powershell
yarn workspace @broke-agent/scheduler cli news-run
```

```powershell
yarn workspace @broke-agent/scheduler cli news nvda
```

```powershell
yarn workspace @broke-agent/scheduler cli explain nvda
```

## Environment

| Variable | Default | What |
| --- | --- | --- |
| `FINNHUB_API_KEY` | | Company news. The collector is skipped without it |
| `NEYNAR_API_KEY` | | Farcaster casts. The collector is skipped without it |
| `SEC_USER_AGENT` | | Required by SEC EDGAR, e.g. `Broke-Agent you@example.com` |
| `DEEPSEEK_API_KEY`, `VOYAGE_API_KEY`, `LLM_DAILY_BUDGET_USD` | | See `packages/inference` |
| `CLUSTER_SIMILARITY` | `0.85` | Cosine needed to join a cluster |
| `LISTENING_MAX_ITEMS_PER_RUN` | `40` | Items analysed per stock per run, to bound LLM spend |

## Sources

`src/sources.seed.json` lists 50 seeded sources with tiers 0 to 4 (reputation 1.0, 0.9, 0.75, 0.5, 0.3). An unknown site is added at tier 4 and counts as new for 30 days. Finnhub items are credited to the original publisher, not to Finnhub.

## Ticker filter

`src/mentions.ts` is ported from lanesra-inference `mentions.py`: one pass over every alias, Unicode word boundaries, overlapping matches collapsed to the longest, and stricter rules for aliases that are everyday words. Cashtags (`$NVDA`) and token symbols (`NVDAc`) are added as aliases. Short names that are everyday words, such as Apple or Amazon, count only when capitalised; ambiguous tickers need a cashtag or context.

## Tests

`yarn workspace @broke-agent/listening test` runs the pure logic and the whole pipeline on PGlite with fake models. `packages/scheduler/test/listening.test.ts` checks that a news score made here leads `decide()` to a buy.
