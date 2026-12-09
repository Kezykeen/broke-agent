// Alex's LLM budget (separate from PeeKay's data budget, I9). Spend is logged to llm_calls.
// The real cap must live in Postgres; an in-process guard resets on restart (lanesra-inference budget.py).
import type { InferContext, TaskName } from '@broke-agent/contracts';
import { BudgetExceeded } from './errors.ts';
import type { AttemptRecord } from './complete.ts';

export const DAILY_LLM_BUDGET_USD = 0.5;

/** Where the cost figure came from: a null cost means unpriced, not free (lanesra-inference calllog.py). */
export type CostSource = 'reported' | 'unpriced' | 'not_billed' | 'cache';

export interface LlmCallRow {
  runId: string; task: TaskName; caller: InferContext['caller'];
  vendor?: string; model?: string; attempts: number;
  inputTokens: number; outputTokens: number;
  costUsd: number | null; costSource: CostSource;
  durationMs: number; errorKind?: string; at: string;
}

let spentTodayUsd = 0; // TODO: read today's sum from llm_calls instead

export async function assertLlmBudget(): Promise<void> {
  if (spentTodayUsd >= DAILY_LLM_BUDGET_USD) throw new BudgetExceeded(`daily LLM budget of $${DAILY_LLM_BUDGET_USD} spent`);
}

export function rowsFor(task: TaskName, ctx: InferContext, records: AttemptRecord[]): LlmCallRow[] {
  const at = new Date().toISOString();
  return records.map((r) => ({
    runId: ctx.runId, task, caller: ctx.caller, vendor: r.vendor, model: r.model, attempts: r.attempts,
    inputTokens: r.inputTokens, outputTokens: r.outputTokens,
    costUsd: r.costUsd ?? null,
    costSource: r.attempts === 0 ? 'not_billed' : r.costUsd === undefined ? 'unpriced' : 'reported',
    durationMs: r.durationMs, errorKind: r.error?.kind, at,
  }));
}

export async function logCalls(rows: LlmCallRow[]): Promise<void> {
  for (const row of rows) spentTodayUsd += row.costUsd ?? 0;
  // TODO: insert rows into llm_calls.
}
