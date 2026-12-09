// Coinbase Tokenized Stocks API: public, read-only, no key.
// Spec: docs.base.org/specifications/b20/tokenized-stocks-on-base
import { fetchJson, type FetchFn } from '../util.ts';

const BASE = 'https://api.coinbase.com/v1/tokenized-stocks';

export interface CoinbaseToken {
  contract_address: string;
  symbol: string;                 // 'NVDAc'
  name: string;
  decimals: number;
  isin: string;
  total_supply?: number;
  multiplier?: number;            // 1.0 = no adjustment (omitted when default)
  paused_features?: number[];
  nav_price?: number;             // USD per whole token, NOT an execution price
  nav_price_updated_at?: string;
}

export async function listTokenizedStocks(fetchFn: FetchFn = fetch): Promise<CoinbaseToken[]> {
  const out: CoinbaseToken[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 50; page++) {
    const url = new URL(BASE);
    url.searchParams.set('page_size', '500');
    if (pageToken) url.searchParams.set('page_token', pageToken);
    const res = await fetchJson<{ tokens?: CoinbaseToken[]; next_page_token?: string }>(fetchFn, url.toString());
    out.push(...(res.tokens ?? []));
    pageToken = res.next_page_token;
    if (!pageToken) return out;
  }
  throw new Error('tokenized-stocks: more than 50 pages, stopping');
}

/** Only tokens that have a Chainlink NAV feed are listed. */
export async function listNavFeeds(fetchFn: FetchFn = fetch): Promise<Map<string, string>> {
  const res = await fetchJson<{ nav_feeds?: { contract_address: string; nav_feed_address: string }[] }>(fetchFn, `${BASE}/nav-feeds`);
  return new Map((res.nav_feeds ?? []).map((f) => [f.contract_address.toLowerCase(), f.nav_feed_address]));
}

/** 'NVDAc' -> 'NVDA', 'BRK.Bc' -> 'BRK.B' (Coinbase appends a lowercase c). */
export function tickerFromSymbol(symbol: string): string {
  return symbol.endsWith('c') ? symbol.slice(0, -1) : symbol;
}

/** API multiplier (a float, 1.0 = none) as WAD bigint. */
export function multiplierToWad(m: number | undefined): bigint {
  const v = m && m > 0 ? m : 1;
  return BigInt(Math.round(v * 1e9)) * 10n ** 9n;
}
