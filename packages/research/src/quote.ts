// F8: live quotes. Research is the only source of live prices in the system.
//
//   getQuote(token, side, amount)  read Base now: DEX quote, NAV, gap, staleness
//   toSharePrice(price, mult)      token price -> price of one underlying share
//   markToQuote(row)               a stored 15-minute mark as a LiveQuote
//
// Units: every price here is micro-USDC per WHOLE token. A Chainlink answer
// has 8 decimals, so micro-USDC = answer / 100.
import { and, desc, eq } from 'drizzle-orm';
import type { GetQuote, LiveQuote, MicroUsdc } from '@broke-agent/contracts';
import { prices, tokens, companies, type SystemDb } from '@broke-agent/db/pg';
import type { PublicClient } from 'viem';
import { baseClient, readTokens, type TokenRead } from './chain.ts';
import { researchEnv, type ResearchEnv } from './env.ts';

export const WAD = 10n ** 18n;

/** The only place multiplier maths happens. Token price = share price x multiplier. */
export function toSharePrice(tokenPrice: MicroUsdc, multiplierWad: bigint): MicroUsdc {
  if (multiplierWad <= 0n) throw new Error('toSharePrice: multiplier must be positive');
  return (tokenPrice * WAD) / multiplierWad;
}

export function fromSharePrice(sharePrice: MicroUsdc, multiplierWad: bigint): MicroUsdc {
  return (sharePrice * multiplierWad) / WAD;
}

export interface QuoteParts {
  token: string; companyId: string; side: 'buy' | 'sell'; decimals: number;
  amountIn: bigint; read: TokenRead; pausedFeatures: number[];
  hasFeed: boolean; offchainShareClose: number | null; // last daily close, for tokens with no feed
  now: Date; navMaxAgeSec: number;
}

/** Pure: raw chain reads to a LiveQuote. */
export function buildQuote(p: QuoteParts): LiveQuote {
  const unit = 10n ** BigInt(p.decimals);
  const { read } = p;
  const reasons: string[] = [];

  let dex = 0n;
  if (read.amountOut && read.amountOut > 0n && p.amountIn > 0n) {
    dex = p.side === 'buy' ? (p.amountIn * unit) / read.amountOut : (read.amountOut * unit) / p.amountIn;
  } else reasons.push('no DEX pool quote');

  const nav = read.nav ? read.nav.answer / 100n : undefined;
  let ref: bigint | undefined = nav;
  if (p.hasFeed) {
    if (!read.nav) reasons.push('NAV feed read failed');
    else {
      const ageSec = p.now.getTime() / 1000 - Number(read.nav.updatedAt);
      if (ageSec > p.navMaxAgeSec) reasons.push(`NAV is ${Math.round(ageSec / 3600)}h old`);
    }
  } else if (p.offchainShareClose && read.multiplierWad) {
    ref = fromSharePrice(BigInt(Math.round(p.offchainShareClose * 1e6)), read.multiplierWad);
  } else reasons.push('no reference price');

  const gap = ref && dex ? Number(dex - ref) / Number(ref) : 0;
  return {
    token: p.token, companyId: p.companyId, side: p.side,
    dex, ...(nav !== undefined ? { nav } : {}), gap,
    referenceSource: p.hasFeed ? 'nav' : 'offchain',
    stale: reasons.length > 0, ...(reasons.length ? { staleReason: reasons.join('; ') } : {}),
    paused: p.pausedFeatures.length > 0,
    tokenDecimals: p.decimals,
    amountIn: p.amountIn, amountOut: read.amountOut ?? 0n,
    quotedAt: p.now.toISOString(),
  };
}

/** Amount to price with when the caller passes 0: $100 for a buy, one whole token for a sell. */
export function probeAmount(side: 'buy' | 'sell', decimals: number): bigint {
  return side === 'buy' ? 100_000_000n : 10n ** BigInt(decimals);
}

export async function lastClose(db: SystemDb, symbol: string): Promise<number | null> {
  const [row] = await db.select({ close: prices.close }).from(prices).where(eq(prices.symbol, symbol)).orderBy(desc(prices.date)).limit(1);
  return row?.close ?? null;
}

/** getQuote() for PeeKay's executor and the guardrails (contract I13). */
export function createGetQuote(db: SystemDb, opts: { env?: ResearchEnv; client?: PublicClient; now?: () => Date } = {}): GetQuote {
  const env = opts.env ?? researchEnv();
  const client = opts.client ?? baseClient(env);
  return async (token, side, amount) => {
    const [t] = await db.select({ tok: tokens, ticker: companies.ticker }).from(tokens)
      .innerJoin(companies, eq(companies.id, tokens.companyId))
      .where(and(eq(tokens.address, token))).limit(1);
    if (!t) throw new Error(`getQuote: unknown token ${token}`);
    const amountIn = amount > 0n ? amount : probeAmount(side, t.tok.decimals);
    const [read] = await readTokens(client, env, [{
      address: t.tok.address as `0x${string}`, navFeedAddress: t.tok.navFeedAddress as `0x${string}` | null, side, amountIn,
    }]);
    return buildQuote({
      token: t.tok.address, companyId: t.tok.companyId, side, decimals: t.tok.decimals, amountIn, read,
      pausedFeatures: t.tok.pausedFeatures, hasFeed: !!t.tok.navFeedAddress,
      offchainShareClose: t.tok.navFeedAddress ? null : await lastClose(db, t.ticker),
      now: opts.now?.() ?? new Date(), navMaxAgeSec: env.navMaxAgeSec,
    });
  };
}
