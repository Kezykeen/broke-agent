# @broke-agent/contracts

Shared types for all three teams. Interface numbers (I1 to I18) match the PRDs.

| File | Owner | Interfaces |
| --- | --- | --- |
| `src/listening.ts`, `src/inference.ts` | Alex | I2 (shape), I4, I6, I7, I10 |
| `src/research.ts` | Precious | I3, I12, I13, I16 |
| `src/wallet.ts` | PeeKay | I8, I9, I11, I14, I15 |
| `fixtures/news.ts` | Alex | 10 fake clusters and news scores for I6 |

Change a type only with the owning person's sign-off. Money is `bigint` micro-USDC.
