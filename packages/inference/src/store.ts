// Where infer() keeps its cache and call log: in memory (tests, scripts) or in
// Postgres (llm_cache and llm_calls), so the cache and the daily budget survive restarts.
import { eq, gte, sql } from 'drizzle-orm';
import type { TaskName } from '@broke-agent/contracts';
import { llmCache, llmCalls, type SystemDb } from '@broke-agent/db/pg';
import type { LlmCallRow } from './budget.ts';

export interface InferStore {
  cacheGet(key: string): Promise<unknown | undefined>;
  cacheSet(key: string, task: TaskName, output: unknown): Promise<void>;
  logCalls(rows: LlmCallRow[]): Promise<void>;
  /** USD spent since 00:00 UTC of `now`. Unpriced calls add 0 here but stay visible in the log. */
  spentTodayUsd(now: Date): Promise<number>;
}

const dayStart = (now: Date) => `${now.toISOString().slice(0, 10)}T00:00:00.000Z`;

export function memoryStore(): InferStore & { rows: LlmCallRow[] } {
  const cache = new Map<string, unknown>();
  const rows: LlmCallRow[] = [];
  return {
    rows,
    async cacheGet(key) { return cache.get(key); },
    async cacheSet(key, _task, output) { cache.set(key, output); },
    async logCalls(r) { rows.push(...r); },
    async spentTodayUsd(now) {
      const from = dayStart(now);
      return rows.filter((r) => r.at >= from).reduce((s, r) => s + (r.costUsd ?? 0), 0);
    },
  };
}

export function pgStore(db: SystemDb): InferStore {
  return {
    async cacheGet(key) {
      const [row] = await db.select({ output: llmCache.output }).from(llmCache).where(eq(llmCache.key, key)).limit(1);
      return row?.output;
    },
    async cacheSet(key, task, output) {
      await db.insert(llmCache).values({ key, task, output, createdAt: new Date().toISOString() }).onConflictDoNothing();
    },
    async logCalls(rows) {
      if (!rows.length) return;
      await db.insert(llmCalls).values(rows.map((r) => ({
        runId: r.runId, task: r.task, caller: r.caller, vendor: r.vendor ?? null, model: r.model ?? null,
        attempts: r.attempts, inputTokens: r.inputTokens, outputTokens: r.outputTokens,
        costMicroUsd: r.costUsd === null ? null : BigInt(Math.round(r.costUsd * 1e6)),
        costSource: r.costSource, cacheHit: r.costSource === 'cache', durationMs: Math.round(r.durationMs),
        errorKind: r.errorKind ?? null, at: r.at,
      })));
    },
    async spentTodayUsd(now) {
      const [row] = await db.select({ micro: sql<string | null>`sum(${llmCalls.costMicroUsd})` }).from(llmCalls)
        .where(gte(llmCalls.at, dayStart(now)));
      return Number(row?.micro ?? 0) / 1e6;
    },
  };
}
