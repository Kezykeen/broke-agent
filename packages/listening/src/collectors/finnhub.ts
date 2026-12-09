// Finnhub company news: headline and summary per ticker. Free tier: 60 calls a minute.
// Cursor: the newest `datetime` (unix seconds) seen per ticker.
import { foldText } from '../canonical.ts';
import { getJson, readCursor, type Collector, type CollectedItem } from './types.ts';

interface FinnhubNews { id: number; datetime: number; headline: string; summary: string; source: string; url: string; category?: string; related?: string }

const day = (d: Date) => d.toISOString().slice(0, 10);
const LOOKBACK_DAYS = 2;

export const finnhub: Collector = {
  id: 'finnhub',
  intervalMinutes: 10,
  requires: ['FINNHUB_API_KEY'],
  async collect(cursor, ctx) {
    const key = ctx.env.FINNHUB_API_KEY!;
    const seen = readCursor<Record<string, number>>(cursor);
    const next: Record<string, number> = { ...seen } as Record<string, number>;
    const items: CollectedItem[] = [];
    const from = day(new Date(ctx.now.getTime() - LOOKBACK_DAYS * 86_400_000));
    for (const c of ctx.companies) {
      const symbol = c.ticker.replace(/\./g, '-');
      const url = `https://finnhub.io/api/v1/company-news?symbol=${encodeURIComponent(symbol)}&from=${from}&to=${day(ctx.now)}&token=${encodeURIComponent(key)}`;
      let news: FinnhubNews[];
      try { news = await getJson<FinnhubNews[]>(ctx.fetchFn, url); } catch (err) {
        console.warn(`[finnhub] ${symbol}: ${(err as Error).message.replace(key, '***')}`);
        continue;
      }
      const after = seen[c.ticker] ?? 0;
      for (const n of news) {
        if (!n.url || !n.headline || n.datetime <= after) continue;
        items.push({
          externalId: `finnhub:${n.id}`,
          url: n.url,
          publisher: n.source || 'Finnhub',
          title: foldText(n.headline),
          text: foldText(n.summary || n.headline),
          publishedAt: new Date(n.datetime * 1000).toISOString(),
        });
        next[c.ticker] = Math.max(next[c.ticker] ?? 0, n.datetime);
      }
    }
    return { items, cursor: JSON.stringify(next) };
  },
};
