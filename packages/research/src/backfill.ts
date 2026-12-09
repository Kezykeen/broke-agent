// F2: one-off backfill per company: 10 years of daily prices with splits and
// dividends (Yahoo), fundamentals (SEC EDGAR) and earnings dates (Alpha Vantage,
// one call per company, skipped once we have them). Then metrics, event
// sensitivity and today's R, so a new company is ready for decide() at once.
import { count, eq } from 'drizzle-orm';
import { companies, earningsEvents, type SystemDb } from '@broke-agent/db/pg';
import { researchEnv, type ResearchEnv } from './env.ts';
import { computeMetrics } from './metrics.ts';
import { computeEventSensitivity } from './sensitivity.ts';
import { computeResearchSignals } from './signal.ts';
import { BudgetExhausted, fetchEarnings } from './sources/alphaVantage.ts';
import { cikForTicker, companyFacts } from './sources/edgar.ts';
import { fetchDailyHistory } from './sources/yahoo.ts';
import { upsertActions, upsertBars, upsertEarnings, upsertFacts } from './store.ts';
import { addDays, isoDay, type FetchFn } from './util.ts';

export interface BackfillReport { symbol: string; bars: number; facts: number; earnings: number | 'skipped' | 'kept'; error?: string }

export async function backfillSymbol(db: SystemDb, symbol: string, fetchFn: FetchFn = fetch): Promise<number> {
  const { bars, actions } = await fetchDailyHistory(symbol, '10y', fetchFn);
  await upsertBars(db, symbol, bars, 'yahoo');
  await upsertActions(db, symbol, actions, 'yahoo');
  return bars.length;
}

export async function backfillCompany(
  db: SystemDb, companyId: string, opts: { env?: ResearchEnv; fetchFn?: FetchFn } = {},
): Promise<BackfillReport> {
  const env = opts.env ?? researchEnv();
  const fetchFn = opts.fetchFn ?? fetch;
  const [c] = await db.select().from(companies).where(eq(companies.id, companyId));
  if (!c) throw new Error(`backfill: unknown company ${companyId}; run universe.build first`);
  const report: BackfillReport = { symbol: c.ticker, bars: 0, facts: 0, earnings: 'skipped' };
  try {
    report.bars = await backfillSymbol(db, c.ticker, fetchFn);

    const cik = c.cik ?? await cikForTicker(c.ticker, env.secUserAgent, fetchFn);
    if (cik) {
      const facts = await companyFacts(cik, env.secUserAgent, fetchFn);
      await upsertFacts(db, c.id, facts);
      report.facts = facts.length;
    }

    const [{ n }] = await db.select({ n: count() }).from(earningsEvents).where(eq(earningsEvents.symbol, c.ticker));
    if (n > 0) report.earnings = 'kept';
    else if (env.alphaVantageKey) {
      try {
        const rows = await fetchEarnings(db, c.ticker, env.alphaVantageKey, env.alphaVantageDailyLimit, fetchFn);
        await upsertEarnings(db, c.ticker, rows, 'alphavantage');
        report.earnings = rows.length;
      } catch (err) {
        if (!(err instanceof BudgetExhausted)) throw err;
        report.earnings = 'skipped'; // try again tomorrow, inside the daily limit
      }
    }
  } catch (err) {
    report.error = (err as Error).message;
  }
  return report;
}

/** Backfill the whole universe plus the benchmark, then compute everything. */
export async function backfillAll(db: SystemDb, opts: { env?: ResearchEnv; fetchFn?: FetchFn; now?: Date } = {}): Promise<BackfillReport[]> {
  const env = opts.env ?? researchEnv();
  const today = isoDay(opts.now ?? new Date());
  const list = await db.select().from(companies).where(eq(companies.status, 'tradable'));
  const reports: BackfillReport[] = [];
  reports.push({ symbol: env.benchmarkSymbol, bars: await backfillSymbol(db, env.benchmarkSymbol, opts.fetchFn), facts: 0, earnings: 'skipped' });
  for (const c of list) reports.push(await backfillCompany(db, c.id, opts));

  await computeMetrics(db, '1900-01-01', env.benchmarkSymbol);
  for (const c of list) await computeEventSensitivity(db, c.id, c.ticker, addDays(today, 1));
  await computeResearchSignals(db, today);
  return reports;
}
