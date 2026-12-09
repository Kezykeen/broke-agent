// F6: event sensitivity. How much has this kind of news moved this stock before?
// That becomes relevance r (0 to 1), one of the weights in Alex's news score.
//
// Earnings first (PRD): for every past earnings date we measure the return
// from the close before the report to the close the day after it (a 2-day
// window, so it works whether results came before the open or after the
// close), and to 5 days after. We compare the average size of that move with
// the stock's normal 2-day move:
//   ratio 1 (no bigger than a normal day) -> r = 0
//   ratio 4 or more                       -> r = 1
// Other claim types have no event history yet, so they use fixed priors,
// stored with source 'prior' so the decision log can say so.
import { and, asc, eq, lt, sql } from 'drizzle-orm';
import type { ClaimType } from '@broke-agent/contracts';
import { earningsEvents, eventSensitivity, prices, type SystemDb } from '@broke-agent/db/pg';
import { clamp, mean, round, sd } from './util.ts';

export const CLAIM_TYPES: ClaimType[] = ['earnings', 'product', 'deal', 'legal_regulatory', 'leadership', 'capital', 'analyst', 'macro_sector', 'other'];

/** Starting relevance per claim type until there is history to measure. */
export const PRIOR_RELEVANCE: Record<ClaimType, number> = {
  earnings: 0.6, deal: 0.4, legal_regulatory: 0.4, product: 0.3, leadership: 0.3,
  capital: 0.3, macro_sector: 0.3, analyst: 0.2, other: 0.1,
};

export const MIN_EVENTS = 4;

export interface SensitivityStats {
  n: number; mean1d: number; sd1d: number; mean5d: number; sd5d: number;
  meanAbs1d: number; normalAbs1d: number; relevance: number;
}

/** Pure: event days and a price series (sorted by date, all before asOf) to stats. */
export function sensitivityFromEvents(eventDates: string[], bars: { date: string; close: number }[]): SensitivityStats | null {
  const ret1: number[] = [];
  const ret5: number[] = [];
  for (const e of eventDates) {
    const idx = bars.findIndex((b) => b.date >= e);
    if (idx < 1 || idx + 5 >= bars.length) continue;
    const before = bars[idx - 1].close;
    ret1.push(bars[idx + 1].close / before - 1);
    ret5.push(bars[idx + 5].close / before - 1);
  }
  if (ret1.length < MIN_EVENTS) return null;

  const recent = bars.slice(-504); // about two years of normal 2-day moves
  const normal: number[] = [];
  for (let i = 0; i + 2 < recent.length; i++) normal.push(Math.abs(recent[i + 2].close / recent[i].close - 1));
  const normalAbs1d = mean(normal);
  const meanAbs1d = mean(ret1.map(Math.abs));
  return {
    n: ret1.length, mean1d: round(mean(ret1), 4), sd1d: round(sd(ret1), 4), mean5d: round(mean(ret5), 4), sd5d: round(sd(ret5), 4),
    meanAbs1d: round(meanAbs1d, 4), normalAbs1d: round(normalAbs1d, 4),
    relevance: round(clamp((meanAbs1d / normalAbs1d - 1) / 3, 0, 1), 3),
  };
}

/** Builds event_sensitivity rows for one company, using only events and prices before asOf. */
export async function computeEventSensitivity(db: SystemDb, companyId: string, symbol: string, asOf: string): Promise<void> {
  const events = await db.select({ date: earningsEvents.date }).from(earningsEvents)
    .where(and(eq(earningsEvents.symbol, symbol), lt(earningsEvents.date, asOf)));
  const bars = await db.select({ date: prices.date, close: prices.close }).from(prices)
    .where(and(eq(prices.symbol, symbol), lt(prices.date, asOf))).orderBy(asc(prices.date));
  const earnings = sensitivityFromEvents(events.map((e) => e.date), bars);

  const rows = CLAIM_TYPES.map((claimType) => {
    if (claimType === 'earnings' && earnings) return { companyId, claimType, asOf, source: 'history' as const, ...earnings };
    return { companyId, claimType, asOf, source: 'prior' as const, n: 0, relevance: PRIOR_RELEVANCE[claimType] };
  });
  await db.insert(eventSensitivity).values(rows).onConflictDoUpdate({
    target: [eventSensitivity.companyId, eventSensitivity.claimType, eventSensitivity.asOf],
    set: {
      n: sql`excluded.n`, mean1d: sql`excluded.mean_1d`, sd1d: sql`excluded.sd_1d`, mean5d: sql`excluded.mean_5d`, sd5d: sql`excluded.sd_5d`,
      meanAbs1d: sql`excluded.mean_abs_1d`, normalAbs1d: sql`excluded.normal_abs_1d`, relevance: sql`excluded.relevance`, source: sql`excluded.source`,
    },
  });
}

/** Relevance r for a company and claim type as known before asOf; falls back to the prior. */
export async function relevanceFor(db: SystemDb, companyId: string, claimType: ClaimType, asOf: string): Promise<{ r: number; source: 'history' | 'prior' }> {
  const [row] = await db.select().from(eventSensitivity)
    .where(and(eq(eventSensitivity.companyId, companyId), eq(eventSensitivity.claimType, claimType), sql`${eventSensitivity.asOf} <= ${asOf}::date`))
    .orderBy(sql`${eventSensitivity.asOf} desc`).limit(1);
  return row ? { r: row.relevance, source: row.source } : { r: PRIOR_RELEVANCE[claimType], source: 'prior' };
}
