// Alex's pg-boss queues. The names, schedules and singleton keys live in Precious's
// scheduler job table (packages/scheduler/src/jobs.ts): news.collect, news.run and
// news.event. The scheduler's listeningWorkers.ts runs the handlers below.
import type { TriggerEvent } from '@broke-agent/contracts';
import type { SystemDb } from '@broke-agent/db/pg';
import { analyse, analyseAll } from './analyse.ts';
import { collectNews } from './collect.ts';
import type { ListeningDeps } from './deps.ts';
import { seedSources } from './sources.ts';
import { triggerId } from './triggers.ts';

export const QUEUES = { collect: 'news.collect', run: 'news.run', event: 'news.event' } as const;

export const listeningKeys = {
  /** One collect per 10-minute slot. */
  collect: (now: Date) => `collect:${now.toISOString().slice(0, 15)}0`,
  run: (date: string) => `news:${date}`,
  event: (t: TriggerEvent) => `event:${t.companyId}:${triggerId(t)}`,
};

export async function handleCollect(db: SystemDb, deps: ListeningDeps, runId: string) {
  await seedSources(db);
  return collectNews(db, deps, { runId });
}

/** The daily sweep: collect once more, then analyse every tradable stock. */
export async function handleNewsRun(db: SystemDb, deps: ListeningDeps, runId: string) {
  const collected = await handleCollect(db, deps, runId);
  const analysed = await analyseAll(db, deps, runId);
  return { collected, analysed };
}

/** An event run for one stock. */
export async function handleNewsEvent(db: SystemDb, deps: ListeningDeps, trigger: TriggerEvent, runId: string) {
  return analyse(db, deps, trigger.companyId, runId);
}
