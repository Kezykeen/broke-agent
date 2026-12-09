// What the listening pipeline needs from outside, so tests and the worker can each pass their own.
import type { CheckCluster, Embed, Infer, PaidFetch } from '@broke-agent/contracts';

export interface ListeningDeps {
  infer: Infer;                    // Alex's inference service (I7)
  embed: Embed;                    // claim embeddings (F7)
  checkCluster: CheckCluster;      // Precious's research check (I2)
  fetchFn?: typeof fetch;
  paidFetch?: PaidFetch;           // PeeKay's x402 fetch (I8), for paid feeds
  env?: Record<string, string | undefined>;
  now?: () => Date;
}
