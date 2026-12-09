// SEC EDGAR: free, no key, but SEC asks for a User-Agent with a contact and at
// most 10 requests a second. Used for fundamentals, share counts (market cap)
// and recent filings (the primary-source check).
import { fetchJson, type FetchFn } from '../util.ts';

export interface Filing { form: string; filingDate: string; accession: string; items: string[]; url: string }
export interface Fact { concept: string; periodEnd: string; filed: string; form: string; value: number; unit: string }

let tickerMap: Map<string, number> | null = null;

export async function cikForTicker(ticker: string, ua: string, fetchFn: FetchFn = fetch): Promise<number | null> {
  if (!tickerMap) {
    const raw = await fetchJson<Record<string, { cik_str: number; ticker: string }>>(fetchFn, 'https://www.sec.gov/files/company_tickers.json', { 'User-Agent': ua });
    tickerMap = new Map(Object.values(raw).map((r) => [r.ticker.toUpperCase(), r.cik_str]));
  }
  // SEC writes class shares with '-': BRK.B is BRK-B
  return tickerMap.get(ticker.toUpperCase()) ?? tickerMap.get(ticker.toUpperCase().replace(/\./g, '-')) ?? null;
}

const pad = (cik: number) => String(cik).padStart(10, '0');

/** The concepts research uses. Facts come back with the day they were filed, our look-ahead guard. */
const CONCEPTS: { taxonomy: 'us-gaap' | 'dei'; name: string }[] = [
  { taxonomy: 'us-gaap', name: 'EarningsPerShareDiluted' },
  { taxonomy: 'dei', name: 'EntityCommonStockSharesOutstanding' },
  // Fallbacks: companies with several share classes (Alphabet, Meta) do not
  // report the dei total, but do report these.
  { taxonomy: 'us-gaap', name: 'CommonStockSharesOutstanding' },
  { taxonomy: 'us-gaap', name: 'WeightedAverageNumberOfDilutedSharesOutstanding' },
];

const SHARE_CONCEPTS = ['EntityCommonStockSharesOutstanding', 'CommonStockSharesOutstanding', 'WeightedAverageNumberOfDilutedSharesOutstanding'];

export async function companyFacts(cik: number, ua: string, fetchFn: FetchFn = fetch): Promise<Fact[]> {
  type Raw = { facts?: Record<string, Record<string, { units?: Record<string, { end: string; filed: string; form: string; val: number; fp?: string }[]> }>> };
  const raw = await fetchJson<Raw>(fetchFn, `https://data.sec.gov/api/xbrl/companyfacts/CIK${pad(cik)}.json`, { 'User-Agent': ua });
  const out: Fact[] = [];
  for (const c of CONCEPTS) {
    const units = raw.facts?.[c.taxonomy]?.[c.name]?.units ?? {};
    for (const [unit, rows] of Object.entries(units)) {
      for (const r of rows) {
        // EPS: keep full fiscal years from annual reports only, so values are comparable
        if (c.name === 'EarningsPerShareDiluted' && !(r.form === '10-K' && r.fp === 'FY')) continue;
        out.push({ concept: c.name, periodEnd: r.end, filed: r.filed, form: r.form, value: r.val, unit });
      }
    }
  }
  return out;
}

export async function recentFilings(cik: number, ua: string, fetchFn: FetchFn = fetch): Promise<Filing[]> {
  type Raw = { filings?: { recent?: { form: string[]; filingDate: string[]; accessionNumber: string[]; items?: string[]; primaryDocument?: string[] } } };
  const raw = await fetchJson<Raw>(fetchFn, `https://data.sec.gov/submissions/CIK${pad(cik)}.json`, { 'User-Agent': ua });
  const r = raw.filings?.recent;
  if (!r) return [];
  return r.form.map((form, i) => {
    const accession = r.accessionNumber[i];
    return {
      form,
      filingDate: r.filingDate[i],
      accession,
      items: (r.items?.[i] ?? '').split(',').map((s) => s.trim()).filter(Boolean),
      url: `https://www.sec.gov/Archives/edgar/data/${cik}/${accession.replace(/-/g, '')}/${r.primaryDocument?.[i] ?? ''}`,
    };
  });
}

/** Latest shares outstanding filed on or before `asOf`, trying each concept in order. */
export function sharesOutstanding(facts: Fact[], asOf: string): number | null {
  for (const concept of SHARE_CONCEPTS) {
    const rows = facts.filter((f) => f.concept === concept && f.filed <= asOf && f.value > 0)
      .sort((a, b) => (a.periodEnd === b.periodEnd ? (a.filed < b.filed ? 1 : -1) : a.periodEnd < b.periodEnd ? 1 : -1));
    if (rows[0]) return rows[0].value;
  }
  return null;
}
