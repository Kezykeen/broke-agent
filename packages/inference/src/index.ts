// I7: every model call in Broke-Agent goes through infer(): cached, budgeted, logged, retried.
import type { Infer, InferContext, TaskName, TaskOutput } from '@broke-agent/contracts';
import { cacheKey, cacheGet, cacheSet } from './cache.ts';
import { assertLlmBudget, logCalls, rowsFor } from './budget.ts';
import { complete } from './complete.ts';
import { fromException, type CallError } from './errors.ts';
import { VendorHealth } from './routing.ts';
import { tasks } from './tasks/index.ts';
import { vendorsFromEnv } from './vendors.ts';

export { embed } from './embed.ts';
export { tasks, UNTRUSTED_NOTE } from './tasks/index.ts';
export { complete } from './complete.ts';
export * from './errors.ts';
export * from './quote.ts';
export { VendorHealth } from './routing.ts';
export { anthropic, openAiCompatible, vendorsFromEnv, type Vendor } from './vendors.ts';

/** Thrown by infer(); `error.retryable` tells the job queue whether to re-run. */
export class InferError extends Error {
  readonly error: CallError;
  constructor(error: CallError) {
    super(`${error.kind}: ${error.message}`);
    this.error = error;
  }
}

const health = new VendorHealth();
const DEFAULT_DEADLINE_MS = 60_000;

export const infer: Infer = async (task, input, ctx) => {
  const key = cacheKey(task, input);
  const hit = await cacheGet(task, key);
  if (hit) {
    await logCalls([cacheRow(task, ctx)]);
    return hit;
  }
  try {
    await assertLlmBudget();
  } catch (err) {
    throw new InferError(fromException(err));
  }
  const def = tasks[task as TaskName];
  const result = await complete({
    vendors: vendorsFromEnv(),
    messages: [
      { role: 'system', content: def.system },
      { role: 'user', content: def.user(input as never) },
    ],
    parse: (raw) => def.parse(raw, input as never) as TaskOutput[typeof task],
    health,
    deadlineMs: def.deadlineMs ?? DEFAULT_DEADLINE_MS,
    vendorTryMs: (def.deadlineMs ?? DEFAULT_DEADLINE_MS) * 0.6,
  });
  await logCalls(rowsFor(task, ctx, result.records));
  if (result.error || result.output === undefined) throw new InferError(result.error ?? fromException(new Error('no output')));
  await cacheSet(task, key, result.output);
  return result.output;
};

function cacheRow(task: TaskName, ctx: InferContext) {
  return {
    runId: ctx.runId, task, caller: ctx.caller, attempts: 0, inputTokens: 0, outputTokens: 0,
    costUsd: 0, costSource: 'cache' as const, durationMs: 0, at: new Date().toISOString(),
  };
}
