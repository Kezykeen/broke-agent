// Alex's LLM budget (separate from PeeKay's data budget, I9). Every vendor tried
// is one llm_calls row; the day's spend is summed from those rows, so the cap
// holds across restarts and across worker processes.
import type { InferContext, TaskName } from '@broke-agent/contracts';
import type { AttemptRecord } from './complete.ts';
import { BudgetExceeded } from './errors.ts';
import { estimateUsd } from './pricing.ts';
import type { InferStore } from './store.ts';

export const DAILY_LLM_BUDGET_USD = Number(process.env.LLM_DAILY_BUDGET_USD) || 0.5;

/** Where the cost figure came from: a null cost means unpriced, not free (lanesra-inference calllog.py). */
export type CostSource = 'reported' | 'estimated' | 'unpriced' | 'not_billed' | 'cache';

export interface LlmCallRow {
  runId: string; task: TaskName; caller: InferContext['caller'];
  vendor?: string; model?: string; attempts: number;
  inputTokens: number; outputTokens: number;
  costUsd: number | null; costSource: CostSource;
  durationMs: number; errorKind?: string; at: string;
}

export async function assertLlmBudget(store: InferStore, now = new Date(), cap = DAILY_LLM_BUDGET_USD): Promise<void> {
  const spent = await store.spentTodayUsd(now);
  if (spent >= cap) throw new BudgetExceeded(`daily LLM budget of $${cap} spent ($${spent.toFixed(4)} today)`);
}

export function rowsFor(task: TaskName, ctx: InferContext, records: AttemptRecord[], at = new Date().toISOString()): LlmCallRow[] {
  return records.map((r) => {
    const estimated = r.costUsd === undefined && r.attempts > 0 ? estimateUsd(r.vendor, r.inputTokens, r.outputTokens) : undefined;
    const costUsd = r.attempts === 0 ? 0 : r.costUsd ?? estimated ?? null;
    const costSource: CostSource = r.attempts === 0 ? 'not_billed'
      : r.costUsd !== undefined ? 'reported' : estimated !== undefined ? 'estimated' : 'unpriced';
    return {
      runId: ctx.runId, task, caller: ctx.caller, vendor: r.vendor, model: r.model, attempts: r.attempts,
      inputTokens: r.inputTokens, outputTokens: r.outputTokens, costUsd, costSource,
      durationMs: r.durationMs, errorKind: r.error?.kind, at,
    };
  });
}

export function cacheRow(task: TaskName, ctx: InferContext, at = new Date().toISOString()): LlmCallRow {
  return {
    runId: ctx.runId, task, caller: ctx.caller, attempts: 0, inputTokens: 0, outputTokens: 0,
    costUsd: 0, costSource: 'cache', durationMs: 0, at,
  };
}
