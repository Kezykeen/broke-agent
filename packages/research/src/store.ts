// Writes for price history, kept in one place so every writer upserts the same way.
import { sql } from 'drizzle-orm';
import { corporateActions, earningsEvents, fundamentals, prices, type SystemDb } from '@broke-agent/db/pg';
import type { CorporateAction, DailyBar } from './sources/yahoo.ts';
import type { EarningsRow } from './sources/alphaVantage.ts';
import type { Fact } from './sources/edgar.ts';

const chunks = <T>(xs: T[], n = 500) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

export async function upsertBars(db: SystemDb, symbol: string, bars: DailyBar[], source: string, now = new Date()): Promise<number> {
  for (const part of chunks(bars)) {
    await db.insert(prices).values(part.map((b) => ({ symbol, ...b, source, fetchedAt: now.toISOString() })))
      .onConflictDoUpdate({
        target: [prices.symbol, prices.date],
        set: {
          open: sql`excluded.open`, high: sql`excluded.high`, low: sql`excluded.low`, close: sql`excluded.close`,
          volume: sql`excluded.volume`, source: sql`excluded.source`, fetchedAt: sql`excluded.fetched_at`,
        },
      });
  }
  return bars.length;
}

export async function upsertActions(db: SystemDb, symbol: string, actions: CorporateAction[], source: string): Promise<void> {
  if (!actions.length) return;
  await db.insert(corporateActions).values(actions.map((a) => ({ symbol, ...a, source })))
    .onConflictDoUpdate({ target: [corporateActions.symbol, corporateActions.date, corporateActions.kind], set: { value: sql`excluded.value` } });
}

export async function upsertEarnings(db: SystemDb, symbol: string, rows: EarningsRow[], source: string): Promise<void> {
  for (const part of chunks(rows.filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.date)))) {
    await db.insert(earningsEvents).values(part.map((r) => ({ symbol, ...r, source })))
      .onConflictDoUpdate({
        target: [earningsEvents.symbol, earningsEvents.date],
        set: { reportedEps: sql`excluded.reported_eps`, estimatedEps: sql`excluded.estimated_eps`, surprisePct: sql`excluded.surprise_pct` },
      });
  }
}

export async function upsertFacts(db: SystemDb, companyId: string, facts: Fact[]): Promise<void> {
  for (const part of chunks(facts)) {
    await db.insert(fundamentals).values(part.map((f) => ({ companyId, ...f })))
      .onConflictDoNothing();
  }
}
