// F1: build the universe, weekly. Which tokenized stocks do we track?
//
//  1. List every Coinbase tokenized stock, and the ones with a Chainlink NAV feed.
//  2. For tokens with a feed, work out the company's market cap:
//     shares outstanding (SEC EDGAR) x share price (NAV / multiplier).
//  3. The top N by market cap (default 20) with a feed and nothing paused
//     are 'tradable'. Every other listed token is 'watch_only'. Companies we
//     had before that Coinbase no longer lists become 'not_listed'.
import { notInArray, sql } from 'drizzle-orm';
import { companies, tokens, type SystemDb } from '@broke-agent/db/pg';
import { researchEnv, type ResearchEnv } from './env.ts';
import { listNavFeeds, listTokenizedStocks, multiplierToWad, tickerFromSymbol, type CoinbaseToken } from './sources/coinbase.ts';
import { cikForTicker, companyFacts, sharesOutstanding } from './sources/edgar.ts';
import { companyIdFor, isoDay, type FetchFn } from './util.ts';

export interface UniverseResult { tradable: string[]; watchOnly: string[]; notListed: number }

interface Candidate { t: CoinbaseToken; ticker: string; id: string; feed?: string; cik: number | null; marketCap: number | null }

export async function buildUniverse(
  db: SystemDb, opts: { env?: ResearchEnv; fetchFn?: FetchFn; now?: Date } = {},
): Promise<UniverseResult> {
  const env = opts.env ?? researchEnv();
  const fetchFn = opts.fetchFn ?? fetch;
  const now = opts.now ?? new Date();

  const [listed, feeds] = await Promise.all([listTokenizedStocks(fetchFn), listNavFeeds(fetchFn)]);
  const candidates: Candidate[] = [];
  for (const t of listed) {
    const ticker = tickerFromSymbol(t.symbol);
    const feed = feeds.get(t.contract_address.toLowerCase());
    let cik: number | null = null;
    let marketCap: number | null = null;
    if (feed) {
      cik = await cikForTicker(ticker, env.secUserAgent, fetchFn).catch(() => null);
      if (cik && t.nav_price) {
        const facts = await companyFacts(cik, env.secUserAgent, fetchFn).catch(() => []);
        const shares = sharesOutstanding(facts, isoDay(now));
        const sharePrice = t.nav_price / (t.multiplier && t.multiplier > 0 ? t.multiplier : 1);
        marketCap = shares ? shares * sharePrice : null;
      }
    }
    candidates.push({ t, ticker, id: companyIdFor(ticker), feed, cik, marketCap });
  }

  const ranked = candidates
    .filter((c) => c.feed && !(c.t.paused_features?.length))
    .sort((a, b) => (b.marketCap ?? -1) - (a.marketCap ?? -1));
  const tradable = new Set(ranked.slice(0, env.universeSize).map((c) => c.id));
  const rank = new Map(ranked.map((c, i) => [c.id, i + 1]));

  const at = now.toISOString();
  for (const c of candidates) {
    const status = tradable.has(c.id) ? 'tradable' : 'watch_only';
    const aliases = [...new Set([c.ticker, c.t.symbol, c.t.name])];
    const row = {
      id: c.id, ticker: c.ticker, isin: c.t.isin, name: c.t.name, aliases, cik: c.cik,
      status: status as 'tradable' | 'watch_only', marketCap: c.marketCap, rank: rank.get(c.id) ?? null, updatedAt: at,
    };
    await db.insert(companies).values(row).onConflictDoUpdate({
      target: companies.id,
      set: { ticker: row.ticker, isin: row.isin, name: row.name, aliases: row.aliases, cik: sql`coalesce(${row.cik}, ${companies.cik})`,
        status: row.status, marketCap: row.marketCap, rank: row.rank, updatedAt: at },
    });
    const tok = {
      address: c.t.contract_address, companyId: c.id, symbol: c.t.symbol, decimals: c.t.decimals,
      multiplierWad: multiplierToWad(c.t.multiplier), navFeedAddress: c.feed ?? null,
      pausedFeatures: c.t.paused_features ?? [], totalSupply: c.t.total_supply ?? null, updatedAt: at,
    };
    await db.insert(tokens).values(tok).onConflictDoUpdate({
      target: tokens.address,
      set: { symbol: tok.symbol, decimals: tok.decimals, multiplierWad: tok.multiplierWad, navFeedAddress: tok.navFeedAddress,
        pausedFeatures: tok.pausedFeatures, totalSupply: tok.totalSupply, updatedAt: at },
    });
  }

  const seen = candidates.map((c) => c.id);
  const gone = seen.length
    ? await db.update(companies).set({ status: 'not_listed', updatedAt: at }).where(notInArray(companies.id, seen)).returning({ id: companies.id })
    : [];
  return {
    tradable: [...tradable],
    watchOnly: candidates.filter((c) => !tradable.has(c.id)).map((c) => c.id),
    notListed: gone.length,
  };
}
