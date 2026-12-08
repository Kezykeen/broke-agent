// F7: checkCluster(), the research agent's check on one claim cluster, called
// by Alex's listening code (contract I2). It never reads social posts; it only
// looks at filings and prices, and only at data from before `asOf`.
//
//   primaryMatch        1 if SEC EDGAR has a filing of the kind this claim type
//                       would produce (e.g. an 8-K item 2.02 for earnings), filed
//                       between 2 days before the claim appeared and asOf; else 0
//   marketConfirmation  how far the share price moved since the claim appeared,
//                       measured in "normal daily moves" (z). Claimed way by 2+
//                       normal moves = 1.0; no move = 0.5; other way = 0.
//                       Low volume pulls a strong move back toward 0.5.
//   relevance           r from event sensitivity (history, else the prior)
import { and, desc, eq, gte, lt, lte } from 'drizzle-orm';
import type { CheckCluster, CheckClusterResult, ClaimType } from '@broke-agent/contracts';
import { companies, metrics, prices, tokenMarks, type SystemDb } from '@broke-agent/db/pg';
import { cachedJson } from './cache.ts';
import { researchEnv, type ResearchEnv } from './env.ts';
import { relevanceFor } from './sensitivity.ts';
import { cikForTicker, recentFilings, type Filing } from './sources/edgar.ts';
import { toSharePrice } from './quote.ts';
import { addDays, clamp, isoDay, round, type FetchFn } from './util.ts';

export const CLUSTER_WINDOW_HOURS = 48;

/** 8-K items (and forms) that would confirm each claim type. */
export const PRIMARY_ITEMS: Record<ClaimType, { items: string[]; forms: string[] }> = {
  earnings: { items: ['2.02'], forms: ['10-Q', '10-K'] },
  deal: { items: ['1.01', '2.01'], forms: [] },
  leadership: { items: ['5.02'], forms: [] },
  capital: { items: ['3.02', '8.01'], forms: [] },
  legal_regulatory: { items: ['8.01', '7.01'], forms: [] },
  product: { items: ['7.01', '8.01'], forms: [] },
  analyst: { items: [], forms: [] },               // analysts do not file with the SEC
  macro_sector: { items: [], forms: [] },
  other: { items: ['8.01'], forms: [] },
};

export function matchFiling(filings: Filing[], claimType: ClaimType, from: string, to: string): Filing | null {
  const want = PRIMARY_ITEMS[claimType];
  return filings.find((f) => f.filingDate >= from && f.filingDate <= to && (
    want.forms.includes(f.form) || (f.form.startsWith('8-K') && f.items.some((i) => want.items.includes(i)))
  )) ?? null;
}

/** Pure: price move and volume to a 0..1 confirmation score. */
export function confirmationScore(direction: 1 | -1 | 0, move: number, dailySd: number, volumeRatio: number | null): number {
  if (direction === 0 || !(dailySd > 0)) return 0.5;
  const z = move / dailySd;
  let score = clamp(0.5 + 0.25 * direction * z, 0, 1);
  if (volumeRatio !== null && volumeRatio < 1 && score > 0.5) score = 0.5 + (score - 0.5) * volumeRatio;
  return round(score, 3);
}

export function createCheckCluster(db: SystemDb, opts: { env?: ResearchEnv; fetchFn?: FetchFn; now?: () => Date } = {}): CheckCluster {
  const env = opts.env ?? researchEnv();
  const fetchFn = opts.fetchFn ?? fetch;

  return async (req): Promise<CheckClusterResult> => {
    const asOf = req.asOf ?? (opts.now?.() ?? new Date()).toISOString();
    const reasons: string[] = [];
    const [c] = await db.select().from(companies).where(eq(companies.id, req.companyId));
    if (!c) throw new Error(`checkCluster: unknown company ${req.companyId}`);
    const seenDay = isoDay(req.firstSeen);

    // 1. Primary source
    let primaryMatch = 0;
    let primaryUrl: string | undefined;
    const cik = c.cik ?? await cikForTicker(c.ticker, env.secUserAgent, fetchFn).catch(() => null);
    if (cik) {
      try {
        const filings = await cachedJson(db, `edgar:filings:${cik}`, 600, () => recentFilings(cik, env.secUserAgent, fetchFn));
        const hit = matchFiling(filings, req.claimType, addDays(seenDay, -2), isoDay(asOf));
        if (hit) { primaryMatch = 1; primaryUrl = hit.url; reasons.push(`SEC ${hit.form} ${hit.items.join(', ')} filed ${hit.filingDate}`); }
        else reasons.push(`no matching SEC filing for ${req.claimType}`);
      } catch (err) { reasons.push(`SEC lookup failed: ${(err as Error).message}`); }
    } else reasons.push('no SEC id for this company');

    // 2. Market confirmation: base = last close before the claim; now = latest mark or close since.
    // The move is measured over the cluster's life only (48 hours, the System Map's
    // clustering window), and never past asOf.
    let marketConfirmation = 0.5;
    const until = new Date(Math.min(Date.parse(asOf), Date.parse(req.firstSeen) + CLUSTER_WINDOW_HOURS * 3600_000)).toISOString();
    const [baseBar] = await db.select().from(prices)
      .where(and(eq(prices.symbol, c.ticker), lt(prices.date, seenDay))).orderBy(desc(prices.date)).limit(1);
    const [norm] = await db.select().from(metrics)
      .where(and(eq(metrics.symbol, c.ticker), lt(metrics.date, seenDay))).orderBy(desc(metrics.date)).limit(1);
    const [mark] = await db.select().from(tokenMarks)
      .where(and(eq(tokenMarks.companyId, c.id), gte(tokenMarks.slot, req.firstSeen), lte(tokenMarks.slot, until)))
      .orderBy(desc(tokenMarks.slot)).limit(1);
    const [laterBar] = await db.select().from(prices)
      .where(and(eq(prices.symbol, c.ticker), gte(prices.date, seenDay), lt(prices.date, isoDay(asOf)), lte(prices.date, isoDay(until))))
      .orderBy(desc(prices.date)).limit(1);

    let now: number | null = null;
    const markPrice = mark?.nav ?? mark?.dex ?? null;
    if (markPrice && mark?.multiplierWad) now = Number(toSharePrice(markPrice, mark.multiplierWad)) / 1e6;
    else if (laterBar) now = laterBar.close;

    if (!baseBar || !norm?.dailyMoveSd) reasons.push('not enough price history to judge the move');
    else if (now === null) reasons.push('market has not traded since the claim appeared');
    else {
      const move = now / baseBar.close - 1;
      const volumeRatio = laterBar?.volume && norm.avgVolume30 ? laterBar.volume / norm.avgVolume30 : null;
      marketConfirmation = confirmationScore(req.direction ?? 0, move, norm.dailyMoveSd, volumeRatio);
      reasons.push(`price ${(move * 100).toFixed(1)}% since the claim, ${(move / norm.dailyMoveSd).toFixed(1)} normal moves`
        + (volumeRatio !== null ? `, volume ${volumeRatio.toFixed(1)}x normal` : ''));
    }

    // 3. Relevance
    const rel = await relevanceFor(db, c.id, req.claimType, isoDay(asOf));
    reasons.push(`relevance ${rel.r} from ${rel.source === 'history' ? 'past events' : 'the starting prior'}`);

    return { primaryMatch, marketConfirmation, relevance: rel.r, ...(primaryUrl ? { primaryUrl } : {}), reasons };
  };
}
