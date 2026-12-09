// Neynar (Farcaster) cast search by cashtag and name: the social signal.
// Cursor: the newest cast timestamp seen per ticker.
import { foldText } from '../canonical.ts';
import { shortName } from '../universe.ts';
import { getJson, readCursor, type Collector, type CollectedItem } from './types.ts';

interface Cast { hash: string; text: string; timestamp: string; author?: { username?: string; fid?: number } }
interface SearchResponse { result?: { casts?: Cast[] } }

export const neynar: Collector = {
  id: 'neynar',
  intervalMinutes: 10,
  requires: ['NEYNAR_API_KEY'],
  async collect(cursor, ctx) {
    const key = ctx.env.NEYNAR_API_KEY!;
    const seen = readCursor<Record<string, string>>(cursor);
    const next: Record<string, string> = { ...seen } as Record<string, string>;
    const items: CollectedItem[] = [];
    for (const c of ctx.companies) {
      const q = `$${c.ticker} | "${shortName(c.name)}"`;
      const url = `https://api.neynar.com/v2/farcaster/cast/search/?q=${encodeURIComponent(q)}&limit=25&sort_type=desc_chron`;
      let casts: Cast[];
      try { casts = (await getJson<SearchResponse>(ctx.fetchFn, url, { 'x-api-key': key })).result?.casts ?? []; } catch (err) {
        console.warn(`[neynar] ${c.ticker}: ${(err as Error).message}`);
        continue;
      }
      const after = seen[c.ticker] ?? '';
      for (const cast of casts) {
        const at = new Date(cast.timestamp).toISOString();
        if (!cast.text?.trim() || at <= after) continue;
        const handle = cast.author?.username ?? `fid${cast.author?.fid ?? 'unknown'}`;
        const text = foldText(cast.text);
        items.push({
          externalId: `cast:${cast.hash}`,
          url: `https://farcaster.xyz/${handle}/${cast.hash.slice(0, 10)}`,
          publisher: `@${handle}`,
          title: text.split('\n')[0].slice(0, 120),
          text,
          publishedAt: at,
        });
        if (at > (next[c.ticker] ?? '')) next[c.ticker] = at;
      }
    }
    return { items, cursor: JSON.stringify(next) };
  },
};
