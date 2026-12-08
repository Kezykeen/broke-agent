// F14: the /data/* endpoints. The agent buys its own market data through these,
// paying per call over x402, the same way it would pay an outside provider.
// A Postgres cache sits in front so repeat calls do not hit the upstream.
//
//   GET /data/prices?symbol=NVDA&range=5d|1mo|1y|10y   daily bars (Yahoo)
//   GET /data/fundamentals?symbol=NVDA                 EPS and shares (SEC EDGAR)
//
// x402: PeeKay's x402Middleware does not exist yet. Pass it as `paywall` when
// it does; it runs before any data is served and can refuse with a 402.
import type { SystemDb } from '@broke-agent/db/pg';
import { researchEnv, type ResearchEnv } from './env.ts';
import { cikForTicker, companyFacts } from './sources/edgar.ts';
import { fetchDailyHistory } from './sources/yahoo.ts';
import { cachedJson } from './cache.ts';
import type { FetchFn } from './util.ts';

export interface DataApiResult { status: number; body: unknown }
export type Paywall = (req: { method: string; path: string; params: URLSearchParams }) => Promise<DataApiResult | null>;

const RANGES = ['5d', '1mo', '1y', '10y'] as const;

export async function handleDataApi(
  db: SystemDb, method: string, path: string, params: URLSearchParams,
  opts: { paywall?: Paywall; env?: ResearchEnv; fetchFn?: FetchFn } = {},
): Promise<DataApiResult> {
  if (method !== 'GET') return { status: 405, body: { error: 'GET only' } };
  const symbol = params.get('symbol')?.trim().toUpperCase();
  if (!symbol || !/^[A-Z.]{1,10}$/.test(symbol)) return { status: 400, body: { error: 'symbol is required, e.g. ?symbol=NVDA' } };

  const refused = await opts.paywall?.({ method, path, params });
  if (refused) return refused;

  const env = opts.env ?? researchEnv();
  const fetchFn = opts.fetchFn ?? fetch;
  try {
    if (path === '/data/prices') {
      const range = (params.get('range') ?? '5d') as (typeof RANGES)[number];
      if (!RANGES.includes(range)) return { status: 400, body: { error: `range must be one of ${RANGES.join(', ')}` } };
      const ttl = range === '5d' ? 15 * 60 : 6 * 3600;
      const body = await cachedJson(db, `prices:${symbol}:${range}`, ttl, async () => ({ symbol, range, source: 'yahoo', ...(await fetchDailyHistory(symbol, range, fetchFn)) }));
      return { status: 200, body };
    }
    if (path === '/data/fundamentals') {
      const body = await cachedJson(db, `fundamentals:${symbol}`, 24 * 3600, async () => {
        const cik = await cikForTicker(symbol, env.secUserAgent, fetchFn);
        if (!cik) return { symbol, cik: null, facts: [] };
        return { symbol, cik, source: 'sec-edgar', facts: await companyFacts(cik, env.secUserAgent, fetchFn) };
      });
      return { status: 200, body };
    }
    return { status: 404, body: { error: `unknown data route ${path}` } };
  } catch (err) {
    return { status: 502, body: { error: `upstream failed: ${(err as Error).message}` } };
  }
}
