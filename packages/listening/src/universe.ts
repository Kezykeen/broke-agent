// I1: the universe from Precious's companies and tokens tables, turned into the
// Company list the ticker filter and the tag_news candidates are built from.
import { eq, inArray } from 'drizzle-orm';
import type { Company } from '@broke-agent/contracts';
import { companies, tokens, type SystemDb } from '@broke-agent/db/pg';
import type { MatcherOptions } from './mentions.ts';

export interface UniverseCompany extends Company { cik: number | null; tokenSymbols: string[] }

const SUFFIX = /[\s,]+(inc\.?|incorporated|corp\.?|corporation|co\.?|company|holdings?|group|plc|ltd\.?|limited|s\.a\.|n\.v\.|ag|se|class [a-c]|\(the\))$/i;

/** 'NVIDIA Corporation' -> 'NVIDIA', 'Alphabet Inc. Class A' -> 'Alphabet'. */
export function shortName(name: string): string {
  let s = name.trim();
  for (let prev = ''; prev !== s;) { prev = s; s = s.replace(SUFFIX, '').trim(); }
  return s.replace(/^the\s+/i, '');
}

/** Short names that are also everyday words: they count only when capitalised ("apple pie" is not Apple). */
const EVERYDAY = new Set([
  'apple', 'amazon', 'target', 'visa', 'oracle', 'meta', 'alphabet', 'shell', 'block', 'square', 'coin',
  'gap', 'ford', 'snap', 'unity', 'match', 'opendoor', 'robinhood', 'palantir', 'strategy', 'circle', 'gamestop',
]);

/** Tickers that are words or too short to trust alone ("NOW", "V", "A", "ALL"): mentions.ts's strict rules. */
export function isAmbiguousTicker(ticker: string): boolean {
  return ticker.length <= 2 || EVERYDAY.has(ticker.toLowerCase())
    || ['NOW', 'ALL', 'ON', 'IT', 'ARE', 'CAT', 'DOCS', 'FAST', 'LOW', 'MAIN', 'PLAY', 'REAL', 'SAVE', 'TEAM', 'WELL', 'COST', 'HOOD'].includes(ticker.toUpperCase());
}

export function matcherOptions(list: UniverseCompany[]): MatcherOptions {
  const ambiguous: Record<string, string[]> = {};
  const capitalOnly: Record<string, string[]> = {};
  for (const c of list) {
    const words = [c.name, shortName(c.name), ...c.aliases].filter((a) => EVERYDAY.has(a.toLowerCase()));
    if (words.length) capitalOnly[c.id] = words;
    if (isAmbiguousTicker(c.ticker)) ambiguous[c.id] = [c.ticker];
  }
  return { ambiguous, capitalOnly };
}

/** Tradable companies (or all listed ones), with token symbols added as aliases ($NVDA and NVDAc come from mentions.ts). */
export async function loadUniverse(db: SystemDb, opts: { includeWatchOnly?: boolean; ids?: string[] } = {}): Promise<UniverseCompany[]> {
  const rows = opts.ids?.length
    ? await db.select().from(companies).where(inArray(companies.id, opts.ids))
    : opts.includeWatchOnly
      ? await db.select().from(companies)
      : await db.select().from(companies).where(eq(companies.status, 'tradable'));
  const listed = rows.filter((r) => r.status !== 'not_listed');
  if (!listed.length) return [];
  const toks = await db.select().from(tokens).where(inArray(tokens.companyId, listed.map((r) => r.id)));
  return listed.map((r) => {
    const mine = toks.filter((t) => t.companyId === r.id);
    const short = shortName(r.name);
    const aliases = [...new Set([...r.aliases, short, ...mine.map((t) => t.symbol)].filter((a) => a && a !== r.name))];
    return {
      id: r.id, ticker: r.ticker, isin: r.isin, name: r.name, aliases, status: r.status,
      tokenAddress: mine[0]?.address ?? '', cik: r.cik ?? null, tokenSymbols: mine.map((t) => t.symbol),
    };
  });
}
