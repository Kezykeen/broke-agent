# @broke-agent/inference

The LLM service everyone calls (I7). `infer(task, input, ctx)` is cached, budgeted and logged; `embed(texts)` returns 512-dim vectors.

Tasks: `tag_news`, `extract_claim`, `score_content_quality`, `explain_decision`, `summarise_research`.

## Ported from lanesra-inference

| File here | Source | What |
| --- | --- | --- |
| `src/quote.ts` | `facts.py` | Quote check: a fact's quote must be in the source, and its numbers in the quote |
| `src/errors.ts` | `errors.py`, `schemas.py` | Error kinds with a derived `retryable` flag, for pg-boss retries |
| `src/complete.ts` | `structured.py` | Schema re-asks, same-vendor retries with backoff, failover, a hard deadline |
| `src/routing.ts` | `routing.py` | Start calls at the vendor that is not timing out |
| `src/budget.ts` | `calllog.py`, `budget.py` | Per-vendor call rows with `costSource` (unpriced is not free) |
| `src/tasks/index.ts` | `prompts.py` | Article text marked as untrusted data, never instructions |

Vendors (`src/vendors.ts`) are plain `fetch` calls: Anthropic direct, OpenRouter and DeepSeek. Set `ANTHROPIC_API_KEY`, `OPENROUTER_API_KEY` or `DEEPSEEK_API_KEY`; `LLM_VENDORS` sets the order (default `anthropic,openrouter,deepseek`).
