// F5: the research signal R, from -1 (charts look bad) to +1 (charts look good).
// Rules-based and versioned: change a weight or a scale, bump SIGNAL_VERSION,
// and every stored R says which rules made it.
//
// Five components, each scaled to -1..+1 before weighting:
//   trend       price vs its 200-day average, and the 50-day vs the 200-day
//   momentum    12-month return (+30% a year counts as +1)
//   drawdown    a penalty for being far below the 1-year high (30% down is -1)
//   volatility  a penalty for jumpiness above 30% a year (60% is -1)
//   valuation   P/E vs its own 5-year median (30% cheaper than usual is +1)
// A component with no data (a young stock, no EPS) is left out and the other
// weights are scaled up to fill its place.
import { and, desc, eq, lte, sql } from 'drizzle-orm';
import type { ClaimType } from '@broke-agent/contracts';
import {
  companies, eventSensitivity, fundamentals, metrics, prices, researchSignals, type SystemDb,
} from '@broke-agent/db/pg';
import { clamp, median, round } from './util.ts';
import { CLAIM_TYPES } from './sensitivity.ts';

export const SIGNAL_VERSION = 'R/1.0.0';

export const R_WEIGHTS = { trend: 0.35, momentum: 0.25, drawdown: 0.15, volatility: 0.10, valuation: 0.15 } as const;
type Component = keyof typeof R_WEIGHTS;

export interface RInputs {
  close: number; ma50: number | null; ma200: number | null; ret12m: number | null;
  vol90: number | null; drawdown: number | null;
  pe: number | null; medianPe: number | null;
}

export function computeR(m: RInputs): { R: number; components: Record<Component, number | null> } {
  const trendParts = [
    m.ma200 ? clamp((m.close / m.ma200 - 1) / 0.10) : null,
    m.ma50 && m.ma200 ? clamp((m.ma50 / m.ma200 - 1) / 0.05) : null,
  ].filter((x): x is number => x !== null);
  const components: Record<Component, number | null> = {
    trend: trendParts.length ? trendParts.reduce((a, b) => a + b) / trendParts.length : null,
    momentum: m.ret12m === null ? null : clamp(m.ret12m / 0.30),
    drawdown: m.drawdown === null ? null : -clamp(m.drawdown / 0.30, 0, 1),
    volatility: m.vol90 === null ? null : -clamp((m.vol90 - 0.30) / 0.30, 0, 1),
    valuation: m.pe && m.medianPe && m.pe > 0 && m.medianPe > 0 ? clamp((m.medianPe / m.pe - 1) / 0.30) : null,
  };
  let sum = 0;
  let weight = 0;
  for (const [k, v] of Object.entries(components) as [Component, number | null][]) {
    if (v === null) continue;
    sum += R_WEIGHTS[k] * v;
    weight += R_WEIGHTS[k];
  }
  const rounded = Object.fromEntries(Object.entries(components).map(([k, v]) => [k, v === null ? null : round(v)])) as Record<Component, number | null>;
  return { R: weight ? round(clamp(sum / weight)) : 0, components: rounded };
}

/** P/E now and its median at the last 5 fiscal year ends, using only EPS filed by `date`. */
async function valuation(db: SystemDb, companyId: string, symbol: string, close: number, date: string) {
  const eps = await db.select().from(fundamentals)
    .where(and(eq(fundamentals.companyId, companyId), eq(fundamentals.concept, 'EarningsPerShareDiluted'), lte(fundamentals.filed, date)))
    .orderBy(desc(fundamentals.periodEnd));
  const byYear = [...new Map(eps.map((e) => [e.periodEnd, e])).values()].slice(0, 6);
  if (!byYear.length || byYear[0].value <= 0) return { pe: null, medianPe: null };
  const pastPe: number[] = [];
  for (const e of byYear.slice(1)) {
    if (e.value <= 0) continue;
    const [p] = await db.select({ close: prices.close }).from(prices)
      .where(and(eq(prices.symbol, symbol), lte(prices.date, e.periodEnd))).orderBy(desc(prices.date)).limit(1);
    if (p) pastPe.push(p.close / e.value);
  }
  return { pe: close / byYear[0].value, medianPe: pastPe.length >= 3 ? median(pastPe) : null };
}

/** research.compute for one day: one research_signals row per company in the universe. */
export async function computeResearchSignals(db: SystemDb, date: string): Promise<number> {
  const universe = await db.select().from(companies).where(eq(companies.status, 'tradable'));
  let written = 0;
  for (const c of universe) {
    const [m] = await db.select().from(metrics)
      .where(and(eq(metrics.symbol, c.ticker), lte(metrics.date, date))).orderBy(desc(metrics.date)).limit(1);
    if (!m) continue;
    const { pe, medianPe } = await valuation(db, c.id, c.ticker, m.close, date);
    const { R, components } = computeR({ ...m, pe, medianPe });

    const sens = await db.select().from(eventSensitivity)
      .where(and(eq(eventSensitivity.companyId, c.id), sql`${eventSensitivity.asOf} <= ${date}::date`))
      .orderBy(desc(eventSensitivity.asOf));
    const latest = new Map<string, number>();
    for (const s of sens) if (!latest.has(s.claimType)) latest.set(s.claimType, s.relevance);

    const row = {
      companyId: c.id, date: m.date, signalVersion: SIGNAL_VERSION, R, components,
      metrics: {
        ma50: m.ma50 ?? 0, ma200: m.ma200 ?? 0, ret12m: m.ret12m ?? 0, vol30: m.vol30 ?? 0,
        vol90: m.vol90 ?? 0, drawdown: m.drawdown ?? 0, beta: m.beta ?? 0,
      },
      eventSensitivity: CLAIM_TYPES.filter((t) => latest.has(t)).map((t) => ({ claimType: t as ClaimType, relevance: latest.get(t)! })),
    };
    await db.insert(researchSignals).values(row).onConflictDoUpdate({
      target: [researchSignals.companyId, researchSignals.date, researchSignals.signalVersion],
      set: { R: row.R, components: row.components, metrics: row.metrics, eventSensitivity: row.eventSensitivity },
    });
    written++;
  }
  return written;
}
