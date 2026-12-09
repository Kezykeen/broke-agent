// I7: every model call in Broke-Agent goes through infer(): cached, budgeted, logged, retried.
//
//   const infer = createInfer({ store: pgStore(db) });   // workers: cache and log in Postgres
//   await infer('explain_decision', input, { runId, caller: 'decision' });
//
// DeepSeek is the main vendor (LLM_VENDORS defaults to deepseek,anthropic,openrouter);
// a vendor is used only when its API key is set.
import type { Infer, InferContext, TaskName, TaskOutput } from '@broke-agent/contracts';
import { assertLlmBudget, cacheRow, rowsFor } from './budget.ts';
import { cacheKey } from './cache.ts';
import { complete } from './complete.ts';
import { fromException, type CallError } from './errors.ts';
import { VendorHealth } from './routing.ts';
import { memoryStore, type InferStore } from './store.ts';
import { tasks } from './tasks/index.ts';
import { vendorsFromEnv, type Vendor } from './vendors.ts';

export { cosine, embed, embedFromEnv, hashEmbedding, localEmbed, voyageBaseUrl, voyageEmbed, VOYAGE_MODEL } from './embed.ts';
export { CLAIM_TYPES, MAX_ARTICLE_CHARS, tasks, UNTRUSTED_NOTE, type TaskDef } from './tasks/index.ts';
export { complete } from './complete.ts';
export * from './errors.ts';
export * from './quote.ts';
export { detectInjection, INJECTION_QUALITY_CAP } from './injection.ts';
export { VendorHealth } from './routing.ts';
export { anthropic, openAiCompatible, vendorsFromEnv, type Vendor } from './vendors.ts';
export { memoryStore, pgStore, type InferStore } from './store.ts';
export { DAILY_LLM_BUDGET_USD, type LlmCallRow } from './budget.ts';
export { cacheKey } from './cache.ts';
export { estimateUsd, priceFor } from './pricing.ts';

/** Thrown by infer(); `error.retryable` tells the job queue whether to re-run. */
export class InferError extends Error {
  readonly error: CallError;
  constructor(error: CallError) {
    super(`${error.kind}: ${error.message}`);
    this.error = error;
    this.name = 'InferError';
  }
}

const DEFAULT_DEADLINE_MS = 60_000;

export interface InferOptions {
  store?: InferStore;
  /** Defaults to the vendors whose keys are set, in LLM_VENDORS order. */
  vendors?: Vendor[];
  budgetUsd?: number;
  now?: () => Date;
}

export function createInfer(opts: InferOptions = {}): Infer {
  const store = opts.store ?? memoryStore();
  const health = new VendorHealth();
  const now = opts.now ?? (() => new Date());

  return async <T extends TaskName>(task: T, input: Parameters<Infer>[1], ctx: InferContext): Promise<TaskOutput[T]> => {
    const def = tasks[task];
    const key = cacheKey(task, def.version, input);
    const hit = await store.cacheGet(key);
    if (hit !== undefined) {
      await store.logCalls([cacheRow(task, ctx, now().toISOString())]);
      return hit as TaskOutput[T];
    }
    try {
      await assertLlmBudget(store, now(), opts.budgetUsd);
    } catch (err) {
      throw new InferError(fromException(err));
    }
    const deadlineMs = def.deadlineMs ?? DEFAULT_DEADLINE_MS;
    const result = await complete({
      vendors: opts.vendors ?? vendorsFromEnv(),
      messages: [
        { role: 'system', content: def.system },
        { role: 'user', content: def.user(input as never) },
      ],
      parse: (raw) => def.parse(raw, input as never) as TaskOutput[T],
      health,
      deadlineMs,
      vendorTryMs: deadlineMs * 0.6,
    });
    await store.logCalls(rowsFor(task, ctx, result.records, now().toISOString()));
    if (result.error || result.output === undefined) throw new InferError(result.error ?? fromException(new Error('no output')));
    await store.cacheSet(key, task, result.output);
    return result.output;
  };
}

/** In-memory infer() for scripts and tests. Workers should use createInfer({ store: pgStore(db) }). */
export const infer: Infer = createInfer();
