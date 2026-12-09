// SEC EDGAR 8-K filings: the primary source. Free, needs a User-Agent with a contact,
// at most 10 requests a second. Uses Precious's EDGAR client (research) for the
// filing list, then fetches each new 8-K's main document as text.
// Cursor: the accession numbers already stored, per CIK (the last 50).
import { recentFilings } from '@broke-agent/research';
import { extractMainText } from '../canonical.ts';
import { readCursor, type Collector, type CollectedItem } from './types.ts';

/** 8-K item numbers to plain words, for the item title. */
export const ITEM_NAMES: Record<string, string> = {
  '1.01': 'Entry into a material agreement', '1.02': 'Termination of a material agreement', '1.03': 'Bankruptcy',
  '2.01': 'Completion of an acquisition or disposition', '2.02': 'Results of operations and financial condition',
  '2.03': 'Creation of a financial obligation', '2.05': 'Costs of exit or disposal', '2.06': 'Material impairments',
  '3.01': 'Delisting notice', '3.02': 'Unregistered sale of equity', '3.03': 'Change to rights of security holders',
  '4.01': 'Change of accountant', '4.02': 'Non-reliance on previous financial statements',
  '5.01': 'Change in control', '5.02': 'Departure or appointment of directors or officers', '5.03': 'Amendments to articles or bylaws',
  '5.07': 'Shareholder vote results', '7.01': 'Regulation FD disclosure', '8.01': 'Other events', '9.01': 'Financial statements and exhibits',
};

const MAX_TEXT = 20_000;
const MAX_AGE_DAYS = 3;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const secEdgar: Collector = {
  id: 'sec_8k',
  intervalMinutes: 10,
  requires: [],
  async collect(cursor, ctx) {
    const ua = ctx.env.SEC_USER_AGENT?.trim() || 'Broke-Agent research bot contact@example.com';
    const seen = readCursor<Record<string, string[]>>(cursor);
    const next: Record<string, string[]> = { ...seen } as Record<string, string[]>;
    const items: CollectedItem[] = [];
    const since = new Date(ctx.now.getTime() - MAX_AGE_DAYS * 86_400_000).toISOString().slice(0, 10);
    for (const c of ctx.companies) {
      if (!c.cik) continue;
      let filings;
      try { filings = await recentFilings(c.cik, ua, ctx.fetchFn); } catch (err) {
        console.warn(`[sec_8k] ${c.ticker}: ${(err as Error).message}`);
        continue;
      }
      const done = new Set(seen[String(c.cik)] ?? []);
      const fresh = filings.filter((f) => f.form.startsWith('8-K') && f.filingDate >= since && !done.has(f.accession));
      for (const f of fresh) {
        let body = '';
        try {
          await pause(150);
          const res = await ctx.fetchFn(f.url, { headers: { 'User-Agent': ua }, signal: AbortSignal.timeout(20_000) });
          if (res.ok) body = extractMainText(await res.text(), f.url).text.slice(0, MAX_TEXT);
        } catch { body = ''; }
        const itemWords = f.items.map((i) => `Item ${i} ${ITEM_NAMES[i] ?? ''}`.trim());
        items.push({
          externalId: `sec:${f.accession}`,
          url: f.url,
          publisher: 'SEC EDGAR',
          title: `${c.name} ${f.form}: ${itemWords.join('; ') || 'current report'}`,
          text: body || `${c.name} filed a ${f.form} with the SEC on ${f.filingDate}. ${itemWords.join('. ')}.`,
          // EDGAR's list has the filing day only; noon UTC keeps it inside the right day.
          publishedAt: `${f.filingDate}T12:00:00.000Z`,
        });
      }
      if (fresh.length) next[String(c.cik)] = [...done, ...fresh.map((f) => f.accession)].slice(-50);
      await pause(150);
    }
    return { items, cursor: JSON.stringify(next) };
  },
};
