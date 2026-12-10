# Broke-Agent

AI stock broker for tokenized stocks on Base. Yarn workspaces monorepo.

| Path | Owner | What |
| --- | --- | --- |
| `apps/web` | PeeKay | Web app (React, Vite, Tailwind, Stitch design system) |
| `packages/contracts` | All | Shared types, interfaces I1 to I18 |
| `packages/listening` | Alex | Collectors, dedupe, clustering, validity, news score, triggers |
| `packages/inference` | Alex | `infer()` LLM service and `embed()` *(not scaffolded yet)* |
| `packages/db` | Precious | Drizzle schema and migrations |
| `packages/research` | Precious | Market data, metrics, research signal, research check |
| `packages/decision` | Precious | Pure `decide()` and guardrails |
| `packages/scheduler` | Precious | pg-boss jobs |
| `packages/x402` | PeeKay | `paidFetch`, budget, x402 on Base |
| `packages/executor` | PeeKay | Swap executor and intent state machine |
| `packages/server` | — | Shared `/api/book|market|wallet|x402` handlers (Vite + Vercel) |
| `packages/db` | — | Drizzle + Postgres (`POSTGRES_URL`) — system schema + per-wallet books |
| `packages/marketdata` | PeeKay | Yahoo + SEC market feeds |
| `evals/news` | Alex | Labelled articles for the inference eval |

## Scripts

```bash
yarn install
yarn dev         # web app: / landing, /app dashboard
yarn build
yarn typecheck   # every workspace
```

Stitch design skills live in `.agents/skills/stitch`.
