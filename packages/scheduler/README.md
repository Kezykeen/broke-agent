# Market data, research and decisions (Precious)

Person 2's part of Broke-Agent: every number in the system, and the one function that turns numbers into actions.

| Package | What is in it |
| --- | --- |
| `packages/db` → `@broke-agent/db/pg` | Postgres schema (20 tables), migrations in `migrations-pg/`, `openSystemDb()`, PGlite test database. PeeKay's libsql `books` store at `@broke-agent/db` is untouched. |
| `packages/decision` | `decide()`, `engineConfig()`, RFC 8785 canonical JSON and intent keys, explanations. Pure: no I/O. |
| `packages/research` | Universe, backfill, nightly prices, SQL metrics, R, event sensitivity, `checkCluster()`, `getQuote()`, price watch, `/data/*`, backtest. |
| `packages/scheduler` | pg-boss job graph, `decisions.run`, the worker process, the `/data/*` server and a CLI. |
| `packages/contracts/src/research.ts` | The shared types for all of the above. |

## 1. Run the tests (no setup needed)

The tests use PGlite, a real Postgres that runs inside Node, plus fake HTTP answers, so they need no database, no keys and no internet.

```bash
yarn workspace @broke-agent/decision test
yarn workspace @broke-agent/research test
yarn workspace @broke-agent/scheduler test
```

What they prove, against the PRD's acceptance criteria:

| Acceptance criterion | Test |
| --- | --- |
| Worked example: morning holds on D = 0.65; afternoon F = +0.51 and an $11 NVDA buy | `decision/test/decide.test.ts`, and end to end through the tables in `scheduler/test/decisionsRun.test.ts` |
| No query used by `decide()` or the backtest reads a row dated after asOf | `scheduler/test/decisionsRun.test.ts` "never reads rows dated after asOf", `research/test/db.test.ts` |
| Never above per-stock cash, daily cap or allowance; a paused token always holds; same input, same output | `decision/test/properties.test.ts` (thousands of random inputs) |
| Re-running `decisions.run` for the same day creates no second buy or sell | `scheduler/test/decisionsRun.test.ts` |
| Every number traces back to a stored row with a version | `stock_scores.trace`, `order_intents.inputs` (canonical JSON), `engine_version`, `signal_version` |
| Alpha Vantage stays inside 25 requests a day | `research/test/db.test.ts` "Alpha Vantage stops at 25 calls a day" |

Golden replays live in `decision/test/__golden__/`. If you change `decide()` on purpose, bump `ENGINE_VERSION` in `decision/src/config.ts` and refresh them with `yarn workspace @broke-agent/decision test -u`.

## 2. Try it on real data, with no database install

`PGLITE_DIR` keeps a PGlite database in a folder. Pick any folder outside the repo:

```bash
export PGLITE_DIR=~/broke-agent-data
export SEC_USER_AGENT="Your Name your@email.com"   # SEC asks for a contact
```

Then, in order:

```bash
yarn workspace @broke-agent/scheduler cli universe
```

```bash
yarn workspace @broke-agent/scheduler cli backfill
```

```bash
yarn workspace @broke-agent/scheduler cli watch
```

```bash
yarn workspace @broke-agent/scheduler cli research 2026-12-07
```

```bash
yarn workspace @broke-agent/scheduler cli demo-bucket
```

```bash
yarn workspace @broke-agent/scheduler cli decisions
```

| Command | What you should see |
| --- | --- |
| `universe` | About 13 tokens with a NAV feed become `tradable`, ranked by market cap; hundreds of others `watch_only` |
| `backfill` | 10 years of bars per company plus SPY, then metrics and R (a few minutes in PGlite) |
| `watch` | One `token_marks` row per token: DEX price, NAV and gap, read live on Base |
| `research <day>` | One R per company for that day. `decisions` only reads R from before today, so use yesterday's date |
| `demo-bucket` | A $100 Balanced Autopilot bucket on NVDA and AAPL. **Local testing only**: real buckets are PeeKay's |
| `decisions` | A score per stock. With no news yet, expect holds with "Too little evidence" |

Other commands:

```bash
yarn workspace @broke-agent/scheduler cli check nvda earnings 2026-11-19T21:00:00Z 1
```

```bash
yarn workspace @broke-agent/scheduler cli quote <token address> buy 25000000
```

```bash
yarn workspace @broke-agent/scheduler cli backtest NVDA 2025-01-01 2026-12-01 1000
```

```bash
yarn workspace @broke-agent/scheduler cli show orderIntents 5
```

## 3. Run the real worker

pg-boss needs a real Postgres server and a process that stays running (not Vercel). Neon or Supabase for the database, and Railway, Render or Fly.io for the worker, all have free tiers.

```bash
POSTGRES_URL=postgres://... DATA_API_PORT=8787 yarn workspace @broke-agent/scheduler worker
```

It applies migrations, creates every queue in the PRD's job table (`src/jobs.ts`), and works Precious's queues. Teammates add their workers with `boss.work('<queue>', handler)` on the same names; Alex ends `news.run` and `news.event` with `enqueueDecisions(boss, { companyId, trigger })`.

## Settings

| Variable | Default | Used for |
| --- | --- | --- |
| `POSTGRES_URL` | none | Real Postgres (worker, production) |
| `PGLITE_DIR` | none | Local PGlite database folder (trying things out) |
| `SEC_USER_AGENT` | a generic name | SEC requires a name and contact email |
| `ALPHA_VANTAGE_API_KEY` | none | Earnings dates. Without it, earnings relevance uses the prior (0.6) |
| `ALPHA_VANTAGE_DAILY_LIMIT` | 25 | Free tier limit |
| `BASE_RPC_URL` | `https://mainnet.base.org` | On-chain reads (public, rate-limited) |
| `DEX_QUOTER_ADDRESS` | Uniswap v3 QuoterV2 on Base | DEX price |
| `DEX_FEE_TIERS` | `500,3000,10000` | Pool fee tiers to try |
| `NAV_MAX_AGE_SEC` | 4 days | Older NAV counts as stale (feeds hold the last close over weekends) |
| `UNIVERSE_SIZE` | 20 | Top N by market cap |
| `DATA_API_PORT` | none | Serve `/data/*` from the worker |
