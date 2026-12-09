// Daily price history from Yahoo's chart API (the source yfinance wraps).
// Used for the one-off 10-year backfill and the nightly bar. Unofficial: fine
// for daily history, never used for live prices (those come from Base).
//
// Note: Yahoo's `close` is already split-adjusted, though not dividend-adjusted.
// We store it as served, plus splits and dividends, and adjust in our own code.
import { fetchJson, type FetchFn } from '../util.ts';

export interface DailyBar { date: string; open: number | null; high: number | null; low: number | null; close: number; volume: number | null }
export interface CorporateAction { date: string; kind: 'split' | 'dividend'; value: number }

type Chart = {
  chart?: {
    result?: Array<{
      meta?: { gmtoffset?: number };
      timestamp?: number[];
      indicators?: { quote?: Array<{ open?: (number | null)[]; high?: (number | null)[]; low?: (number | null)[]; close?: (number | null)[]; volume?: (number | null)[] }> };
      events?: {
        dividends?: Record<string, { amount: number; date: number }>;
        splits?: Record<string, { numerator: number; denominator: number; date: number }>;
      };
    }>;
    error?: { description?: string } | null;
  };
};

const UA = 'Mozilla/5.0 (compatible; BrokeAgent-research/0.1)';

export async function fetchDailyHistory(
  symbol: string,
  range: '5d' | '1mo' | '1y' | '10y' | 'max',
  fetchFn: FetchFn = fetch,
): Promise<{ bars: DailyBar[]; actions: CorporateAction[] }> {
  const url = new URL(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}`);
  url.searchParams.set('range', range);
  url.searchParams.set('interval', '1d');
  url.searchParams.set('events', 'div|split');
  const json = await fetchJson<Chart>(fetchFn, url.toString(), { 'User-Agent': UA });
  const r = json.chart?.result?.[0];
  if (!r) throw new Error(`yahoo ${symbol}: ${json.chart?.error?.description ?? 'no data'}`);

  const off = r.meta?.gmtoffset ?? 0;
  const day = (ts: number) => new Date((ts + off) * 1000).toISOString().slice(0, 10);
  const q = r.indicators?.quote?.[0] ?? {};
  const bars: DailyBar[] = [];
  (r.timestamp ?? []).forEach((ts, i) => {
    const close = q.close?.[i];
    if (close == null || !(close > 0)) return; // holidays and gaps come back as null
    bars.push({ date: day(ts), open: q.open?.[i] ?? null, high: q.high?.[i] ?? null, low: q.low?.[i] ?? null, close, volume: q.volume?.[i] ?? null });
  });

  const actions: CorporateAction[] = [
    ...Object.values(r.events?.dividends ?? {}).map((d) => ({ date: day(d.date), kind: 'dividend' as const, value: d.amount })),
    ...Object.values(r.events?.splits ?? {}).filter((s) => s.denominator > 0)
      .map((s) => ({ date: day(s.date), kind: 'split' as const, value: s.numerator / s.denominator })),
  ];
  return { bars, actions };
}
