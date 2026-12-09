// Alex's workers on the queues this package's job table names (news.collect,
// news.run, news.event). Same pattern as Precious's workers: a runs row per run,
// singleton keys from the job table, and each news run ends by enqueueing
// decisions.run (for every stock after news.run, for one stock after news.event).
import type { PgBoss } from 'pg-boss';
import type { Infer, TriggerEvent } from '@broke-agent/contracts';
import type { SystemDb } from '@broke-agent/db/pg';
import { createInfer, embedFromEnv, pgStore } from '@broke-agent/inference';
import {
  handleCollect, handleNewsEvent, handleNewsRun, listeningKeys, MAX_EVENT_RUNS_PER_STOCK_PER_DAY, triggerId,
  type ListeningDeps,
} from '@broke-agent/listening';
import { BudgetExhausted, createCheckCluster, researchEnv, spendCall } from '@broke-agent/research';
import { enqueueDecisions } from './workers.ts';
import { alreadyDone, withRun } from './runs.ts';

const today = (d = new Date()) => d.toISOString().slice(0, 10);

/** The listening deps wired to the real services: infer() on Postgres, voyage embeddings, Precious's checkCluster. */
export function listeningDeps(db: SystemDb, over: Partial<ListeningDeps> = {}): ListeningDeps & { infer: Infer } {
  return {
    infer: createInfer({ store: pgStore(db) }),
    embed: embedFromEnv(),
    checkCluster: createCheckCluster(db, { env: researchEnv() }),
    ...over,
  };
}

/** Enqueue an event run unless the stock has had 5 today (shared with price-move triggers). */
export async function enqueueEvent(boss: PgBoss, db: SystemDb, trigger: TriggerEvent, now = new Date()): Promise<boolean> {
  try { await spendCall(db, `event:${trigger.companyId}`, MAX_EVENT_RUNS_PER_STOCK_PER_DAY, now); } catch (err) {
    if (err instanceof BudgetExhausted) return false;
    throw err;
  }
  await boss.send('news.event', trigger, { singletonKey: listeningKeys.event(trigger) });
  return true;
}

export async function registerListeningWorkers(boss: PgBoss, db: SystemDb, deps: ListeningDeps = listeningDeps(db)): Promise<void> {
  const one = <T>(fn: (data: T) => Promise<unknown>) => async (jobs: { data: T }[]) => { for (const j of jobs) await fn(j.data); };

  await boss.work('news.collect', one(async () => {
    const now = new Date();
    await withRun(db, 'news.collect', listeningKeys.collect(now), async (runId) => {
      const stats = await handleCollect(db, deps, runId);
      const queued: string[] = [];
      for (const t of stats.triggers) if (await enqueueEvent(boss, db, t, now)) queued.push(listeningKeys.event(t));
      return { ...stats, triggers: stats.triggers.length, queued };
    }, now);
  }));

  await boss.work('news.run', one(async () => {
    const date = today();
    const key = listeningKeys.run(date);
    if (await alreadyDone(db, 'news.run', key)) return;
    await withRun(db, 'news.run', key, async (runId) => {
      const res = await handleNewsRun(db, deps, runId);
      await enqueueDecisions(boss, {});
      return { collected: res.collected.stored, analysed: res.analysed.companies, errors: res.analysed.errors, news: res.analysed.results.map((r) => ({ companyId: r.companyId, news: r.news })) };
    });
  }));

  await boss.work<TriggerEvent>('news.event', one(async (trigger) => {
    if (!trigger?.companyId) return;
    const key = listeningKeys.event(trigger);
    await withRun(db, 'news.event', key, async (runId) => {
      const stats = await handleNewsEvent(db, deps, trigger, runId);
      await enqueueDecisions(boss, { companyId: trigger.companyId, trigger: triggerId(trigger) });
      return { ...stats, reason: trigger.reason };
    });
  }));
}
