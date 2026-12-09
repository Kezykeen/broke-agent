// Alpha Vantage: earnings report dates. The free tier allows 25 requests a
// day, so every call is counted in api_usage first and refused past the limit
// (PRD acceptance criterion: Alpha Vantage stays inside 25 requests a day).
import { sql } from 'drizzle-orm';
import { apiUsage, type SystemDb } from '@broke-agent/db/pg';
import { fetchJson, isoDay, type FetchFn } from '../util.ts';

export interface EarningsRow { date: string; reportedEps: number | null; estimatedEps: number | null; surprisePct: number | null }

export class BudgetExhausted extends Error {}

/** Count one call against today's budget; throws BudgetExhausted when over. */
export async function spendCall(db: SystemDb, source: string, limit: number, now = new Date()): Promise<number> {
  const rows = await db.insert(apiUsage).values({ source, day: isoDay(now), count: 1 })
    .onConflictDoUpdate({ target: [apiUsage.source, apiUsage.day], set: { count: sql`${apiUsage.count} + 1` } })
    .returning({ count: apiUsage.count });
  const count = rows[0]?.count ?? 1;
  if (count > limit) throw new BudgetExhausted(`${source}: daily limit of ${limit} reached`);
  return count;
}

const n = (v: string | undefined) => (v && v !== 'None' && Number.isFinite(Number(v)) ? Number(v) : null);

export async function fetchEarnings(
  db: SystemDb, symbol: string, key: string, limit: number, fetchFn: FetchFn = fetch,
): Promise<EarningsRow[]> {
  await spendCall(db, 'alphavantage', limit);
  type Raw = { quarterlyEarnings?: { reportedDate: string; reportedEPS?: string; estimatedEPS?: string; surprisePercentage?: string }[]; Note?: string; Information?: string };
  const url = `https://www.alphavantage.co/query?function=EARNINGS&symbol=${encodeURIComponent(symbol)}&apikey=${encodeURIComponent(key)}`;
  const raw = await fetchJson<Raw>(fetchFn, url);
  if (!raw.quarterlyEarnings) throw new Error(`alphavantage ${symbol}: ${raw.Note ?? raw.Information ?? 'no earnings data'}`);
  return raw.quarterlyEarnings.map((q) => ({
    date: q.reportedDate, reportedEps: n(q.reportedEPS), estimatedEps: n(q.estimatedEPS), surprisePct: n(q.surprisePercentage),
  }));
}
