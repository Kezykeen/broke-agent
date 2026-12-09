// F4: the price watch, every 15 minutes. One multicall reads every watched
// token's NAV, multiplier and a $100 DEX buy quote, and stores one token_marks
// row per token per slot. It also:
//   - refreshes paused features from the Coinbase API (free, no key),
//   - logs multiplier changes and newly scheduled ones to chain_events,
//   - returns a PriceMove when a stock first crosses a 2% move from its last
//     daily close, for Alex's trigger rules (contract I3).
import { and, desc, eq, lt } from 'drizzle-orm';
import type { PriceMove } from '@broke-agent/contracts';
import { chainEvents, companies, tokenMarks, tokens, type SystemDb } from '@broke-agent/db/pg';
import type { PublicClient } from 'viem';
import { baseClient, readTokens } from './chain.ts';
import { researchEnv, type ResearchEnv } from './env.ts';
import { buildQuote, lastClose, probeAmount, toSharePrice } from './quote.ts';
import { listTokenizedStocks } from './sources/coinbase.ts';
import type { FetchFn } from './util.ts';

export const PRICE_MOVE_PCT = 2;

/** Start of the 15-minute slot a time falls in. */
export function slotOf(d: Date): string {
  const t = new Date(d);
  t.setUTCSeconds(0, 0);
  t.setUTCMinutes(t.getUTCMinutes() - (t.getUTCMinutes() % 15));
  return t.toISOString();
}

/** Move of the underlying share vs its last close, in percent. */
export function pctMove(markPrice: bigint | null, multiplierWad: bigint | null, close: number | null): number | null {
  if (!markPrice || !multiplierWad || !close) return null;
  return (Number(toSharePrice(markPrice, multiplierWad)) / 1e6 / close - 1) * 100;
}

export async function priceWatch(
  db: SystemDb, opts: { env?: ResearchEnv; client?: PublicClient; fetchFn?: FetchFn; now?: Date } = {},
): Promise<{ slot: string; marks: number; moves: PriceMove[]; events: number }> {
  const env = opts.env ?? researchEnv();
  const client = opts.client ?? baseClient(env);
  const now = opts.now ?? new Date();
  const slot = slotOf(now);

  try {
    const listed = await listTokenizedStocks(opts.fetchFn ?? fetch);
    for (const t of listed) {
      await db.update(tokens).set({ pausedFeatures: t.paused_features ?? [] }).where(eq(tokens.address, t.contract_address));
    }
  } catch { /* keep the last known flags; the NAV freeze still shows up as stale */ }

  const watched = await db.select({ tok: tokens, ticker: companies.ticker }).from(tokens)
    .innerJoin(companies, eq(companies.id, tokens.companyId))
    .where(eq(companies.status, 'tradable'));
  if (!watched.length) return { slot, marks: 0, moves: [], events: 0 };

  const reads = await readTokens(client, env, watched.map((w) => ({
    address: w.tok.address as `0x${string}`, navFeedAddress: w.tok.navFeedAddress as `0x${string}` | null,
    side: 'buy' as const, amountIn: probeAmount('buy', w.tok.decimals),
  })));

  const moves: PriceMove[] = [];
  let events = 0;
  for (const [i, w] of watched.entries()) {
    const read = reads[i];
    const close = await lastClose(db, w.ticker);
    const q = buildQuote({
      token: w.tok.address, companyId: w.tok.companyId, side: 'buy', decimals: w.tok.decimals,
      amountIn: probeAmount('buy', w.tok.decimals), read, pausedFeatures: w.tok.pausedFeatures,
      hasFeed: !!w.tok.navFeedAddress, offchainShareClose: w.tok.navFeedAddress ? null : close, now, navMaxAgeSec: env.navMaxAgeSec,
    });
    const [prev] = await db.select().from(tokenMarks)
      .where(and(eq(tokenMarks.token, w.tok.address), lt(tokenMarks.slot, slot))).orderBy(desc(tokenMarks.slot)).limit(1);

    await db.insert(tokenMarks).values({
      token: w.tok.address, slot, companyId: w.tok.companyId,
      dex: q.dex || null, nav: q.nav ?? null,
      navUpdatedAt: read.nav ? new Date(Number(read.nav.updatedAt) * 1000).toISOString() : null,
      multiplierWad: read.multiplierWad, gap: q.gap, stale: q.stale, staleReason: q.staleReason ?? null,
      paused: q.paused, referenceSource: q.referenceSource, blockNumber: read.blockNumber, readAt: now.toISOString(),
    }).onConflictDoNothing();

    // Multiplier: the effective one changed, or a new change is scheduled
    if (read.multiplierWad && prev?.multiplierWad && read.multiplierWad !== prev.multiplierWad) {
      await db.insert(chainEvents).values({ token: w.tok.address, kind: 'multiplier_changed', detectedAt: now.toISOString(),
        data: { from: prev.multiplierWad.toString(), to: read.multiplierWad.toString() } });
      await db.update(tokens).set({ multiplierWad: read.multiplierWad }).where(eq(tokens.address, w.tok.address));
      events++;
    }
    if (read.effectiveAt && read.pendingMultiplierWad && Number(read.effectiveAt) > now.getTime() / 1000) {
      const data = { newMultiplier: read.pendingMultiplierWad.toString(), effectiveAt: read.effectiveAt.toString() };
      const [last] = await db.select().from(chainEvents)
        .where(and(eq(chainEvents.token, w.tok.address), eq(chainEvents.kind, 'multiplier_scheduled'))).orderBy(desc(chainEvents.id)).limit(1);
      if (!last || last.data.effectiveAt !== data.effectiveAt || last.data.newMultiplier !== data.newMultiplier) {
        await db.insert(chainEvents).values({ token: w.tok.address, kind: 'multiplier_scheduled', data, detectedAt: now.toISOString() });
        events++;
      }
    }

    // Price move: report only the slot where the move first crosses the line
    const price = q.nav ?? (q.dex || null);
    const move = pctMove(price, read.multiplierWad, close);
    const prevMove = prev ? pctMove(prev.nav ?? prev.dex, prev.multiplierWad, close) : null;
    if (move !== null && Math.abs(move) > PRICE_MOVE_PCT && !(prevMove !== null && Math.abs(prevMove) > PRICE_MOVE_PCT)) {
      moves.push({ companyId: w.tok.companyId, pctMove: Math.round(move * 100) / 100, at: now.toISOString() });
    }
  }
  return { slot, marks: watched.length, moves, events };
}
