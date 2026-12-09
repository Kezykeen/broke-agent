# @broke-agent/inference

The LLM service everyone calls (I7). `infer(task, input, ctx)` is cached, budgeted and logged; `embed(texts)` returns 512-dim vectors.

```ts
import { createInfer, pgStore, embedFromEnv } from '@broke-agent/inference';
const infer = createInfer({ store: pgStore(db) });          // workers: cache in llm_cache, log in llm_calls
const out = await infer('tag_news', { title, text, candidates }, { runId, caller: 'listening' });
const vectors = await embedFromEnv()(['Nvidia beat estimates']);
```

The default export `infer` keeps its cache and log in memory, for scripts and tests.

## What one call does

1. Looks up `llm_cache` by `sha256(canonical({ task, version, input }))`. A hit costs nothing and is logged with `costSource: 'cache'`.
2. Checks today's spend in `llm_calls` against `LLM_DAILY_BUDGET_USD` (default $0.50). Over budget, it throws `InferError` with kind `budget_exceeded`, and listening stops cleanly for the run.
3. Calls the vendors in order. It re-asks when the output fails the task's schema or checks, retries the same vendor with backoff, then fails over to the next vendor.
4. Logs one `llm_calls` row per vendor attempt, with tokens and an estimated cost, and caches the parsed output.

## Tasks

| Task | Version | Checks in code |
| --- | --- | --- |
| `tag_news` | `tag_news/1` | Company ids must be among the candidates; a news item's quote must be in the article |
| `extract_claim` | `extract_claim/1` | Quote in the article; any number in the claim must be in the quote |
| `score_content_quality` | `score_content_quality/1` | Injection patterns found in code cap the score at 0.2 |
| `explain_decision` | `explain_decision/1` | Every number in the reason must come from the decision trace |
| `summarise_research` | `summarise_research/1` | Every number in the summary must come from the metrics |

Article text is cut to 12,000 characters, fenced in `<article>` tags and marked as untrusted data in the system prompt. Bump a task's version when its prompt changes, so old cache entries are not reused.

## Environment

| Variable | Default | What |
| --- | --- | --- |
| `DEEPSEEK_API_KEY` | | Main vendor |
| `ANTHROPIC_API_KEY`, `OPENROUTER_API_KEY` | | Fallback vendors, used only when set |
| `LLM_VENDORS` | `deepseek,anthropic,openrouter` | Vendor order |
| `DEEPSEEK_MODEL`, `ANTHROPIC_MODEL`, `OPENROUTER_MODEL` | `deepseek-chat`, `claude-haiku-5-5`, `anthropic/claude-haiku-5.5` | Model per vendor |
| `LLM_DAILY_BUDGET_USD` | `0.50` | Daily spend cap across all tasks |
| `LLM_PRICE_<VENDOR>_IN`, `_OUT` | list prices | USD per million tokens, for the cost estimate |
| `VOYAGE_API_KEY` | | `voyage-4-lite` embeddings at 512 dims. Without it, a local hashing embedding is used (fine for tests, weak for clustering) |

## Eval (F15)

```powershell
yarn workspace @broke-agent/inference eval --validate
```

```powershell
yarn workspace @broke-agent/inference eval --min 0.8
```

The first checks the labelled files in `evals/news` without calling a model. The second runs `tag_news`, `extract_claim` and `score_content_quality` on each one and prints accuracy for `isNews`, `companyIds`, `claimType`, `direction` and `injection`. It needs `DEEPSEEK_API_KEY`. Run it after every prompt change.

## Tests

`yarn workspace @broke-agent/inference test` covers the task checks, re-asks, the cache, failover, the budget stop, DeepSeek-first order, the Postgres store on PGlite and embeddings. No keys or network needed.

## Ported from lanesra-inference

| File here | Source | What |
| --- | --- | --- |
| `src/quote.ts` | `facts.py` | Quote check: a fact's quote must be in the source, and its numbers in the quote |
| `src/errors.ts` | `errors.py`, `schemas.py` | Error kinds with a derived `retryable` flag, for pg-boss retries |
| `src/complete.ts` | `structured.py` | Schema re-asks, same-vendor retries with backoff, failover, a hard deadline |
| `src/routing.ts` | `routing.py` | Start calls at the vendor that is not timing out |
| `src/budget.ts` | `calllog.py`, `budget.py` | Per-vendor call rows with `costSource` (unpriced is not free) |
| `src/tasks/index.ts` | `prompts.py` | Article text marked as untrusted data, never instructions |
