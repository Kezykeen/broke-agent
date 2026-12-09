// F3: the nightly update, after the US close (21:30 UTC, Monday to Friday).
//   prices.update     fetch the last few daily bars for every symbol
//   research.compute  metrics (SQL), event sensitivity and R for the day
//
// The bar source is a parameter. The default calls Yahoo directly; the PRD
// wants it to go through our own x402-gated /data/prices, which plugs in here
// once PeeKay's agentFetch exists (see dataApi.ts).
import { eq } from 'drizzle-orm';
import { companies, type SystemDb } from '@broke-agent/db/pg';
import { researchEnv, type ResearchEnv } from './env.ts';
import { computeMetrics } from './metrics.ts';
import { computeEventSensitivity } from './sensitivity.ts';
import { computeResearchSignals } from './signal.ts';
import { fetchDailyHistory, type DailyBar } from './sources/yahoo.ts';
import { upsertBars } from './store.ts';
import { addDays } from './util.ts';

export type BarSource = (symbol: string) => Promise<DailyBar[]>;

export const yahooBars: BarSource = async (symbol) => (await fetchDailyHistory(symbol, '5d')).bars;

export async function updatePrices(
  db: SystemDb, opts: { env?: ResearchEnv; source?: BarSource; date: string },
): Promise<{ updated: string[]; failed: { symbol: string; error: string }[] }> {
  const env = opts.env ?? researchEnv();
  const source = opts.source ?? yahooBars;
  const list = await db.select({ ticker: companies.ticker }).from(companies).where(eq(companies.status, 'tradable'));
  const symbols = [env.benchmarkSymbol, ...list.map((c) => c.ticker)];
  const updated: string[] = [];
  const failed: { symbol: string; error: string }[] = [];
  for (const symbol of symbols) {
    try {
      // never store a bar dated after the run date (no look-ahead in replays)
      const bars = (await source(symbol)).filter((b) => b.date <= opts.date);
      await upsertBars(db, symbol, bars, 'yahoo');
      updated.push(symbol);
    } catch (err) {
      failed.push({ symbol, error: (err as Error).message });
    }
  }
  return { updated, failed };
}

export async function computeResearch(db: SystemDb, opts: { env?: ResearchEnv; date: string }): Promise<{ signals: number }> {
  const env = opts.env ?? researchEnv();
  await computeMetrics(db, addDays(opts.date, -10), env.benchmarkSymbol);
  const list = await db.select().from(companies).where(eq(companies.status, 'tradable'));
  for (const c of list) await computeEventSensitivity(db, c.id, c.ticker, addDays(opts.date, 1));
  return { signals: await computeResearchSignals(db, opts.date) };
}
