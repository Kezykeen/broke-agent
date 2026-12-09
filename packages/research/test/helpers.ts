// Test helpers: a fake fetch that answers from a table of URL prefixes, and
// synthetic price series.
import { companies, prices, type SystemDb } from '@broke-agent/db/pg';
import type { FetchFn } from '../src/util.ts';
import { addDays } from '../src/util.ts';

export function fakeFetch(routes: Record<string, unknown>): FetchFn & { calls: string[] } {
  const calls: string[] = [];
  const fn = (async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push(url);
    const key = Object.keys(routes).sort((a, b) => b.length - a.length).find((k) => url.startsWith(k));
    if (!key) return new Response(JSON.stringify({ error: 'not found' }), { status: 404 });
    return new Response(JSON.stringify(routes[key]), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as FetchFn & { calls: string[] };
  fn.calls = calls;
  return fn;
}

/** Weekday dates starting at `from`, n of them. */
export function tradingDays(from: string, n: number): string[] {
  const out: string[] = [];
  let d = from;
  while (out.length < n) {
    const wd = new Date(`${d}T00:00:00Z`).getUTCDay();
    if (wd !== 0 && wd !== 6) out.push(d);
    d = addDays(d, 1);
  }
  return out;
}

export async function seedBars(db: SystemDb, symbol: string, days: string[], closeAt: (i: number) => number, volume = 1_000_000) {
  const rows = days.map((date, i) => ({ symbol, date, open: null, high: null, low: null, close: closeAt(i), volume, source: 'test', fetchedAt: '2026-01-01T00:00:00Z' }));
  for (let i = 0; i < rows.length; i += 500) await db.insert(prices).values(rows.slice(i, i + 500));
}

export async function seedCompany(db: SystemDb, id = 'nvda', ticker = 'NVDA', cik: number | null = 1045810) {
  await db.insert(companies).values({ id, ticker, isin: 'US67066G1040', name: 'NVIDIA', aliases: [ticker], cik, status: 'tradable', updatedAt: '2026-12-01T00:00:00Z' });
}
