// The pg-boss wiring: create every queue, put the timed ones on their
// schedules, and register the workers for Precious's queues. Alex and PeeKay
// register their own workers with boss.work() on the same queue names.
import type { PgBoss } from 'pg-boss';
import type { Infer, TriggerEvent } from '@broke-agent/contracts';
import { companies, prices, type SystemDb } from '@broke-agent/db/pg';
import { getWalletSnapshot } from '@broke-agent/executor';
import { fromPriceMove, MAX_EVENT_RUNS_PER_STOCK_PER_DAY } from '@broke-agent/listening';
import {
  backfillCompany, backfillSymbol, BudgetExhausted, buildUniverse, computeResearch, priceWatch,
  researchEnv, spendCall, updatePrices, type ResearchEnv,
} from '@broke-agent/research';
import { count, eq } from 'drizzle-orm';
import { runDecisions, spentAgainstCap, type DecisionsDeps } from './decisionsRun.ts';
import { JOBS, keys, type DecisionsRunData, type JobName } from './jobs.ts';
import { alreadyDone, withRun } from './runs.ts';

const today = (d = new Date()) => d.toISOString().slice(0, 10);

export async function setupQueues(boss: PgBoss): Promise<void> {
  for (const [name, spec] of Object.entries(JOBS) as [JobName, (typeof JOBS)[JobName]][]) {
    await boss.createQueue(name, { policy: 'stately' }).catch((err: Error) => {
      if (!/exists/i.test(err.message)) throw err;
    });
    if ('cron' in spec) await boss.schedule(name, spec.cron, null, { tz: 'tz' in spec ? spec.tz : 'UTC' });
  }
}

/** For Alex: end news.run / news.event with this. */
export async function enqueueDecisions(boss: PgBoss, data: DecisionsRunData = {}): Promise<string | null> {
  return boss.send('decisions.run', data, { singletonKey: keys.decisions(new Date(), data.companyId, data.trigger) });
}

/** Default walletState until PeeKay's live one is wired in: his snapshot, with spend from our intents. */
export const defaultWalletState: DecisionsDeps['walletState'] = async (bucket, { db }) =>
  getWalletSnapshot({ bucket, spentAgainstCap: await spentAgainstCap(db, bucket.id) });

export async function registerWorkers(
  boss: PgBoss, db: SystemDb, opts: { env?: ResearchEnv; walletState?: DecisionsDeps['walletState']; infer?: Infer } = {},
): Promise<void> {
  const env = opts.env ?? researchEnv();
  const one = <T>(fn: (data: T) => Promise<unknown>) => async (jobs: { data: T }[]) => { for (const j of jobs) await fn(j.data); };

  await boss.work('universe.build', one(async () => {
    const key = keys.universe(new Date());
    if (await alreadyDone(db, 'universe.build', key)) return;
    await withRun(db, 'universe.build', key, async () => {
      const res = await buildUniverse(db, { env });
      // backfill any company we have no history for yet (once per company)
      const listed = await db.select().from(companies).where(eq(companies.status, 'tradable'));
      const backfilled: string[] = [];
      const [{ n: spy }] = await db.select({ n: count() }).from(prices).where(eq(prices.symbol, env.benchmarkSymbol));
      if (!spy) await backfillSymbol(db, env.benchmarkSymbol);
      for (const c of listed) {
        const [{ n }] = await db.select({ n: count() }).from(prices).where(eq(prices.symbol, c.ticker));
        if (!n) { await backfillCompany(db, c.id, { env }); backfilled.push(c.id); }
      }
      if (backfilled.length) await computeResearch(db, { env, date: today() });
      return { ...res, backfilled };
    });
  }));

  await boss.work('prices.update', one(async () => {
    const date = today();
    if (await alreadyDone(db, 'prices.update', keys.prices(date))) return;
    await withRun(db, 'prices.update', keys.prices(date), async () => {
      const res = await updatePrices(db, { env, date });
      await boss.send('research.compute', { date }, { singletonKey: keys.research(date) });
      return res;
    });
  }));

  await boss.work<{ date?: string }>('research.compute', one(async (data) => {
    const date = data?.date ?? today();
    await withRun(db, 'research.compute', keys.research(date), () => computeResearch(db, { env, date }));
  }));

  await boss.work('prices.watch', one(async () => {
    const now = new Date();
    const res = await withRun(db, 'prices.watch', keys.watch(now.toISOString()), () => priceWatch(db, { env, now }));
    for (const move of res.moves) {
      const trigger: TriggerEvent | null = fromPriceMove(move);
      if (!trigger) continue;
      try { await spendCall(db, `event:${trigger.companyId}`, MAX_EVENT_RUNS_PER_STOCK_PER_DAY, now); }
      catch (err) { if (err instanceof BudgetExhausted) continue; throw err; }
      await boss.send('news.event', trigger, { singletonKey: `event:${trigger.companyId}:${res.slot}` });
    }
  }));

  await boss.work<DecisionsRunData>('decisions.run', one(async (data) => {
    const now = new Date();
    const key = keys.decisions(now, data?.companyId, data?.trigger);
    await withRun(db, 'decisions.run', key, (runId) => runDecisions(db, { runId, asOf: now, companyId: data?.companyId }, {
      walletState: opts.walletState ?? defaultWalletState,
      infer: opts.infer,
      enqueueTrade: async (intentKey) => { await boss.send('trades.execute', { intentKey }, { singletonKey: keys.trade(intentKey) }); },
    }), now);
  }));
}
